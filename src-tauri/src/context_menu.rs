//! Windows/WebView2: ViewRight's words for the shell's preview menu.
//!
//! The behaviour is `rightkit_tauri_shell::webview2_menu::install_preview_menu`: on the editable
//! previews (the `viewright-preview` origin, or `about:srcdoc` for the Safe viewer) and on served web
//! pages the engine's new-window items are replaced by "open in a tab" / "open in browser", "view
//! source" is added on the editable previews, ViewRight's own UI is never touched, and new-window
//! requests become ViewRight tabs. This file supplies the scheme, the event prefix and the labels.
//!
//! The shell's webview hardening is on (`lib.rs`, `host_windows_plugin`). It hides the engine menu in
//! the main webview and lets this menu's items show; its DOM script runs in the top frame only, so
//! the preview iframe's right-click reaches the native menu and the in-iframe bridge. Browser
//! accelerator keys are turned off by `Hardening::disable_browser_accelerators`.

use rightkit_tauri_shell::webview2_menu::{install_preview_menu, PreviewMenu};

const PREVIEW_MENU: PreviewMenu<'static> = PreviewMenu {
    scheme: crate::preview_protocol::SCHEME,
    event_prefix: "viewright",
    open_tab_label: "Open link in ViewRight tab",
    open_browser_label: "Open link in browser",
    view_source_label: "View source",
};

/// The preview context menu and the new-window routing, for one window. No-op off Windows.
pub fn install(window: &tauri::WebviewWindow) {
    let installed = install_preview_menu(window, &PREVIEW_MENU, |code, error| {
        crate::logs::note_failure(code, Err::<(), _>(error));
    });
    if let Err(error) = installed {
        crate::logs::record_detail(
            "preview_context_menu_not_installed",
            rightkit_logs::Level::Error,
            error.to_string(),
        );
    }
}
