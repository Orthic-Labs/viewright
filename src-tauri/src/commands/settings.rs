//! The explorer record, and the older settings document read-only.
//!
//! The settings document itself moved to the shell's settings bridge (`settings_host.rs`, file
//! `settings-v2.json`). What stays here: the explorer record (`explorer.json`, any non-settings
//! key) behind `settings_get` / `settings_set`, and read-only access to the older `settings.json`
//! for the one-time import, the pre-import diagnostics choice and the legal receipt import. Nothing
//! in this module writes the older document.

use std::sync::OnceLock;

use rightkit_document_workspace::settings::{SettingsStore, SETTINGS_KEY};
use rightkit_document_workspace::WorkspaceError as ViewRightError;
use serde_json::Value;

use super::common::blocking;
use crate::app_paths::app_data_namespace;

fn store() -> &'static SettingsStore {
    static STORE: OnceLock<SettingsStore> = OnceLock::new();
    STORE.get_or_init(|| match crate::app_paths::root_path() {
        Some(root) => SettingsStore::in_app_folder(root, app_data_namespace()),
        None => SettingsStore::new(None, app_data_namespace()),
    })
}

/// The older document's diagnostics choice, for the native log gate while the new settings document
/// does not exist yet (`settings_host.rs` reads the new one first). Read only.
pub(crate) fn persisted_diagnostics_enabled() -> bool {
    store().persisted_diagnostics_enabled()
}

/// Open the older settings document and answer the diagnostics choice; the fallback of
/// `settings_host::startup_diagnostics_enabled` while the new document does not exist yet.
pub(crate) fn startup_diagnostics_enabled() -> bool {
    store().startup_diagnostics_enabled()
}

/// The older stored settings object (read only), for the one-time settings import and the one-time
/// legal receipt import.
pub(crate) fn stored_settings() -> Option<serde_json::Map<String, Value>> {
    settings_from(store())
}

/// The settings object `store` holds under [`SETTINGS_KEY`]. `Ok(None)` when nothing is stored or the
/// stored text is not a JSON object (nothing to import); `Err` when the document could not be read
/// (a lock or I/O error), which must not be mistaken for "nothing to import".
pub(crate) fn read_settings_from(
    store: &SettingsStore,
) -> Result<Option<serde_json::Map<String, Value>>, String> {
    let got = store
        .get(SETTINGS_KEY, None)
        .map_err(|error| error.to_string())?;
    Ok(match got {
        Value::String(raw) => match serde_json::from_str(&raw) {
            Ok(Value::Object(map)) => Some(map),
            _ => None,
        },
        _ => None,
    })
}

/// The settings object `store` holds under [`SETTINGS_KEY`]: `None` when nothing is stored, the
/// document cannot be read, or it is not a JSON object.
pub(crate) fn settings_from(store: &SettingsStore) -> Option<serde_json::Map<String, Value>> {
    read_settings_from(store).ok().flatten()
}

/// The older settings document, telling an unreadable one (`Err`) from an empty one (`Ok(None)`).
pub(crate) fn read_settings() -> Result<Option<serde_json::Map<String, Value>>, String> {
    read_settings_from(store())
}

/// The settings document is served by the shell's `rightkit_settings_*` commands; these two commands
/// are the explorer record only, so the older document can no longer be reached (or rewritten) here.
fn refuse_settings_key(key: &str) -> Result<(), ViewRightError> {
    if key == SETTINGS_KEY {
        return Err(ViewRightError::Other(
            "the settings document is served by the rightkit_settings commands".into(),
        ));
    }
    Ok(())
}

#[tauri::command]
pub async fn settings_get(key: String) -> Result<Value, ViewRightError> {
    refuse_settings_key(&key)?;
    blocking(move || store().get(&key, None)).await
}

#[tauri::command]
pub async fn settings_set(key: String, value: String) -> Result<Value, ViewRightError> {
    refuse_settings_key(&key)?;
    let write = blocking(move || store().set(&key, &value, None, None)).await?;
    Ok(write.answer)
}
