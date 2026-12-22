//! Brings the flat `ViewRight` data folder of the released builds into the app root, once, before
//! any store opens. The old folder is only read and stays where it is, so an older build still works.
//!
//! A launch must never be refused for a reason that a later launch cannot clear:
//! `AppRoot::migrate_at_launch` holds the rules for the copy, and a damaged database is left to the
//! store, which sets it aside and starts a fresh one.
use rightkit_app_settings::Document;
use rightkit_db::rusqlite::{self, Connection, ErrorCode, OpenFlags, TransactionBehavior};
use rightkit_document_workspace::settings::SETTINGS_KEY;
use rightkit_roots::{AppRoot, AppRootError, MigrationOutcome};
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

type Failure = Box<dyn std::error::Error>;

/// How long a launch waits for another launch that is doing the upgrade.
const OTHER_LAUNCH_WAIT: Duration = Duration::from_secs(60);
const DB: &str = "viewright.db";
const IMPORTED: &str = "_viewright_r2_imported";

pub(crate) fn prepare(root: &AppRoot) -> Result<(), Failure> {
    prepare_from(root, &released_data_folder()?.join("ViewRight"))
}

/// Resolved like the app root: from the account, never from `HOME`. If the two could disagree, a
/// launch with another `HOME` would find nothing, start an empty root & hide the old data for good.
#[cfg(target_os = "macos")]
fn released_data_folder() -> Result<PathBuf, Failure> {
    Ok(rightkit_fs::app_dirs::account_home()?.join("Library/Application Support"))
}

#[cfg(not(target_os = "macos"))]
fn released_data_folder() -> Result<PathBuf, Failure> {
    Ok(dirs::data_dir().ok_or("Cannot locate the previous ViewRight profile")?)
}

pub(crate) fn prepare_from(root: &AppRoot, source: &Path) -> Result<(), Failure> {
    let deadline = Instant::now() + OTHER_LAUNCH_WAIT;
    loop {
        match upgrade(root, source) {
            Err(error)
                if matches!(
                    error.downcast_ref::<AppRootError>(),
                    Some(AppRootError::WriterBusy(_))
                ) && Instant::now() < deadline =>
            {
                std::thread::sleep(Duration::from_millis(100));
            }
            outcome => return outcome,
        }
    }
}

fn upgrade(root: &AppRoot, source: &Path) -> Result<(), Failure> {
    let db = root.path(DB)?;
    if root.migrate_at_launch(source, DB, OTHER_LAUNCH_WAIT)? == MigrationOutcome::NothingToMigrate
        || !db.try_exists()?
        || is_imported(&db)?
    {
        return Ok(());
    }
    let _lock = root.lock_writer()?;
    match import(root, &db) {
        Err(error) if is_damage(&error) => Ok(()),
        outcome => outcome,
    }
}

fn is_damage(error: &Failure) -> bool {
    matches!(
        error
            .downcast_ref::<rusqlite::Error>()
            .and_then(rusqlite::Error::sqlite_error_code),
        Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
    )
}

fn is_imported(db: &Path) -> Result<bool, Failure> {
    let look = || -> Result<bool, Failure> {
        let db = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        Ok(db.table_exists(None, IMPORTED)?)
    };
    match look() {
        Err(error) if is_damage(&error) => Ok(true),
        outcome => outcome,
    }
}

/// The transaction and the missing-only document imports make a repeat after a crash safe.
fn import(root: &AppRoot, db: &Path) -> Result<(), Failure> {
    let mut db = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if tx.table_exists(None, IMPORTED)? {
        return Ok(());
    }
    let check: String = tx.query_row("PRAGMA quick_check", [], |row| row.get(0))?;
    if check != "ok" {
        return Ok(());
    }
    // The new workspace's one-step initialization does not add this column to an older table.
    if tx.table_exists(None, "pinned_files")? && !tx.column_exists(None, "pinned_files", "kind")? {
        tx.execute_batch("ALTER TABLE pinned_files ADD COLUMN kind TEXT NOT NULL DEFAULT 'file'")?;
    }
    if tx.table_exists(None, "settings_kv")? {
        let mut explorer = Map::new();
        let mut settings = None;
        {
            let mut query = tx.prepare("SELECT key, value FROM settings_kv")?;
            let mut rows = query.query([])?;
            while let Some(row) = rows.next()? {
                let key: String = row.get(0)?;
                let value: String = row.get(1)?;
                if key == SETTINGS_KEY {
                    settings = serde_json::from_str::<Map<String, Value>>(&value).ok();
                } else {
                    explorer.insert(key, Value::String(value));
                }
            }
        }
        // The settings service imports settings.json into settings-v2.json, and the legal receipt
        // import reads the same first document.
        for (file, fields) in [
            ("settings.json", settings),
            ("explorer.json", Some(explorer)),
        ] {
            if let Some(fields) = fields.filter(|v| !v.is_empty()) {
                let doc =
                    Document::open_path(root.path(file)?, crate::app_paths::app_data_namespace())?;
                crate::settings_host::import_legacy(&doc, Some(fields))?;
            }
        }
    }
    tx.execute_batch(&format!(
        "CREATE TABLE {IMPORTED} (version INTEGER PRIMARY KEY); INSERT INTO {IMPORTED} VALUES (1)"
    ))?;
    tx.commit()?;
    Ok(())
}
