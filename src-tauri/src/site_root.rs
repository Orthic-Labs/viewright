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
/// qualifies, so an HTML file sitting loose in `~/Downloads` grants no more than it used to.
pub fn infer_site_root(doc_path: &Path) -> Option<(PathBuf, bool)> {
    let root = site::infer_site_root(doc_path, policy())?;
    let marker_found = dir_has_marker(&root);
    Some((root, marker_found))
}

/// True when `dir` carries a project marker. The inferred root is either the nearest marked
/// ancestor or the document's own folder as a fallback, so a marker on the returned directory is
/// exactly "a marker was found" (a marker in the document's own folder counts).
fn dir_has_marker(dir: &Path) -> bool {
    site::ROOT_MARKERS.iter().any(|m| dir.join(m).exists())
        || policy().root_markers.iter().any(|m| dir.join(m).exists())
        || site::ROOT_MARKER_FILES.iter().any(|m| dir.join(m).is_file())
}

/// Validate a user-picked site root for `doc_path`: it must be an existing directory that
/// contains the document, must not be too broad (filesystem root or home), and is returned
/// canonicalized. A directory that does not contain the document is refused, so the picker can
/// never widen access to folders unrelated to the open file.
pub fn validate_chosen_site_root(doc_path: &Path, chosen: &Path) -> Result<PathBuf, String> {
    let chosen = std::fs::canonicalize(chosen).map_err(|e| e.to_string())?;
    if !chosen.is_dir() {
        return Err("chosen site root is not a directory".into());
    }
    let doc = std::fs::canonicalize(doc_path).map_err(|e| e.to_string())?;
    if !doc.starts_with(&chosen) {
        return Err("chosen site root does not contain the document".into());
    }
    if chosen.parent().is_none() || home_is(&chosen) {
        return Err("chosen site root is too broad".into());
    }
    Ok(chosen)
}

fn home_is(dir: &Path) -> bool {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
        .is_some_and(|home| std::fs::canonicalize(&home).unwrap_or(home) == dir)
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
    use tauri::http::StatusCode;

    /// Fixtures live under the OS temp dir, deliberately NOT under the repo's own `target/`:
    /// inference walks upward looking for project markers, and a fixture inside this repository
    /// would find `src-tauri/Cargo.toml` and legitimately return the repo root, making the
    /// "unmarked" case untestable in-tree.
    fn tmp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join("viewright-site-root-tests")
            .join(name);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::canonicalize(&dir).unwrap()
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlink_pointing_outside_root() {
        let root = tmp("symlink");
        let outside = root.parent().unwrap().join("outside.png");
        std::fs::write(&outside, b"x").unwrap();
        std::os::unix::fs::symlink(&outside, root.join("link.png")).unwrap();
        let err = site::resolve_in_root(&root, "link.png", policy()).unwrap_err();
        assert!(err.message().contains("outside"), "unexpected error: {err}");
    }

    /// `serve_site_request` responds through a callback (the real caller is an async URI-scheme
    /// responder that may fire from a worker thread). A channel captures it synchronously.
    fn serve_sync(broker: &PathBroker, req: &Request<Vec<u8>>) -> Response<Vec<u8>> {
        let (tx, rx) = std::sync::mpsc::channel();
        serve_site_request(broker, req, move |response| {
            let _ = tx.send(response);
        });
        rx.recv()
            .expect("serve_site_request should always respond exactly once")
    }

    fn get(token: &str, rel: &str) -> Request<Vec<u8>> {
        Request::builder()
            .uri(format!("viewright-site://localhost/{token}/{rel}"))
            .body(Vec::new())
            .unwrap()
    }

    #[test]
    fn revoked_root_stops_serving_immediately() {
        let root = tmp("serve-revoked");
        std::fs::write(root.join("a.png"), b"x").unwrap();
        let broker = PathBroker::default();
        let token = broker.grant_site_root(&root).unwrap();
        assert_eq!(
            serve_sync(&broker, &get(&token, "a.png")).status(),
            StatusCode::OK
        );

        broker.revoke_site_root(&token).unwrap();

        assert_eq!(
            serve_sync(&broker, &get(&token, "a.png")).status(),
            StatusCode::FORBIDDEN
        );
    }

    /// Native-only inference and choice rules a real-app journey cannot set up: marker detection in
    /// ancestor and own folders, and the chosen root must contain the document (never a file, a
    /// sibling, a missing dir or the filesystem root). The not-found notice itself is covered by the
    /// native `formats` journey and the browser `runHtmlSiteRootNoticeE2E` journey.
    #[test]
    fn site_root_inference_and_choice_boundaries() {
        {
            let root = tmp("marker-flag");
            let sub = root.join("pages");
            std::fs::create_dir_all(&sub).unwrap();
            let doc = sub.join("a.html");
            std::fs::write(&doc, b"x").unwrap();
            let (found_root, found) = infer_site_root(&doc).unwrap();
            assert_eq!(found_root, sub);
            assert!(!found, "no marker anywhere: flag must be false");

            std::fs::write(root.join(".viewright-site-root"), b"").unwrap();
            let (found_root, found) = infer_site_root(&doc).unwrap();
            assert_eq!(found_root, root);
            assert!(found);

            // Marker directly in the document's own folder still counts as found.
            std::fs::write(sub.join(".viewright-site-root"), b"").unwrap();
            let (found_root, found) = infer_site_root(&doc).unwrap();
            assert_eq!(found_root, sub);
            assert!(found);
        }
        {
            let root = tmp("choose-contain");
            let inside = root.join("site");
            let other = root.join("other");
            std::fs::create_dir_all(&inside).unwrap();
            std::fs::create_dir_all(&other).unwrap();
            let doc = inside.join("a.html");
            std::fs::write(&doc, b"x").unwrap();

            assert_eq!(validate_chosen_site_root(&doc, &root).unwrap(), root);
            assert_eq!(validate_chosen_site_root(&doc, &inside).unwrap(), inside);
            assert!(validate_chosen_site_root(&doc, &other).is_err());
            // A file is not a directory.
            assert!(validate_chosen_site_root(&doc, &doc).is_err());
            // A child folder that excludes the document is refused.
            assert!(validate_chosen_site_root(&doc, &inside.join("missing")).is_err());
            // Filesystem root is too broad.
            assert!(validate_chosen_site_root(&doc, Path::new("/")).is_err());
        }
    }
}
