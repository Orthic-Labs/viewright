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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::Db;
    use rightkit_db::rusqlite::Connection;
    use serde_json::json;

    const NAMESPACE: &str = "ViewRightSettingsTest";

    /// A fresh, empty folder per test under the OS temp dir (never the user's data folders).
    fn fresh_root(name: &str) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!(
            "viewright-settings-test-{}-{name}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create test root");
        root
    }

    fn memory_db() -> Db {
        Db::init(Connection::open_in_memory().expect("in-memory sqlite")).expect("init db")
    }

    fn holds_settings(store: &Store<Value>) -> bool {
        matches!(store.get(), Value::Object(map) if !map.is_empty())
    }

    /// Fresh store + legacy row: the legacy object is the store's document and is written to disk.
    #[test]
    fn fresh_store_imports_legacy_row_into_file() {
        let root = fresh_root("fresh-import");
        let db = memory_db();
        let legacy = json!({"theme": "dark", "diagnostics": false});
        db.settings_set(SETTINGS_KEY, &legacy.to_string()).unwrap();

        let store = open_store(&root, NAMESPACE, || db.settings_get(SETTINGS_KEY).ok().flatten())
            .expect("store opens");

        assert_eq!(store.get().clone(), legacy);
        assert!(root.join(NAMESPACE).join("settings.json").exists());
        let reopened = Store::<Value>::open(&root, Schema::new(NAMESPACE, SCHEMA_VERSION))
            .expect("reopen store");
        assert_eq!(reopened.get().clone(), legacy);
    }

    /// The import copies; the SQLite row stays exactly as it was (rollback copy for older builds).
    #[test]
    fn legacy_row_survives_import_unchanged() {
        let root = fresh_root("row-survives");
        let db = memory_db();
        let raw = json!({"theme": "light"}).to_string();
        db.settings_set(SETTINGS_KEY, &raw).unwrap();

        let _store = open_store(&root, NAMESPACE, || db.settings_get(SETTINGS_KEY).ok().flatten())
            .expect("store opens");

        assert_eq!(db.settings_get(SETTINGS_KEY).unwrap(), Some(raw));
    }

    /// A store that already holds data is never overwritten by a legacy row on later opens.
    #[test]
    fn existing_store_data_is_not_replaced_by_legacy_row() {
        let root = fresh_root("no-reimport");
        let current = json!({"theme": "current"});
        {
            let store = Store::<Value>::open(&root, Schema::new(NAMESPACE, SCHEMA_VERSION))
                .expect("create store");
            let doc = current.clone();
            store
                .update(move |d| {
                    *d = doc;
                    Ok(())
                })
                .expect("seed store");
        }
        let db = memory_db();
        db.settings_set(SETTINGS_KEY, &json!({"theme": "legacy"}).to_string())
            .unwrap();

        let store = open_store(&root, NAMESPACE, || db.settings_get(SETTINGS_KEY).ok().flatten())
            .expect("store opens");

        assert_eq!(store.get().clone(), current);
    }

    /// A legacy value that is not a JSON object (array, scalar, malformed) is not imported.
    #[test]
    fn non_object_legacy_value_is_not_imported() {
        for (name, raw) in [
            ("array", "[1,2,3]"),
            ("scalar", "42"),
            ("malformed", "{not json"),
        ] {
            let root = fresh_root(&format!("non-object-{name}"));
            let db = memory_db();
            db.settings_set(SETTINGS_KEY, raw).unwrap();

            let store =
                open_store(&root, NAMESPACE, || db.settings_get(SETTINGS_KEY).ok().flatten())
                    .expect("store opens");

            assert!(!holds_settings(&store), "{name} must not be imported");
            assert_eq!(db.settings_get(SETTINGS_KEY).unwrap().as_deref(), Some(raw));
        }
    }
}
