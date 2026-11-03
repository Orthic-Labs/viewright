//! `viewright-preview://` policy: the document kinds ViewRight previews and the response policy each
//! one is served under.
//!
//! The store, the token rules, the scheme handler and the `rightkit_preview_*` commands are
//! `rightkit-tauri-shell` 0.5.0 (`preview`, feature `host-services`). This file keeps only what the
//! app decides: the kind-to-CSP map, the store limits and which window may register documents.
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
use rightkit_tauri_shell::preview::{PreviewLimits, PreviewService, PreviewStore, MAX_TTL};
use rightkit_tauri_shell::ShellError;

/// The custom scheme (`http://viewright-preview.localhost/<token>` on Windows).
pub const SCHEME: &str = "viewright-preview";
/// Compiled MDX. Registered kind name; the renderer sends it as `kind`.
pub const KIND_MDX: &str = "mdx";
/// Interactive HTML. Registered kind name; the renderer sends it as `kind`.
pub const KIND_INTERACTIVE: &str = "interactive";

/// The only window that registers or revokes previews (the capability that grants the commands
/// names the same window).
const PREVIEW_WINDOWS: [&str; 1] = ["main"];

/// MDX runs compiler-produced local code with `new Function`, so `'unsafe-eval'` is needed, but only
/// inside this opaque-origin document: no network, no forms, no base override, data: assets only.
pub const MDX_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

/// Interactive HTML behaves like a browser tab for CDN-driven pages: http(s) scripts/styles/fonts
/// load. `viewright-site:` is granted for SUBRESOURCES only and `connect-src` omits it, so a page
/// may display files from its granted root but cannot read their bytes back. Keep in sync with the
/// `<meta>` copy in `src/documents/html/htmlInteractive.ts`.
pub const INTERACTIVE_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' viewright-site: blob: http: https:; style-src 'unsafe-inline' viewright-site: http: https:; img-src viewright-site: data: blob: http: https:; font-src viewright-site: data: http: https:; media-src viewright-site: data: blob: http: https:; connect-src http: https:; base-uri viewright-site:; form-action 'none'";

/// The preview store: the two kinds above under the shell's default size, total and count limits.
///
/// Token lifetime is the longest the shell accepts (seven days). ViewRight's own store had no
/// expiry (a token lived until revoked or the process ended); the shell's default of one hour would
/// 404 a long-open document's iframe on a webview-initiated reload, so the lifetime is raised.
pub fn new_store() -> Result<Arc<PreviewStore>, ShellError> {
    let store = PreviewStore::new([(KIND_MDX, MDX_CSP), (KIND_INTERACTIVE, INTERACTIVE_CSP)])?
        .with_limits(PreviewLimits {
            ttl: MAX_TTL,
            ..PreviewLimits::default()
        })?;
    Ok(Arc::new(store))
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
