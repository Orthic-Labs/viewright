//! How the app starts. The shipped program calls [`crate::run`]. The unpublished `viewright-dev`
//! crate calls [`start`] with an extension, so test code never enters the shipped program.

use rightkit_tauri_shell::single_instance_host::hold_with_options;
use rightkit_tauri_shell::startup_extension;
use rightkit_tauri_shell::{ClaimOptions, ExternalOpener, SingleInstanceGuard};
use std::path::PathBuf;
use std::sync::Arc;

/// Wrapper so callers can pass a trait-object opener into `ShellBuilder::opener`.
pub(crate) struct SharedOpener(pub(crate) Arc<dyn ExternalOpener>);

impl ExternalOpener for SharedOpener {
    fn open(&self, target: &str) -> Result<(), String> {
        self.0.open(target)
    }
}

/// The seam and the shipped program's empty extension are the shell's.
pub use rightkit_tauri_shell::startup_extension::{
    Builder, NoExtension, Presentation, StartupExtension,
};

/// Start the app and return when it ends. The first call wins.
pub fn start(extension: &dyn StartupExtension) {
    start_with_opener(extension, None);
}

/// Start the app with an optional replacement external opener (used only by `viewright-dev` QA
/// sessions so QA journeys never launch a real browser, mail client, Finder or Settings window).
pub fn start_with_opener(
    extension: &dyn StartupExtension,
    opener: Option<Arc<dyn ExternalOpener>>,
) {
    if !startup_extension::begin_session(extension) {
        return;
    }
    crate::run_with(extension, opener);
}

/// The shipped app's data folder, settled without opening a store in it.
pub fn data_folder() -> Result<PathBuf, String> {
    crate::app_paths::root()
        .map(|root| root.root().to_path_buf())
        .map_err(|error| error.to_string())
}

/// Answer one `open` request using the app's own `OpenService` rules and path delivery.
pub fn answer_open(
    app: &tauri::AppHandle,
    path: &str,
) -> Result<serde_json::Value, (String, String)> {
    let opener = app.clone();
    crate::document_host::OPEN_SERVICE
        .answer(
            path,
            crate::legal_host::accepted,
            rightkit_docs::files::is_openable_format,
            move |resolved| rightkit_tauri_shell::open_paths::deliver(&opener, vec![resolved]),
        )
        .map_err(|error| (error.code, error.message))
}

/// Hold the shipped app's single-instance claim until the guard is dropped.
pub fn hold_single_instance() -> Result<SingleInstanceGuard, String> {
    hold_with_options(
        &crate::app_paths::app_data_namespace().to_ascii_lowercase(),
        ClaimOptions::with_legacy("app.viewright"),
        "ViewRight is running",
    )
}

/// Clear the persisted workspace store (tabs, recents, pins and per-document view state).
pub fn reset_workspace_store(app: &tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    let db = app
        .try_state::<rightkit_document_workspace::Db>()
        .ok_or_else(|| "the workspace store is not initialized".to_string())?;
    db.purge_user_paths().map_err(|error| error.to_string())
}
