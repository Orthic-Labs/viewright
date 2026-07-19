use super::*;
use rusqlite::Connection;
use std::time::{SystemTime, UNIX_EPOCH};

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
