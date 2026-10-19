//! Run-time test mode for ViewRight: the decision and root validation live in the published
//! `rightkit_fs::test_mode` (`decide`, `validate_root`); this module only reads ViewRight's two
//! environment variables, holds the decided mode for the process, and keeps the `select` wrapper
//! that makes a unit-test binary always take the test side.
//!
//! Compiled with the `test_mode_enabled` cfg (set by `build.rs` from the `dev-control` feature,
//! which also enables `rightkit-fs/test-mode`), the decision reads the environment. Without that
//! cfg `current()` is a constant `Off` that reads nothing, and the app supplies no variable names.
#![cfg_attr(not(test_mode_enabled), allow(dead_code, unused_imports))]

use std::path::{Path, PathBuf};
#[cfg(test_mode_enabled)]
use std::sync::OnceLock;

/// What the process was launched as.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum TestMode {
    Off,
    On { data_dir: PathBuf },
    Refuse { reason: String },
}

/// The names of the two environment variables, supplied by the app.
pub(crate) struct Variables<'a> {
    pub service: &'a str,
    pub data_dir: &'a str,
}

impl TestMode {
    pub(crate) fn is_on(&self) -> bool {
        matches!(self, TestMode::On { .. })
    }

    /// The isolated data directory when test mode is on.
    // Unit-test builds resolve their folders to a per-process temp root instead.
    #[cfg_attr(test, allow(dead_code))]
    pub(crate) fn data_dir(&self) -> Option<&Path> {
        match self {
            TestMode::On { data_dir } => Some(data_dir),
            _ => None,
        }
    }

    /// The one startup line: `test mode: on, data dir <path>` or `test mode: off`.
    pub(crate) fn status_line(&self) -> String {
        match self {
            TestMode::Off => "test mode: off".to_string(),
            TestMode::On { data_dir } => format!("test mode: on, data dir {}", data_dir.display()),
            TestMode::Refuse { reason } => format!("test mode: refused, {reason}"),
        }
    }
}

/// The app key the runner writes into `.rightkit-app.json` (ViewRight's QA tests pass "viewright");
/// `validate_root` compares the binding's `app` string to this exactly (`check_binding`).
#[cfg(test_mode_enabled)]
const APP_ID: &str = "viewright";

#[cfg(test_mode_enabled)]
static MODE: OnceLock<TestMode> = OnceLock::new();

/// Ask the published decision about the real environment and map its answer onto [`TestMode`].
/// The service variable is the activation; the data-directory variable is the root.
#[cfg(test_mode_enabled)]
fn decide_from_environment(vars: &Variables<'_>) -> TestMode {
    use rightkit_fs::test_mode::{decide, Decision, Request};

    let activated = std::env::var(vars.service)
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false);
    let root = std::env::var_os(vars.data_dir).map(PathBuf::from);
    // The real per-user folders the isolated root may never overlap.
    let namespace = crate::app_paths::app_data_namespace();
    let protected: Vec<PathBuf> = crate::app_paths::real_bases()
        .into_iter()
        .map(|base| base.join(namespace))
        .collect();
    let request = Request {
        app_id: APP_ID,
        activated,
        root: root.as_deref(),
        protected_paths: &protected,
    };
    match decide(&request) {
        Ok(Decision::Release) => TestMode::Off,
        Ok(Decision::Test(validated)) => TestMode::On {
            data_dir: validated.path().to_path_buf(),
        },
        Err(refusal) => TestMode::Refuse {
            reason: format!("{} / {}: {refusal}", vars.service, vars.data_dir),
        },
    }
}

/// Decide once, from the real environment. On `Refuse` print one line to stderr and exit with
/// status 2. Call it before anything else in the process creates a window, file, log, plugin or
/// credential access.
#[cfg(test_mode_enabled)]
pub(crate) fn init_or_exit(product: &str, vars: &Variables<'_>) -> &'static TestMode {
    let mode = MODE.get_or_init(|| decide_from_environment(vars));
    if let TestMode::Refuse { .. } = mode {
        eprintln!("{product}: {}", mode.status_line());
        std::process::exit(2);
    }
    mode
}

/// The decision made at start. Panics if `init_or_exit` has not run: an unmade decision must never
/// quietly mean "use the real folders".
#[cfg(test_mode_enabled)]
pub(crate) fn current() -> &'static TestMode {
    MODE.get()
        .expect("test_mode::init_or_exit must run before the first use")
}

/// A build without the run-time test mode is always `Off`.
#[cfg(not(test_mode_enabled))]
pub(crate) fn current() -> &'static TestMode {
    static OFF: TestMode = TestMode::Off;
    &OFF
}

/// Choose between a real and a test implementation of anything, keyed on the decision. A unit-test
/// binary always takes the test side, so it can never reach a real resource.
pub(crate) fn select<T>(real: impl FnOnce() -> T, test: impl FnOnce() -> T) -> T {
    if cfg!(test) || current().is_on() {
        test()
    } else {
        real()
    }
}
