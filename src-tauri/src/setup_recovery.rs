use std::path::{Path, PathBuf};

use rightkit_tauri_shell::recovery::{RecoverySpec, RecoveryStore};
use tauri::State;

use crate::app_paths::app_data_namespace;
use crate::path_broker::PathBroker;

fn recovery_path() -> PathBuf {
    std::env::temp_dir()
        .join(app_data_namespace())
        .join("setup-recovery-v1.json")
}

/// The crash-safe snapshot store (atomic `.new`/`.old` swap, version and size checks, and every
/// file path the snapshot names must already be broker-granted) pinned to the file ViewRight has
/// always used. `RecoverySpec::documents()` is ViewRight's snapshot shape; the state directory is
/// unused because the spec pins the exact path.
fn store() -> RecoveryStore {
    RecoveryStore::new(
        RecoverySpec::documents().at_path(recovery_path()),
        Path::new(""),
    )
}

#[tauri::command]
pub fn save_setup_recovery(snapshot: String, broker: State<'_, PathBroker>) -> Result<(), String> {
    store()
        .save(&snapshot, broker.upstream())
        .map_err(|e| e.message().to_string())
}

#[tauri::command]
pub fn load_setup_recovery(broker: State<'_, PathBroker>) -> Result<Option<String>, String> {
    store()
        .load(broker.upstream())
        .map_err(|e| e.message().to_string())
}

#[tauri::command]
pub fn clear_setup_recovery() -> Result<(), String> {
    store().clear().map_err(|e| e.message().to_string())
}
