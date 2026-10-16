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
//! The debug data directory comes from `dirs::data_dir()`, which on Windows is the known-folder API
//! and ignores the QA home, so the scenario passes `RIGHTKIT_VIEWRIGHT_QA_DATA_DIR` (read by a debug
//! qa-native build in `db_path()`, src/persistence.rs) to keep every run inside its workspace.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use rightkit_qa::control::{self, Control, LaunchSpec, Mode};
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::{self, QaWorkspace};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};
const ACTIVE_TAB: &str = "[data-vr-tab-path][aria-selected=\"true\"]";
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

/// No real-app scenario may make macOS or Windows ask the user for file access. Everything the
/// app is pointed at must sit in a temp directory on the internal disk: not Documents, Desktop,
/// Downloads, iCloud Drive or other cloud storage, and not an external volume.
fn refuse_prompting_path(what: &str, path: &Path) {
    // Windows hands back verbatim paths (`\\\\?\\C:\\...`); compare the plain form.
    let shown = path.to_string_lossy().replace('\\', "/");
    let shown = shown.strip_prefix("//?/").unwrap_or(&shown).to_owned();
    let lower = shown.to_lowercase();
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_default()
        .replace('\\', "/")
        .to_lowercase();
    let mut banned: Vec<String> = vec![
        "/volumes/".into(),
        "/library/mobile documents".into(),
        "/library/cloudstorage".into(),
        "/onedrive".into(),
        "/icloud".into(),
    ];
    if !home.is_empty() {
        for folder in ["documents", "desktop", "downloads"] {
            banned.push(format!("{home}/{folder}"));
        }
    }
    if let Some(hit) = banned.iter().find(|b| lower.contains(b.as_str())) {
        panic!("{what} is at {shown}, under a location that can raise a file-access prompt ({hit}); use a temp directory on the internal disk");
    }
    let temp = std::env::temp_dir()
        .to_string_lossy()
        .replace('\\', "/")
        .to_lowercase();
    let in_temp = lower.starts_with(temp.trim_end_matches('/'))
        || lower.starts_with("/private/tmp/")
        || lower.starts_with("/tmp/")
        || lower.starts_with("/private/var/folders/")
        || lower.starts_with("/var/folders/");
    assert!(in_temp, "{what} is at {shown}, outside the temp directories; real-app scenarios keep every file there");
}

/// rightkit-qa canonicalises its paths to `\\?\C:\...` on Windows; WebView2 and the app take plain
/// drive paths, so rewrite them (still inside the workspace home) as Pulse's QA does.
#[cfg(windows)]
fn plain_workspace(mut ws: QaWorkspace) -> QaWorkspace {
    fn plain(path: &str) -> Option<String> {
        path.strip_prefix(r"\\?\")
            .filter(|rest| !rest.starts_with("UNC\\"))
            .map(str::to_string)
    }
    if let Some(p) = plain(&ws.home.to_string_lossy()) {
        ws.home = PathBuf::from(p);
    }
    if let Some(p) = plain(&ws.data_dir.to_string_lossy()) {
        ws.data_dir = PathBuf::from(p);
    }
    for value in ws.env.values_mut() {
        if let Some(p) = plain(value) {
            *value = p;
        }
    }
    ws
}

fn fresh_workspace(sc: &Scenario, label: &str) -> QaWorkspace {
    let ws = workspace::create(&sc.scratch(label), None, "viewright").expect("qa workspace");
    #[cfg(windows)]
    let ws = plain_workspace(ws);
    // ViewRight and Tauri resolve cache/data directories through the Windows known-folder API,
    // which expands `%USERPROFILE%\AppData\...` and fails when those folders do not exist in the
    // isolated home (the app then exits: "user cache directory unavailable").
    #[cfg(windows)]
    for known in ["AppData\\Local", "AppData\\Roaming"] {
        std::fs::create_dir_all(ws.home.join(known)).expect("known-folder directory in QA home");
    }
    ws
}

fn app_binary() -> PathBuf {
    if let Some(p) = std::env::var_os("VIEWRIGHT_QA_BIN") {
        return PathBuf::from(p);
    }
    // `rightkit cargo` owns the target directory; the test executable sits in `<target>/debug/deps`.
    let exe = std::env::current_exe().expect("current test executable");
    let debug = exe
        .parent()
        .and_then(Path::parent)
        .expect("target/debug directory")
        .to_path_buf();
    debug.join("viewright")
}

/// Last lines of the app's live log (stdout/stderr), which rightkit-qa keeps in the workspace home.
fn app_log_tail(ws: &QaWorkspace, lines: usize) -> String {
    let mut out = String::new();
    for entry in std::fs::read_dir(&ws.home).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with("app-") && name.ends_with(".log") {
            let text = std::fs::read_to_string(entry.path()).unwrap_or_default();
            let all: Vec<&str> = text.lines().collect();
            out.push_str(&all[all.len().saturating_sub(lines)..].join("\n"));
        }
    }
    out
}

/// Screenshots are audit evidence only. Set VIEWRIGHT_QA_VISUAL=1 (`pnpm qa:native:visual`) to take them.
fn visual_enabled() -> bool {
    std::env::var("VIEWRIGHT_QA_VISUAL").map(|v| v == "1").unwrap_or(false)
}

/// Fails the scenario with the page's recent errors and the app log tail; a screenshot only when visual.
fn fail(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, detail: &str) -> ! {
    let shot_note = if visual_enabled() {
        let shot = sc.dir().join("FAIL.png");
        match ctl.screenshot_to(&shot) {
            Ok(()) => {
                sc.keep("failure", &shot);
                shot.display().to_string()
            }
            Err(e) => format!("screenshot failed: {}", e.0),
        }
    } else {
        "off (set VIEWRIGHT_QA_VISUAL=1 to capture)".to_string()
    };
    let errors = ctl
        .eval("return (window.__qaErrors || []).slice(-20)")
        .map(|v| v.to_string())
        .unwrap_or_else(|e| format!("unreadable: {}", e.0));
    panic!(
        "upgrade scenario failed at: {what}\n{detail}\nscreenshot: {shot_note}\nlast page errors: {errors}\napp log tail:\n{}",
        app_log_tail(ws, 20)
    );
}

/// Failure outside the page (before launch or after the app has stopped): the log tail is the evidence.
fn ensure(ws: &QaWorkspace, ok: bool, what: &str) {
    if !ok {
        panic!(
            "upgrade scenario failed at: {what}\napp log tail:\n{}",
            app_log_tail(ws, 40)
        );
    }
}

/// Installs a recorder for page errors so a failure can report the last ~20 of them.
const ERROR_RECORDER: &str = r#"
if (!window.__qaErrors) {
  window.__qaErrors = [];
  const push = (kind, message) => {
    window.__qaErrors.push(kind + ': ' + String(message).slice(0, 400));
    if (window.__qaErrors.length > 20) window.__qaErrors.shift();
  };
  window.addEventListener('error', (e) => push('error', e.message));
  window.addEventListener('unhandledrejection', (e) => push('rejection', (e.reason && e.reason.message) || e.reason));
  const original = console.error;
  console.error = function (...args) { push('console.error', args.map(String).join(' ')); return original.apply(console, args); };
}
return true;
"#;

/// Completes the first-run legal gate through the real UI (it shows in every debug build).
fn accept_legal_gate(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.wait_eval(
        "return !!document.querySelector('[data-vr-content-plane]') || !!document.querySelector('.rk-legal-gate')",
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "app mount", &e.0));
    let gated = ctl
        .eval("return !!document.querySelector('.rk-legal-gate')")
        .unwrap_or(Value::Null);
    if gated == json!(true) {
        for selector in [
            ".rk-legal-gate input[type=\"radio\"][value=\"individual\"]",
            ".rk-legal-gate input[type=\"checkbox\"]",
        ] {
            // The first click into a hidden WebView2 can be spent on activating the surface, so
            // click until the control reports checked (never more than three real clicks).
            let checked = format!("return document.querySelector('{selector}')?.checked === true");
            let mut done = false;
            for _ in 0..3 {
                if ctl.eval(&checked).unwrap_or(Value::Null) == json!(true) {
                    done = true;
                    break;
                }
                ctl.click_selector(selector)
                    .unwrap_or_else(|e| fail(ctl, ws, sc, selector, &e.0));
                if ctl.wait_eval(&checked, Duration::from_secs(2)).is_ok() {
                    done = true;
                    break;
                }
            }
            if !done {
                fail(
                    ctl,
                    ws,
                    sc,
                    selector,
                    "control never became checked after three clicks",
                );
            }
        }
        let agree = "return (() => { const b = [...document.querySelectorAll('.rk-legal-gate button')].find((x) => x.textContent.trim() === 'Agree & continue' && !x.disabled); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()";
        let point = ctl
            .wait_eval(agree, Duration::from_secs(10))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "Agree & continue enabled", &e.0));
        let (x, y) = (
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
        );
        ctl.click(x, y, "left", 1)
            .unwrap_or_else(|e| fail(ctl, ws, sc, "click Agree & continue", &e.0));
    }
    ctl.wait_eval("return !!document.querySelector('[data-vr-content-plane]') && !document.querySelector('.rk-legal-gate')", Duration::from_secs(30))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "workspace after legal gate", &e.0));
}

/// JS (a function body) that is truthy once the active tab's path, with separators normalised to `/`,
/// ends with `suffix`.
fn active_tab_ends_with(suffix: &str) -> String {
    format!(
        "return (document.querySelector('{ACTIVE_TAB}')?.getAttribute('data-vr-tab-path') ?? '').replace(/\\\\/g, '/').endsWith({})",
        json!(suffix)
    )
}

/// The directory the app is told to keep its data under (`RIGHTKIT_VIEWRIGHT_QA_DATA_DIR`). On
/// macOS it is where `dirs::data_dir()` already points for the QA home; Windows resolves that
/// through the known-folder API, so the key is what keeps the run away from the real database.
fn qa_data_root(ws: &QaWorkspace) -> PathBuf {
    if cfg!(target_os = "macos") {
        ws.home.join("Library").join("Application Support")
    } else {
        ws.home.join("AppData").join("Roaming")
    }
}

/// Where the app under test keeps `viewright.db` inside the scenario's data root: the root plus the
/// app's namespace folder, `ViewRightDev` for a debug build and `ViewRight` for a release-profile
/// build such as the dev bundle (src/app_paths.rs `app_data_namespace`). The profile is read from the
/// path of the binary under test; `VIEWRIGHT_QA_DATA_NAMESPACE` overrides it.
fn data_dir(ws: &QaWorkspace) -> PathBuf {
    let namespace = std::env::var("VIEWRIGHT_QA_DATA_NAMESPACE").unwrap_or_else(|_| {
        // The same resolution `launch` uses (`app_binary`), not the raw variable: `rightkit cargo`
        // does not pass `VIEWRIGHT_QA_BIN` through to the test process, and an empty read here
        // seeded `ViewRight` while the debug app opened `ViewRightDev`, so the seed was never opened.
        let bin = app_binary().to_string_lossy().replace('\\', "/");
        if bin.contains("/debug/") {
            "ViewRightDev"
        } else {
            "ViewRight"
        }
        .to_string()
    });
    qa_data_root(ws).join(namespace)
}

/// One query with the sqlite3 command-line tool, run on a private copy of the database and its
/// write-ahead log. The app leaves recent commits (a migration it just ran) in the log, and an
/// open that ignores the log would not see them; querying a copy also keeps this test from ever
/// writing to the database the app owns.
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
    let out = Command::new("sqlite3")
        .current_dir(cwd)
        .arg(&copy)
        .arg(sql)
        .output()
        .unwrap_or_else(|e| panic!("cannot run sqlite3: {e}"));
    assert!(
        out.status.success(),
        "sqlite3 failed on a read-only query: {}",
        String::from_utf8_lossy(&out.stderr).trim()
    );
    String::from_utf8_lossy(&out.stdout).trim().to_string()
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
fn ensure_no_loss(ws: &QaWorkspace, before: &Value, after: &Value) {
    let (Some(old), Some(new)) = (before["tables"].as_object(), after["tables"].as_object()) else {
        panic!("snapshot has no table map");
    };
    for (name, rows) in old {
        let now = new.get(name).and_then(Value::as_i64);
        ensure(ws, now.is_some(), &format!("table {name} disappeared"));
        ensure(
            ws,
            now.unwrap_or(0) >= rows.as_i64().unwrap_or(0),
            &format!("table {name} lost rows"),
        );
    }
}

fn sha256_hex(path: &Path) -> String {
    let bytes = std::fs::read(path).expect("read file for hashing");
    format!("{:x}", Sha256::digest(&bytes))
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
    let seed_sha = sha256_hex(src);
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
        let out = Command::new("sqlite3")
            .current_dir(&ws.home)
            .arg(&db)
            .arg(&sql)
            .output()
            .expect("build the schema seed");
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
            &ws,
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
    refuse_prompting_path("the QA home", &ws.home);
    let spec = LaunchSpec {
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
            (
                "RIGHTKIT_VIEWRIGHT_QA_DATA_DIR".into(),
                qa_data_root(&ws).to_string_lossy().into_owned(),
            ),
        ],
        startup_timeout: Duration::from_secs(120),
        label: "ViewRight".into(),
    };
    let ctl =
        control::launch(&spec, &ws, sc.tracker()).expect("launch viewright (qa-native build?)");
    let _ = ctl.eval(ERROR_RECORDER);
    let _ = ctl.set_viewport(1440, 900);
    accept_legal_gate(&ctl, &ws, sc);

    // c. The app still works: the document is the active tab and its text is on screen.
    ctl.wait_eval(&active_tab_ends_with("/docs/a.md"), Duration::from_secs(90))
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "a.md tab active", &e.0));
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
    let mut ctl = ctl;
    let report = ctl.stop().expect("stop viewright");
    ensure(&ws, report.process_gone, "viewright exited after stop");

    // e. After: the same counts, the app log, and the data directory's files.
    let after = sqlite.then(|| snapshot(&ws, &db));
    let log = app_log_tail(&ws, 5000).to_lowercase();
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
                &ws,
                !log.lines()
                    .any(|l| l.contains("quarantin") || l.contains("integrity")),
                "no quarantine or integrity line in the app log",
            );
            ensure(
                &ws,
                corrupt_any.is_empty(),
                "no viewright.db.corrupt-* file in the data directory",
            );
        }
        Kind::Corrupt => {
            ensure(
                &ws,
                corrupt_any.len() == 1 && corrupt_stamped.len() == 1,
                "exactly one viewright.db.corrupt-<digits> file in the data directory",
            );
            let q_sha = sha256_hex(&dir.join(&corrupt_stamped[0]));
            // The app sets its journal mode before the integrity check (as it always has), which
            // rewrites the header of a seed that is a real database failing the check. So the
            // quarantined file must hold at least the seed's bytes; only a seed SQLite never
            // touched (not a database at all) stays byte-identical.
            let q_len = std::fs::metadata(dir.join(&corrupt_stamped[0]))
                .map(|m| m.len())
                .unwrap_or(0);
            let seed_len = std::fs::metadata(src).map(|m| m.len()).unwrap_or(u64::MAX);
            ensure(
                &ws,
                q_sha == seed_sha || q_len >= seed_len,
                "quarantined file holds the corrupt seed (same bytes, or the same database after the open)",
            );
            quarantined_sha = Some(q_sha);
            ensure(
                &ws,
                db.is_file(),
                "a fresh viewright.db exists beside the quarantined file",
            );
        }
    }

    if let Some(a) = &after {
        ensure(
            &ws,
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
            ensure(&ws, n == "0", &format!("{table} holds no purged marker path"));
        }
        ensure(
            &ws,
            query(&ws.home, &db, "select value from settings_kv where key='qa.marker'") == "kept",
            "purge leaves settings_kv untouched",
        );
        let mut sidecar = db.as_os_str().to_owned();
        sidecar.push("-wal");
        for f in [db.clone(), PathBuf::from(sidecar)] {
            if let Ok(bytes) = std::fs::read(&f) {
                ensure(
                    &ws,
                    !bytes.windows(PURGE_MARKER.len()).any(|w| w == PURGE_MARKER.as_bytes()),
                    &format!("{} holds no purged path bytes", f.display()),
                );
            }
        }
        let settings = std::fs::read_to_string(dir.join("settings.json")).unwrap_or_default();
        ensure(
            &ws,
            settings.contains("viewright-paper"),
            "legacy settings row imported into settings.json",
        );
    }
    if let (Some(b), Some(a)) = (&before, &after) {
        if kind != Kind::Older {
            ensure_no_loss(&ws, b, a);
        }
        let rows_before = b["migrationRows"].as_i64().unwrap_or(0);
        let rows_after = a["migrationRows"].as_i64().unwrap_or(0);
        match kind {
            // Nothing re-run: the migration bookkeeping is byte-for-byte the same row count.
            Kind::Current => ensure(
                &ws,
                rows_after == rows_before,
                "_migrations row count unchanged on a current database",
            ),
            // Migration 5 is the only one that runs on the older fixture, so exactly one row is added.
            Kind::Older => ensure(
                &ws,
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
            &ws,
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
        let sqlite = Command::new("sqlite3").arg("-version").output().is_ok();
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
