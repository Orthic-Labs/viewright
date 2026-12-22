//! Windows only: the WebView2 environment ViewRight sets before any webview exists.
//!
//! WebView2 reads its variables once, while its first controller is created, so `run()` calls
//! [`configure_profile`] before any plugin, window or thread exists.

use rightkit_tauri_shell::webview2_env::{self, ProfileEnv};

/// ViewRight's paper colour (alpha first), so the first paint is not white.
const DEFAULT_BACKGROUND: [u8; 4] = [0xFF, 0xF7, 0xF3, 0xEC];

/// The first-paint colour, and a per-app WebView2 folder under the local app-data directory unless
/// the launcher already chose one.
pub(crate) fn configure_profile() {
    let mut profile = ProfileEnv::new()
        .default_background_color(Some(DEFAULT_BACKGROUND))
        .keep_existing_user_data_folder(true);
    if let Some(root) = crate::app_paths::root_path() {
        profile = profile.user_data_folder(root.join("webview2"));
    }
    if let Err(error) = webview2_env::apply(&profile) {
        eprintln!("ViewRight: WebView2 profile not set ({error})");
    }
}
