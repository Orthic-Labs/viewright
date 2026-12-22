//! How the app starts. The shipped program calls [`crate::run`]. The unpublished `viewright-dev`
//! crate calls [`start`] with an extension, so test code never enters the shipped program.

use rightkit_tauri_shell::{
    ClaimOptions, ClaimOutcome, InstanceMessage, SingleInstance, SingleInstanceGuard,
};
use std::path::PathBuf;
use std::sync::OnceLock;

pub type Builder = tauri::Builder<tauri::Wry>;

/// What a program other than the shipped one adds to the start.
pub trait StartupExtension {
    fn attach(&self, builder: Builder) -> Builder;
    /// The window opens without taking focus or a Dock place.
    fn hidden(&self) -> bool;
}

pub(crate) struct NoExtension;

impl StartupExtension for NoExtension {
    fn attach(&self, builder: Builder) -> Builder {
        builder
    }

    fn hidden(&self) -> bool {
        false
    }
}

static HIDDEN: OnceLock<bool> = OnceLock::new();

pub(crate) fn hidden() -> bool {
    HIDDEN.get().copied().unwrap_or(false)
}

/// Start the app and return when it ends.
pub fn start(extension: &dyn StartupExtension) {
    if HIDDEN.set(extension.hidden()).is_err() {
        return;
    }
    if hidden() {
        rightkit_tauri_shell::lifecycle::set_owner_reveal(|| (true, true));
    }
    crate::run_with(extension);
}

/// The shipped app's data folder, settled without opening a store in it.
pub fn data_folder() -> Result<PathBuf, String> {
    crate::app_paths::root()
        .map(|root| root.root().to_path_buf())
        .map_err(|error| error.to_string())
}

/// Hold the shipped app's single-instance claim until the guard is dropped.
pub fn hold_single_instance() -> Result<SingleInstanceGuard, String> {
    match SingleInstance::claim_with_options(
        &crate::app_paths::app_data_namespace().to_ascii_lowercase(),
        ClaimOptions::with_legacy("app.viewright"),
        InstanceMessage::from_process(),
        |_message| {},
    ) {
        ClaimOutcome::Primary(guard) => Ok(guard),
        ClaimOutcome::Forwarded => Err("ViewRight is running".to_string()),
        ClaimOutcome::Failed(failure) => Err(failure.to_string()),
    }
}
