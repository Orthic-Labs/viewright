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
