//! Windows only: the WebView2 environment variables ViewRight sets before any webview exists.
//!
//! Restored app code (rightkit#386): the published `rightkit-tauri-shell` 0.4.0 has no
//! `webview2_env` module. This is the pre-port `configure_webview2_profile`, moved out of `lib.rs`.
//! WebView2 reads both variables once, while its first controller is created, so `run()` calls
//! [`configure_profile`] before any plugin, window or thread exists.

/// Default background (`FFF7F3EC`) so the first paint is not white, and a per-app WebView2 user
/// data folder under the local app-data directory (unless the launcher already chose one).
#[cfg(target_os = "windows")]
pub(crate) fn configure_profile(app_name: &str) {
    if std::env::var("WEBVIEW2_DEFAULT_BACKGROUND_COLOR")
        .map(|value| value.trim().is_empty())
        .unwrap_or(true)
    {
        // Read once by WebView2 while its controller is created.
        unsafe {
            std::env::set_var("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FFF7F3EC");
        }
    }

    if std::env::var("WEBVIEW2_USER_DATA_FOLDER")
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false)
    {
        return;
    }

    let base = crate::app_paths::data_local_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join(app_name);
    let dir = base.join("webview2");

    if std::fs::create_dir_all(&dir).is_ok() {
        // SAFETY: called at the very start of `run()`, before Tauri spawns any threads.
        // `set_var` is UB only when called concurrently with readers on other threads.
        unsafe {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", dir);
        }
    }
}
