//! Site-root grants and the `viewright-site://` subresource protocol.
//!
//! # Why this exists
//!
//! An HTML document opened from disk routinely references assets that live *above* its own folder
//! (`../assets/site.css`, `../repos/app/x/screenshot.png`). A browser opening the same file over
//! `file://` loads those happily. ViewRight previously confined every relative read to the opened
//! document's own directory, so such pages rendered with broken images and no styling.
//!
//! This module restores browser parity by granting a *site root* — the nearest enclosing project
//! directory — and serving any allowlisted subresource beneath it through an opaque, tokenized
//! custom protocol. The preview iframe gets a `<base href="viewright-site://…/">`, so the WebView
//! resolves `src`, `srcset`, `poster`, CSS `url()`, `@import`, `<track>`, fonts and module scripts
//! natively — no attribute rewriting, no base64 inlining, no size ceiling, and real HTTP range
//! support so video seeks.
//!
//! # Security model
//!
//! The rules live in `rightkit_tauri_shell::site` and are shared:
//!
//! * The root is *inferred*, never unbounded: `infer_site_root` walks up from the document
//!   looking for project markers and refuses to stop on the user's home directory, a filesystem
//!   root, or anything shallower than the document's own folder.
//! * Tokens are opaque and per-tab. [`PathBroker::revoke_site_root`] drops one when its tab
//!   closes, and a dropped token never becomes valid again.
//! * Every request is percent-decoded, refused when it carries `..`, a root or a prefix component,
//!   canonicalized, and re-checked against the canonical root, so symlinks that point outside the
//!   tree are rejected after resolution rather than before.
//! * Only an explicit MIME allowlist is served. Source files, the dotenv family, the npm and netrc
//!   credential files, archives and unknown extensions are refused.
//! * The preview CSP deliberately does **not** grant `connect-src viewright-site:`. Subresources
//!   load, but page script cannot `fetch()` file contents back out — which is exactly what a
//!   browser does with `file://` today, and what stops a hostile document from exfiltrating the
//!   project tree it was granted.
//!
//! What stays here is ViewRight's configuration: the `.viewright-site-root` marker file, the
//! extra denied names, and the wiring from the [`PathBroker`] to the shared server.

use std::sync::OnceLock;

use rightkit_document_workspace::tauri_host::path_broker::PathBroker;
use rightkit_tauri_shell::site::{self, SitePolicy};
use tauri::http::{Request, Response};

/// File that marks a directory as a site root when walking up from a document, beside the
/// built-in project markers (`.git`, `package.json`, `Cargo.toml`, ...).
const SITE_ROOT_MARKER: &str = ".viewright-site-root";

/// Default denied names (dotenv family, `.npmrc`, `.netrc`) plus ViewRight's own root marker.
pub(crate) fn policy() -> &'static SitePolicy {
    static POLICY: OnceLock<SitePolicy> = OnceLock::new();
    POLICY.get_or_init(|| SitePolicy::default().marker(SITE_ROOT_MARKER))
}

/// Containment policy of relative links, assets and scripts: the upstream credential deny list
/// plus the dotfiles `is_safe_relative_document_link` already refused.
pub(crate) fn asset_policy() -> &'static SitePolicy {
    static POLICY: OnceLock<SitePolicy> = OnceLock::new();
    POLICY.get_or_init(|| {
        SitePolicy::default()
            .deny(".gitignore")
            .deny(".gitattributes")
            .deny(".editorconfig")
    })
}

/// Serve a `viewright-site://localhost/<token>/<relative path>` request.
///
/// Validation (token resolution, containment, MIME, stat, range parsing) is cheap and stays on the
/// calling thread; only the body read moves to a worker thread, matching
/// [`crate::binary_stream::serve_token_request`]. `respond` is generic so this is unit-testable
/// without a live Tauri app.
pub fn serve_site_request<F>(broker: &PathBroker, request: &Request<Vec<u8>>, respond: F)
where
    F: FnOnce(Response<Vec<u8>>) + Send + 'static,
{
    site::serve_site_request(broker.upstream(), policy(), request, respond);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    /// The root and marker flag the document commands get under this policy.
    fn infer_site_root(doc_path: &Path) -> Option<(PathBuf, bool)> {
        site::infer_site_root_report(doc_path, policy())
            .map(|found| (found.root, found.marker_found))
    }

    /// Under the OS temp folder, not the repository: inference walks upward for project markers and
    /// would find this repository's own.
    #[test]
    fn viewrights_marker_file_decides_the_site_root() {
        let started = std::time::SystemTime::UNIX_EPOCH
            .elapsed()
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("viewright-site-marker-{started}"));
        std::fs::create_dir_all(dir.join("pages")).unwrap();
        let root = std::fs::canonicalize(&dir).unwrap();
        let pages = root.join("pages");
        let doc = pages.join("a.html");
        std::fs::write(&doc, b"x").unwrap();

        assert_eq!(infer_site_root(&doc), Some((pages.clone(), false)));

        std::fs::write(root.join(SITE_ROOT_MARKER), b"").unwrap();
        assert_eq!(infer_site_root(&doc), Some((root.clone(), true)));

        // The nearest marker wins, also in the document's own folder.
        std::fs::write(pages.join(SITE_ROOT_MARKER), b"").unwrap();
        assert_eq!(infer_site_root(&doc), Some((pages, true)));
        std::fs::remove_dir_all(&root).unwrap();
    }
}
