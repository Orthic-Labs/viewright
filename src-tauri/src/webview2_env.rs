//! Windows only: the WebView2 environment ViewRight sets before any webview exists.
//!
//! WebView2 reads these variables once, while its first controller is created, so `run()` calls
//! [`configure_profile`] before any plugin, window or thread exists. The shell's
//! `webview2_env::apply` validates the user-data folder (absolute, no `..`), creates it and sets
//! `WEBVIEW2_USER_DATA_FOLDER` and `WEBVIEW2_DEFAULT_BACKGROUND_COLOR`.

use rightkit_tauri_shell::webview2_env::{self, ProfileEnv, ENV_DEFAULT_BACKGROUND_COLOR};

/// ViewRight's paper colour (`FFF7F3EC`, RGBA `F7 F3 EC FF`), so the first paint is not white.
#[cfg(target_os = "windows")]
const DEFAULT_BACKGROUND: [u8; 4] = [0xF7, 0xF3, 0xEC, 0xFF];

/// Default background so the first paint is not white (unless the launcher already chose one), and
/// a per-app WebView2 user data folder under the local app-data directory (unless the launcher
/// already chose one).
#[cfg(target_os = "windows")]
pub(crate) fn configure_profile(app_name: &str) {
    let launcher_background = std::env::var(ENV_DEFAULT_BACKGROUND_COLOR)
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false);
    let mut profile = ProfileEnv::new()
        .default_background_color((!launcher_background).then_some(DEFAULT_BACKGROUND))
        .keep_existing_user_data_folder(true);
    if let Some(base) = crate::app_paths::data_local_dir() {
        profile = profile.user_data_folder(base.join(app_name).join("webview2"));
    }
    // A refused folder (relative path) leaves WebView2's own default in place.
    if let Err(error) = webview2_env::apply(&profile) {
        eprintln!("ViewRight: WebView2 environment not set ({error})");
    }
}
