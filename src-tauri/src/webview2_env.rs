//! Windows only: the WebView2 environment ViewRight sets before any webview exists.
//!
//! WebView2 reads its variables once, while its first controller is created, so `run()` calls
//! [`configure_profile`] before any plugin, window or thread exists.

use rightkit_tauri_shell::webview2_env::{self, ProfileEnv};

/// ViewRight's paper colour (`#F7F3EC`, `[r, g, b, a]`), so the first paint is not white.
/// `ProfileEnv::default_background_color` formats `[r, g, b, a]` as `AARRGGBB`; WebView2 rejects
/// any alpha other than `00` or `FF`.
const DEFAULT_BACKGROUND: [u8; 4] = [0xF7, 0xF3, 0xEC, 0xFF];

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_background_formats_opaque_paper_aarrggbb() {
        let profile = ProfileEnv::new().default_background_color(Some(DEFAULT_BACKGROUND));
        let planned = webview2_env::plan(&profile).expect("valid WebView2 profile");
        assert!(
            planned.iter().any(|(name, value)| {
                *name == webview2_env::ENV_DEFAULT_BACKGROUND_COLOR && value == "FFF7F3EC"
            }),
            "expected opaque FFF7F3EC background, got {planned:?}"
        );
    }
}
