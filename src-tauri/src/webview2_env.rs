//! Windows only: the WebView2 environment ViewRight sets before any webview exists.
//!
//! WebView2 reads its variables once, while its first controller is created, so `run()` calls
//! [`configure_profile`] before any plugin, window or thread exists.

use rightkit_tauri_shell::webview2_env::{self, ProfileEnv};

/// Opaque RGB colour whose alpha channel is fixed to `0xFF` at compile time.
/// `ProfileEnv::default_background_color` expects `[r, g, b, a]` and formats `AARRGGBB`;
/// WebView2 rejects any alpha other than `00` or `FF`, so making alpha non-configurable
/// prevents ARGB/RGBA channel-order bugs at the type level.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct OpaqueRgb {
    r: u8,
    g: u8,
    b: u8,
}

impl OpaqueRgb {
    const fn to_rgba(self) -> [u8; 4] {
        [self.r, self.g, self.b, 0xFF]
    }
}

/// ViewRight's paper colour (`#F7F3EC`), so the first paint is not white.
const DEFAULT_BACKGROUND: OpaqueRgb = OpaqueRgb {
    r: 0xF7,
    g: 0xF3,
    b: 0xEC,
};

/// A control reached with Tab shows its `title` in a window of its own, which hiding the app window
/// does not hide: a hidden test session flashed labels on the screen of the person at the computer.
/// The last `--disable-features` wins, so wry's own three are repeated.
const HIDDEN_SESSION_ARG: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,KeyboardAccessibleTooltip";

/// The first-paint colour, and a per-app WebView2 folder under the local app-data directory unless
/// the launcher already chose one.
pub(crate) fn configure_profile() {
    let mut profile = ProfileEnv::new()
        .default_background_color(Some(DEFAULT_BACKGROUND.to_rgba()))
        .keep_existing_user_data_folder(true);
    if let Some(root) = crate::app_paths::root_path() {
        profile = profile.user_data_folder(root.join("webview2"));
    }
    if rightkit_tauri_shell::startup_extension::hidden() {
        profile = profile.arg(HIDDEN_SESSION_ARG);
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
        let profile =
            ProfileEnv::new().default_background_color(Some(DEFAULT_BACKGROUND.to_rgba()));
        let planned = webview2_env::plan(&profile).expect("valid WebView2 profile");
        assert!(
            planned.iter().any(|(name, value)| {
                *name == webview2_env::ENV_DEFAULT_BACKGROUND_COLOR && value == "FFF7F3EC"
            }),
            "expected opaque FFF7F3EC background, got {planned:?}"
        );
    }
}
