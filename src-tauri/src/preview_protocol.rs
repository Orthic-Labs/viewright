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

#[cfg(test)]
mod tests {
    use super::*;
    use rightkit_tauri_shell::preview::{serve_preview_request, DENY_CSP, TOKEN_HEX_LEN};
    use tauri::http::{header, Method, Request, Response, StatusCode};

    fn get(uri: &str) -> Request<Vec<u8>> {
        Request::builder().uri(uri).body(Vec::new()).unwrap()
    }

    fn csp_of(response: &Response<Vec<u8>>) -> String {
        response
            .headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .unwrap()
            .to_str()
            .unwrap()
            .to_string()
    }

    /// The parts of the preview protocol a real-app journey cannot probe, over the shell's store as
    /// ViewRight configures it: per-kind CSP headers, only the exact live token resolves, non-GET is
    /// refused, a revoked token is never revived, registration is bounded and an unknown kind is
    /// refused. (The served-and-rendered path is covered by the native `formats` journey.)
    #[test]
    fn preview_protocol_serves_only_live_exact_tokens_with_kind_csp() {
        let store = new_store().unwrap();
        let mdx = store.register(KIND_MDX, "<p>hi</p>".into()).unwrap();
        let html = store.register(KIND_INTERACTIVE, "h".into()).unwrap();
        assert_eq!(mdx.len(), TOKEN_HEX_LEN);

        // Per-kind CSP and cache/sniff headers.
        let ok = serve_preview_request(
            &store,
            &get(&format!("viewright-preview://localhost/{mdx}")),
        );
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(csp_of(&ok), MDX_CSP);
        assert!(!MDX_CSP.contains("http:") && !MDX_CSP.contains("https:"));
        assert_eq!(ok.headers().get(header::CACHE_CONTROL).unwrap(), "no-store");
        assert_eq!(
            ok.headers().get(header::X_CONTENT_TYPE_OPTIONS).unwrap(),
            "nosniff"
        );
        let html_resp = serve_preview_request(
            &store,
            &get(&format!("http://viewright-preview.localhost/{html}")),
        );
        assert_eq!(csp_of(&html_resp), INTERACTIVE_CSP);
        assert!(!INTERACTIVE_CSP.contains("'unsafe-eval'"));
        assert!(!INTERACTIVE_CSP.contains("connect-src viewright-site"));

        // Only the exact token path resolves.
        for uri in [
            "viewright-preview://localhost/".to_string(),
            "viewright-preview://localhost/not-a-token".to_string(),
            format!("viewright-preview://localhost/{mdx}/extra"),
            format!("viewright-preview://localhost/../{mdx}"),
            format!("viewright-preview://localhost/{}", mdx.to_uppercase() + "0"),
        ] {
            assert_eq!(
                serve_preview_request(&store, &get(&uri)).status(),
                StatusCode::NOT_FOUND,
                "{uri}"
            );
        }

        // Non-GET is refused.
        let post = Request::builder()
            .method(Method::POST)
            .uri(format!("viewright-preview://localhost/{mdx}"))
            .body(Vec::new())
            .unwrap();
        assert_eq!(
            serve_preview_request(&store, &post).status(),
            StatusCode::METHOD_NOT_ALLOWED
        );

        // Revoked tokens deny with the deny CSP and are never reused.
        store.revoke(&mdx);
        let gone = serve_preview_request(
            &store,
            &get(&format!("viewright-preview://localhost/{mdx}")),
        );
        assert_eq!(gone.status(), StatusCode::NOT_FOUND);
        assert!(gone.body().is_empty());
        assert_eq!(csp_of(&gone), DENY_CSP);
        let again = store.register(KIND_MDX, "b".into()).unwrap();
        assert_ne!(again, mdx);

        // A kind the app did not register is refused, never served policy-less.
        assert!(store.register("other", "x".into()).is_err());

        // Registration is bounded.
        let limits = store.limits();
        let bounded = new_store().unwrap();
        assert!(bounded
            .register(KIND_MDX, "x".repeat(limits.max_bytes + 1))
            .is_err());
        for _ in 0..limits.max_previews {
            bounded.register(KIND_MDX, "x".into()).unwrap();
        }
        assert!(bounded.register(KIND_MDX, "x".into()).is_err());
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
