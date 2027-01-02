//! ViewRight stores its database, settings, legal receipt, licence data & logs under
//! `Orthic Labs/ViewRight`. RightKit resolves the account's Local AppData on Windows
//! or Application Support on macOS.
//! `prepare` settles the root before any store opens. WebView2 defaults to its
//! `webview2` subdirectory when the launcher has not selected another profile.

use std::path::PathBuf;
use std::sync::OnceLock;

use rightkit_roots::mode::AppId;
use rightkit_roots::{AppRoot, AppRootError, SettledAppRoot};

/// Folder name under `Orthic Labs` and the runner's binding key. Installed dev bundles and
/// `viewright-dev` use the real `ViewRight` data, as the installed app does; the folder never
/// depends on the build profile.
pub(crate) const APP: AppId = AppId::with_dir("viewright", "ViewRight");

/// The folder of a private test profile, chosen by `viewright-dev` before anything reads the root.
static TEST_PROFILE: OnceLock<(&'static str, PathBuf)> = OnceLock::new();

/// Use the folder `name` beside the real one for this process, and `files`, the folder the run keeps
/// its documents in, as the home folder. False when one is already chosen.
pub(crate) fn use_test_profile(name: &'static str, files: PathBuf) -> bool {
    TEST_PROFILE.set((name, files)).is_ok()
}

/// Whether this process runs on a private test profile, never on the user's data.
pub(crate) fn on_test_profile() -> bool {
    TEST_PROFILE.get().is_some()
}

/// The app root's folder name.
pub(crate) fn app_data_namespace() -> &'static str {
    TEST_PROFILE.get().map_or(APP.dir_name(), |(name, _)| *name)
}

/// Why the app root could not be settled. The text is shown to the user and written to stderr.
#[derive(Debug, Clone)]
pub(crate) struct StorageError {
    message: String,
}

impl StorageError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }
}

impl std::fmt::Display for StorageError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for StorageError {}

fn unavailable(error: impl std::fmt::Display) -> StorageError {
    StorageError::new(format!("ViewRight's data folder is unavailable: {error}"))
}

impl From<AppRootError> for StorageError {
    fn from(error: AppRootError) -> Self {
        unavailable(error)
    }
}

static ROOT: OnceLock<SettledAppRoot> = OnceLock::new();

/// Resolve the app root once per process. Later callers receive the same root or error.
pub(crate) fn root() -> Result<&'static AppRoot, StorageError> {
    ROOT.get_or_init(|| {
        SettledAppRoot::new(match TEST_PROFILE.get() {
            Some((name, _)) => AppId::new(name),
            None => APP,
        })
    })
    .root()
    .map_err(unavailable)
}

const DB_FILE_NAME: &str = "viewright.db";

/// The database file inside the app root (`Orthic Labs/ViewRight/viewright.db`). The root is
/// settled before this returns a path.
pub(crate) fn db_path() -> Result<PathBuf, StorageError> {
    root()?.path(DB_FILE_NAME).map_err(StorageError::from)
}

const SETTINGS_DOCUMENT_FILE: &str = "settings-v2.json";

/// The settings document the shell's settings bridge serves (`Orthic Labs/ViewRight/settings-v2.json`).
/// A separate file from the older `settings.json`, which stays untouched and is only read by the
/// one-time import (`settings_host.rs`).
pub(crate) fn settings_document_path() -> Result<PathBuf, StorageError> {
    root()?
        .path(SETTINGS_DOCUMENT_FILE)
        .map_err(StorageError::from)
}

const LEGAL_RECEIPT_FILE: &str = "legal-receipt.json";

/// The native legal receipt document inside the app root (`Orthic Labs/ViewRight/legal-receipt.json`).
pub(crate) fn legal_receipt_path() -> Result<PathBuf, StorageError> {
    root()?.path(LEGAL_RECEIPT_FILE).map_err(StorageError::from)
}

/// Settle the app root now. `run()` calls this before anything writes (panic hook, log, database,
/// plugins) and exits with the error's text when it fails, so no store ever opens on an
/// unsettled root.
pub(crate) fn prepare() -> Result<(), StorageError> {
    let root = root()?;
    // A test profile starts empty: it never copies the user's earlier data.
    if on_test_profile() {
        return Ok(());
    }
    crate::r2_upgrade::prepare(root).map_err(|error| {
        StorageError::new(format!(
            "ViewRight could not bring your earlier data into this version, and changed nothing in it: {error}"
        ))
    })?;
    Ok(())
}

/// The app root folder itself (the per-user data folder joined with `ViewRight`),
/// for the files that live directly under it (log, WebView2 profile).
pub(crate) fn root_path() -> Option<PathBuf> {
    root().ok().map(|root| root.root().to_path_buf())
}

/// The user's home folder, for the sidebar's Locations. A test profile has its run's files instead.
pub(crate) fn home_dir() -> Option<PathBuf> {
    if let Some((_, files)) = TEST_PROFILE.get() {
        return Some(files.clone());
    }
    root().ok().and_then(|_| dirs::home_dir())
}
