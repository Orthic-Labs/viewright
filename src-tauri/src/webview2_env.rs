//! Windows only: the WebView2 environment ViewRight sets before any webview exists.
//!
//! WebView2 reads these variables once, while its first controller is created, so `run()` calls
//! [`configure_profile`] before any plugin, window or thread exists.
//!
//! The user-data folder goes through the shell's `webview2_env::apply` (rightkit-tauri-shell 0.5.0),
//! which validates it (absolute, no `..`) and sets `WEBVIEW2_USER_DATA_FOLDER`. The shell has no
//! first-paint background setting, so `WEBVIEW2_DEFAULT_BACKGROUND_COLOR` stays here.

use rightkit_tauri_shell::webview2_env::{self, ProfileEnv, ENV_USER_DATA_FOLDER};

/// Variable WebView2 reads for the colour painted before the first page (`AARRGGBB`).
#[cfg(target_os = "windows")]
const ENV_DEFAULT_BACKGROUND_COLOR: &str = "WEBVIEW2_DEFAULT_BACKGROUND_COLOR";
/// ViewRight's paper colour, so the first paint is not white.
#[cfg(target_os = "windows")]
const DEFAULT_BACKGROUND: &str = "FFF7F3EC";

/// Default background (`FFF7F3EC`) so the first paint is not white, and a per-app WebView2 user
/// data folder under the local app-data directory (unless the launcher already chose one).
#[cfg(target_os = "windows")]
pub(crate) fn configure_profile(app_name: &str) {
    if std::env::var(ENV_DEFAULT_BACKGROUND_COLOR)
        .map(|value| value.trim().is_empty())
        .unwrap_or(true)
    {
        // SAFETY: called at the start of `run()`, before Tauri spawns any threads; WebView2 reads
        // the variable once while its controller is created.
        unsafe {
            std::env::set_var(ENV_DEFAULT_BACKGROUND_COLOR, DEFAULT_BACKGROUND);
        }
    }

    // The shell's `apply` overwrites, so an existing value (a launcher's choice) is checked here.
    if std::env::var(ENV_USER_DATA_FOLDER)
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false)
    {
        return;
    }

    let Some(base) = crate::app_paths::data_local_dir() else {
        return;
    };
    let dir = base.join(app_name).join("webview2");
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    // A refused folder (relative path) leaves WebView2's own default in place.
    if let Err(error) = webview2_env::apply(&ProfileEnv::new().user_data_folder(dir)) {
        eprintln!("ViewRight: WebView2 user data folder not set ({error})");
    }
}
