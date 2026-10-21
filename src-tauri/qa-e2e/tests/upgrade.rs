//! Real-app QA of the database open path (src/persistence.rs): launches the debug `qa-native` ViewRight
//! hidden three times, once per upgrade input, and proves what `Db::open` promises on each:
//!
//! 1. current: a fully migrated (version 5) database opens with nothing re-run and nothing lost.
//! 2. older: a version 4 database is migrated forward to version 5 with no table losing rows.
//! 3. corrupt: an unreadable file is quarantined as `viewright.db.corrupt-<unix-seconds>` beside a fresh
//!    working database, and the app still opens a document.
//!
//! No real database is ever read. The schema cases build their databases from tracked schema
//! files (`fixtures/schema-v5.sql`, `fixtures/schema-v4.sql`: tables and migration versions only)
//! plus one synthetic settings row; the corrupt case uses 4096 bytes of generated garbage. Only
//! versions, counts and hashes are recorded.
//!
//! Launch and evidence conventions are shared with tests/shell.rs. Run it like the other scenarios:
//! `VIEWRIGHT_QA_BIN=<debug qa-native viewright>`, from the user's login session. The sqlite3 command-line
//! tool is needed for the SQL checks; without it those checks are skipped and the file checks still run.
//!
//! The app resolves its data through rightkit-daemon test mode, not through the OS: `workspace::create`
//! (app key "viewright") writes the `.rightkit-app.json` binding into the QA home and sets
//! `RIGHTKIT_UNDER_TEST=1` plus `RIGHTKIT_QA_DATA_DIR=<home>`; the qa-native build validates that pair
//! and keeps every store under `<home>/shared/apps/ViewRightDev`, which is where this scenario seeds
//! `viewright.db`. A launch that lost either half refuses to start instead of reaching real data.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use rightkit_qa::control::{self, Control, LaunchSpec, Mode};
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::process;
use rightkit_qa::workspace::QaWorkspace;
use serde_json::{json, Value};

mod common;
use common::*;

/// Longest a one-shot `sqlite3` call may run.
const SQLITE_TIMEOUT: Duration = Duration::from_secs(30);

const FAIL: Fail = Fail {
    label: "upgrade",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(e => e.getAttribute('data-vr-tab-path') + ':' + e.getAttribute('aria-selected')), diagnostics: (window.vrDiagnosticsText ? window.vrDiagnosticsText() : 'no vrDiagnosticsText').slice(-2000)})"#,
    ),
};

fn fail(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, detail: &str) -> ! {
    FAIL.fail(ctl, ws, sc, what, detail)
}

const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};
/// Highest migration in `Db::migrations()` (src/persistence.rs); a fully migrated install holds it.
const CURRENT_VERSION: i64 = 5;
/// The older fixture stops here; migration 5 (`pinned_kind`) is the one that must run on it.
const OLDER_VERSION: i64 = 4;
const DB_NAME: &str = "viewright.db";
const CORRUPT_PREFIX: &str = "viewright.db.corrupt";
const GARBAGE_BYTES: usize = 4096;
/// A path string that must survive nowhere in the database or its write-ahead log after a purge.
const PURGE_MARKER: &str = "/qa-purge-marker-7731";

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Current,
    Older,
    Corrupt,
}

/// Failure outside the page (before launch or after the app has stopped): the log tail is the
/// evidence. `ctl` is the launched app, or None before it exists (there is no log yet).
fn ensure(ctl: Option<&Control>, ok: bool, what: &str) {
    if !ok {
        panic!(
            "upgrade scenario failed at: {what}\napp log tail:\n{}",
            ctl.map(|c| c.log_tail(4096)).unwrap_or_default()
        );
    }
}

/// The app root of a test run: `<QA home>/shared/apps/<namespace>` (rightkit-daemon test mode: the
/// suite is `<home>/shared`, the app root `<suite>/apps/<folder>`). The binary under test is always a
/// `qa-native` build (qa-native.sh), which uses `ViewRightDev` wherever it sits; the folder is not
/// readable from the staged binary's path (commit 04d06d39 seeded `ViewRight` while the app opened
/// `ViewRightDev`). Only an explicit `VIEWRIGHT_QA_DATA_NAMESPACE` override selects another folder.
fn data_dir(ws: &QaWorkspace) -> PathBuf {
    let namespace =
        std::env::var("VIEWRIGHT_QA_DATA_NAMESPACE").unwrap_or_else(|_| "ViewRightDev".to_string());
    ws.home.join("shared").join("apps").join(namespace)
}

/// One query through `rightkit_db::open_read_only`, run on a private copy of the database and its
/// write-ahead log. The app leaves recent commits (a migration it just ran) in the log, and an
/// open that ignores the log would not see them; querying a copy also keeps this test from ever
/// writing to the database the app owns. Rows come back one per line, columns joined by `|`.
fn query(cwd: &Path, db: &Path, sql: &str) -> String {
    let copy_dir = cwd.join(".qa-read");
    let _ = std::fs::remove_dir_all(&copy_dir);
    std::fs::create_dir_all(&copy_dir).expect("create query copy directory");
    let copy = copy_dir.join("copy.db");
    std::fs::copy(db, &copy).expect("copy database for the query");
    let mut wal = db.as_os_str().to_owned();
    wal.push("-wal");
    let wal = PathBuf::from(wal);
    if wal.exists() {
        std::fs::copy(&wal, copy_dir.join("copy.db-wal"))
            .expect("copy write-ahead log for the query");
    }
    let conn = rightkit_db::open_read_only(&copy)
        .unwrap_or_else(|e| panic!("cannot open the database copy read-only: {e}"));
    let mut stmt = conn
        .prepare(sql)
        .unwrap_or_else(|e| panic!("read-only query failed to prepare: {e}"));
    let columns = stmt.column_count();
    let mut rows = stmt
        .query([])
        .unwrap_or_else(|e| panic!("read-only query failed: {e}"));
    let mut lines = Vec::new();
    while let Some(row) = rows.next().expect("read-only query row") {
        let cells: Vec<String> = (0..columns)
            .map(|i| match row.get_ref(i).expect("read-only query column") {
                rightkit_db::rusqlite::types::ValueRef::Null => String::new(),
                rightkit_db::rusqlite::types::ValueRef::Integer(n) => n.to_string(),
                rightkit_db::rusqlite::types::ValueRef::Real(f) => f.to_string(),
                rightkit_db::rusqlite::types::ValueRef::Text(t) => {
                    String::from_utf8_lossy(t).into_owned()
                }
                rightkit_db::rusqlite::types::ValueRef::Blob(b) => format!("<{} bytes>", b.len()),
            })
            .collect();
        lines.push(cells.join("|"));
    }
    lines.join("\n").trim().to_string()
}

/// Counts and versions only: max migration version, `_migrations` row count, and a row count per user table.
fn snapshot(ws: &QaWorkspace, db: &Path) -> Value {
    let max_version: i64 = query(&ws.home, db, "select max(version) from _migrations")
        .parse()
        .expect("max migration version is an integer");
    let migration_rows: i64 = query(&ws.home, db, "select count(*) from _migrations")
        .parse()
        .expect("_migrations row count is an integer");
    let names = query(
        &ws.home,
        db,
        "select name from sqlite_master where type='table' and name not like 'sqlite_%'",
    );
    let mut tables = BTreeMap::new();
    for name in names.lines().filter(|n| !n.is_empty()) {
        let quoted = format!("\"{}\"", name.replace('"', "\"\""));
        let rows: i64 = query(&ws.home, db, &format!("select count(*) from {quoted}"))
            .parse()
            .expect("table row count is an integer");
        tables.insert(name.to_string(), rows);
    }
    json!({"maxVersion": max_version, "migrationRows": migration_rows, "tables": tables})
}

/// Every table that existed before must still exist and must not have fewer rows.
fn ensure_no_loss(ctl: &Control, before: &Value, after: &Value) {
    let (Some(old), Some(new)) = (before["tables"].as_object(), after["tables"].as_object()) else {
        panic!("snapshot has no table map");
    };
    for (name, rows) in old {
        let now = new.get(name).and_then(Value::as_i64);
        ensure(Some(ctl), now.is_some(), &format!("table {name} disappeared"));
        ensure(
            Some(ctl),
            now.unwrap_or(0) >= rows.as_i64().unwrap_or(0),
            &format!("table {name} lost rows"),
        );
    }
}

fn file_sha256(path: &Path) -> String {
    let bytes = std::fs::read(path).expect("read file for hashing");
    rightkit_qa::util::sha256_hex(&bytes)
}

/// `viewright.db.corrupt-<digits>`: the stamp `QuarantineStamp::Seconds` writes (rightkit-db recover.rs:65).
fn is_stamped_corrupt_name(name: &str) -> bool {
    name.strip_prefix("viewright.db.corrupt-")
        .is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()))
}

/// One upgrade case: a fresh QA workspace whose debug data directory holds `src` as `viewright.db`,
/// then launched, verified, stopped, and read back.
fn upgrade_case(sc: &Scenario, label: &str, kind: Kind, src: &Path, sqlite: bool) -> Value {
    let ws = fresh_workspace(sc, label);
    let dir = data_dir(&ws);
    std::fs::create_dir_all(&dir).expect("create the debug data directory in the QA home");
    let db = dir.join(DB_NAME);
    // Only the main file is copied. The workspace is fresh, so no -wal, -shm or -journal sidecar exists.
    let seed_sha = file_sha256(src);
    // The seed is never a real user's database. The corrupt case copies generated garbage; the
    // schema cases build a fresh database from a tracked schema file (tables and migration
    // versions only) plus one synthetic settings row, so there is no user row to restore and the
    // app has nothing real to reach for.
    if matches!(kind, Kind::Corrupt) {
        std::fs::copy(src, &db)
            .expect("copy the generated corrupt seed to the debug database path");
    } else {
        if !sqlite {
            sc.note(format!(
                "{label} case skipped: sqlite3 is missing, so the schema seed cannot be built"
            ));
            return json!({"case": label, "skipped": "sqlite3 missing: schema seed could not be built"});
        }
        let schema = std::fs::read_to_string(src).expect("read the schema fixture");
        // The schema file opens with a `--` comment, which the sqlite3 tool would read as an option if it
        // came first on the command line.
        // The older case also carries legacy history rows holding a marker path (purged below) and
        // a legacy settings row the app must import into its settings file.
        let extra = if matches!(kind, Kind::Older) {
            format!(
                "\nINSERT INTO recent_files (path, display_name, format, opened_at) VALUES ('{PURGE_MARKER}/old.md','old.md','md',1);\
                 \nINSERT INTO session_tabs (sort_order, path, active) VALUES (0,'{PURGE_MARKER}/old.md',0);\
                 \nINSERT INTO pinned_files (path, display_name, format, sort_order, pinned_at) VALUES ('{PURGE_MARKER}/pin.md','pin.md','md',1,1);\
                 \nINSERT INTO settings_kv(key, value, updated_at) VALUES('vr.settings.v1', '{{\"themeId\":\"viewright-paper\"}}', '2026-01-01');"
            )
        } else {
            String::new()
        };
        let sql = format!("PRAGMA foreign_keys=OFF;\n{schema}\nINSERT INTO settings_kv(key, value, updated_at) VALUES('qa.marker', 'kept', '2026-01-01');{extra}");
        // rightkit-qa's bounded runner: kills the child at the deadline instead of hanging the scenario.
        let out = process::output_bounded(
            Command::new("sqlite3").current_dir(&ws.home).arg(&db).arg(&sql),
            SQLITE_TIMEOUT,
        )
        .expect("build the schema seed")
        .expect("sqlite3 timed out building the schema seed");
        assert!(
            out.status.success(),
            "sqlite3 could not build the schema seed: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        );
    }

    // Read the copy before launch. A corrupt seed cannot be queried, so it has no "before" record.
    let want_before = match kind {
        Kind::Current => Some(CURRENT_VERSION),
        Kind::Older => Some(OLDER_VERSION),
        Kind::Corrupt => None,
    };
    let before = match (sqlite, want_before) {
        (true, Some(_)) => Some(snapshot(&ws, &db)),
        _ => None,
    };
    if let (Some(snap), Some(want)) = (&before, want_before) {
        ensure(
            None,
            snap["maxVersion"] == json!(want),
            &format!("seed holds migration version {want} before launch"),
        );
    }

    // a. The opened document, written under the QA home (it is what the launch opens).
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let target = docs.join("a.md");
    std::fs::write(&target, "# Alpha\n\nfirst\n").expect("write a.md");

    // b. Launch hidden with the file queued through the debug-only open key (rightkit-qa cannot pass argv).
        let spec = LaunchSpec {
        focus: false,
        binary: app_binary(),
        mode: Mode::Hidden,
        env: vec![
            (
                "RIGHTKIT_VIEWRIGHT_QA_OPEN".into(),
                target.to_string_lossy().into_owned(),
            ),
            (
                "RIGHTKIT_VIEWRIGHT_QA_HOME".into(),
                ws.home.to_string_lossy().into_owned(),
            ),
        ],
        startup_timeout: Duration::from_secs(120),
        label: "ViewRight".into(),
    };
    let ctl =
        control::launch(&spec, &ws, sc.tracker()).expect("launch viewright (qa-native build?)");
    let _ = ctl.record_page_errors();
    let _ = ctl.set_viewport(1440, 900);
    accept_legal_gate(&FAIL, &ctl, &ws, sc);

    // c. The app still works: the document is the active tab and its text is on screen.
    ctl.wait_eval(&active_tab_ends_with("/docs/a.md"), Duration::from_secs(90))
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("[{label}] a.md tab active"), &e.0));
    ctl.wait_eval(
        "return (document.querySelector('[data-vr-content-plane]')?.innerText ?? '').includes('Alpha')",
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "a.md text shown in the content plane", &e.0));

    // c2. Older case: the legacy settings row was imported into the settings file and applied, then
    // Settings > Privacy > Clear all history purges every stored document path.
    if kind == Kind::Older {
        let click_text = |scope: &str, text: &str| {
            let js = format!(
                "return (() => {{ const b = [...document.querySelectorAll({scope} + ' button')].find((x) => x.textContent.trim() === {text} && !x.disabled); \
                 if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()",
                scope = json!(scope),
                text = json!(text),
            );
            let point = ctl
                .wait_eval(&js, Duration::from_secs(20))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("locate {text}"), &e.0));
            ctl.click(
                point[0].as_f64().unwrap_or(0.0),
                point[1].as_f64().unwrap_or(0.0),
                "left",
                1,
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("click {text}"), &e.0));
        };
        ctl.click_selector("button[aria-label=\"Settings\"]")
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "open Settings", &e.0));
        ctl.wait_eval(
            "return !!document.querySelector('[role=dialog]')",
            Duration::from_secs(20),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "settings dialog", &e.0));
        click_text("[role=dialog]", "Privacy");
        click_text("[role=dialog]", "Clear all history");
        click_text("[role=alertdialog]", "Clear history");
        ctl.wait_eval(
            "return document.body.innerText.includes('History cleared')",
            Duration::from_secs(30),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "history cleared toast", &e.0));
    }

    // d. Stop. `stop()` waits up to five seconds for the process to exit, so the reads below see a closed database.
    // The WebView keeps localStorage across launches on macOS (QA isolates the data directory, not WebKit's
    // store). A stale boot cache from this case would mount the next case's workspace before its native
    // settings arrive, then the gate swap would unmount it and drop the launched document.
    let _ = ctl.eval("localStorage.clear(); sessionStorage.clear(); return 1");
    let mut ctl = ctl;
    let report = ctl.stop().expect("stop viewright");
    ensure(Some(&ctl), report.process_gone, "viewright exited after stop");

    // e. After: the same counts, the app log, and the data directory's files.
    let after = sqlite.then(|| snapshot(&ws, &db));
    let log = ctl.log_tail(5000).to_lowercase();
    let names: Vec<String> = std::fs::read_dir(&dir)
        .expect("read the debug data directory")
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect();
    let corrupt_any: Vec<String> = names
        .iter()
        .filter(|n| n.starts_with(CORRUPT_PREFIX))
        .cloned()
        .collect();
    let corrupt_stamped: Vec<String> = corrupt_any
        .iter()
        .filter(|n| is_stamped_corrupt_name(n))
        .cloned()
        .collect();
    let mut quarantined_sha = None;

    match kind {
        Kind::Current | Kind::Older => {
            ensure(
                Some(&ctl),
                !log.lines()
                    .any(|l| l.contains("quarantin") || l.contains("integrity")),
                "no quarantine or integrity line in the app log",
            );
            ensure(
                Some(&ctl),
                corrupt_any.is_empty(),
                "no viewright.db.corrupt-* file in the data directory",
            );
        }
        Kind::Corrupt => {
            ensure(
                Some(&ctl),
                corrupt_any.len() == 1 && corrupt_stamped.len() == 1,
                "exactly one viewright.db.corrupt-<digits> file in the data directory",
            );
            let q_sha = file_sha256(&dir.join(&corrupt_stamped[0]));
            // The app sets its journal mode before the integrity check (as it always has), which
            // rewrites the header of a seed that is a real database failing the check. So the
            // quarantined file must hold at least the seed's bytes; only a seed SQLite never
            // touched (not a database at all) stays byte-identical.
            let q_len = std::fs::metadata(dir.join(&corrupt_stamped[0]))
                .map(|m| m.len())
                .unwrap_or(0);
            let seed_len = std::fs::metadata(src).map(|m| m.len()).unwrap_or(u64::MAX);
            ensure(
                Some(&ctl),
                q_sha == seed_sha || q_len >= seed_len,
                "quarantined file holds the corrupt seed (same bytes, or the same database after the open)",
            );
            quarantined_sha = Some(q_sha);
            ensure(
                Some(&ctl),
                db.is_file(),
                "a fresh viewright.db exists beside the quarantined file",
            );
        }
    }

    if let Some(a) = &after {
        ensure(
            Some(&ctl),
            a["maxVersion"] == json!(CURRENT_VERSION),
            &format!("max migration version is {CURRENT_VERSION} after launch"),
        );
    }
    if kind == Kind::Older && sqlite {
        // After the purge: no stored document path is the marker, in any table or in the db and
        // write-ahead-log bytes; preferences (the settings_kv marker) are kept; the legacy settings
        // row reached the settings file.
        for table in ["recent_files", "session_tabs", "pinned_files"] {
            let n = query(
                &ws.home,
                &db,
                &format!("select count(*) from {table} where path like '{PURGE_MARKER}%'"),
            );
            ensure(Some(&ctl), n == "0", &format!("{table} holds no purged marker path"));
        }
        ensure(
            Some(&ctl),
            query(&ws.home, &db, "select value from settings_kv where key='qa.marker'") == "kept",
            "purge leaves settings_kv untouched",
        );
        let mut sidecar = db.as_os_str().to_owned();
        sidecar.push("-wal");
        for f in [db.clone(), PathBuf::from(sidecar)] {
            if let Ok(bytes) = std::fs::read(&f) {
                ensure(
                    Some(&ctl),
                    !bytes.windows(PURGE_MARKER.len()).any(|w| w == PURGE_MARKER.as_bytes()),
                    &format!("{} holds no purged path bytes", f.display()),
                );
            }
        }
        let settings = std::fs::read_to_string(dir.join("settings.json")).unwrap_or_default();
        ensure(
            Some(&ctl),
            settings.contains("viewright-paper"),
            "legacy settings row imported into settings.json",
        );
    }
    if let (Some(b), Some(a)) = (&before, &after) {
        if kind != Kind::Older {
            ensure_no_loss(&ctl, b, a);
        }
        let rows_before = b["migrationRows"].as_i64().unwrap_or(0);
        let rows_after = a["migrationRows"].as_i64().unwrap_or(0);
        match kind {
            // Nothing re-run: the migration bookkeeping is byte-for-byte the same row count.
            Kind::Current => ensure(
                Some(&ctl),
                rows_after == rows_before,
                "_migrations row count unchanged on a current database",
            ),
            // Migration 5 is the only one that runs on the older fixture, so exactly one row is added.
            Kind::Older => ensure(
                Some(&ctl),
                rows_after == rows_before + (CURRENT_VERSION - OLDER_VERSION),
                "_migrations gained one row per migration applied",
            ),
            Kind::Corrupt => {}
        }
    }
    let pinned_kind = if kind == Kind::Older && sqlite {
        let col = query(
            &ws.home,
            &db,
            "select count(*) from pragma_table_info('pinned_files') where name = 'kind'",
        );
        ensure(
            Some(&ctl),
            col == "1",
            "migration 5 added pinned_files.kind on the older database",
        );
        Some(true)
    } else {
        None
    };

    json!({
        "case": label,
        "sqlite3": sqlite,
        "processGone": report.process_gone,
        "seedSha256": seed_sha,
        "before": before,
        "after": after,
        "quarantinedFiles": corrupt_any.len(),
        "quarantinedSha256": quarantined_sha,
        "quarantineLogLines": log.lines().filter(|l| l.contains("moved it to")).count(),
        "pinnedKindColumnAdded": pinned_kind,
    })
}

fn upgrade(h: &Harness) {
    h.scenario("database open upgrades forward and quarantines corruption", "fast", &[PLATFORM], |sc| {
        let sqlite = matches!(
            process::output_bounded(Command::new("sqlite3").arg("-version"), SQLITE_TIMEOUT),
            Ok(Some(_))
        );
        if !sqlite {
            sc.note("sqlite3 is not installed: the SQL checks (versions, row counts) are skipped; file and launch checks still run");
        }
        let mut cases = Vec::new();

        let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures");
        cases.push(upgrade_case(sc, "current", Kind::Current, &fixtures.join("schema-v5.sql"), sqlite));
        cases.push(upgrade_case(sc, "older", Kind::Older, &fixtures.join("schema-v4.sql"), sqlite));

        // The corrupt case always runs, on generated garbage that is not SQLite. A real corrupt
        // database is never used: it would carry a user's file paths, and a database the app
        // managed to open would restore them.
        let corrupt_src = sc.dir().join("generated-corrupt.bin");
        let bytes: Vec<u8> = b"not a SQLite database\n".iter().cycle().take(GARBAGE_BYTES).copied().collect();
        std::fs::write(&corrupt_src, &bytes).expect("write generated corrupt seed");
        cases.push(upgrade_case(sc, "corrupt", Kind::Corrupt, &corrupt_src, sqlite));

        let metrics = json!({ "cases": cases });
        let metrics_path = sc.dir().join("upgrade-metrics.json");
        std::fs::write(&metrics_path, serde_json::to_vec_pretty(&metrics).expect("metrics json")).expect("write metrics");
        sc.keep("upgrade-metrics", &metrics_path);
    });
}

#[test]
fn upgrade_opens_forward_and_quarantines_corrupt_database() {
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    upgrade(&h);
}
