//! Where ViewRight keeps its own data: the `Orthic Labs/ViewRight` app root, resolved through
//! rightkit-daemon (`mode::roots`, `AppRoot`), plus the one-time move of an older install's data
//! into it.
//!
//! * **Root.** `<platform data dir>/Orthic Labs/ViewRight` (`ViewRightDev` for the `qa-native` and
//!   `bench-native` harness builds). Every store lives under it: `viewright.db`, `settings.json`,
//!   `settings-v2.json`, `license-clock.lock`, `logs/`, `pdf-bench/`, `webview2/`. A test run (`qa-native`
//!   builds, decided by `rightkit_daemon::mode`) puts the same layout inside its
//!   validated test root, `<root>/shared/apps/<folder>`, so a test run never reaches the real
//!   folders; the runner's binding file must name the app key `viewright`.
//! * **Migration.** The older install kept the same files in `<data dir>/ViewRight` (the flat,
//!   `without_org` AppDirs layout: macOS `~/Library/Application Support/ViewRight`, Windows
//!   `%APPDATA%\ViewRight`). Resolving the root moves that folder in through
//!   `AppRoot::migrate_from` (copy, byte-verify, commit a marker; the old folder is never
//!   modified or deleted) before any path is handed out, so no store can open ahead of it. Any
//!   migration error is final for the session: the error is kept, no path is returned, and the
//!   caller (`prepare`, first in `run()`) reports it and exits. There is no fallback to a fresh
//!   or in-memory store. A test run never reads the real old folder.
//! * **Not migrated.** Windows keeps its logs, bench artifacts and WebView2 profile in the *local*
//!   app data folder (`%LOCALAPPDATA%\ViewRight`), a second source `migrate_from` cannot take under
//!   the same marker. They are regenerable (diagnostic log capped at 4 MB, a WebView2 profile the
//!   settings mirror makes disposable); the old folder stays where it is, untouched.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

#[cfg(not(test))]
use rightkit_daemon::mode;
use rightkit_daemon::mode::AppId;
use rightkit_daemon::{AppRoot, AppRootError, Suite, SuiteError};

/// Folder name under `Orthic Labs` and the runner's binding key. The harness builds
/// (`qa-native`, `bench-native`) use the `ViewRightDev` folder so they never touch the installed
/// app's data; installed dev bundles use the real `ViewRight` data, as the installed app does. The
/// folder is keyed on the harness feature, never on the build profile.
#[cfg(any(feature = "qa-native", feature = "bench-native"))]
pub(crate) const APP: AppId = AppId::with_dir("viewright", "ViewRightDev");
#[cfg(not(any(feature = "qa-native", feature = "bench-native")))]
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
    /// Keeps a per-run temp suite (unit tests) alive for the process.
    _suite: Suite,
    root: AppRoot,
    /// The home folder of an isolated run (resolved once in `prepare`), `None` when the user's real
    /// home applies.
    home: Option<PathBuf>,
    #[cfg(not(test))]
    mode: &'static mode::Mode,
}

static STORAGE: OnceLock<Result<Storage, StorageError>> = OnceLock::new();

fn storage() -> &'static Result<Storage, StorageError> {
    STORAGE.get_or_init(resolve_storage)
}

/// The app root, with an older install's data already moved in. The first call resolves it (and
/// migrates); a failure is kept and returned by every later call.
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
    root().map(|_| ())
}

#[cfg(test)]
fn resolve_storage() -> Result<Storage, StorageError> {
    // A unit-test binary never asks the operating system: every folder is under one per-run temp
    // suite. This is a property of the build, not something each test has to remember.
    let suite = Suite::per_run_temp("viewright")?;
    let root = AppRoot::new(&suite, APP.dir_name())?;
    let home = Some(suite.root().join("home"));
    Ok(Storage {
        _suite: suite,
        root,
        home,
    })
}

#[cfg(not(test))]
fn resolve_storage() -> Result<Storage, StorageError> {
    // Decides release or test once (exits on a refused test launch) before any store, log or
    // credential exists. A build without the daemon `test-mode` feature (every ViewRight build) always answers release.
    let mode = mode::init_or_exit(&APP);
    let suite = mode::roots(&APP, mode)?.suite;
    let root = AppRoot::new(&suite, APP.dir_name())?;
    let home = resolve_isolated_home(mode)?;
    Ok(Storage {
        _suite: suite,
        root,
        home,
        mode,
    })
}

/// The home folder of an isolated run, resolved once while the app root is settled, or `None` when
/// the user's real home applies (a release run). Daemon `mode` stays the authority on whether this is
/// a test run; the published `AppDirs` canonical QA branch (`RIGHTKIT_QA_DATA_DIR` with the runner
/// binding, validated against the real per-user folders, `RIGHTKIT_QA_HOME` or ViewRight's historical
/// `RIGHTKIT_VIEWRIGHT_QA_HOME` for a separate bound home) supplies the home. A refused override is an
/// error, never a fallback to the real home.
#[cfg(not(test))]
fn resolve_isolated_home(mode: &mode::Mode) -> Result<Option<PathBuf>, StorageError> {
    if !mode.is_test() {
        return Ok(None);
    }
    #[cfg(feature = "qa-native")]
    {
        use rightkit_fs::app_dirs::{AppDirs, AppId as FsAppId, Options, Os};
        let app = FsAppId::new("ViewRight")
            .with_qa_app_id("viewright")
            .with_legacy_env(None, Some("RIGHTKIT_VIEWRIGHT_QA_HOME"));
        let opts = Options::new(Os::current())
            .dev(app_data_namespace() == "ViewRightDev")
            .qa_overrides(mode.is_test());
        let dirs = AppDirs::resolve_with_options(app, &opts).map_err(|error| {
            StorageError::new(format!("ViewRight's test home is refused: {error}"))
        })?;
        if dirs.isolated {
            return Ok(Some(dirs.home));
        }
    }
    // No isolated home: a test run never falls back to a raw path or the real home.
    Err(StorageError::new(
        "ViewRight's test run has no isolated home (no validated QA root)",
    ))
}

/// True for a test run (the daemon decided test mode) and in a unit-test binary; fails closed to
/// true when the root could not be settled, so a real resource is never picked.
#[allow(dead_code)] // Read only by builds that carry the test mode or both license back ends.
pub(crate) fn is_test_run() -> bool {
    #[cfg(test)]
    {
        true
    }
    #[cfg(not(test))]
    {
        match storage() {
            Ok(storage) => storage.mode.is_test(),
            Err(_) => true,
        }
    }
}

/// The folder that holds the app root, so callers that still join `app_data_namespace()` land on
/// the root itself. Transitional (bogusyogi/viewright#57): only `commands/settings.rs` still needs it,
/// because `SettingsStore::new` takes the parent folder and the namespace; it goes when
/// `rightkit-document-workspace` takes the root path.
fn root_parent() -> Option<PathBuf> {
    root()
        .ok()
        .and_then(|root| root.root().parent().map(Path::to_path_buf))
}

/// The folder holding the app root (the roaming data folder of the older layout).
pub(crate) fn data_dir() -> Option<PathBuf> {
    root_parent()
}

/// The app root folder itself (the per-user data folder joined with `ViewRight` or `ViewRightDev`),
/// for the files that live directly under it (log, bench artifacts, WebView2 profile).
pub(crate) fn root_path() -> Option<PathBuf> {
    root().ok().map(|root| root.root().to_path_buf())
}

/// The user's home folder, for the sidebar's Locations. Never the real home under test.
pub(crate) fn home_dir() -> Option<PathBuf> {
    let storage = storage().as_ref().ok()?;
    match &storage.home {
        Some(home) => Some(home.clone()),
        None => dirs::home_dir(),
    }
}

/// True when `home_dir` is not the user's real home (tests, or a run that named its own). Fails
/// closed: when the root could not be settled it answers true, so the real home is never listed.
pub(crate) fn home_is_isolated() -> bool {
    match storage().as_ref() {
        Ok(storage) => storage.home.is_some(),
        Err(_) => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every folder the app resolves under test is inside the per-run temp suite, so a test binary
    /// can never reach the user's real folders.
    #[test]
    fn app_root_stays_isolated() {
        let suite_root = storage()
            .as_ref()
            .expect("the unit-test root resolves")
            ._suite
            .root()
            .to_path_buf();
        assert!(suite_root.starts_with(std::env::temp_dir()));
        let resolved = [
            data_dir(),
            root_path(),
            home_dir(),
            db_path().ok(),
            Some(crate::logs::log_path()),
        ];
        for path in resolved {
            let path = path.expect("a folder is always resolved under test");
            assert!(
                path.starts_with(&suite_root),
                "{} is outside the test root {}",
                path.display(),
                suite_root.display()
            );
        }
        assert!(home_is_isolated());
        assert!(is_test_run());
    }
}
