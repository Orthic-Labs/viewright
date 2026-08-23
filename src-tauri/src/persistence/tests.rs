use super::*;
use rusqlite::Connection;
use std::time::{SystemTime, UNIX_EPOCH};

/// A unique temp path per test so concurrently-running tests never share a database file.
fn temp_db_path(prefix: &str) -> std::path::PathBuf {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!("{prefix}-{unique}.db"))
}

#[test]
fn debug_build_uses_isolated_app_data_directory() {
    assert_eq!(data_dir_name(), "ViewRightDev");
}

#[test]
fn file_database_uses_wal_journal_mode() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-wal-test-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    let mode: String =
        db.0.lock()
            .unwrap()
            .query_row("PRAGMA journal_mode", [], |r| r.get(0))
            .unwrap();
    assert_eq!(mode.to_lowercase(), "wal");

    let conn = db.0.lock().unwrap();
    let synchronous: i64 = conn
        .query_row("PRAGMA synchronous", [], |r| r.get(0))
        .unwrap();
    let busy_timeout: i64 = conn
        .query_row("PRAGMA busy_timeout", [], |r| r.get(0))
        .unwrap();
    let journal_limit: i64 = conn
        .query_row("PRAGMA journal_size_limit", [], |r| r.get(0))
        .unwrap();
    let temp_store: i64 = conn
        .query_row("PRAGMA temp_store", [], |r| r.get(0))
        .unwrap();
    assert_eq!(synchronous, 1);
    assert_eq!(busy_timeout, 5_000);
    assert_eq!(journal_limit, 67_108_864);
    assert_eq!(temp_store, 2);
    drop(conn);

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn session_save_load_round_trip() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-session-test-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    // Save a session with 3 tabs, middle one active.
    db.save_session(&[("/a.txt", false), ("/b.txt", true), ("/c.txt", false)])
        .unwrap();

    let loaded = db.load_session().unwrap();
    assert_eq!(loaded.len(), 3);
    assert_eq!(loaded[0], ("/a.txt".to_string(), false));
    assert_eq!(loaded[1], ("/b.txt".to_string(), true));
    assert_eq!(loaded[2], ("/c.txt".to_string(), false));

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn session_save_replaces_previous() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-session-replace-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    db.save_session(&[("/old.txt", true)]).unwrap();
    db.save_session(&[("/new1.txt", false), ("/new2.txt", true)])
        .unwrap();

    let loaded = db.load_session().unwrap();
    assert_eq!(loaded.len(), 2);
    assert_eq!(loaded[0].0, "/new1.txt");
    assert_eq!(loaded[1].0, "/new2.txt");

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn session_clear_empties_table() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-session-clear-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    db.save_session(&[("/a.txt", true)]).unwrap();
    assert_eq!(db.load_session().unwrap().len(), 1);

    db.clear_session().unwrap();
    assert_eq!(db.load_session().unwrap().len(), 0);

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn session_load_empty_db_returns_empty() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-session-empty-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    assert_eq!(db.load_session().unwrap().len(), 0);

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn recent_files_prune_to_200() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-prune-test-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    // Insert 210 recent files.
    for i in 0..210 {
        db.record_recent(&format!("/file{i}.txt"), &format!("file{i}.txt"), "txt")
            .unwrap();
    }

    let all = db.list_recent(300).unwrap();
    assert_eq!(all.len(), 200, "should be pruned to 200 rows");

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn clear_recent_preserves_pins_and_session() {
    let db = Db::init(Connection::open_in_memory().unwrap()).unwrap();
    db.record_recent("/one.txt", "one.txt", "txt").unwrap();
    db.record_recent("/two.pdf", "two.pdf", "pdf").unwrap();
    db.toggle_pin("/one.txt", "one.txt", "txt").unwrap();
    db.save_session(&[("/two.pdf", true)]).unwrap();

    db.clear_recent().unwrap();

    assert!(db.list_recent(20).unwrap().is_empty());
    assert!(db.is_pinned("/one.txt").unwrap());
    assert_eq!(db.load_session().unwrap(), vec![("/two.pdf".into(), true)]);
}

#[test]
fn settings_kv_round_trips() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-settings-kv-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    assert_eq!(db.settings_get("vr.settings.v1").unwrap(), None);

    db.settings_set("vr.settings.v1", "{\"themeId\":\"ink-copper\"}")
        .unwrap();
    assert_eq!(
        db.settings_get("vr.settings.v1").unwrap().as_deref(),
        Some("{\"themeId\":\"ink-copper\"}")
    );

    // Overwrite — upsert, not a duplicate row.
    db.settings_set("vr.settings.v1", "{\"themeId\":\"auto\"}")
        .unwrap();
    assert_eq!(
        db.settings_get("vr.settings.v1").unwrap().as_deref(),
        Some("{\"themeId\":\"auto\"}")
    );

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn migration_4_applies_cleanly_on_a_v3_database() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-migrate-v3-{unique}.db"));

    // Build a DB fixture that has migrations 1-3 applied but NOT 4, mirroring an existing install
    // upgrading into this lane.
    {
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);",
        )
        .unwrap();
        conn.execute_batch(include_str!("../../migrations/0001_init.sql"))
            .unwrap();
        conn.execute_batch("ALTER TABLE recent_files ADD COLUMN view_meta TEXT")
            .unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS session_tabs (sort_order INTEGER PRIMARY KEY, path TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0)",
        )
        .unwrap();
        for v in 1..=3i64 {
            conn.execute(
                "INSERT OR IGNORE INTO _migrations (version, applied_at) VALUES (?1, ?2)",
                rusqlite::params![v, 0i64],
            )
            .unwrap();
        }
    }

    // Reopening through Db::init must apply migration 4 without touching 1-3, and settings_kv must
    // be usable immediately.
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();
    db.settings_set("vr.settings.v1", "{}").unwrap();
    assert_eq!(
        db.settings_get("vr.settings.v1").unwrap().as_deref(),
        Some("{}")
    );

    let migrated_versions: Vec<i64> = {
        let conn = db.0.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT version FROM _migrations ORDER BY version ASC")
            .unwrap();
        stmt.query_map([], |r| r.get(0))
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap()
    };
    assert_eq!(migrated_versions, vec![1, 2, 3, 4]);

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn save_view_state_upserts_for_new_paths() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-upsert-test-{unique}.db"));
    let db = Db::init(Connection::open(&path).unwrap()).unwrap();

    // Save view state for a path NOT in recent_files - should INSERT, not silently no-op.
    db.save_view_state(
        "/cli-opened.txt",
        "preview",
        Some("{\"page\":5}"),
        "cli-opened.txt",
        "txt",
    )
    .unwrap();

    let st = db.view_state("/cli-opened.txt").unwrap();
    assert_eq!(st.last_view.as_deref(), Some("preview"));
    assert_eq!(st.view_meta.as_deref(), Some("{\"page\":5}"));

    // Update it.
    db.save_view_state("/cli-opened.txt", "source", None, "cli-opened.txt", "txt")
        .unwrap();
    let st2 = db.view_state("/cli-opened.txt").unwrap();
    assert_eq!(st2.last_view.as_deref(), Some("source"));

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

/// A file whose bytes are not a database must be detected by `quick_check`/open rather than served.
#[test]
fn corrupt_database_file_is_rejected_by_init() {
    let path = temp_db_path("viewright-corrupt-init");
    std::fs::write(&path, b"this is definitely not a sqlite database").unwrap();

    let err = Connection::open(&path)
        .map_err(|e| e.to_string())
        .and_then(|conn| Db::init(conn).map_err(|e| e.to_string()))
        .err()
        .expect("a non-database file must not open as a usable Db");
    assert!(
        err.to_lowercase().contains("not a database")
            || err.to_lowercase().contains("quick_check")
            || err.to_lowercase().contains("malformed"),
        "unexpected error for a corrupt file: {err}"
    );

    let _ = std::fs::remove_file(&path);
}

/// The classifier must distinguish "this file is garbage" from transient locking, so that recovery
/// never throws away a database that was merely busy.
#[test]
fn only_corruption_errors_are_treated_as_unrecoverable() {
    let corrupt = rusqlite::Error::SqliteFailure(
        rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT),
        Some("quick_check failed".into()),
    );
    let not_a_db = rusqlite::Error::SqliteFailure(
        rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_NOTADB),
        None,
    );
    let busy =
        rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_BUSY), None);
    let readonly = rusqlite::Error::SqliteFailure(
        rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_READONLY),
        None,
    );

    assert!(Db::is_unrecoverable(&corrupt));
    assert!(Db::is_unrecoverable(&not_a_db));
    assert!(
        !Db::is_unrecoverable(&busy),
        "a busy database must never be quarantined"
    );
    assert!(
        !Db::is_unrecoverable(&readonly),
        "a read-only database must never be quarantined"
    );
}

/// Quarantine renames the bad file aside and clears the WAL/SHM sidecars, so the replacement database
/// cannot inherit a corrupt write-ahead log.
#[test]
fn quarantine_moves_the_file_aside_and_clears_sidecars() {
    let path = temp_db_path("viewright-quarantine");
    std::fs::write(&path, b"garbage").unwrap();
    let mut wal = path.as_os_str().to_owned();
    wal.push("-wal");
    let wal = std::path::PathBuf::from(wal);
    std::fs::write(&wal, b"stale wal").unwrap();

    let aside = Db::quarantine(&path).expect("quarantine should succeed");

    assert!(
        !path.exists(),
        "the corrupt file must be moved off the path"
    );
    assert!(
        aside.exists(),
        "the corrupt file must be kept for diagnosis"
    );
    assert!(!wal.exists(), "the stale WAL sidecar must be removed");

    // The replacement opens cleanly on the now-free path.
    let db = Db::init(Connection::open(&path).unwrap()).expect("a fresh database should open");
    assert_eq!(db.load_session().unwrap().len(), 0);

    drop(db);
    let _ = std::fs::remove_file(&aside);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(&wal);
}

/// A failing insert must roll the whole replacement back, leaving the previously saved session
/// intact rather than deleted-and-half-rewritten.
#[test]
fn failed_save_session_leaves_the_previous_session_intact() {
    let db = Db::open_in_memory().unwrap();
    db.save_session(&[("/keep-a.txt", false), ("/keep-b.txt", true)])
        .unwrap();

    // Force a mid-transaction failure: a CHECK constraint rejects the second row, after the DELETE
    // and the first INSERT have already run inside the transaction.
    db.conn().execute("DROP TABLE session_tabs", []).unwrap();
    db.conn()
        .execute(
            "CREATE TABLE session_tabs (sort_order INTEGER PRIMARY KEY, path TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, CHECK (path <> '/boom.txt'))",
            [],
        )
        .unwrap();
    db.save_session(&[("/keep-a.txt", false), ("/keep-b.txt", true)])
        .unwrap();

    let err = db.save_session(&[("/fresh.txt", false), ("/boom.txt", true)]);
    assert!(err.is_err(), "the CHECK constraint should reject the batch");

    let survived = db.load_session().unwrap();
    assert_eq!(
        survived,
        vec![
            ("/keep-a.txt".to_string(), false),
            ("/keep-b.txt".to_string(), true)
        ],
        "a failed save must not clear the previous session"
    );
}

/// A migration that fails partway must leave neither partial schema nor a version row claiming it
/// succeeded, so the next launch retries it from a clean state.
#[test]
fn failed_migration_rolls_back_and_is_not_recorded() {
    let db = Db::open_in_memory().unwrap();
    let conn = db.conn();

    // Statement one succeeds, statement two is invalid: without a transaction the first would persist
    // and the migration would be retried forever against a half-built schema.
    let err = Db::run_migration(
        &conn,
        99,
        "CREATE TABLE half_applied (id INTEGER PRIMARY KEY); CREATE TABLE bad (",
    );
    assert!(err.is_err(), "an invalid migration must return an error");

    let table_exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='half_applied'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(table_exists, 0, "partial schema must be rolled back");

    let recorded: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM _migrations WHERE version = 99",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(recorded, 0, "a failed migration must not be recorded");
}

/// The insert and the 200-row prune are one unit; a failing prune must not leave the new row behind
/// on its own.
#[test]
fn failed_recent_prune_rolls_back_the_insert() {
    let db = Db::open_in_memory().unwrap();
    db.record_recent("/before.txt", "before.txt", "txt")
        .unwrap();

    // Break the prune specifically: a trigger that rejects deletes leaves the INSERT valid and the
    // DELETE failing, which is exactly the split the transaction has to cover.
    db.conn()
        .execute(
            "CREATE TRIGGER block_prune BEFORE DELETE ON recent_files
             BEGIN SELECT RAISE(ABORT, 'prune blocked'); END",
            [],
        )
        .unwrap();

    // Fill past the cap so the prune actually fires.
    let mut failed = false;
    for i in 0..205 {
        if db
            .record_recent(&format!("/f{i}.txt"), &format!("f{i}.txt"), "txt")
            .is_err()
        {
            failed = true;
            break;
        }
    }
    assert!(failed, "the blocked prune should surface as an error");

    // The row from the failed call must not have survived on its own.
    let paths: Vec<String> = db
        .list_recent(500)
        .unwrap()
        .into_iter()
        .map(|e| e.path)
        .collect();
    assert!(
        paths.contains(&"/before.txt".to_string()),
        "rows written before the failure stay"
    );
    // The failing call is the one that pushes the table to 201 rows and so makes the prune match a
    // row. Rolled back, the table sits at the 200 committed by earlier calls; left uncommitted, the
    // orphaned insert would make it 201. The exact bound is what distinguishes the two.
    assert_eq!(
        paths.len(),
        200,
        "the insert from the failed call must be rolled back, not left behind"
    );
}
