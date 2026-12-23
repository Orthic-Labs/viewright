//! DevTools for an opened HTML document (decision D2: the only content DevTools in the suite).
//!
//! The HTML preview stays an iframe inside the main webview (find, context menu, the edit bridge
//! and Ctrl+F relay all travel by `postMessage` between that iframe and the app). DevTools opens
//! the same registered preview in a separate content window, `html-content-inspect`, and opens that
//! window's inspector. The window, its navigation gate and the one-at-a-time state are
//! `rightkit_tauri_shell::devtools::ContentInspector`.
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

use rightkit_tauri_shell::devtools::{ContentInspector, InspectorConfig};
use rightkit_tauri_shell::preview::PreviewStore;
use tauri::{AppHandle, State};

use crate::preview_protocol::{KIND_INTERACTIVE, SCHEME};

/// Label of the content window and its webview. Registered with the shell's DevTools gate in
/// `lib.rs`. One inspector at a time: opening another document replaces it.
pub const CONTENT_LABEL: &str = "html-content-inspect";

static INSPECTOR: ContentInspector = ContentInspector::new(InspectorConfig {
    label: CONTENT_LABEL,
    scheme: SCHEME,
    kind: KIND_INTERACTIVE,
    title: "HTML DevTools",
    size: (1000.0, 700.0),
    closed_message: "The HTML preview is no longer open",
});

/// Retire the inspector for this registration. Late cleanup cannot close its replacement.
#[tauri::command]
pub async fn close_html_devtools(app: AppHandle, token: String) -> Result<(), String> {
    INSPECTOR.close(&app, &token).await
}

/// Open the document registered under `token` in the content window and open its DevTools.
#[tauri::command]
pub async fn open_html_devtools(
    app: AppHandle,
    token: String,
    store: State<'_, Arc<PreviewStore>>,
) -> Result<(), String> {
    INSPECTOR.open(&app, store.inner(), token).await
}
