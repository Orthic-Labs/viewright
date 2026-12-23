//! ViewRight stores its database, settings, legal receipt, licence data & logs under
//! `Orthic Labs/ViewRight`. RightKit resolves the account's Local AppData on Windows
//! or Application Support on macOS. The `qa-native` feature selects `ViewRightDev`.
//! `prepare` settles the root before any store opens. WebView2 defaults to its
//! `webview2` subdirectory when the launcher has not selected another profile.

use std::path::PathBuf;
use std::sync::OnceLock;

use rightkit_roots::mode;
use rightkit_roots::mode::AppId;
use rightkit_roots::{AppRoot, AppRootError, Suite, SuiteError};

/// Folder name under `Orthic Labs` and the runner's binding key. The harness build
/// (`qa-native`) uses the `ViewRightDev` folder so they never touch the installed
/// app's data; installed dev bundles use the real `ViewRight` data, as the installed app does. The
/// folder is keyed on the harness feature, never on the build profile.
#[cfg(feature = "qa-native")]
pub(crate) const APP: AppId = AppId::with_dir("viewright", "ViewRightDev");
#[cfg(not(feature = "qa-native"))]
pub(crate) const APP: AppId = AppId::with_dir("viewright", "ViewRight");

/// The app root's folder name.
pub(crate) fn app_data_namespace() -> &'static str {
    APP.dir_name()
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

impl From<AppRootError> for StorageError {
    fn from(error: AppRootError) -> Self {
        Self::new(format!("ViewRight's data folder is unavailable: {error}"))
    }
}

impl From<SuiteError> for StorageError {
    fn from(error: SuiteError) -> Self {
        Self::new(format!("ViewRight's data folder is unavailable: {error}"))
    }
}

/// The settled root of this process.
struct Storage {
    /// Keeps the run's suite alive for the process.
    _suite: Suite,
    root: AppRoot,
}

static STORAGE: OnceLock<Result<Storage, StorageError>> = OnceLock::new();

fn storage() -> &'static Result<Storage, StorageError> {
    STORAGE.get_or_init(resolve_storage)
}

/// Resolve the app root once per process. Later callers receive the same root or error.
pub(crate) fn root() -> Result<&'static AppRoot, StorageError> {
    storage()
        .as_ref()
        .map(|storage| &storage.root)
        .map_err(Clone::clone)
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
    let _root = root()?;
    // The harness build has its own folder and never takes in the installed app's data.
    #[cfg(not(feature = "qa-native"))]
    crate::r2_upgrade::prepare(_root).map_err(|error| {
        StorageError::new(format!(
            "ViewRight could not bring your earlier data into this version, and changed nothing in it: {error}"
        ))
    })?;
    Ok(())
}

fn resolve_storage() -> Result<Storage, StorageError> {
    // Exits on a refused launch before any store, log or credential exists.
    let mode = mode::init_or_exit(&APP);
    let suite = mode::roots(&APP, mode)?.suite;
    let root = AppRoot::new(&suite, APP.dir_name())?;
    Ok(Storage {
        _suite: suite,
        root,
    })
}

/// The app root folder itself (the per-user data folder joined with `ViewRight` or `ViewRightDev`),
/// for the files that live directly under it (log, WebView2 profile).
pub(crate) fn root_path() -> Option<PathBuf> {
    root().ok().map(|root| root.root().to_path_buf())
}

/// The user's home folder, for the sidebar's Locations. `None` when the root could not be settled.
pub(crate) fn home_dir() -> Option<PathBuf> {
    root().ok().and_then(|_| dirs::home_dir())
}
