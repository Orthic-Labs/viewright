use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;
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

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn db_path() -> PathBuf {
    let mut dir = dirs::data_dir().unwrap_or_else(|| PathBuf::from("."));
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
    /// `pub(crate)` so `commands::explorer_tests` can migrate a hand-built fixture the
    /// same way `persistence::tests` does.
    pub(crate) fn init(conn: Connection) -> rusqlite::Result<Self> {
        if let Err(err) = conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             PRAGMA busy_timeout=5000;
             PRAGMA journal_size_limit=67108864;
             PRAGMA temp_store=MEMORY;",
        ) {
            eprintln!("ViewRight: database pragma configuration failed: {err}");
            return Err(err);
        }
        Self::verify_wal(&conn);
        Self::check_integrity(&conn)?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);",
        )?;
        // Run each migration only if its version hasn't been applied yet.
        Self::run_migration(&conn, 1, include_str!("../migrations/0001_init.sql"))?;
        // 0002: per-format view metadata (JSON). SQLite ADD COLUMN has no IF NOT EXISTS, so ignore
        // the duplicate-column error on every launch after the first.
        Self::run_migration(
            &conn,
            2,
            "ALTER TABLE recent_files ADD COLUMN view_meta TEXT",
        )?;
        // 0003: session tabs for file-backed tab restore across launches.
        Self::run_migration(
            &conn,
            3,
            "CREATE TABLE IF NOT EXISTS session_tabs (sort_order INTEGER PRIMARY KEY, path TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0)",
        )?;
        // 0004: generic key/value mirror for settings durability (WebView2 profile reset/corruption
        // must not silently wipe user settings the way localStorage-only storage does).
        Self::run_migration(
            &conn,
            4,
            "CREATE TABLE IF NOT EXISTS settings_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
        )?;
        // 0005: pins accept directories as well as files (explorer sidebar Pinned
        // section). Pre-existing rows default to 'file'; dir pins write 'dir' explicitly.
        Self::run_migration(
            &conn,
            5,
            "ALTER TABLE pinned_files ADD COLUMN kind TEXT NOT NULL DEFAULT 'file'",
        )?;
        Ok(Db(Mutex::new(conn)))
    }

    /// `PRAGMA journal_mode=WAL` reports the mode it actually adopted as a result row rather than
    /// failing, so a filesystem that can't do WAL (network shares, some FUSE mounts) leaves the batch
    /// above returning `Ok` while the database silently runs in rollback-journal mode. Read the value
    /// back so that degradation is visible in logs. Deliberately non-fatal: the database is still
    /// correct without WAL, just less concurrent, and refusing to open would push the app onto the
    /// in-memory fallback and lose persistence entirely — a worse outcome than reduced concurrency.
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

    /// Fail fast on a corrupted on-disk database instead of silently serving broken reads. Callers
    /// (`open()`) quarantine the file and rebuild from scratch — this function only decides "is the
    /// file trustworthy", never handles the recovery itself.
    ///
    /// Uses `quick_check` rather than `integrity_check`: this runs on the startup path before the
    /// window is shown, and `integrity_check` additionally cross-references every index against its
    /// table, which is O(database size) and grows with the user's recents history. `quick_check` still
    /// detects the structural page corruption that makes a database unsafe to serve.
    fn check_integrity(conn: &Connection) -> rusqlite::Result<()> {
        let result: String = conn.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
        if result.eq_ignore_ascii_case("ok") {
            Ok(())
        } else {
            eprintln!("ViewRight: database quick_check failed: {result}");
            Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT),
                Some(format!("quick_check failed: {result}")),
            ))
        }
    }

    fn run_migration(conn: &Connection, version: i64, sql: &str) -> rusqlite::Result<()> {
        let already: bool = conn
            .query_row(
                "SELECT COUNT(*) > 0 FROM _migrations WHERE version = ?1",
                [version],
                |r| r.get(0),
            )
            .unwrap_or(false);
        if already {
            return Ok(());
        }
        // The schema change and its version row are one unit. SQLite makes DDL transactional, so a
        // crash between the two can no longer leave a migration applied but unrecorded (it would be
        // replayed on the next launch) or recorded but unapplied (it would never be retried). An
        // early return drops `tx`, which rolls back — so a multi-statement migration that fails
        // halfway leaves no partial schema behind either.
        let tx = conn.unchecked_transaction()?;
        if let Err(err) = tx.execute_batch(sql) {
            // Existing installs may already have 0002's `view_meta` column from the pre-version-table
            // era. Treat only that duplicate-column replay as already-applied; unexpected migration
            // failures must not be recorded as successful.
            let duplicate_column = matches!(&err, rusqlite::Error::SqliteFailure(_, Some(msg)) if msg.contains("duplicate column name"));
            if !duplicate_column {
                return Err(err);
            }
        }
        tx.execute(
            "INSERT OR IGNORE INTO _migrations (version, applied_at) VALUES (?1, ?2)",
            rusqlite::params![version, now()],
        )?;
        tx.commit()
    }

    /// True for the error classes that mean "this file is not a usable SQLite database" — as opposed
    /// to transient conditions (busy, locked, permission) where the right answer is to back off, not
    /// to throw the file away.
    fn is_unrecoverable(err: &rusqlite::Error) -> bool {
        matches!(
            err.sqlite_error_code(),
            Some(rusqlite::ErrorCode::DatabaseCorrupt) | Some(rusqlite::ErrorCode::NotADatabase)
        )
    }

    /// Move a corrupt database (and its WAL/SHM sidecars, which would otherwise be replayed into the
    /// replacement) aside so the next `init` can build a clean one. Best-effort: if the rename fails
    /// we simply report it and let the caller fall through to its in-memory fallback.
    fn quarantine(path: &Path) -> std::io::Result<PathBuf> {
        let mut aside = path.as_os_str().to_owned();
        aside.push(format!(".corrupt-{}", now()));
        let aside = PathBuf::from(aside);
        std::fs::rename(path, &aside)?;
        for suffix in ["-wal", "-shm"] {
            let mut sidecar = path.as_os_str().to_owned();
            sidecar.push(suffix);
            let _ = std::fs::remove_file(PathBuf::from(sidecar));
        }
        Ok(aside)
    }

    /// Open the on-disk database, recovering from corruption rather than degrading permanently.
    ///
    /// Without the recovery step a single corrupt file is terminal: `init` fails, `lib.rs` falls back
    /// to an in-memory database, and because the bad file is still on disk that happens again on every
    /// subsequent launch — the user silently loses recents, pins, session restore, and the settings
    /// mirror forever, with only a stderr line no GUI user will ever see. Quarantining the file costs
    /// the same history (it is unreadable either way) but restores a working *persistent* database
    /// from the next launch onward, and leaves the bad copy on disk for diagnosis.
    pub fn open() -> rusqlite::Result<Self> {
        let path = db_path();
        let err = match Self::init(Connection::open(&path)?) {
            Ok(db) => return Ok(db),
            Err(err) if Self::is_unrecoverable(&err) => err,
            Err(err) => return Err(err),
        };
        match Self::quarantine(&path) {
            Ok(aside) => eprintln!(
                "ViewRight: database was unreadable ({err}); moved it to {} and started a fresh one",
                aside.display()
            ),
            Err(move_err) => {
                eprintln!("ViewRight: database was unreadable ({err}) and could not be moved aside ({move_err})");
                return Err(err);
            }
        }
        Self::init(Connection::open(&path)?)
    }

    /// In-memory fallback used when the on-disk DB can't be opened (e.g. a locked or unwritable
    /// data dir). The app stays usable for the session; recents/pins/view-state just don't persist.
    pub fn open_in_memory() -> rusqlite::Result<Self> {
        Self::init(Connection::open_in_memory()?)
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
mod tests;
