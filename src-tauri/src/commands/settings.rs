//! The durable settings document and the explorer record: `rightkit_document_workspace::settings`.

use std::sync::OnceLock;

use rightkit_document_workspace::settings::SettingsStore;
use rightkit_document_workspace::WorkspaceError as ViewRightError;
use serde_json::Value;

use super::common::blocking;
use crate::app_paths::app_data_namespace;

fn store() -> &'static SettingsStore {
    static STORE: OnceLock<SettingsStore> = OnceLock::new();
    STORE.get_or_init(|| SettingsStore::new(crate::app_paths::data_dir(), app_data_namespace()))
}

/// The diagnostics choice for the native log gate before the settings document is opened.
pub(crate) fn persisted_diagnostics_enabled() -> bool {
    store().persisted_diagnostics_enabled()
}

/// Open the settings document and answer the diagnostics choice.
pub(crate) fn startup_diagnostics_enabled() -> bool {
    store().startup_diagnostics_enabled()
}

/// The stored settings object (read only), for the one-time legal receipt import.
pub(crate) fn stored_settings() -> Option<serde_json::Map<String, Value>> {
    let got = store()
        .get(rightkit_document_workspace::settings::SETTINGS_KEY, None)
        .ok()?;
    match got {
        Value::String(raw) => match serde_json::from_str(&raw).ok()? {
            Value::Object(map) => Some(map),
            _ => None,
        },
        _ => None,
    }
}

#[tauri::command]
pub async fn settings_get(
    key: String,
    with_revision: Option<bool>,
) -> Result<Value, ViewRightError> {
    blocking(move || store().get(&key, with_revision)).await
}

#[tauri::command]
pub async fn settings_set(
    key: String,
    value: String,
    expected_revision: Option<u64>,
    merge: Option<bool>,
) -> Result<Value, ViewRightError> {
    let write = blocking(move || store().set(&key, &value, expected_revision, merge)).await?;
    if let Some(enabled) = write.diagnostics_enabled() {
        crate::logs::set_enabled(enabled);
    }
    Ok(write.answer)
}
