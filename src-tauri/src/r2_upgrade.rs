//! The two shipped R2 builds used a flat, roaming data directory. Never open
//! their database in place. The root migrator verifies the copy and refuses
//! collisions. The SQL transaction and missing-only document imports can retry.
use rightkit_app_settings::Document;
use rightkit_db::rusqlite::{Connection, OpenFlags, TransactionBehavior};
use rightkit_document_workspace::settings::SETTINGS_KEY;
use rightkit_roots::{AppRoot, MigrationOutcome};
use serde_json::{Map, Value};

pub(crate) fn prepare(root: &AppRoot) -> Result<(), Box<dyn std::error::Error>> {
    let source = dirs::data_dir()
        .ok_or("Cannot locate the previous ViewRight profile")?
        .join("ViewRight");
    if matches!(
        root.migrate_from(&source)?,
        MigrationOutcome::NothingToMigrate
    ) {
        return Ok(());
    }
    let _lock = root.lock_writer()?;
    let path = root.path("viewright.db")?;
    if !path.try_exists()? {
        return Ok(());
    }
    let mut db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if !tx.table_exists(None, "settings_kv")? || tx.table_exists(None, "_viewright_r2_imported")? {
        return Ok(());
    }
    let check: String = tx.query_row("PRAGMA quick_check", [], |row| row.get(0))?;
    if check != "ok" {
        return Err("The previous database failed its integrity check".into());
    }
    // The old _migrations version is 4. The new workspace's one-step
    // initialization won't add this column to a pre-existing pinned_files.
    if !tx.column_exists(None, "pinned_files", "kind")? {
        tx.execute_batch("ALTER TABLE pinned_files ADD COLUMN kind TEXT NOT NULL DEFAULT 'file'")?;
    }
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
    // The regular settings service imports settings.json into settings-v2.json.
    // Keeping the first document also preserves the legal receipt import.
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
    tx.execute_batch(
        "CREATE TABLE _viewright_r2_imported (version INTEGER PRIMARY KEY);
                      INSERT INTO _viewright_r2_imported VALUES (1)",
    )?;
    tx.commit()?;
    Ok(())
}
