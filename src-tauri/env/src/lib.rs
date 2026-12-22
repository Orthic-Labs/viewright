//! The app's environment owner: the only crate that reads the process environment.

/// The value of one environment variable; `None` when it is unset or not valid UTF-8.
pub fn var(name: &str) -> Option<String> {
    std::env::var(name).ok()
}
