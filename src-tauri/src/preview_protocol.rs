//! `viewright-preview://` — the origin that serves preview documents (MDX preview, interactive
//! HTML) to their sandboxed iframes.
//!
//! # Why this exists
//!
//! A `srcdoc` iframe inherits the embedding window's CSP, so previewing user content that needs
//! `'unsafe-eval'` (MDX) or remote `http(s)` scripts (interactive HTML) forced the *main* window to
//! allow both. Serving each preview from its own scheme gives it its own response CSP and leaves
//! the main window strict (see `tauri.conf.json`).
//!
//! # Security model
//!
//! * Content is registered by the parent webview under an unguessable one-time token (256 random
//!   bits, hex) and is served ONLY by that token. Never by file path; nothing here touches disk.
//! * The parent revokes the token when the frame unmounts or its document closes. A revoked or
//!   unknown token answers 404 and never becomes valid again (tokens are never reused).
//! * Each response carries its own narrowly scoped `Content-Security-Policy` header chosen by the
//!   registered [`PreviewKind`], not by the content, so a document cannot widen its own policy.
//! * The iframe keeps `sandbox="allow-scripts"` (never `allow-same-origin`), so the document runs
//!   in an opaque origin and cannot reach the app, IPC, or the parent DOM.
//! * Registration is bounded in per-document size, total size and entry count.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde::Deserialize;
use tauri::http::{header, Method, Request, Response, StatusCode};
use tauri::State;

/// Largest single registered document.
pub const MAX_PREVIEW_BYTES: usize = 64 * 1024 * 1024;
/// Largest sum of all live registered documents.
pub const MAX_TOTAL_BYTES: usize = 256 * 1024 * 1024;
/// Most live registrations at once.
pub const MAX_PREVIEWS: usize = 64;

const TOKEN_BYTES: usize = 32;
const TOKEN_HEX_LEN: usize = TOKEN_BYTES * 2;

/// MDX runs compiler-produced local code with `new Function`, so `'unsafe-eval'` is needed, but only
/// inside this opaque-origin document: no network, no forms, no base override, data: assets only.
pub const MDX_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

/// Interactive HTML behaves like a browser tab for CDN-driven pages: http(s) scripts/styles/fonts
/// load. `viewright-site:` is granted for SUBRESOURCES only and `connect-src` omits it, so a page
/// may display files from its granted root but cannot read their bytes back. Keep in sync with the
/// `<meta>` copy in `src/documents/html/htmlInteractive.ts`.
pub const INTERACTIVE_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' viewright-site: blob: http: https:; style-src 'unsafe-inline' viewright-site: http: https:; img-src viewright-site: data: blob: http: https:; font-src viewright-site: data: http: https:; media-src viewright-site: data: blob: http: https:; connect-src http: https:; base-uri viewright-site:; form-action 'none'";

/// Served for unknown tokens and non-GET requests: nothing may load.
const DENY_CSP: &str = "default-src 'none'";

/// Which narrowly scoped policy a registered document is served under.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PreviewKind {
    Mdx,
    Interactive,
}

impl PreviewKind {
    pub fn csp(self) -> &'static str {
        match self {
            PreviewKind::Mdx => MDX_CSP,
            PreviewKind::Interactive => INTERACTIVE_CSP,
        }
    }
}

struct Entry {
    kind: PreviewKind,
    html: Arc<[u8]>,
}

/// In-memory, token-keyed preview documents. Managed Tauri state.
#[derive(Default)]
pub struct PreviewStore {
    inner: Mutex<HashMap<String, Entry>>,
}

fn new_token() -> Result<String, String> {
    let mut bytes = [0u8; TOKEN_BYTES];
    getrandom::fill(&mut bytes).map_err(|e| format!("could not generate preview token: {e}"))?;
    let mut token = String::with_capacity(TOKEN_HEX_LEN);
    for byte in bytes {
        token.push_str(&format!("{byte:02x}"));
    }
    Ok(token)
}

impl PreviewStore {
    /// Register `html` and return its one-time token. Bounded by [`MAX_PREVIEW_BYTES`],
    /// [`MAX_TOTAL_BYTES`] and [`MAX_PREVIEWS`].
    pub fn register(&self, kind: PreviewKind, html: String) -> Result<String, String> {
        if html.len() > MAX_PREVIEW_BYTES {
            return Err("preview document is too large".into());
        }
        let token = new_token()?;
        let mut map = self.inner.lock().map_err(|_| "preview store poisoned")?;
        if map.len() >= MAX_PREVIEWS {
            return Err("too many open previews".into());
        }
        let total: usize = map.values().map(|e| e.html.len()).sum();
        if total + html.len() > MAX_TOTAL_BYTES {
            return Err("preview memory budget exceeded".into());
        }
        map.insert(
            token.clone(),
            Entry {
                kind,
                html: Arc::from(html.into_bytes()),
            },
        );
        Ok(token)
    }

    /// Drop a registration. Unknown tokens are ignored.
    pub fn revoke(&self, token: &str) {
        if let Ok(mut map) = self.inner.lock() {
            map.remove(token);
        }
    }

    fn lookup(&self, token: &str) -> Option<(PreviewKind, Arc<[u8]>)> {
        let map = self.inner.lock().ok()?;
        map.get(token).map(|e| (e.kind, e.html.clone()))
    }

    #[cfg(test)]
    fn len(&self) -> usize {
        self.inner.lock().unwrap().len()
    }
}

#[tauri::command]
pub fn register_preview(
    kind: PreviewKind,
    html: String,
    store: State<PreviewStore>,
) -> Result<String, String> {
    store.register(kind, html)
}

#[tauri::command]
pub fn revoke_preview(token: String, store: State<PreviewStore>) {
    store.revoke(&token);
}

fn deny(status: StatusCode) -> Response<Vec<u8>> {
    base_response(status, DENY_CSP, Vec::new())
}

fn base_response(status: StatusCode, csp: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::CONTENT_SECURITY_POLICY, csp)
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::REFERRER_POLICY, "no-referrer")
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

/// Serve a `viewright-preview://localhost/<token>` request (`http://viewright-preview.localhost/<token>`
/// on Windows). Only the exact token path resolves; every other path is 404.
pub fn serve_preview_request(store: &PreviewStore, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    if request.method() != Method::GET && request.method() != Method::HEAD {
        return deny(StatusCode::METHOD_NOT_ALLOWED);
    }
    let path = request.uri().path();
    let token = path.strip_prefix('/').unwrap_or(path);
    let token = token.strip_suffix('/').unwrap_or(token);
    if token.len() != TOKEN_HEX_LEN || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return deny(StatusCode::NOT_FOUND);
    }
    let Some((kind, html)) = store.lookup(token) else {
        return deny(StatusCode::NOT_FOUND);
    };
    let body = if request.method() == Method::HEAD {
        Vec::new()
    } else {
        html.to_vec()
    };
    base_response(StatusCode::OK, kind.csp(), body)
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn register_serve_revoke_round_trip() {
        let store = PreviewStore::default();
        let token = store
            .register(PreviewKind::Mdx, "<p>hi</p>".into())
            .unwrap();
        assert_eq!(token.len(), TOKEN_HEX_LEN);

        let ok = serve_preview_request(&store, &get(&format!("viewright-preview://localhost/{token}")));
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(ok.body(), b"<p>hi</p>");

        // Windows/WebView2 form of the same origin.
        let win = serve_preview_request(
            &store,
            &get(&format!("http://viewright-preview.localhost/{token}")),
        );
        assert_eq!(win.status(), StatusCode::OK);

        store.revoke(&token);
        assert_eq!(store.len(), 0);
        let gone = serve_preview_request(&store, &get(&format!("viewright-preview://localhost/{token}")));
        assert_eq!(gone.status(), StatusCode::NOT_FOUND);
        assert!(gone.body().is_empty());
        assert_eq!(csp_of(&gone), DENY_CSP);
    }

    #[test]
    fn tokens_are_unique_and_never_reused_after_revoke() {
        let store = PreviewStore::default();
        let a = store.register(PreviewKind::Mdx, "a".into()).unwrap();
        store.revoke(&a);
        let b = store.register(PreviewKind::Mdx, "b".into()).unwrap();
        assert_ne!(a, b);
        let stale = serve_preview_request(&store, &get(&format!("viewright-preview://localhost/{a}")));
        assert_eq!(stale.status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn each_kind_gets_its_own_csp_header() {
        let store = PreviewStore::default();
        let mdx = store.register(PreviewKind::Mdx, "m".into()).unwrap();
        let html = store.register(PreviewKind::Interactive, "h".into()).unwrap();

        let mdx_csp = csp_of(&serve_preview_request(
            &store,
            &get(&format!("viewright-preview://localhost/{mdx}")),
        ));
        assert_eq!(mdx_csp, MDX_CSP);
        assert!(mdx_csp.contains("'unsafe-eval'"));
        assert!(!mdx_csp.contains("http:") && !mdx_csp.contains("https:"));

        let html_csp = csp_of(&serve_preview_request(
            &store,
            &get(&format!("viewright-preview://localhost/{html}")),
        ));
        assert_eq!(html_csp, INTERACTIVE_CSP);
        assert!(html_csp.contains("script-src 'unsafe-inline' viewright-site: blob: http: https:"));
        assert!(!html_csp.contains("'unsafe-eval'"));
        assert!(!html_csp.contains("connect-src viewright-site"));
    }

    #[test]
    fn responses_are_not_cacheable_or_sniffable() {
        let store = PreviewStore::default();
        let token = store.register(PreviewKind::Mdx, "x".into()).unwrap();
        let r = serve_preview_request(&store, &get(&format!("viewright-preview://localhost/{token}")));
        assert_eq!(r.headers().get(header::CACHE_CONTROL).unwrap(), "no-store");
        assert_eq!(r.headers().get(header::X_CONTENT_TYPE_OPTIONS).unwrap(), "nosniff");
    }

    #[test]
    fn only_the_exact_token_path_resolves() {
        let store = PreviewStore::default();
        let token = store.register(PreviewKind::Mdx, "x".into()).unwrap();
        for uri in [
            "viewright-preview://localhost/".to_string(),
            "viewright-preview://localhost/not-a-token".to_string(),
            format!("viewright-preview://localhost/{token}/extra"),
            format!("viewright-preview://localhost/../{token}"),
            format!("viewright-preview://localhost/{}", token.to_uppercase() + "0"),
        ] {
            let r = serve_preview_request(&store, &get(&uri));
            assert_eq!(r.status(), StatusCode::NOT_FOUND, "{uri}");
        }
    }

    #[test]
    fn non_get_methods_are_refused() {
        let store = PreviewStore::default();
        let token = store.register(PreviewKind::Mdx, "x".into()).unwrap();
        let post = Request::builder()
            .method(Method::POST)
            .uri(format!("viewright-preview://localhost/{token}"))
            .body(Vec::new())
            .unwrap();
        assert_eq!(
            serve_preview_request(&store, &post).status(),
            StatusCode::METHOD_NOT_ALLOWED
        );
    }

    #[test]
    fn registration_is_bounded() {
        let store = PreviewStore::default();
        assert!(store
            .register(PreviewKind::Mdx, "x".repeat(MAX_PREVIEW_BYTES + 1))
            .is_err());
        for _ in 0..MAX_PREVIEWS {
            store.register(PreviewKind::Mdx, "x".into()).unwrap();
        }
        assert!(store.register(PreviewKind::Mdx, "x".into()).is_err());
    }
}
