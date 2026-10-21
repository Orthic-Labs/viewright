use std::path::PathBuf;
use std::sync::OnceLock;

use rightkit_app_settings::{Document, Error as SettingsError, Schema, StoreOptions};
use serde_json::{json, Map, Value};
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
    document_path("settings.json")
}

fn document_path(name: &str) -> Result<PathBuf, ViewRightError> {
    let root = crate::app_paths::data_dir()
        .ok_or_else(|| ViewRightError::Other("settings directory is unavailable".into()))?;
    Ok(root.join(app_data_namespace()).join(name))
}

/// The explorer sidebar's record (and any other non-settings key) lives in its own document,
/// `<data_dir>/<namespace>/explorer.json`: an object of key to text. It is a convenience cache, so
/// nothing is imported from the old SQLite rows, and the caller treats a failed read as empty.
static EXPLORER: OnceLock<Document> = OnceLock::new();

fn explorer_document() -> Result<&'static Document, ViewRightError> {
    if let Some(document) = EXPLORER.get() {
        return Ok(document);
    }
    let options = StoreOptions::new(Schema::new(app_data_namespace(), DOCUMENT_VERSION));
    let opened = Document::open_path_with(document_path("explorer.json")?, &options)
        .map_err(settings_error)?;
    Ok(EXPLORER.get_or_init(|| opened))
}

fn diagnostics_of(document: &Document) -> bool {
    document
        .get()
        .ok()
        .flatten()
        .and_then(|state| state.value.get("diagnostics").and_then(Value::as_bool))
        .unwrap_or(true)
}

/// The diagnostics choice for the native log gate before the legacy import has run (early
/// startup events). A missing settings document while the legacy database still exists means the
/// choice may live only in the legacy row, so recording stays off until `startup_diagnostics_enabled`
/// resolves it; otherwise an absent or unreadable choice means on (the default).
pub(crate) fn persisted_diagnostics_enabled() -> bool {
    let Ok(path) = settings_path() else {
        return true;
    };
    let options = StoreOptions::new(Schema::new(app_data_namespace(), DOCUMENT_VERSION));
    let Ok(document) = Document::open_path_with(path, &options) else {
        return !crate::persistence::db_path().exists();
    };
    match document.get() {
        Ok(Some(_)) => diagnostics_of(&document),
        _ => !crate::persistence::db_path().exists(),
    }
}

/// Run the one-time legacy import now and answer the diagnostics choice that results, so the
/// opt-out is in force before the first native event. If the import fails, recording stays off.
pub(crate) fn startup_diagnostics_enabled(app: &AppHandle) -> bool {
    match document(app) {
        Ok(document) => diagnostics_of(document),
        Err(_) => false,
    }
}

/// Open the document once. One-time import: when no document exists yet and the legacy SQLite
/// `settings_kv` row holds a settings object, it becomes the initial document, atomically with the
/// existence check (`import_if_missing`). The SQLite table is only read, never written or deleted. Any open or import failure is returned to the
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
    match error {
        // Another writer committed first (compare-and-swap on the committed revision). The
        // frontend maps this to the settings store's `revision_conflict` and reloads.
        SettingsError::Conflict { expected, actual } => ViewRightError::WriteConflict(format!(
            "settings revision conflict: expected {expected}, found {actual}"
        )),
        other => ViewRightError::Other(format!("settings store: {other}")),
    }
}

/// Read a durable value. `vr.settings.v1` is the settings document (JSON string, or `None` when
/// nothing has ever been saved). With `with_revision`, the document read answers
/// `{ value, revision }` where `revision` is the committed revision from the store (`0` when
/// nothing is stored). Other keys (the explorer record) read the explorer document.
#[tauri::command]
pub async fn settings_get(
    key: String,
    with_revision: Option<bool>,
    app: AppHandle,
) -> Result<Value, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        if key == SETTINGS_KEY {
            let state = document(&app)?.get().map_err(settings_error)?;
            let revision = state.as_ref().map_or(0, |state| state.revision);
            let value = state
                .filter(|state| state.value.as_object().is_some_and(|map| !map.is_empty()))
                .map(|state| state.value.to_string());
            if with_revision == Some(true) {
                return Ok(json!({ "value": value, "revision": revision }));
            }
            return Ok(value.map_or(Value::Null, Value::String));
        }
        let state = explorer_document()?.get().map_err(settings_error)?;
        Ok(state
            .and_then(|state| state.value.get(&key).and_then(Value::as_str).map(str::to_owned))
            .map_or(Value::Null, Value::String))
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

/// Persist a value: the settings document, or (any other key) the explorer document.
///
/// For the settings document, `expected_revision` makes the commit a compare-and-swap on the
/// store's committed revision (a stale one fails as a write conflict, nothing is written), and
/// `merge` applies `value` as a top-level patch (`null` removes a key) inside the store's write
/// lock instead of replacing the whole document. The answer is `{ value, revision }` with the
/// committed document; other keys answer `null`.
#[tauri::command]
pub async fn settings_set(
    key: String,
    value: String,
    expected_revision: Option<u64>,
    merge: Option<bool>,
    app: AppHandle,
) -> Result<Value, ViewRightError> {
    let task_key = key.clone();
    let task_value = value.clone();
    let (answer, committed) = tauri::async_runtime::spawn_blocking(move || {
        if task_key == SETTINGS_KEY {
            let map = parse_object(&task_value)
                .ok_or_else(|| ViewRightError::Other("settings must be a JSON object".into()))?;
            let document = document(&app)?;
            let state = if merge == Some(true) {
                document.patch(DOCUMENT_VERSION, &Value::Object(map), expected_revision)
            } else {
                document.put(DOCUMENT_VERSION, Value::Object(map), expected_revision)
            }
            .map_err(settings_error)?;
            let committed = state.value.to_string();
            return Ok((
                json!({ "value": committed, "revision": state.revision }),
                Some(state.value),
            ));
        }
        explorer_document()?
            .patch(DOCUMENT_VERSION, &json!({ task_key: task_value }), None)
            .map_err(settings_error)?;
        Ok::<_, ViewRightError>((Value::Null, None))
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))??;
    if key == SETTINGS_KEY {
        let enabled = committed
            .as_ref()
            .and_then(|settings| settings.get("diagnostics").and_then(|v| v.as_bool()))
            .unwrap_or(true);
        crate::logs::set_enabled(enabled);
    }
    Ok(answer)
}
