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
/// may display files from its granted root but cannot read their bytes back. RightKit's
/// `packages/html-editor/src/documents/html/htmlInteractive.ts` carries the same text as a `<meta>`
/// for a page shown outside this protocol: change both together.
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

#[cfg(test)]
mod tests {
    use super::*;
    use rightkit_tauri_shell::preview::serve_preview_request;
    use tauri::http::{header, Request, StatusCode};

    /// The response policy the app decided for a kind, as the served document carries it.
    fn served_csp(store: &PreviewStore, kind: &str) -> String {
        let token = store.register(kind, "<p>hi</p>".into()).unwrap();
        let request = Request::builder()
            .uri(format!("{SCHEME}://localhost/{token}"))
            .body(Vec::new())
            .unwrap();
        let response = serve_preview_request(store, &request);
        assert_eq!(response.status(), StatusCode::OK);
        response
            .headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .unwrap()
            .to_str()
            .unwrap()
            .to_string()
    }

    #[test]
    fn each_preview_kind_is_served_under_its_own_policy_and_no_other_kind_is_served() {
        let store = new_store().unwrap();

        let mdx = served_csp(&store, KIND_MDX);
        assert_eq!(mdx, MDX_CSP);
        assert!(
            !mdx.contains("http:") && !mdx.contains("https:"),
            "compiled MDX may run eval, so it reaches nothing outside"
        );

        let interactive = served_csp(&store, KIND_INTERACTIVE);
        assert_eq!(interactive, INTERACTIVE_CSP);
        assert!(!interactive.contains("'unsafe-eval'"));
        let connect = interactive
            .split(';')
            .map(str::trim)
            .find(|part| part.starts_with("connect-src "))
            .expect("a connect-src of its own");
        assert!(
            !connect.contains("viewright-site"),
            "a page may show files of its site root but not read their bytes: {connect}"
        );

        assert!(store.register("other", "x".into()).is_err());
    }

    #[test]
    fn only_the_main_window_may_register_or_revoke() {
        let trust = trust();
        assert!(trust.trusts_label("main"));
        assert!(!trust.trusts_label("print-preview"));
        assert!(!trust.trusts_label(crate::html_devtools::CONTENT_LABEL));
        assert!(trust.enables("register") && trust.enables("revoke"));
    }
}
