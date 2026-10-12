//! Run-time test mode: one decision, made once at process start, that tells an app whether this
//! process was launched under test.
//!
//! The decision depends on two environment variables whose NAMES the app passes in:
//! * the service variable (set by the test launcher), and
//! * the isolated data-directory variable.
//!
//! `Off`: the service variable is unset or empty (the data-directory variable alone does nothing).
//! `On`: the service variable is non-empty and the data-directory variable is an absolute path to a
//! directory that exists or could be created.
//! `Refuse`: the service variable is set but the data directory is unset, empty, relative, or not
//! (and cannot become) a directory. The process then exits before it creates anything; it never
//! falls back to the real folders.
//!
//! The module holds no app types and no store code. An app picks between a real and a test
//! implementation of anything through [`select`].
//!
//! Compiled with the `test_mode_enabled` cfg (set by the app's build script from its own feature),
//! the module reads the environment. Without that cfg it is a constant `Off` that reads nothing and
//! contains none of the variable names, which the app only supplies under the same cfg.
#![cfg_attr(not(test_mode_enabled), allow(dead_code))]

use std::ffi::OsStr;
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

/// The pure decision. `service` and `data_dir` are the two variables' values; `ensure_dir` makes
/// the directory exist (or reports why it cannot), so the decision stays testable without a disk.
pub(crate) fn decide(
    vars: &Variables<'_>,
    service: Option<&str>,
    data_dir: Option<&OsStr>,
    ensure_dir: &dyn Fn(&Path) -> Result<(), String>,
) -> TestMode {
    if service.is_none_or(|value| value.trim().is_empty()) {
        return TestMode::Off;
    }
    let refuse = |why: &str| TestMode::Refuse {
        reason: format!("{} is set but {} {why}", vars.service, vars.data_dir),
    };
    let Some(raw) = data_dir else {
        return refuse("is not set");
    };
    if raw.is_empty() {
        return refuse("is empty");
    }
    let path = PathBuf::from(raw);
    if !path.is_absolute() {
        return refuse("is not an absolute path");
    }
    match ensure_dir(&path) {
        Ok(()) => TestMode::On { data_dir: path },
        Err(error) => refuse(&format!("cannot be used as a directory ({error})")),
    }
}

#[cfg(test_mode_enabled)]
static MODE: OnceLock<TestMode> = OnceLock::new();

#[cfg(test_mode_enabled)]
fn ensure_dir_on_disk(path: &Path) -> Result<(), String> {
    std::fs::create_dir_all(path).map_err(|error| error.to_string())?;
    if path.is_dir() {
        Ok(())
    } else {
        Err("not a directory".to_string())
    }
}

/// Decide once, from the real environment. On `Refuse` print one line to stderr and exit non-zero.
/// Call it before anything else in the process creates a window, file, log, plugin or credential
/// access.
#[cfg(test_mode_enabled)]
pub(crate) fn init_or_exit(product: &str, vars: &Variables<'_>) -> &'static TestMode {
    let mode = MODE.get_or_init(|| {
        decide(
            vars,
            std::env::var(vars.service).ok().as_deref(),
            std::env::var_os(vars.data_dir).as_deref(),
            &ensure_dir_on_disk,
        )
    });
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsString;

    #[test]
    fn decide_table() {
        let vars = Variables {
            service: "SVC_VAR",
            data_dir: "DIR_VAR",
        };
        let good = std::env::temp_dir().join("test-mode-good");
        let blocked = std::env::temp_dir().join("test-mode-blocked");
        let ensure = |path: &Path| {
            if path == blocked.as_path() {
                Err("denied".to_string())
            } else {
                Ok(())
            }
        };
        let some = |path: &Path| Some(path.as_os_str().to_owned());
        // (label, service, data dir, expected: "off" | "on" | "refuse")
        let cases: Vec<(&str, Option<&str>, Option<OsString>, &str)> = vec![
            ("service unset", None, some(&good), "off"),
            ("service unset, no dir", None, None, "off"),
            ("service empty", Some(""), some(&good), "off"),
            ("service blank", Some("  "), some(&good), "off"),
            ("service and dir", Some("svc"), some(&good), "on"),
            ("dir unset", Some("svc"), None, "refuse"),
            ("dir empty", Some("svc"), Some(OsString::new()), "refuse"),
            (
                "dir relative",
                Some("svc"),
                Some(OsString::from("relative/dir")),
                "refuse",
            ),
            ("dir cannot be made", Some("svc"), some(&blocked), "refuse"),
        ];
        for (label, service, dir, expected) in cases {
            let mode = decide(&vars, service, dir.as_deref(), &ensure);
            let got = match &mode {
                TestMode::Off => "off",
                TestMode::On { .. } => "on",
                TestMode::Refuse { .. } => "refuse",
            };
            assert_eq!(got, expected, "{label}: {mode:?}");
            match &mode {
                TestMode::On { data_dir } => {
                    assert_eq!(data_dir, &good, "{label}");
                    assert_eq!(
                        mode.status_line(),
                        format!("test mode: on, data dir {}", good.display())
                    );
                }
                TestMode::Off => assert_eq!(mode.status_line(), "test mode: off", "{label}"),
                TestMode::Refuse { reason } => {
                    assert!(
                        reason.contains("SVC_VAR") && reason.contains("DIR_VAR"),
                        "{label}"
                    );
                }
            }
        }
    }
}
