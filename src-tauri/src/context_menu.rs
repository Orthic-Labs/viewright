//! Windows/WebView2: ViewRight's native context-menu items for its HTML previews, plus the
//! new-window routing the shell has no counterpart for.
//!
//! * The preview-menu graft goes through the shell's composed handler
//!   (`rightkit_tauri_shell::webview2_menu`, 0.5.0): the shell owns the single native
//!   `ContextMenuRequested` handler, the menu-item plumbing and the order of its stages (DevTools
//!   filter, app graft, hiding rule); ViewRight supplies which frames it claims, which engine items
//!   go and which items are added. On the editable previews (the `viewright-preview` origin, or
//!   `about:srcdoc` for the Safe viewer) and on served web pages (the live URL preview) the engine's
//!   new-window items and empty submenus are dropped and "Open link in ViewRight tab" / "Open link
//!   in browser" are added on links; "View source" is added on the editable previews only (the
//!   frontend reveals the element the in-iframe bridge captured on right-click). ViewRight's own UI
//!   is never touched.
//! * [`route_new_windows_to_tabs`] stays local, see `docs/rightkit-exceptions/README.md`
//!   (`m1-context-menu`).
//! * The shell's webview hardening is on (`lib.rs`, `host_windows_plugin`). It hides the engine menu in
//!   the main webview and lets this graft's items show; its DOM script runs in the top frame only, so
//!   the preview iframe's right-click reaches the native menu and the in-iframe bridge. Browser
//!   accelerator keys are turned off by `Hardening::disable_browser_accelerators`, which replaced the
//!   local switch that used to live here.

use crate::logs::note_failure;
use rightkit_tauri_shell::webview2_menu::{
    classify_frame, install_context_menu, is_http_url, ContextMenuConfig, CustomItem, FrameKind,
    LINK_NEW_WINDOW_ITEM_NAMES,
};
use tauri::Emitter;

/// URI prefixes of ViewRight's own editable disk previews: the `viewright-preview` origin
/// (`http://viewright-preview.localhost/` on WebView2, `viewright-preview://` elsewhere). The shell
/// also counts `about:srcdoc` (the Safe viewer) as editable, and tests the prefixes BEFORE the
/// generic http(s) rule, because the WebView2 form of the preview origin is an `http://` URL that
/// would otherwise be mistaken for a live web preview.
const EDITABLE_PREVIEW_PREFIXES: [&str; 3] = [
    "viewright-preview://",
    "http://viewright-preview.localhost/",
    "https://viewright-preview.localhost/",
];

fn classify(frame_uri: &str) -> FrameKind {
    classify_frame(frame_uri, &EDITABLE_PREVIEW_PREFIXES)
}

/// The graft for one window: the shell's decision table plus ViewRight's three items.
fn preview_menu(app: tauri::AppHandle) -> ContextMenuConfig {
    let tab_app = app.clone();
    let browser_app = app.clone();
    let source_app = app;
    ContextMenuConfig::new(classify)
        // A detached WebView2 window has no place in ViewRight's tab model, and a built-in "new tab"
        // would duplicate ours.
        .remove_items(&LINK_NEW_WINDOW_ITEM_NAMES)
        // "Open link in new tab" keeps the user in ViewRight. In an editable preview the link URI is
        // unreliable (a relative href resolves against `about:srcdoc`), so the frontend opens the
        // href the in-iframe bridge captured; a served web page routes its absolute URL directly.
        .item(
            CustomItem::new("Open link in ViewRight tab", move |context| {
                if context.kind == FrameKind::Editable {
                    note_failure(
                        "menu_choice_not_sent",
                        tab_app.emit("viewright:context-open-link-tab", ()),
                    );
                } else if is_http_url(&context.link_uri) {
                    note_failure(
                        "menu_choice_not_sent",
                        tab_app.emit("viewright:open-url", context.link_uri.clone()),
                    );
                }
            })
            .on_link(),
        )
        // The explicit escape hatch for real external URLs.
        .item(
            CustomItem::new("Open link in browser", move |context| {
                if context.kind == FrameKind::Editable {
                    note_failure(
                        "menu_choice_not_sent",
                        browser_app.emit("viewright:context-open-link-external", ()),
                    );
                } else if is_http_url(&context.link_uri) {
                    note_failure(
                        "browser_not_opened",
                        rightkit_tauri_shell::opener::open_checked(
                            &rightkit_tauri_shell::opener::SystemOpener,
                            context.link_uri.trim_start(),
                        ),
                    );
                }
            })
            .on_link(),
        )
        .item(
            CustomItem::new("View source", move |_context| {
                note_failure(
                    "menu_choice_not_sent",
                    source_app.emit("viewright:context-view-source", ()),
                );
            })
            .frames(&[FrameKind::Editable]),
        )
}

/// Route new-window requests — `target="_blank"`, middle-click, and the native "open in new window"
/// menu item — to match ViewRight's link policy instead of letting WebView2 spawn a detached window:
/// http(s) URLs become VR web tabs (`viewright:open-url`). Explicit browser escape lives in the
/// native context menu item above. `SetHandled(true)` prevents unmanaged WebView2 windows.
pub fn route_new_windows_to_tabs(window: &tauri::WebviewWindow, app: tauri::AppHandle) {
    rightkit_tauri_shell::windows::route_new_windows_with(window, move |url| {
        let ours = is_http_url(url);
        if ours {
            note_failure("open_url_not_sent", app.emit("viewright:open-url", url));
        }
        ours
    });
}

/// One entry point for `lib.rs`: the preview context menu and the new-window routing, for one window. No-op off Windows.
pub fn install(window: &tauri::WebviewWindow, app: tauri::AppHandle) {
    if let Err(error) = install_context_menu(window, preview_menu(app.clone())) {
        crate::logs::record_detail(
            "preview_context_menu_not_installed",
            rightkit_logs::Level::Error,
            error.to_string(),
        );
    }
    route_new_windows_to_tabs(window, app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_origins_are_editable_and_lookalikes_are_ordinary_web_pages() {
        for frame in [
            "about:srcdoc",
            "viewright-preview://localhost/abc",
            "http://viewright-preview.localhost/abc",
            "https://viewright-preview.localhost/abc",
        ] {
            assert_eq!(classify(frame), FrameKind::Editable, "{frame}");
        }
        assert_eq!(classify("https://example.com/page"), FrameKind::Web);
        assert_eq!(
            classify("http://viewright-preview.localhost.evil.test/abc"),
            FrameKind::Web
        );
        assert_eq!(classify(""), FrameKind::Other);
        assert_eq!(classify("tauri://localhost/index.html"), FrameKind::Other);
    }
}
