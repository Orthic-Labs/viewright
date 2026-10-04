//! Tests for the explorer backend. `scan_dir`/`finish_listing`/`collect_locations` run
//! without Tauri `State`, so the security-sensitive seams — hidden filtering, the
//! symlink-escape grant guard, truncation, "other" files never being granted — are
//! exercised directly against temp fixtures. The watcher map management
//! (`prepare_explorer_watch_slot`/`arm_explorer_watch`) is tested the same way; the
//! emit path itself needs a live `AppHandle` and stays covered by convention (see
//! `watcher.rs`'s own test note).

use super::{collect_locations, finish_listing, scan_dir, LIST_DIR_CAP};
use crate::error::ViewRightError;
use crate::path_broker::PathBroker;
use crate::persistence::Db;
use crate::watcher::{
    arm_explorer_watch, prepare_explorer_watch_slot, track_explorer_watch, ExplorerWatchMap,
    EXPLORER_WATCH_CAP,
};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

/// Unique temp dir per fixture, removed on drop (including panic paths). Same
/// convention as `persistence/tests.rs`'s TempDbPath, but for plain directories.
struct TestDir(PathBuf);
static NEXT: AtomicU64 = AtomicU64::new(0);

impl TestDir {
    fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!(
            "viewright-explorer-test-{name}-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }

    fn path(&self) -> &Path {
        &self.0
    }

    fn display(&self) -> String {
        self.0.to_string_lossy().into_owned()
    }
}

impl Drop for TestDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn list(dir: &TestDir, broker: &PathBroker) -> super::ExplorerListing {
    let (raws, truncated) = scan_dir(&dir.display(), LIST_DIR_CAP).unwrap();
    finish_listing(raws, truncated, broker)
}

fn names(listing: &super::ExplorerListing) -> Vec<&str> {
    listing.entries.iter().map(|e| e.name.as_str()).collect()
}

#[test]
fn hidden_and_junk_names_are_filtered() {
    let dir = TestDir::new("hidden");
    std::fs::write(dir.path().join("visible.md"), "x").unwrap();
    std::fs::write(dir.path().join(".hidden"), "x").unwrap();
    std::fs::write(dir.path().join(".DS_Store"), "x").unwrap();
    std::fs::write(dir.path().join("desktop.ini"), "x").unwrap();
    std::fs::write(dir.path().join("DESKTOP.INI"), "x").unwrap(); // junk match is any-case
    std::fs::create_dir_all(dir.path().join("$RECYCLE.BIN")).unwrap();
    std::fs::create_dir_all(dir.path().join(".hidden-dir")).unwrap();

    let listing = list(&dir, &PathBroker::default());
    assert_eq!(names(&listing), ["visible.md"]);
    assert_eq!(listing.entries[0].kind, "md");
    assert!(!listing.truncated);
}

#[test]
fn dirs_first_then_files_each_natural_sorted() {
    let dir = TestDir::new("sort");
    std::fs::create_dir_all(dir.path().join("z-dir")).unwrap();
    std::fs::create_dir_all(dir.path().join("b")).unwrap();
    std::fs::write(dir.path().join("a10.md"), "x").unwrap();
    std::fs::write(dir.path().join("a2.md"), "x").unwrap();
    std::fs::write(dir.path().join("a1.md"), "x").unwrap();

    let listing = list(&dir, &PathBroker::default());
    // Dirs first regardless of name, then files in natural (numeric-aware) order.
    assert_eq!(names(&listing), ["b", "z-dir", "a1.md", "a2.md", "a10.md"]);
    assert_eq!(listing.entries[0].kind, "dir");
    assert_eq!(listing.entries[2].kind, "md");
    // Dirs report no size; files report byte length.
    assert_eq!(listing.entries[0].size, None);
    assert_eq!(listing.entries[2].size, Some(1));
    // Every entry carries an mtime for a real on-disk file.
    assert!(listing.entries.iter().all(|e| e.modified.is_some()));
}

#[test]
fn supported_files_are_granted_other_files_are_not() {
    let dir = TestDir::new("other");
    std::fs::write(dir.path().join("installer.msi"), "x").unwrap(); // not a VR format
    std::fs::write(dir.path().join("notes.md"), "x").unwrap();

    let broker = PathBroker::default();
    let listing = list(&dir, &broker);
    assert_eq!(names(&listing), ["installer.msi", "notes.md"]);

    let msi = &listing.entries[0];
    assert_eq!(msi.kind, "other");
    // The path is still the real canonical one — the UI can reveal/copy it — but it
    // must NOT be broker-granted: `read_document` would refuse it.
    assert!(broker.require_existing_file(&msi.path).is_err());

    let notes = &listing.entries[1];
    assert_eq!(notes.kind, "md");
    assert!(broker.require_existing_file(&notes.path).is_ok());
}

#[cfg(unix)]
#[test]
fn symlinked_entries_escaping_dir_are_dropped_without_grants() {
    let outer = TestDir::new("escape-outer");
    let inner = TestDir::new("escape-inner");
    let secret = outer.path().join("secret.md");
    std::fs::write(&secret, "secret").unwrap();
    std::fs::write(outer.path().join("outside.txt"), "x").unwrap();
    // A file symlink and a dir symlink, both pointing OUTSIDE the listed dir.
    std::os::unix::fs::symlink(&secret, inner.path().join("alias.md")).unwrap();
    std::os::unix::fs::symlink(outer.path(), inner.path().join("outer-link")).unwrap();
    std::fs::write(inner.path().join("legit.md"), "ok").unwrap();

    let broker = PathBroker::default();
    let listing = list(&inner, &broker);
    assert_eq!(names(&listing), ["legit.md"]);
    // The escaped symlink targets never received grants — the guard drops them before
    // finish_listing can call grant_existing_file_path.
    assert!(broker
        .require_existing_file(secret.to_str().unwrap())
        .is_err());
    assert!(broker
        .require_existing_file(outer.path().join("outside.txt").to_str().unwrap())
        .is_err());
    // The real sibling was granted normally.
    assert!(broker
        .require_existing_file(&listing.entries[0].path)
        .is_ok());
}

#[cfg(unix)]
#[test]
fn in_bounds_symlink_lists_target_under_its_own_name() {
    let inner = TestDir::new("inbounds");
    std::fs::write(inner.path().join("legit.md"), "ok").unwrap();
    std::os::unix::fs::symlink(inner.path().join("legit.md"), inner.path().join("alias.md"))
        .unwrap();

    let broker = PathBroker::default();
    let listing = list(&inner, &broker);
    // The in-bounds symlink stays: its canonical target is inside the listed dir, so it
    // sorts/grants as the target file but keeps the link's own display name.
    assert_eq!(names(&listing), ["alias.md", "legit.md"]);
    let alias = &listing.entries[0];
    assert!(alias.path.ends_with("legit.md"));
    assert!(broker.require_existing_file(&alias.path).is_ok());
}

#[test]
fn listing_truncates_at_cap_and_reports_flag() {
    let dir = TestDir::new("truncate");
    for i in 0..10 {
        std::fs::write(dir.path().join(format!("f{i:02}.md")), "x").unwrap();
    }
    // Cap is a parameter precisely so this test doesn't build 5,000 files.
    let (raws, truncated) = scan_dir(&dir.display(), 4).unwrap();
    let listing = finish_listing(raws, truncated, &PathBroker::default());
    assert!(listing.truncated);
    assert_eq!(listing.entries.len(), 4);
    assert_eq!(names(&listing), ["f00.md", "f01.md", "f02.md", "f03.md"]);

    // Same dir under the real cap is not truncated.
    let listing = list(&dir, &PathBroker::default());
    assert!(!listing.truncated);
    assert_eq!(listing.entries.len(), 10);
}

#[test]
fn missing_dir_maps_to_file_not_found() {
    let missing =
        std::env::temp_dir().join(format!("viewright-explorer-missing-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&missing);
    let result = scan_dir(&missing.to_string_lossy(), LIST_DIR_CAP);
    assert!(matches!(result, Err(ViewRightError::FileNotFound(_))));
}

#[test]
fn file_path_maps_to_file_not_found_not_a_listing() {
    let dir = TestDir::new("notdir");
    let file = dir.path().join("file.md");
    std::fs::write(&file, "x").unwrap();
    let result = scan_dir(&file.to_string_lossy(), LIST_DIR_CAP);
    assert!(matches!(result, Err(ViewRightError::FileNotFound(_))));
}

/// On macOS/Linux an EACCES on read_dir (chmod 000) must surface as the typed
/// `PermissionDenied` envelope the UI shows with a System Settings hint — not a crash.
/// Feasible only on unix; when the test runs as root the mode bits don't deny anything
/// and `scan_dir` legitimately succeeds, which the assertion allows.
#[cfg(unix)]
#[test]
fn unreadable_dir_maps_to_permission_denied() {
    use std::os::unix::fs::PermissionsExt;
    let dir = TestDir::new("denied");
    std::fs::set_permissions(dir.path(), std::fs::Permissions::from_mode(0o000)).unwrap();
    let result = scan_dir(&dir.display(), LIST_DIR_CAP);
    std::fs::set_permissions(dir.path(), std::fs::Permissions::from_mode(0o755)).unwrap();
    match result {
        Err(ViewRightError::PermissionDenied(msg)) => {
            assert!(
                msg.contains("ViewRight needs access"),
                "hint names the fix: {msg}"
            );
            #[cfg(target_os = "macos")]
            assert!(
                msg.contains("System Settings"),
                "TCC hint points at the pane: {msg}"
            );
        }
        Ok(_) => {} // running as root: 0o000 doesn't deny — nothing to assert
        Err(other) => panic!("expected PermissionDenied (or Ok as root), got {other:?}"),
    }
}

#[test]
fn locations_have_unique_ids_and_existing_dirs() {
    let locations = collect_locations();
    assert!(!locations.is_empty());
    let mut ids = std::collections::HashSet::new();
    for loc in &locations {
        assert!(
            ids.insert(loc.id.clone()),
            "duplicate location id {}",
            loc.id
        );
        assert!(
            Path::new(&loc.dir).is_dir(),
            "location {} dir {} must exist on disk",
            loc.id,
            loc.dir
        );
    }
    assert!(locations.iter().any(|l| l.kind == "home"));
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    assert!(locations.iter().any(|l| l.id == "root" && l.dir == "/"));
}

#[test]
fn dir_pin_round_trip_and_kind_column_default() {
    let db = Db::open_in_memory().unwrap();
    let dir = TestDir::new("pin-dir");
    let canon = std::fs::canonicalize(dir.path()).unwrap();
    let dir_path = crate::path_broker::path_to_string(&canon);

    // Migration 5: a file pin stores kind 'file' via the column default's explicit write.
    assert!(db
        .toggle_pin("/tmp/file-pin.md", "file-pin.md", "md")
        .unwrap());
    // Dir pin round-trip.
    assert!(db.toggle_pin_dir(&dir_path, "pin-dir").unwrap());
    assert!(db.is_pinned(&dir_path).unwrap());

    let pins = db.list_pins().unwrap();
    assert_eq!(pins.len(), 2);
    // Stored sort order (pin order), not grouped by kind.
    assert_eq!(pins[0].kind, "file");
    assert_eq!(pins[0].path, "/tmp/file-pin.md");
    assert_eq!(pins[1].kind, "dir");
    assert_eq!(pins[1].path, dir_path);
    assert_eq!(pins[1].display_name, "pin-dir");
    assert_eq!(pins[1].format, "dir");

    // Toggle off returns the new (unpinned) state.
    assert!(!db.toggle_pin_dir(&dir_path, "pin-dir").unwrap());
    assert!(!db.is_pinned(&dir_path).unwrap());
}

#[test]
fn migration_5_applies_kind_column_to_a_v4_database() {
    // Reproduce a pre-0005 install: migrations 1-4 applied, kind column absent. Reopening
    // through Db::init must apply 5 and backfill existing pins as 'file'.
    let unique = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!("viewright-migrate-v5-{unique}.db"));
    {
        let conn = rusqlite::Connection::open(&path).unwrap();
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
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS settings_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
        )
        .unwrap();
        for v in 1..=4i64 {
            conn.execute(
                "INSERT OR IGNORE INTO _migrations (version, applied_at) VALUES (?1, ?2)",
                rusqlite::params![v, 0i64],
            )
            .unwrap();
        }
        conn.execute(
            "INSERT INTO pinned_files (path, display_name, format, sort_order, pinned_at) VALUES ('/old.md', 'old.md', 'md', 1, 0)",
            [],
        )
        .unwrap();
    }

    let db = Db::init(rusqlite::Connection::open(&path).unwrap()).unwrap();
    let pins = db.list_pins().unwrap();
    assert_eq!(pins.len(), 1);
    assert_eq!(pins[0].kind, "file", "pre-0005 pins backfill to 'file'");
    assert_eq!(pins[0].path, "/old.md");
    // And new dir pins work against the migrated schema.
    assert!(db.toggle_pin_dir("/tmp", "tmp").unwrap());
    assert_eq!(db.list_pins().unwrap()[1].kind, "dir");

    drop(db);
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(path.with_extension("db-wal"));
    let _ = std::fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn explorer_watch_map_is_idempotent_and_evicts_oldest_at_cap() {
    let mut map = ExplorerWatchMap::default();
    let mut fixtures = Vec::new();
    for i in 0..EXPLORER_WATCH_CAP + 1 {
        let dir = TestDir::new(&format!("wcap{i}"));
        let key = dir.display();
        assert!(prepare_explorer_watch_slot(&mut map, &key));
        let watch = arm_explorer_watch(dir.path(), || {}).unwrap();
        track_explorer_watch(&mut map, key.clone(), watch);
        // Idempotence: a repeat slot request for the now-watched key declines.
        assert!(!prepare_explorer_watch_slot(&mut map, &key));
        fixtures.push((dir, key));
    }
    assert_eq!(map.map.len(), EXPLORER_WATCH_CAP);
    assert_eq!(map.order.len(), EXPLORER_WATCH_CAP);
    // The first-registered watch was evicted to admit the over-cap one.
    assert!(!map.map.contains_key(&fixtures[0].1));
    assert!(map.map.contains_key(&fixtures.last().unwrap().1));
}

#[test]
fn explorer_watch_map_prunes_deleted_dirs_on_next_watch() {
    let mut map = ExplorerWatchMap::default();
    let live = TestDir::new("w-live");
    let dead = TestDir::new("w-dead");
    for dir in [&live, &dead] {
        let key = dir.display();
        assert!(prepare_explorer_watch_slot(&mut map, &key));
        let watch = arm_explorer_watch(dir.path(), || {}).unwrap();
        track_explorer_watch(&mut map, key.clone(), watch);
    }
    let dead_key = dead.display();
    drop(dead); // removes the dir out from under its watch

    let fresh = TestDir::new("w-fresh");
    assert!(prepare_explorer_watch_slot(&mut map, &fresh.display()));
    assert!(
        !map.map.contains_key(&dead_key),
        "dead watch must be reaped"
    );
    assert!(map.map.contains_key(&live.display()));
}
