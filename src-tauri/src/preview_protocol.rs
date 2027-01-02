//! `viewright-preview://` policy: which scheme names ViewRight previews are served on and which
//! window may register documents.
//!
//! The document kinds and their response policies, the store, the token rules, the scheme handler
//! and the `rightkit_preview_*` commands are `rightkit-tauri-shell` (`preview`, feature
//! `host-services`).
//!
//! # Why a separate origin
//!
//! A `srcdoc` iframe inherits the embedding window's CSP, so previewing user content that needs
//! `'unsafe-eval'` (MDX) or remote `http(s)` scripts (interactive HTML) would force the *main* window
//! to allow both. Serving each preview from its own scheme gives it its own response CSP and leaves
//! the main window strict (see `tauri.conf.json`). The iframe keeps `sandbox="allow-scripts"` (never
//! `allow-same-origin`), so the document runs in an opaque origin and cannot reach the app or IPC.

use std::sync::Arc;

use rightkit_tauri_shell::host::ServiceTrust;
use rightkit_tauri_shell::preview::{document_preview_store, PreviewService, PreviewStore};
use rightkit_tauri_shell::ShellError;

/// Interactive HTML. Registered kind name; the renderer sends it as `kind`.
pub use rightkit_tauri_shell::preview::KIND_INTERACTIVE;

/// The custom scheme (`http://viewright-preview.localhost/<token>` on Windows).
pub const SCHEME: &str = "viewright-preview";
/// The site-root subresource scheme (`site_root`), which the interactive policy grants.
pub const SITE_SCHEME: &str = "viewright-site";

/// The only window that registers or revokes previews (the capability that grants the commands
/// names the same window).
const PREVIEW_WINDOWS: [&str; 1] = ["main"];

/// The preview store: the shell's document-preview preset (compiled MDX and interactive HTML, each
/// under its own policy, seven-day tokens) for ViewRight's site scheme.
pub fn new_store() -> Result<Arc<PreviewStore>, ShellError> {
    document_preview_store(SITE_SCHEME).map(Arc::new)
}

/// Who may call `rightkit_preview_register` / `_revoke` / `_revoke_all`.
pub fn trust() -> ServiceTrust {
    ServiceTrust::for_labels(PREVIEW_WINDOWS).with_actions(["register", "revoke"])
}

/// The host service behind the `rightkit_preview_*` commands, over the managed store. Register it
/// in the app's one `HostServices` builder under `ServiceId::PREVIEW` with [`trust`].
pub fn host_service(app: &tauri::AppHandle) -> Result<PreviewService, ShellError> {
    use tauri::Manager;
    let store = app.state::<Arc<PreviewStore>>().inner().clone();
    PreviewService::new(store, SCHEME)
}
