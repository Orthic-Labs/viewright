//! Brings the flat `ViewRight` data folder of the released builds into the app root, once, before
//! any store opens. The old folder is only read and stays where it is, so an older build still works.
//!
//! A launch must never be refused for a reason that a later launch cannot clear:
//! * a finished upgrade is recognised without the writer lock, so launches at the same moment pass;
//! * a root that already has its own database is in use, so the old folder is left alone;
//! * a copy that stopped part way is discarded and made again, because the old files may have
//!   changed since and the copier never overwrites a different file.
use rightkit_app_settings::Document;
use rightkit_db::rusqlite::{Connection, OpenFlags, TransactionBehavior};
use rightkit_document_workspace::settings::SETTINGS_KEY;
use rightkit_roots::{AppRoot, AppRootError, MigrationOutcome, MigrationState, MIGRATION_STATE};
use serde_json::{Map, Value};
use std::path::Path;
use std::time::{Duration, Instant};

type Failure = Box<dyn std::error::Error>;

/// How long a launch waits for another launch that is doing the upgrade.
const OTHER_LAUNCH_WAIT: Duration = Duration::from_secs(60);
const DB: &str = "viewright.db";
const IMPORTED: &str = "_viewright_r2_imported";

pub(crate) fn prepare(root: &AppRoot) -> Result<(), Failure> {
    let source = dirs::data_dir()
        .ok_or("Cannot locate the previous ViewRight profile")?
        .join("ViewRight");
    prepare_from(root, &source)
}

fn prepare_from(root: &AppRoot, source: &Path) -> Result<(), Failure> {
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
    match root.migration_state(source)? {
        None if db.try_exists()? => return Ok(()),
        Some(state) if state.is_usable() && (!db.try_exists()? || is_imported(&db)?) => {
            return Ok(())
        }
        Some(MigrationState::Incomplete) => discard_partial_copy(root, source)?,
        _ => {}
    }
    if root.migrate_from(source)? == MigrationOutcome::NothingToMigrate {
        return Ok(());
    }
    let _lock = root.lock_writer()?;
    if db.try_exists()? {
        import(root, &db)?;
    }
    Ok(())
}

fn is_imported(db: &Path) -> Result<bool, Failure> {
    let db = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    Ok(db.table_exists(None, IMPORTED)?)
}

/// No store has opened on an unfinished root, so everything in it came from the copier.
fn discard_partial_copy(root: &AppRoot, source: &Path) -> Result<(), Failure> {
    let _lock = root.lock_writer()?;
    if root.migration_state(source)? != Some(MigrationState::Incomplete) {
        return Ok(());
    }
    for entry in std::fs::read_dir(root.root())? {
        let entry = entry?;
        let name = entry.file_name();
        if name == MIGRATION_STATE || name == ".writer.lock" {
            continue;
        }
        if entry.file_type()?.is_dir() {
            std::fs::remove_dir_all(entry.path())?;
        } else {
            std::fs::remove_file(entry.path())?;
        }
    }
    Ok(())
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
        return Err("The previous database failed its integrity check".into());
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
                    settings = Some(serde_json::from_str::<Map<String, Value>>(&value)?);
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
