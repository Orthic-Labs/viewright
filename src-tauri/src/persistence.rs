use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rightkit_db::rusqlite::{self, Connection};
use rightkit_db::{
    add_column_if_missing, migrate, quarantine_database_with, DbError, DbOptions, IntegrityCheck,
    MigrateOptions, Migration, QuarantineStamp, SidecarPolicy, VersionStorage,
};
use serde::Serialize;

use crate::app_paths::app_data_namespace;

#[derive(Debug, Serialize, Clone)]
pub struct FileEntry {
    pub path: String,
    pub display_name: String,
    pub format: String,
    /// Unix epoch seconds of the last open (recent_files.opened_at). 0 for rows written by a
    /// schema that predates the column — the renderer treats missing values as "no time shown".
    pub opened_at: i64,
}

/// One row of `pinned_files` for `list_pins`. `kind` is "file" (openable documents) or
/// "dir" (explorer sidebar pinned folders); `format` is the document format for files
/// and the literal "dir" for directories, which have no document format.
#[derive(Debug, Serialize, Clone)]
pub struct PinEntry {
    pub path: String,
    pub display_name: String,
    pub format: String,
    pub kind: String,
}

#[derive(Debug, Serialize, Clone, Default)]
pub struct ViewState {
    pub last_view: Option<String>,
    /// Per-format view metadata as a JSON string (text scroll, PDF page/zoom/fit). Opaque to the
    /// backend — the renderer owns the shape.
    pub view_meta: Option<String>,
}

pub struct Db(pub Mutex<Connection>);

static PERSISTENCE_DEGRADED: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// True once the session fell back to the in-memory database, so recents, pins, view state and the
/// session no longer persist. The UI layer reads this to show a warning (command wiring lives in lib.rs).
pub fn persistence_degraded() -> bool {
    PERSISTENCE_DEGRADED.load(std::sync::atomic::Ordering::Relaxed)
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn db_path() -> PathBuf {
    let data_dir = crate::app_paths::data_dir();
    let mut dir = data_dir.unwrap_or_else(|| PathBuf::from("."));
    dir.push(app_data_namespace());
    // Non-fatal by design: `Connection::open` reports the resulting failure and `Db::open`'s caller
    // falls back to an in-memory database. Logged so that a permissions problem on the data directory
    // is diagnosable from the "unable to open database file" that follows it.
    if let Err(err) = std::fs::create_dir_all(&dir) {
        eprintln!(
            "ViewRight: could not create the data directory {}: {err}",
            dir.display()
        );
    }
    dir.push("viewright.db");
    dir
}

impl Db {
    /// Pragmas, WAL fallback, the `quick_check` and quarantine all come from `rightkit-db`; this keeps
    /// the ViewRight-specific part: the migration list and the legacy `_migrations` bookkeeping.
    fn options(path: &Path) -> DbOptions {
        let mut options = DbOptions::new(path);
        // `quick_check` rather than `integrity_check`: this runs on the startup path before the window
        // is shown, and `integrity_check` also cross-references every index (O(database size)).
        // `quick_check` still catches the structural page corruption that makes a file unsafe to serve.
        options.integrity = IntegrityCheck::Quick;
        options
    }

    /// `pub(crate)` so a hand-built fixture can be migrated the same way `open` migrates the real file.
    pub(crate) fn init(conn: Connection) -> rusqlite::Result<Self> {
        Self::verify_wal(&conn);
        Self::migrate(conn).map_err(Self::to_sqlite)
    }

    /// The migration list, in order. Versions are contiguous from 1 and match the `version` rows that
    /// existing installs already hold in `_migrations`.
    fn migrations() -> [Migration; 5] {
        [
            Migration::sql(1, "init", include_str!("../migrations/0001_init.sql")),
            // 0002: per-format view metadata (JSON). SQLite ADD COLUMN has no IF NOT EXISTS, and
            // installs from the pre-version-table era already have the column, so add it only if absent.
            Migration::code(2, "view_meta", |conn| {
                add_column_if_missing(conn, "recent_files", "view_meta", "TEXT")
                    .map_err(Self::to_sqlite)
            }),
            // 0003: session tabs for file-backed tab restore across launches.
            Migration::sql(
                3,
                "session_tabs",
                "CREATE TABLE IF NOT EXISTS session_tabs (sort_order INTEGER PRIMARY KEY, path TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0)",
            ),
            // 0004: generic key/value mirror for settings durability (WebView2 profile reset/corruption
            // must not silently wipe user settings the way localStorage-only storage does).
            Migration::sql(
                4,
                "settings_kv",
                "CREATE TABLE IF NOT EXISTS settings_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
            ),
            // 0005: pins accept directories as well as files (explorer sidebar Pinned section).
            // Pre-existing rows default to 'file'; dir pins write 'dir' explicitly.
            Migration::code(5, "pinned_kind", |conn| {
                add_column_if_missing(
                    conn,
                    "pinned_files",
                    "kind",
                    "TEXT NOT NULL DEFAULT 'file'",
                )
                .map_err(Self::to_sqlite)
            }),
        ]
    }

    /// Bring the schema up to date. The shared migrator reads and writes ViewRight's own
    /// `_migrations(version, applied_at)` table directly, so an existing install's recorded versions
    /// are honoured as they stand and nothing is re-run on upgrade. Each migration and its version row
    /// commit together or not at all.
    fn migrate(conn: Connection) -> Result<Self, DbError> {
        let options = MigrateOptions {
            version_storage: VersionStorage::version_table("_migrations"),
            // No pre-migration backup copy and no `.migrating` marker (no path is passed): the previous
            // code wrote neither beside the user's database.
            backup: false,
            optimize_after: false,
            // A database written by a newer build keeps opening, as before.
            forward_compatible: Some(|_| true),
            ..Default::default()
        };
        migrate(&conn, None, &Self::migrations(), &options)?;
        Ok(Db(Mutex::new(conn)))
    }

    /// `open()` and `init` report `rusqlite::Error`; keep the underlying SQLite failure where there is one.
    fn to_sqlite(err: DbError) -> rusqlite::Error {
        match err {
            DbError::Sqlite(err) | DbError::MigrationFailed { source: err, .. } => err,
            other => rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_ERROR),
                Some(other.to_string()),
            ),
        }
    }

    /// `PRAGMA journal_mode=WAL` reports the mode it actually adopted rather than failing. `rightkit-db`
    /// falls back to a rollback journal on a filesystem that can't do WAL (network shares, some FUSE
    /// mounts); read the value back so that degradation stays visible in logs. Deliberately non-fatal:
    /// the database is still correct without WAL, just less concurrent.
    fn verify_wal(conn: &Connection) {
        // In-memory databases legitimately report "memory"; only file-backed ones should be WAL.
        if conn.path().is_none_or(str::is_empty) {
            return;
        }
        match conn.query_row("PRAGMA journal_mode", [], |r| r.get::<_, String>(0)) {
            Ok(mode) if mode.eq_ignore_ascii_case("wal") => {}
            Ok(mode) => eprintln!(
                "ViewRight: database is running in {mode} journal mode, not WAL; concurrent reads during writes may block"
            ),
            Err(err) => eprintln!("ViewRight: could not read back journal_mode: {err}"),
        }
    }

    /// True for the error classes that mean "this file is not a usable SQLite database" (a failed
    /// open-time `quick_check`, SQLITE_CORRUPT, SQLITE_NOTADB) as opposed to transient conditions
    /// (busy, locked, permission) where the right answer is to back off, not to throw the file away.
    fn is_unrecoverable(err: &DbError) -> bool {
        match err {
            DbError::Integrity(_) => true,
            DbError::Sqlite(err) | DbError::MigrationFailed { source: err, .. } => matches!(
                err.sqlite_error_code(),
                Some(rusqlite::ErrorCode::DatabaseCorrupt)
                    | Some(rusqlite::ErrorCode::NotADatabase)
            ),
            _ => false,
        }
    }

    /// Open, check, and migrate the file at `options.path`.
    fn open_at(options: &DbOptions) -> Result<Self, DbError> {
        let conn = options.open_writer()?;
        Self::verify_wal(&conn);
        Self::migrate(conn)
    }

    /// Open the on-disk database, recovering from corruption rather than degrading permanently.
    ///
    /// Without the recovery step a single corrupt file is terminal: opening fails, `lib.rs` falls back
    /// to an in-memory database, and because the bad file is still on disk that happens again on every
    /// subsequent launch: the user silently loses recents, pins, session restore, and the settings
    /// mirror forever, with only a stderr line no GUI user will ever see. Quarantining the file costs
    /// the same history (it is unreadable either way) but restores a working *persistent* database
    /// from the next launch onward, and leaves the bad copy on disk for diagnosis as
    /// `viewright.db.corrupt-<unix-seconds>`. Its stale `-wal`, `-shm` and `-journal` sidecars are
    /// deleted so they cannot be replayed into the replacement.
    pub fn open() -> rusqlite::Result<Self> {
        let path = db_path();
        let options = Self::options(&path);
        let err = match Self::open_at(&options) {
            Ok(db) => return Ok(db),
            Err(err) if Self::is_unrecoverable(&err) => err,
            Err(err) => return Err(Self::to_sqlite(err)),
        };
        match quarantine_database_with(&path, QuarantineStamp::Seconds, SidecarPolicy::DeleteSidecars)
        {
            Ok(aside) => eprintln!(
                "ViewRight: database was unreadable ({err}); moved it to {} and started a fresh one",
                aside.display()
            ),
            Err(move_err) => {
                eprintln!("ViewRight: database was unreadable ({err}) and could not be moved aside ({move_err})");
                return Err(Self::to_sqlite(err));
            }
        }
        Self::open_at(&options).map_err(Self::to_sqlite)
    }

    /// In-memory fallback used when the on-disk DB can't be opened (e.g. a locked or unwritable
    /// data dir). The app stays usable for the session; recents/pins/view-state just don't persist.
    pub fn open_in_memory() -> rusqlite::Result<Self> {
        PERSISTENCE_DEGRADED.store(true, std::sync::atomic::Ordering::Relaxed);
        let conn = DbOptions::new(":memory:")
            .open_in_memory()
            .map_err(Self::to_sqlite)?;
        Self::init(conn)
    }

    /// Lock the connection, recovering the guard if a prior holder panicked (mutex poisoning). Release
    /// builds use `panic = "abort"` so poisoning can't occur there, but debug builds must not turn one
    /// panicked query into an app-wide cascade of `.unwrap()` crashes on every later DB call.
    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn list_recent(&self, limit: i64) -> rusqlite::Result<Vec<FileEntry>> {
        let conn = self.conn();
        let mut stmt = conn.prepare(
            "SELECT path, display_name, format, opened_at FROM recent_files ORDER BY opened_at DESC LIMIT ?1",
        )?;
        let rows = stmt
            .query_map([limit], |r| {
                Ok(FileEntry {
                    path: r.get(0)?,
                    display_name: r.get(1)?,
                    format: r.get(2)?,
                    opened_at: r.get(3)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn clear_recent(&self) -> rusqlite::Result<()> {
        self.conn().execute("DELETE FROM recent_files", [])?;
        Ok(())
    }

    pub fn is_pinned(&self, path: &str) -> rusqlite::Result<bool> {
        let conn = self.conn();
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pinned_files WHERE path = ?1",
            [path],
            |r| r.get(0),
        )?;
        Ok(count > 0)
    }

    pub fn toggle_pin(
        &self,
        path: &str,
        display_name: &str,
        format: &str,
    ) -> rusqlite::Result<bool> {
        self.toggle_pin_kind(path, display_name, format, "file")
    }

    /// Pin/unpin a directory. Directories have no document format, so `format` stores the
    /// literal "dir" — keeping the NOT NULL column honest and mirroring what `list_pins`
    /// reports for these rows (`kind` distinguishes them either way).
    pub fn toggle_pin_dir(&self, path: &str, display_name: &str) -> rusqlite::Result<bool> {
        self.toggle_pin_kind(path, display_name, "dir", "dir")
    }

    fn toggle_pin_kind(
        &self,
        path: &str,
        display_name: &str,
        format: &str,
        kind: &str,
    ) -> rusqlite::Result<bool> {
        // Hold ONE lock across the check + write so two concurrent toggles can't both INSERT (a
        // PRIMARY KEY violation) or both DELETE. Inlined (not self.is_pinned) because std::Mutex is
        // not reentrant — calling is_pinned() here would re-lock and deadlock.
        let conn = self.conn();
        let pinned: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pinned_files WHERE path = ?1",
            [path],
            |r| r.get(0),
        )?;
        if pinned > 0 {
            conn.execute("DELETE FROM pinned_files WHERE path = ?1", [path])?;
            Ok(false)
        } else {
            let next: i64 = conn.query_row(
                "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM pinned_files",
                [],
                |r| r.get(0),
            )?;
            conn.execute(
                "INSERT INTO pinned_files (path, display_name, format, sort_order, pinned_at, kind) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                rusqlite::params![path, display_name, format, next, now(), kind],
            )?;
            Ok(true)
        }
    }

    /// All pins in stored pin order (the `sort_order` sequence `toggle_pin*` assigns).
    /// The renderer groups rows into pinned folders then files — the DB does not
    /// re-sort, so pins stay in the order the user created them.
    pub fn list_pins(&self) -> rusqlite::Result<Vec<PinEntry>> {
        let conn = self.conn();
        let mut stmt = conn.prepare(
            "SELECT path, display_name, format, kind FROM pinned_files ORDER BY sort_order ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(PinEntry {
                    path: r.get(0)?,
                    display_name: r.get(1)?,
                    format: r.get(2)?,
                    kind: r.get(3)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn record_recent(
        &self,
        path: &str,
        display_name: &str,
        format: &str,
    ) -> rusqlite::Result<()> {
        let conn = self.conn();
        // Record-then-prune is one unit: a reader must never observe the table above its cap, and a
        // failed prune must not leave the new row committed on its own.
        let tx = conn.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO recent_files (path, display_name, format, opened_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(path) DO UPDATE SET opened_at = excluded.opened_at, display_name = excluded.display_name",
            rusqlite::params![path, display_name, format, now()],
        )?;
        // Prune to the 200 most-recent rows so the table never grows without bound.
        tx.execute(
            "DELETE FROM recent_files WHERE path NOT IN (
                SELECT path FROM recent_files ORDER BY opened_at DESC LIMIT 200)",
            [],
        )?;
        tx.commit()
    }

    pub fn save_view_state(
        &self,
        path: &str,
        last_view: &str,
        view_meta: Option<&str>,
        display_name: &str,
        format: &str,
    ) -> rusqlite::Result<()> {
        let conn = self.conn();
        conn.execute(
            "INSERT INTO recent_files (path, display_name, format, opened_at, last_view, view_meta)
             VALUES (?1, ?4, ?5, ?6, ?2, ?3)
             ON CONFLICT(path) DO UPDATE SET last_view = excluded.last_view, view_meta = excluded.view_meta",
            rusqlite::params![path, last_view, view_meta, display_name, format, now()],
        )?;
        Ok(())
    }

    /// Restored view state is advisory: a document must still open when it can't be read, so this
    /// falls back to the default rather than propagating. The caller (`read_document`) uses `?`, so
    /// returning an error here would turn a transient database lock into a failure to open a file the
    /// database has no say over. A missing row is the ordinary case for a first-time open and stays
    /// silent; anything else is a real fault and is logged instead of vanishing.
    pub fn view_state(&self, path: &str) -> rusqlite::Result<ViewState> {
        let conn = self.conn();
        let st = conn
            .query_row(
                "SELECT last_view, view_meta FROM recent_files WHERE path = ?1",
                [path],
                |r| {
                    Ok(ViewState {
                        last_view: r.get(0)?,
                        view_meta: r.get::<_, Option<String>>(1)?,
                    })
                },
            )
            .unwrap_or_else(|err| {
                if !matches!(err, rusqlite::Error::QueryReturnedNoRows) {
                    eprintln!("ViewRight: could not read view state for {path}: {err}");
                }
                ViewState::default()
            });
        Ok(st)
    }

    /// Replace the saved session atomically. The clear-then-insert pair must not run in autocommit:
    /// a failure partway through the loop would otherwise leave the previous session already deleted
    /// and the new one half-written, so the next launch would restore a truncated set of tabs (or
    /// none) with nothing reporting that anything was lost.
    pub fn save_session(&self, tabs: &[(&str, bool)]) -> rusqlite::Result<()> {
        let conn = self.conn();
        let tx = conn.unchecked_transaction()?;
        tx.execute("DELETE FROM session_tabs", [])?;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO session_tabs (sort_order, path, active) VALUES (?1, ?2, ?3)",
            )?;
            for (i, (path, active)) in tabs.iter().enumerate() {
                stmt.execute(rusqlite::params![i as i64, path, *active as i64])?;
            }
        }
        tx.commit()
    }

    pub fn load_session(&self) -> rusqlite::Result<Vec<(String, bool)>> {
        let conn = self.conn();
        let mut stmt =
            conn.prepare("SELECT path, active FROM session_tabs ORDER BY sort_order ASC")?;
        let rows = stmt
            .query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? != 0))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn clear_session(&self) -> rusqlite::Result<()> {
        let conn = self.conn();
        conn.execute("DELETE FROM session_tabs", [])?;
        Ok(())
    }

    /// Privacy purge: delete every stored document path (recents with their view state, the saved
    /// session tabs, and pins) in one transaction, then overwrite freed pages (`secure_delete`) and
    /// truncate the WAL so no path string survives in the database file or its sidecar. `settings_kv`
    /// is deliberately untouched: it holds preferences, not history.
    pub fn purge_user_paths(&self) -> rusqlite::Result<()> {
        let mut conn = self.conn();
        conn.execute_batch("PRAGMA secure_delete = ON;")?;
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM recent_files", [])?;
        tx.execute("DELETE FROM session_tabs", [])?;
        tx.execute("DELETE FROM pinned_files", [])?;
        tx.commit()?;
        if conn.path().is_some_and(|p| !p.is_empty()) {
            // Returns a (busy, log, checkpointed) row; read and ignore it.
            conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
        }
        Ok(())
    }

    /// Generic key/value mirror. Today's only caller is the settings durability lane (key =
    /// "vr.settings.v1"), but the kv shape leaves room for future durable-mirror callers without
    /// another migration.
    pub fn settings_get(&self, key: &str) -> rusqlite::Result<Option<String>> {
        let conn = self.conn();
        conn.query_row("SELECT value FROM settings_kv WHERE key = ?1", [key], |r| {
            r.get(0)
        })
        .map(Some)
        .or_else(|e| {
            if matches!(e, rusqlite::Error::QueryReturnedNoRows) {
                Ok(None)
            } else {
                Err(e)
            }
        })
    }

    /// `updated_at` is declared TEXT and holds a Unix epoch. That looks inconsistent with
    /// `_migrations.applied_at INTEGER`, but SQLite's TEXT affinity would store an integer bound here
    /// as text regardless, so the column type is the only thing that could change — and no code reads
    /// this value. Rewriting it would mean a schema migration on every existing install to alter a
    /// field nothing consumes, which is upgrade risk bought for nothing. Left deliberately.
    pub fn settings_set(&self, key: &str, value: &str) -> rusqlite::Result<()> {
        let conn = self.conn();
        conn.execute(
            "INSERT INTO settings_kv (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            rusqlite::params![key, value, now().to_string()],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod degraded_tests {
    use super::*;

    #[test]
    fn in_memory_fallback_marks_persistence_degraded() {
        Db::open_in_memory().expect("in-memory db");
        assert!(persistence_degraded());
    }
}

#[cfg(test)]
mod migration_and_purge_tests {
    use super::*;

    const SCHEMA_V4: &str = include_str!("../qa-e2e/fixtures/schema-v4.sql");
    const SCHEMA_V5: &str = include_str!("../qa-e2e/fixtures/schema-v5.sql");

    fn migrate_fixture(sql: &str) -> Db {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(sql).unwrap();
        // Rows a real old install would hold, written with the old schema.
        conn.execute(
            "INSERT INTO recent_files (path, display_name, format, opened_at) VALUES ('/old/a.md','a.md','md',1)",
            [],
        )
        .unwrap();
        conn.execute("INSERT INTO session_tabs (sort_order, path, active) VALUES (0,'/old/a.md',1)", [])
            .unwrap();
        conn.execute(
            "INSERT INTO pinned_files (path, display_name, format, sort_order, pinned_at) VALUES ('/old/p.md','p.md','md',1,1)",
            [],
        )
        .unwrap();
        Db::init(conn).expect("migrate old schema")
    }

    #[test]
    fn oldest_and_current_fixtures_migrate_forward_keeping_rows() {
        for sql in [SCHEMA_V4, SCHEMA_V5] {
            let db = migrate_fixture(sql);
            let versions: i64 = db
                .conn()
                .query_row("SELECT MAX(version) FROM _migrations", [], |r| r.get(0))
                .unwrap();
            assert_eq!(versions, 5);
            assert_eq!(db.list_recent(10).unwrap().len(), 1);
            assert_eq!(db.load_session().unwrap(), vec![("/old/a.md".to_string(), true)]);
            let pins = db.list_pins().unwrap();
            assert_eq!(pins.len(), 1);
            assert_eq!(pins[0].kind, "file");
        }
    }

    #[test]
    fn purge_leaves_no_path_strings_in_memory_db() {
        let db = migrate_fixture(SCHEMA_V4);
        db.settings_set("vr.settings.v1", "{\"theme\":\"dark\"}").unwrap();
        db.purge_user_paths().unwrap();
        assert!(db.list_recent(10).unwrap().is_empty());
        assert!(db.load_session().unwrap().is_empty());
        assert!(db.list_pins().unwrap().is_empty());
        assert!(db.settings_get("vr.settings.v1").unwrap().is_some());
    }

    #[test]
    fn purge_scrubs_database_file_and_wal_bytes() {
        let dir = std::env::temp_dir().join(format!("vr-purge-{}-{}", std::process::id(), now()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("viewright.db");
        let marker = "/Users/secret-person/PII-MARKER-7731/doc.md";
        {
            let db = Db::open_at(&Db::options(&path)).expect("open");
            db.record_recent(marker, "doc.md", "md").unwrap();
            db.save_session(&[(marker, true)]).unwrap();
            db.toggle_pin(marker, "doc.md", "md").unwrap();
            db.purge_user_paths().unwrap();
            let bytes = std::fs::read(&path).unwrap();
            assert!(!bytes.windows(10).any(|w| w == b"PII-MARKER"), "db file kept a path");
            let wal = path.with_extension("db-wal");
            if let Ok(b) = std::fs::read(&wal) {
                assert!(!b.windows(10).any(|w| w == b"PII-MARKER"), "wal kept a path");
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
