//! DevTools for an opened HTML document (decision D2: the only content DevTools in the suite).
//!
//! The HTML preview stays an iframe inside the main webview (find, context menu, the edit bridge
//! and Ctrl+F relay all travel by `postMessage` between that iframe and the app). DevTools opens
//! the same registered preview in a separate content window, `html-content-inspect`, and opens that
//! window's inspector through `rightkit_tauri_shell::devtools::open_content_devtools`.
//!
//! # Why the content window has no IPC
//!
//! * No capability names the window (`capabilities/*.json` match `main` and `print-preview` only).
//! * The app declares an application ACL manifest (`build.rs`), so even a local-origin page could
//!   invoke no app command without an `allow-*` permission.
//! * The window loads `viewright-preview://` (`http://viewright-preview.localhost` on Windows), which
//!   is not Tauri's local origin.
//! * The shell's DevTools gate (`lib.rs`, `ContentWebview`) refuses to start the app if a
//!   capability ever applies to this label. The main webview can never be registered.
//!
//! The window is served under the preview kind's own response CSP, exactly like the iframe.

use std::sync::Arc;

use rightkit_tauri_shell::preview::{preview_url, PreviewStore};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl};

use crate::preview_protocol::{KIND_INTERACTIVE, SCHEME};

/// Label of the content window and its webview. Registered with the shell's DevTools gate in
/// `lib.rs`. One inspector at a time: opening another document replaces it.
pub const CONTENT_LABEL: &str = "html-content-inspect";

static OPEN: tokio::sync::Mutex<Option<String>> = tokio::sync::Mutex::const_new(None);

/// Retire the inspector for this registration. Late cleanup cannot close its replacement.
#[tauri::command]
pub async fn close_html_devtools(app: AppHandle, token: String) -> Result<(), String> {
    let mut inspected_token = OPEN.lock().await;
    if inspected_token.as_deref() == Some(token.as_str()) {
        if let Some(window) = app.get_webview_window(CONTENT_LABEL) {
            window.destroy().map_err(|error| error.to_string())?;
        }
        *inspected_token = None;
    }
    Ok(())
}

/// Open the document registered under `token` in the content window and open its DevTools.
/// Create the WebView2 window off the UI thread so its initialization can dispatch UI events.
#[tauri::command]
pub async fn open_html_devtools(
    app: AppHandle,
    token: String,
    store: State<'_, Arc<PreviewStore>>,
) -> Result<(), String> {
    // Concurrent requests replace the same labelled window. Finish one replacement at a time.
    let mut inspected_token = OPEN.lock().await;
    // Only a live interactive-HTML registration may be inspected (never MDX, never an expired,
    // revoked or unknown token).
    if store.kind_of(&token).as_deref() != Some(KIND_INTERACTIVE) {
        return Err("The HTML preview is no longer open".into());
    }
    let url = Url::parse(&preview_url(SCHEME, &token)).map_err(|e| e.to_string())?;
    if let Some(existing) = app.get_webview_window(CONTENT_LABEL) {
        if inspected_token.as_deref() == Some(token.as_str()) {
            existing.unminimize().map_err(|e| e.to_string())?;
            existing.set_focus().map_err(|e| e.to_string())?;
            return rightkit_tauri_shell::devtools::open_content_devtools(&app, CONTENT_LABEL)
                .map_err(|e| e.to_string());
        }
        existing.destroy().map_err(|e| e.to_string())?;
    }
    *inspected_token = None;
    let navigation_token = token.clone();
    let document_url = url.clone();
    let registrations = Arc::clone(store.inner());
    let window =
        rightkit_tauri_shell::windows::builder(&app, CONTENT_LABEL, WebviewUrl::External(url))
            .on_navigation(move |destination| {
                // Fragment links stay within this document. Recheck eligibility on every navigation.
                let mut document = destination.clone();
                document.set_fragment(None);
                document == document_url
                    && registrations.kind_of(&navigation_token).as_deref() == Some(KIND_INTERACTIVE)
            })
            .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
            .title("HTML DevTools")
            .inner_size(1000.0, 700.0)
            .visible(true)
            .build()
            .map_err(|e| e.to_string())?;
    if let Err(error) = rightkit_tauri_shell::devtools::open_content_devtools(&app, CONTENT_LABEL) {
        window.destroy().map_err(|cleanup| {
            format!("{error}; could not close the HTML inspector window: {cleanup}")
        })?;
        return Err(error.to_string());
    }
    *inspected_token = Some(token);
    Ok(())
}
