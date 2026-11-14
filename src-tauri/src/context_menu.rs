//! Windows/WebView2: ViewRight's native context-menu items for its HTML previews, plus the
//! per-window new-window routing.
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
//! * The new-window routing is the shell's `windows::route_new_windows_with` (0.8.2) and the
//!   browser-accelerator switch is the shell's `disable_browser_accelerators`.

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
                    let _ = tab_app.emit("viewright:context-open-link-tab", ());
                } else if is_http_url(&context.link_uri) {
                    let _ = tab_app.emit("viewright:open-url", context.link_uri.clone());
                }
            })
            .on_link(),
        )
        // The explicit escape hatch for real external URLs.
        .item(
            CustomItem::new("Open link in browser", move |context| {
                if context.kind == FrameKind::Editable {
                    let _ = browser_app.emit("viewright:context-open-link-external", ());
                } else if is_http_url(&context.link_uri) {
                    let _ = rightkit_tauri_shell::opener::open_checked(
                        &rightkit_tauri_shell::opener::SystemOpener,
                        context.link_uri.trim_start(),
                    );
                }
            })
            .on_link(),
        )
        .item(
            CustomItem::new("View source", move |_context| {
                let _ = source_app.emit("viewright:context-view-source", ());
            })
            .frames(&[FrameKind::Editable]),
        )
}

/// One entry point for `lib.rs`: the preview context menu, the browser-accelerator switch (the shell's) and the
/// new-window routing, for one window. No-op off Windows.
pub fn install(window: &tauri::WebviewWindow, app: tauri::AppHandle) {
    if let Err(error) = install_context_menu(window, preview_menu(app.clone())) {
        eprintln!("ViewRight: preview context menu not installed ({error})");
    }
    // ViewRight owns Ctrl+R / F5 / Ctrl+P / Ctrl+F in JS and the engine acts on them below page JS
    // (Ctrl+R reloaded the whole app), so the engine's accelerator keys go off for the window.
    rightkit_tauri_shell::disable_browser_accelerators(window);
    // Route new-window requests (`target="_blank"`, middle-click, the native "open in new window"
    // item) to match ViewRight's link policy instead of a detached WebView2 window: http(s) URLs
    // become VR web tabs (`viewright:open-url`) and count as handled; anything else is left to the
    // engine. Per window, so the HTML inspector window keeps opening links in the system browser.
    rightkit_tauri_shell::windows::route_new_windows_with(window, move |url| {
        if is_http_url(url) {
            let _ = app.emit("viewright:open-url", url);
            true
        } else {
            false
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_origins_are_editable_before_the_generic_web_rule() {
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
