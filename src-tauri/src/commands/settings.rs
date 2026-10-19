use std::path::PathBuf;
use std::sync::OnceLock;

use rightkit_app_settings::{Document, Error as SettingsError, Schema, StoreOptions};
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager};

use crate::app_paths::app_data_namespace;
use crate::error::ViewRightError;
use crate::persistence::Db;

const SETTINGS_KEY: &str = "vr.settings.v1";
/// The version the frontend stores the document under. The frontend's `migrate()` works on
/// marker fields inside the object, so this stays 1: existing `settings.json` envelopes and older
/// builds read the file unchanged.
const DOCUMENT_VERSION: u32 = 1;

/// The durable settings document (`<data_dir>/<namespace>/settings.json`, rightkit-app-settings
/// envelope). The TypeScript side owns the shape, so the crate stores one opaque JSON object.
/// Only a successful open is cached; a failed open is reported on every call and retried.
static DOCUMENT: OnceLock<Document> = OnceLock::new();

fn parse_object(raw: &str) -> Option<Map<String, Value>> {
    match serde_json::from_str::<Value>(raw) {
        Ok(Value::Object(map)) => Some(map),
        _ => None,
    }
}

fn settings_path() -> Result<PathBuf, ViewRightError> {
    let root = crate::app_paths::data_dir()
        .ok_or_else(|| ViewRightError::Other("settings directory is unavailable".into()))?;
    Ok(root.join(app_data_namespace()).join("settings.json"))
}

/// Open the document once. One-time import: when no document exists yet and the legacy SQLite
/// `settings_kv` row holds a settings object, it becomes the initial document, atomically with the
/// existence check (`import_if_missing`). The SQLite table and row are never deleted or altered, so
/// a downgrade to an older build still finds its copy. Any open or import failure is returned to the
/// caller; no second store is opened and no in-memory fallback is used.
fn document(app: &AppHandle) -> Result<&'static Document, ViewRightError> {
    if let Some(document) = DOCUMENT.get() {
        return Ok(document);
    }
    let options = StoreOptions::new(Schema::new(app_data_namespace(), DOCUMENT_VERSION));
    let opened = Document::open_path_with(settings_path()?, &options).map_err(settings_error)?;
    opened
        .import_if_missing(DOCUMENT_VERSION, || {
            let row = app
                .state::<Db>()
                .settings_get(SETTINGS_KEY)
                .map_err(|error| {
                    SettingsError::Invalid(format!("legacy settings read: {error}"))
                })?;
            Ok(row.and_then(|raw| parse_object(&raw)).map(Value::Object))
        })
        .map_err(settings_error)?;
    Ok(DOCUMENT.get_or_init(|| opened))
}

fn settings_error(error: SettingsError) -> ViewRightError {
    ViewRightError::Other(format!("settings store: {error}"))
}

/// Read a durable value. `vr.settings.v1` is the settings document (JSON string, or `None` when
/// nothing has ever been saved). Other keys (the explorer mirror) still read the SQLite table until
/// they move to their own document.
#[tauri::command]
pub async fn settings_get(key: String, app: AppHandle) -> Result<Option<String>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        if key == SETTINGS_KEY {
            let state = document(&app)?.get().map_err(settings_error)?;
            return Ok(state
                .filter(|state| state.value.as_object().is_some_and(|map| !map.is_empty()))
                .map(|state| state.value.to_string()));
        }
        app.state::<Db>()
            .settings_get(&key)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

/// Persist a value. The settings document is committed first; the SQLite row keeps being refreshed
/// as the rollback copy for older builds (best effort once the document is committed).
#[tauri::command]
pub async fn settings_set(
    key: String,
    value: String,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    let task_key = key.clone();
    let task_value = value.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if task_key == SETTINGS_KEY {
            let map = parse_object(&task_value)
                .ok_or_else(|| ViewRightError::Other("settings must be a JSON object".into()))?;
            document(&app)?
                .put(DOCUMENT_VERSION, Value::Object(map), None)
                .map_err(settings_error)?;
            if let Err(error) = app.state::<Db>().settings_set(&task_key, &task_value) {
                eprintln!("ViewRight: settings rollback copy not refreshed: {error}");
            }
            return Ok(());
        }
        app.state::<Db>()
            .settings_set(&task_key, &task_value)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))??;
    if key == SETTINGS_KEY {
        let enabled = serde_json::from_str::<Value>(&value)
            .ok()
            .and_then(|settings| settings.get("diagnostics").and_then(|v| v.as_bool()))
            .unwrap_or(true);
        crate::logs::set_enabled(enabled);
    }
    Ok(())
}
