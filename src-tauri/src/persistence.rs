use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;
use serde::Serialize;

#[derive(Debug, Serialize, Clone)]
pub struct FileEntry {
    pub path: String,
    pub display_name: String,
    pub format: String,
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
    dir.push("ViewRight");
    let _ = std::fs::create_dir_all(&dir);
    dir.push("viewright.db");
    dir
}

impl Db {
    fn init(conn: Connection) -> rusqlite::Result<Self> {
        let _ = conn.pragma_update(None, "journal_mode", "WAL");
        let _ = conn.pragma_update(None, "synchronous", "NORMAL");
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
        Ok(Db(Mutex::new(conn)))
    }

    /// Fail fast on a corrupted on-disk database instead of silently serving broken reads. Callers
    /// (`open()`) surface the error through the existing in-memory fallback in lib.rs — this function
    /// only decides "is the file trustworthy", never handles the fallback itself.
    fn check_integrity(conn: &Connection) -> rusqlite::Result<()> {
        let result: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        if result.eq_ignore_ascii_case("ok") {
            Ok(())
        } else {
            eprintln!("ViewRight: database integrity_check failed: {result}");
            Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT),
                Some(format!("integrity_check failed: {result}")),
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
        if let Err(err) = conn.execute_batch(sql) {
            // Existing installs may already have 0002's `view_meta` column from the pre-version-table
            // era. Treat only that duplicate-column replay as already-applied; unexpected migration
            // failures must not be recorded as successful.
            let duplicate_column = matches!(&err, rusqlite::Error::SqliteFailure(_, Some(msg)) if msg.contains("duplicate column name"));
            if !duplicate_column {
                return Err(err);
            }
        }
        conn.execute(
            "INSERT OR IGNORE INTO _migrations (version, applied_at) VALUES (?1, ?2)",
            rusqlite::params![version, now()],
        )?;
        Ok(())
    }

    pub fn open() -> rusqlite::Result<Self> {
        Self::init(Connection::open(db_path())?)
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

    pub fn list_pinned(&self) -> rusqlite::Result<Vec<FileEntry>> {
        let conn = self.conn();
        let mut stmt = conn.prepare(
            "SELECT path, display_name, format FROM pinned_files ORDER BY sort_order ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(FileEntry {
                    path: r.get(0)?,
                    display_name: r.get(1)?,
                    format: r.get(2)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn list_recent(&self, limit: i64) -> rusqlite::Result<Vec<FileEntry>> {
        let conn = self.conn();
        let mut stmt = conn.prepare(
            "SELECT path, display_name, format FROM recent_files ORDER BY opened_at DESC LIMIT ?1",
        )?;
        let rows = stmt
            .query_map([limit], |r| {
                Ok(FileEntry {
                    path: r.get(0)?,
                    display_name: r.get(1)?,
                    format: r.get(2)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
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
                "INSERT INTO pinned_files (path, display_name, format, sort_order, pinned_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![path, display_name, format, next, now()],
            )?;
            Ok(true)
        }
    }

    pub fn record_recent(
        &self,
        path: &str,
        display_name: &str,
        format: &str,
    ) -> rusqlite::Result<()> {
        let conn = self.conn();
        conn.execute(
            "INSERT INTO recent_files (path, display_name, format, opened_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(path) DO UPDATE SET opened_at = excluded.opened_at, display_name = excluded.display_name",
            rusqlite::params![path, display_name, format, now()],
        )?;
        // Prune to the 200 most-recent rows so the table never grows without bound.
        conn.execute(
            "DELETE FROM recent_files WHERE path NOT IN (
                SELECT path FROM recent_files ORDER BY opened_at DESC LIMIT 200)",
            [],
        )?;
        Ok(())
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
            .unwrap_or_default();
        Ok(st)
    }

    pub fn save_session(&self, tabs: &[(&str, bool)]) -> rusqlite::Result<()> {
        let conn = self.conn();
        conn.execute("DELETE FROM session_tabs", [])?;
        let mut stmt = conn
            .prepare("INSERT INTO session_tabs (sort_order, path, active) VALUES (?1, ?2, ?3)")?;
        for (i, (path, active)) in tabs.iter().enumerate() {
            stmt.execute(rusqlite::params![i as i64, path, *active as i64])?;
        }
        Ok(())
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
