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
//! * Tokens are opaque and per-tab. [`crate::path_broker::PathBroker::revoke_site_root`] drops one
//!   when its tab closes, and a dropped token never becomes valid again.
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
//! What stays here is ViewRight's configuration: the `.viewright-site-root` marker file, and the
//! wiring from the app's own [`PathBroker`] to the shared server.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use rightkit_tauri_shell::site::{self, SitePolicy};
use rightkit_tauri_shell::ShellError;
use tauri::http::{Request, Response};

use crate::path_broker::PathBroker;

/// File that marks a directory as a site root when walking up from a document, beside the
/// built-in project markers (`.git`, `package.json`, `Cargo.toml`, ...).
const SITE_ROOT_MARKER: &str = ".viewright-site-root";

/// Default denied names (dotenv family, `.npmrc`, `.netrc`) plus ViewRight's own root marker.
fn policy() -> &'static SitePolicy {
    static POLICY: OnceLock<SitePolicy> = OnceLock::new();
    POLICY.get_or_init(|| SitePolicy::default().marker(SITE_ROOT_MARKER))
}

/// Infer the site root for an HTML document: the nearest enclosing directory carrying a project
/// marker, searching upward a bounded number of levels and never returning a directory that is
/// too broad (a filesystem root or the user's home).
///
/// Falls back to the document's own directory — the pre-existing behaviour — when nothing
/// qualifies, so an HTML file sitting loose in `~/Downloads` grants no more than it used to. The
/// flag is true when a project marker was found (a marker in the document's own folder counts).
pub fn infer_site_root(doc_path: &Path) -> Option<(PathBuf, bool)> {
    site::infer_site_root_report(doc_path, policy()).map(|found| (found.root, found.marker_found))
}

/// Validate a user-picked site root for `doc_path`: it must be an existing directory that
/// contains the document, must not be too broad (filesystem root or home), and is returned
/// canonicalized. A directory that does not contain the document is refused, so the picker can
/// never widen access to folders unrelated to the open file. The directory checks are the shared
/// `validate_chosen_site_root`; the document-containment rule is ViewRight's.
pub fn validate_chosen_site_root(doc_path: &Path, chosen: &Path) -> Result<PathBuf, String> {
    let chosen = site::validate_chosen_site_root(chosen).map_err(|e| match e {
        ShellError::Invalid(_) => "chosen site root is not a directory".to_string(),
        ShellError::BrokerDenied(_) => "chosen site root is too broad".to_string(),
        other => other.message().to_string(),
    })?;
    let doc = std::fs::canonicalize(doc_path).map_err(|e| e.to_string())?;
    if !doc.starts_with(&chosen) {
        return Err("chosen site root does not contain the document".into());
    }
    Ok(chosen)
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
