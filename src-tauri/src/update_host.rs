//! ViewRight's update host: updates come from the GitHub releases of its public repository
//! (`rightkit-tauri-shell`, feature `update-free`). Every release is for everyone and no key is sent.
//! The items earlier licensed builds stored are listed here so that they are removed once.

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_tauri_shell::host::HostServicesBuilder;
use rightkit_tauri_shell::update::github::GitHubUpdates;

const UPDATES: GitHubUpdates = GitHubUpdates {
    repository: "Orthic-Labs/viewright",
    update_timeout: Duration::from_secs(30),
    retired: &[
        ("cc.viewright.updates", "activation"),
        ("cc.viewright.device", "device-id"),
        ("cc.viewright.license-clock", "highest-seen-unix"),
    ],
};
/// The only window that manages the update flow.
const WINDOWS: [&str; 1] = ["main"];

/// The app root, beside the database.
fn data_root() -> Result<PathBuf, String> {
    let db = crate::app_paths::db_path().map_err(|error| error.to_string())?;
    db.parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| "the app root has no parent folder".to_string())
}

/// Register the update service on the one `HostServices` builder: main window only. A failure to
/// configure is logged and leaves it unregistered. `tauri_plugin_updater` is registered before
/// `setup` runs (lib.rs `run`).
pub fn register(builder: HostServicesBuilder, app: &tauri::AppHandle) -> HostServicesBuilder {
    UPDATES.register(builder, app, data_root(), &WINDOWS, |error| {
        crate::logs::record_detail(
            "update_host_unavailable",
            rightkit_logs::Level::Error,
            error,
        );
    })
}
