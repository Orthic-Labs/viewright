//! Where ViewRight keeps its own data: the `Orthic Labs/ViewRight` app root, resolved through
//! rightkit-daemon (`mode::roots`, `AppRoot`), plus the one-time move of an older install's data
//! into it.
//!
//! * **Root.** `<platform data dir>/Orthic Labs/ViewRight` (`ViewRightDev` for the `qa-native` and
//!   `bench-native` harness builds). Every store lives under it: `viewright.db`, `settings.json`,
//!   `license-clock.lock`, `logs/`, `pdf-bench/`, `webview2/`. A test run (`dev-control` and
//!   `qa-native` builds, decided by `rightkit_daemon::mode`) puts the same layout inside its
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
use rightkit_daemon::{AppRoot, AppRootError, MigrationOutcome, Suite, SuiteError};

/// Folder name under `Orthic Labs` and the runner's binding key. The harness builds
/// (`qa-native`, `bench-native`) use the `ViewRightDev` folder so they never touch the installed
/// app's data; installed dev bundles use the real `ViewRight` data, as the installed app does. The
/// folder is keyed on the harness feature, never on `debug_assertions` (one dev profile for all).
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
    /// True for a test run, a QA root or a unit test: the folders are not the user's real ones.
    isolated: bool,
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
        isolated: true,
        home,
    })
}

#[cfg(not(test))]
fn resolve_storage() -> Result<Storage, StorageError> {
    // Decides release or test once (exits on a refused test launch) before any store, log or
    // credential exists. A build without the daemon `test-mode` feature always answers release.
    let mode = mode::init_or_exit(&APP);
    let suite = mode::roots(&APP, mode)?.suite;
    let isolated = mode.is_test();
    let root = AppRoot::new(&suite, APP.dir_name())?;
    let home = resolve_isolated_home(mode)?;
    if !isolated {
        // Before any store can open on the new root. A test run never reads the user's real old
        // folder.
        migrate_legacy(&root, &legacy_data_root()?)?;
    }
    Ok(Storage {
        _suite: suite,
        root,
        isolated,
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
    #[cfg(any(feature = "dev-control", feature = "qa-native"))]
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

/// The older install's data folder: `<data dir>/ViewRight` (`ViewRightDev` for the harness
/// builds), the flat AppDirs layout every earlier build used.
#[cfg_attr(test, allow(dead_code))]
fn legacy_data_root() -> Result<PathBuf, StorageError> {
    real_app_dirs().map(|dirs| dirs.data).ok_or_else(|| {
        StorageError::new(
            "ViewRight cannot locate its previous data folder, so it cannot rule out existing \
             data that must be moved first",
        )
    })
}

/// Copy the older install's folder into the app root and verify every byte. The old folder is
/// never modified or deleted. Any error stops startup: the caller opens no store.
fn migrate_legacy(root: &AppRoot, legacy: &Path) -> Result<MigrationOutcome, StorageError> {
    root.migrate_from(legacy).map_err(|error| {
        StorageError::new(format!(
            "ViewRight could not move its data from {} to {}: {error}. Nothing in the old folder \
             was changed or deleted, and no new database was opened.",
            legacy.display(),
            root.root().display()
        ))
    })
}

/// The real per-user folders of the older install's flat layout, with no test root and no QA
/// override. `None` when the OS cannot resolve them. Source of the migration.
#[cfg_attr(test, allow(dead_code))]
fn real_app_dirs() -> Option<rightkit_fs::app_dirs::AppDirs> {
    use rightkit_fs::app_dirs::{AppDirs, AppId as FsAppId, Options, Os};
    let opts = Options::new(Os::current()).dev(app_data_namespace() == "ViewRightDev");
    // `resolve_with_options` asks the OS for the real known folders first (Windows), then the
    // environment, as the owner documents; an override variable is never read here (no QA overrides).
    AppDirs::resolve_with_options(FsAppId::new("ViewRight").without_org(), &opts).ok()
}

/// The folder that holds the app root, so callers that still join `app_data_namespace()` land on
/// the root itself. Transitional (M6 A.7-A.10): `settings.rs`, `logs.rs`, `pdf_bench.rs` and
/// `webview2_env.rs` move to `AppRoot::path`/`data_dir`, and both resolvers are deleted with them.
fn root_parent() -> Option<PathBuf> {
    root()
        .ok()
        .and_then(|root| root.root().parent().map(Path::to_path_buf))
}

/// The folder holding the app root (the roaming data folder of the older layout).
pub(crate) fn data_dir() -> Option<PathBuf> {
    root_parent()
}

/// The folder holding the app root (the local data folder of the older layout).
pub(crate) fn data_local_dir() -> Option<PathBuf> {
    root_parent()
}

/// The cache folder the startup repair prepares: the shell's user cache root, or a folder inside the
/// app root when the run is isolated (test mode, QA root, unit test), so those never touch the
/// real cache. Tauri's HTTP plugin itself writes to Tauri's `app_cache_dir()` regardless of this
/// answer, so a test-mode run does not register the plugin (see `run()` in `lib.rs`).
pub(crate) fn cache_dir() -> Option<PathBuf> {
    let storage = storage().as_ref().ok()?;
    if storage.isolated {
        storage.root.data_dir("cache").ok()
    } else {
        rightkit_tauri_shell::startup_cache::user_cache_root()
    }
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

    fn dst() -> (Suite, AppRoot) {
        let suite = Suite::per_run_temp("vr-dst").unwrap();
        let root = AppRoot::new(&suite, "ViewRight").unwrap();
        (suite, root)
    }

    fn old_folder() -> Suite {
        let old = Suite::per_run_temp("vr-old").unwrap();
        std::fs::write(old.root().join("viewright.db"), b"database bytes").unwrap();
        std::fs::write(old.root().join("viewright.db-wal"), b"wal bytes").unwrap();
        std::fs::create_dir_all(old.root().join("logs")).unwrap();
        std::fs::write(old.root().join("logs").join("events.jsonl"), b"{}\n").unwrap();
        old
    }

    /// The two data-safety contracts of startup, in one case because neither has an E2E surface:
    /// (1) every folder the app resolves under test is inside the per-run temp suite, so a test
    /// binary can never reach the user's real folders; (2) the older install's data moves in only
    /// byte-verified, the old folder is never changed, and any error (a differing destination file,
    /// a symlink in the old folder) stops with no marker, so no store opens on a half-moved root.
    #[test]
    fn app_root_stays_isolated_and_migration_never_opens_a_store_on_error() {
        // (1) Isolation.
        let suite_root = storage()
            .as_ref()
            .expect("the unit-test root resolves")
            ._suite
            .root()
            .to_path_buf();
        assert!(suite_root.starts_with(std::env::temp_dir()));
        let resolved = [
            data_dir(),
            data_local_dir(),
            cache_dir(),
            home_dir(),
            Some(crate::persistence::db_path()),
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

        // (2a) A verified copy; the source keeps every file; a second start does nothing.
        let (_suite, root) = dst();
        let old = old_folder();
        let outcome = migrate_legacy(&root, old.root()).unwrap();
        assert!(matches!(
            outcome,
            MigrationOutcome::Migrated { files: 3, .. }
        ));
        for (rel, bytes) in [
            ("viewright.db", &b"database bytes"[..]),
            ("viewright.db-wal", &b"wal bytes"[..]),
            ("logs/events.jsonl", &b"{}\n"[..]),
        ] {
            assert_eq!(std::fs::read(root.path(rel).unwrap()).unwrap(), bytes);
        }
        assert_eq!(
            std::fs::read(old.root().join("viewright.db")).unwrap(),
            b"database bytes"
        );
        assert_eq!(std::fs::read_dir(old.root()).unwrap().count(), 3);
        std::fs::write(root.path("viewright.db").unwrap(), b"newer database").unwrap();
        assert_eq!(
            migrate_legacy(&root, old.root()).unwrap(),
            MigrationOutcome::AlreadyMigrated
        );
        assert_eq!(
            std::fs::read(root.path("viewright.db").unwrap()).unwrap(),
            b"newer database"
        );

        // (2b) A differing destination file stops the move and changes nothing.
        let (_suite_b, root_b) = dst();
        let old_b = old_folder();
        std::fs::write(
            root_b.root().join("viewright.db"),
            b"someone else's database",
        )
        .unwrap();
        let error = migrate_legacy(&root_b, old_b.root()).expect_err("a collision is an error");
        assert!(error.to_string().contains("no new database was opened"));
        assert_eq!(
            std::fs::read(root_b.root().join("viewright.db")).unwrap(),
            b"someone else's database"
        );
        assert_eq!(
            std::fs::read(old_b.root().join("viewright.db")).unwrap(),
            b"database bytes"
        );
        assert!(!root_b
            .root()
            .join(rightkit_daemon::MIGRATION_MARKER)
            .exists());

        // (2c) A symlink in the old folder stops the move with no marker.
        #[cfg(unix)]
        {
            let (_suite_c, root_c) = dst();
            let old_c = old_folder();
            std::os::unix::fs::symlink("/etc/hosts", old_c.root().join("link")).unwrap();
            assert!(migrate_legacy(&root_c, old_c.root()).is_err());
            assert!(!root_c
                .root()
                .join(rightkit_daemon::MIGRATION_MARKER)
                .exists());
            assert!(old_c.root().join("viewright.db").exists());
        }

        // (2d) No old folder is nothing to move.
        let (_suite_d, root_d) = dst();
        let missing = Suite::per_run_temp("vr-none")
            .unwrap()
            .root()
            .join("absent");
        assert_eq!(
            migrate_legacy(&root_d, &missing).unwrap(),
            MigrationOutcome::NothingToMigrate
        );
    }
}
