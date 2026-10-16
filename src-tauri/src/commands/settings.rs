use std::path::Path;
use std::sync::OnceLock;

use rightkit_app_settings::{Schema, Store};
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager};

use crate::app_paths::app_data_namespace;
use crate::error::ViewRightError;
use crate::persistence::Db;

const SETTINGS_KEY: &str = "vr.settings.v1";
const SCHEMA_VERSION: u32 = 1;

/// The durable settings document (`<data_dir>/<namespace>/settings.json`, rightkit-app-settings
/// envelope). The TypeScript side owns the shape of the document, so the store is typed as an opaque
/// JSON object. `None` means the store could not be opened (for example a newer file from a later
/// build, or an unreadable directory); the commands then fall back to the SQLite copy.
static STORE: OnceLock<Option<Store<Value>>> = OnceLock::new();

fn parse_object(raw: &str) -> Option<Map<String, Value>> {
    match serde_json::from_str::<Value>(raw) {
        Ok(Value::Object(map)) => Some(map),
        _ => None,
    }
}

/// Open the store once. See `open_store` for the one-time import rule.
fn store(app: &AppHandle) -> Option<&'static Store<Value>> {
    STORE
        .get_or_init(|| {
            let root = crate::app_paths::data_dir()?;
            open_store(&root, app_data_namespace(), || {
                app.state::<Db>()
                    .settings_get(SETTINGS_KEY)
                    .ok()
                    .flatten()
            })
        })
        .as_ref()
}

/// Open the settings store under `root`. One-time import: when the file did not exist yet and the
/// legacy SQLite `settings_kv` row (`legacy_row`, only called in that case) holds a settings object,
/// it becomes the initial document. The SQLite table and row are never deleted or altered, so a
/// downgrade to an older build still finds its copy.
fn open_store(
    root: &Path,
    namespace: &'static str,
    legacy_row: impl FnOnce() -> Option<String>,
) -> Option<Store<Value>> {
    let existed = root.join(namespace).join("settings.json").exists();
    let store = match Store::<Value>::open(root, Schema::new(namespace, SCHEMA_VERSION)) {
        Ok(store) => store,
        Err(err) => {
            eprintln!("ViewRight: settings store unavailable, using SQLite copy: {err}");
            return None;
        }
    };
    if !existed {
        if let Some(map) = legacy_row().and_then(|raw| parse_object(&raw)) {
            if let Err(err) = store.update(|doc| {
                *doc = Value::Object(map);
                Ok(())
            }) {
                eprintln!("ViewRight: settings import from SQLite failed: {err}");
            }
        }
    }
    Some(store)
}

/// Read the durable settings document as a JSON string. Returns `None` when nothing has ever been
/// saved (fresh install) — the frontend treats that as "nothing to hydrate from" and keeps its
/// localStorage/defaults. Only `vr.settings.v1` lives in the store; other keys read the SQLite table.
#[tauri::command]
pub async fn settings_get(key: String, app: AppHandle) -> Result<Option<String>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        if key == SETTINGS_KEY {
            if let Some(store) = store(&app) {
                if let Value::Object(map) = store.get() {
                    if !map.is_empty() {
                        return Ok(Some(Value::Object(map).to_string()));
                    }
                }
            }
        }
        // Empty/unavailable store (or another key): the SQLite row is still the best copy.
        app.state::<Db>()
            .settings_get(&key)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

/// Persist a settings document. localStorage stays the synchronous fast path; this call is the
/// durable copy. The SQLite row keeps being refreshed as the rollback copy for older builds.
#[tauri::command]
pub async fn settings_set(
    key: String,
    value: String,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    let task_key = key.clone();
    let task_value = value.clone();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Db>()
            .settings_set(&task_key, &task_value)
            .map_err(ViewRightError::from)?;
        if task_key == SETTINGS_KEY {
            let map = parse_object(&task_value)
                .ok_or_else(|| ViewRightError::Other("settings must be a JSON object".into()))?;
            if let Some(store) = store(&app) {
                store
                    .update(|doc| {
                        *doc = Value::Object(map);
                        Ok(())
                    })
                    .map_err(|e| ViewRightError::Other(e.to_string()))?;
            }
        }
        Ok::<(), ViewRightError>(())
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
