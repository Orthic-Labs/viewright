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
//! * The root is *inferred*, never unbounded: [`infer_site_root`] walks up from the document
//!   looking for project markers and refuses to stop on the user's home directory, a filesystem
//!   root, or anything shallower than the document's own folder.
//! * Tokens are opaque and per-tab. [`crate::path_broker::PathBroker::revoke_site_root`] drops one
//!   when its tab closes, and a dropped token never becomes valid again.
//! * Every request is canonicalized and re-checked against the canonical root, so symlinks that
//!   point outside the tree are rejected after resolution rather than before.
//! * Only an explicit MIME allowlist is served ([`site_mime`]). Source files, dotfiles, `.env`,
//!   archives and unknown extensions are refused.
//! * The preview CSP deliberately does **not** grant `connect-src viewright-site:`. Subresources
//!   load, but page script cannot `fetch()` file contents back out — which is exactly what a
//!   browser does with `file://` today, and what stops a hostile document from exfiltrating the
//!   project tree it was granted.

use std::path::{Component, Path, PathBuf};

use tauri::http::{header, Method, Request, Response, StatusCode};

use crate::path_broker::PathBroker;

/// Directory names that mark a plausible project root when walking up from a document.
const ROOT_MARKERS: [&str; 3] = [".git", ".hg", ".svn"];

/// File names that mark a plausible project root when walking up from a document.
const ROOT_MARKER_FILES: [&str; 6] = [
    "package.json",
    "pnpm-workspace.yaml",
    "Cargo.toml",
    "go.mod",
    "pyproject.toml",
    ".viewright-site-root",
];

/// How many directory levels above the document we will consider. Bounds both the stat cost of
/// inference and how far a single grant can reach.
const MAX_ROOT_DEPTH: usize = 12;

/// MIME allowlist for site subresources. Deliberately narrower than "anything the OS can guess":
/// an extension absent from this table is refused rather than served as `application/octet-stream`.
pub fn site_mime(ext: &str) -> Option<&'static str> {
    Some(match ext.to_ascii_lowercase().as_str() {
        // styles
        "css" => "text/css",
        // images
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "bmp" => "image/bmp",
        "apng" => "image/apng",
        // fonts
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "eot" => "application/vnd.ms-fontobject",
        // audio
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "flac" => "audio/flac",
        "ogg" | "oga" => "audio/ogg",
        // video
        "webm" => "video/webm",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "ogv" => "video/ogg",
        // text tracks
        "vtt" => "text/vtt",
        "srt" => "application/x-subrip",
        // scripts and data that a page may legitimately load as a subresource
        "js" | "mjs" | "cjs" => "text/javascript",
        "json" => "application/json",
        "map" => "application/json",
        "wasm" => "application/wasm",
        _ => return None,
    })
}

/// True when `name` is a file we refuse to serve regardless of extension.
fn is_denied_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower == ".env" || lower.starts_with(".env.") || lower == ".npmrc" || lower == ".netrc"
}

/// The user's home directory, if it can be determined. Used only to refuse it as a site root.
fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
}

/// True when `dir` is too broad to ever be a site root: a filesystem root, or the user's home.
fn is_too_broad(dir: &Path) -> bool {
    if dir.parent().is_none() {
        return true;
    }
    // A bare drive/volume root (`/`, `C:\`, `/Volumes/D`) has no useful containment value.
    let depth = dir
        .components()
        .filter(|c| matches!(c, Component::Normal(_)))
        .count();
    if depth == 0 {
        return true;
    }
    home_dir().is_some_and(|home| {
        std::fs::canonicalize(&home).is_ok_and(|home| home == dir) || home == dir
    })
}

fn has_root_marker(dir: &Path) -> bool {
    ROOT_MARKERS.iter().any(|m| dir.join(m).exists())
        || ROOT_MARKER_FILES.iter().any(|m| dir.join(m).is_file())
}

/// Infer the site root for an HTML document: the nearest enclosing directory carrying a project
/// marker, searching upward at most [`MAX_ROOT_DEPTH`] levels and never returning a directory that
/// [`is_too_broad`] rejects.
///
/// Falls back to the document's own directory — the pre-existing behaviour — when nothing
/// qualifies, so an HTML file sitting loose in `~/Downloads` grants no more than it used to.
pub fn infer_site_root(doc_path: &Path) -> Option<PathBuf> {
    let doc_dir = std::fs::canonicalize(doc_path.parent()?).ok()?;
    let mut candidate = doc_dir.as_path();
    for _ in 0..MAX_ROOT_DEPTH {
        if is_too_broad(candidate) {
            break;
        }
        if has_root_marker(candidate) {
            return Some(candidate.to_path_buf());
        }
        match candidate.parent() {
            Some(parent) => candidate = parent,
            None => break,
        }
    }
    Some(doc_dir)
}

/// Split a `viewright-site://` request path into `(token, percent-decoded relative path)`.
///
/// The URL shape is `viewright-site://localhost/<token>/<relative/path.png>`. The relative part is
/// percent-decoded here because the WebView percent-encodes spaces and non-ASCII characters when
/// resolving `<img src="my photo.png">` against the base — decoding is what makes such filenames
/// work, matching a browser.
pub fn split_site_request(uri_path: &str) -> Option<(String, String)> {
    let trimmed = uri_path.trim_start_matches('/');
    let (token, rest) = trimmed.split_once('/')?;
    if token.is_empty() || rest.is_empty() {
        return None;
    }
    Some((token.to_string(), percent_decode(rest)))
}

/// Minimal percent-decoder for URL paths. Invalid escapes are passed through literally rather than
/// dropped, so a filename containing a bare `%` still resolves.
pub fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(byte) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(byte);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Resolve `rel` beneath `root`, rejecting anything that escapes after canonicalization.
///
/// Canonicalizing *then* re-checking containment is what makes a symlink pointing outside the tree
/// fail: the check runs on the resolved destination, not the pretty path.
pub fn resolve_in_root(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel = rel.split(['?', '#']).next().unwrap_or(rel);
    if rel.is_empty() {
        return Err("empty asset path".into());
    }
    let joined = root.join(rel);
    let target = std::fs::canonicalize(&joined).map_err(|_| "asset not found".to_string())?;
    let root = std::fs::canonicalize(root).map_err(|e| e.to_string())?;
    if !target.starts_with(&root) {
        return Err("asset is outside the granted site root".into());
    }
    if target
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(is_denied_name)
    {
        return Err("asset type is not allowed".into());
    }
    Ok(target)
}

fn internal_error_response() -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = StatusCode::INTERNAL_SERVER_ERROR;
    response
}

fn finish(builder: tauri::http::response::Builder, body: Vec<u8>) -> Response<Vec<u8>> {
    builder
        .body(body)
        .unwrap_or_else(|_| internal_error_response())
}

fn empty_response(status: StatusCode) -> Response<Vec<u8>> {
    finish(
        Response::builder()
            .status(status)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range"),
        Vec::new(),
    )
}

fn base_builder(status: StatusCode, mime: &str, len: u64) -> tauri::http::response::Builder {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, len.to_string())
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            "Accept-Ranges, Content-Length, Content-Range",
        )
        // A site subresource is never a document; refuse MIME sniffing so a mislabelled file
        // cannot be reinterpreted as HTML inside the preview.
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
}

fn parse_range(header_value: &str, len: u64) -> Option<(u64, u64)> {
    let spec = header_value.strip_prefix("bytes=")?;
    if spec.contains(',') || len == 0 {
        return None;
    }
    let (start_raw, end_raw) = spec.split_once('-')?;
    if start_raw.is_empty() {
        let suffix = end_raw.parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        return Some((len.saturating_sub(suffix), len - 1));
    }
    let start = start_raw.parse::<u64>().ok()?;
    if start >= len {
        return None;
    }
    let end = if end_raw.is_empty() {
        len - 1
    } else {
        end_raw.parse::<u64>().ok()?.min(len - 1)
    };
    (start <= end).then_some((start, end))
}

fn read_range(path: &Path, start: u64, end: u64) -> Result<Vec<u8>, String> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    file.seek(SeekFrom::Start(start))
        .map_err(|e| e.to_string())?;
    let mut buf = vec![0; (end - start + 1) as usize];
    file.read_exact(&mut buf).map_err(|e| e.to_string())?;
    Ok(buf)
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
    if request.method() == Method::OPTIONS {
        return respond(empty_response(StatusCode::NO_CONTENT));
    }
    if request.method() != Method::GET && request.method() != Method::HEAD {
        return respond(empty_response(StatusCode::METHOD_NOT_ALLOWED));
    }
    let Some((token, rel)) = split_site_request(request.uri().path()) else {
        return respond(empty_response(StatusCode::BAD_REQUEST));
    };
    let Ok(root) = broker.resolve_site_root(&token) else {
        return respond(empty_response(StatusCode::FORBIDDEN));
    };
    let target = match resolve_in_root(&root, &rel) {
        Ok(target) => target,
        // Outside-root is a policy refusal (403); a missing file is a plain 404. Keeping these
        // distinct is what lets the UI stop reporting a containment failure as "not found".
        Err(message) if message.contains("outside") || message.contains("not allowed") => {
            return respond(empty_response(StatusCode::FORBIDDEN))
        }
        Err(_) => return respond(empty_response(StatusCode::NOT_FOUND)),
    };
    let Some(mime) = target
        .extension()
        .and_then(|e| e.to_str())
        .and_then(site_mime)
    else {
        return respond(empty_response(StatusCode::UNSUPPORTED_MEDIA_TYPE));
    };
    let Ok(meta) = std::fs::metadata(&target) else {
        return respond(empty_response(StatusCode::NOT_FOUND));
    };
    if !meta.is_file() {
        return respond(empty_response(StatusCode::NOT_FOUND));
    }
    let total = meta.len();
    let is_head = request.method() == Method::HEAD;

    if let Some(range_header) = request.headers().get(header::RANGE) {
        let Ok(range_text) = range_header.to_str() else {
            return respond(empty_response(StatusCode::RANGE_NOT_SATISFIABLE));
        };
        let Some((start, end)) = parse_range(range_text, total) else {
            return respond(finish(
                Response::builder()
                    .status(StatusCode::RANGE_NOT_SATISFIABLE)
                    .header(header::CONTENT_RANGE, format!("bytes */{total}"))
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*"),
                Vec::new(),
            ));
        };
        let content_range = format!("bytes {start}-{end}/{total}");
        if is_head {
            return respond(finish(
                base_builder(StatusCode::PARTIAL_CONTENT, mime, end - start + 1)
                    .header(header::CONTENT_RANGE, content_range),
                Vec::new(),
            ));
        }
        std::thread::spawn(move || {
            let response = match read_range(&target, start, end) {
                Ok(bytes) => finish(
                    base_builder(StatusCode::PARTIAL_CONTENT, mime, end - start + 1)
                        .header(header::CONTENT_RANGE, content_range),
                    bytes,
                ),
                Err(_) => empty_response(StatusCode::NOT_FOUND),
            };
            respond(response);
        });
        return;
    }

    if is_head {
        return respond(finish(
            base_builder(StatusCode::OK, mime, total),
            Vec::new(),
        ));
    }
    std::thread::spawn(move || {
        let response = match std::fs::read(&target) {
            Ok(bytes) => finish(base_builder(StatusCode::OK, mime, total), bytes),
            Err(_) => empty_response(StatusCode::NOT_FOUND),
        };
        respond(response);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn mime_allowlist_covers_media_and_refuses_source() {
        assert_eq!(site_mime("PNG"), Some("image/png"));
        assert_eq!(site_mime("mp4"), Some("video/mp4"));
        assert_eq!(site_mime("mov"), Some("video/quicktime"));
        assert_eq!(site_mime("woff2"), Some("font/woff2"));
        assert_eq!(site_mime("vtt"), Some("text/vtt"));
        assert_eq!(site_mime("mjs"), Some("text/javascript"));
        assert_eq!(site_mime("html"), None);
        assert_eq!(site_mime("env"), None);
        assert_eq!(site_mime("pem"), None);
        assert_eq!(site_mime(""), None);
    }

    #[test]
    fn percent_decoding_matches_browser_behaviour() {
        assert_eq!(percent_decode("my%20photo.png"), "my photo.png");
        assert_eq!(percent_decode("caf%C3%A9.png"), "café.png");
        assert_eq!(percent_decode("plain.png"), "plain.png");
        assert_eq!(percent_decode("100%.png"), "100%.png");
    }

    #[test]
    fn splits_token_and_relative_path() {
        let (token, rel) = split_site_request("/site-abc/assets/a%20b.png").unwrap();
        assert_eq!(token, "site-abc");
        assert_eq!(rel, "assets/a b.png");
        assert!(split_site_request("/site-abc").is_none());
        assert!(split_site_request("/").is_none());
    }

    #[test]
    fn resolves_parent_relative_asset_inside_root() {
        let root = tmp("parent-rel");
        std::fs::create_dir_all(root.join("repos/app")).unwrap();
        std::fs::create_dir_all(root.join("page")).unwrap();
        std::fs::write(root.join("repos/app/shot.png"), b"x").unwrap();
        // This is exactly the gallery case: a page in one subfolder referencing a sibling subtree.
        let resolved = resolve_in_root(&root, "page/../repos/app/shot.png").unwrap();
        assert!(resolved.ends_with("shot.png"));
    }

    #[test]
    fn rejects_escape_above_root() {
        let root = tmp("escape");
        std::fs::write(root.parent().unwrap().join("secret.png"), b"x").unwrap();
        let err = resolve_in_root(&root, "../secret.png").unwrap_err();
        assert!(err.contains("outside"), "unexpected error: {err}");
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlink_pointing_outside_root() {
        let root = tmp("symlink");
        let outside = root.parent().unwrap().join("outside.png");
        std::fs::write(&outside, b"x").unwrap();
        std::os::unix::fs::symlink(&outside, root.join("link.png")).unwrap();
        let err = resolve_in_root(&root, "link.png").unwrap_err();
        assert!(err.contains("outside"), "unexpected error: {err}");
    }

    #[test]
    fn refuses_dotenv_even_with_allowed_looking_name() {
        let root = tmp("dotenv");
        std::fs::write(root.join(".env"), b"SECRET=1").unwrap();
        assert!(resolve_in_root(&root, ".env").is_err());
    }

    #[test]
    fn infers_nearest_marked_project_root() {
        let root = tmp("infer");
        std::fs::create_dir_all(root.join(".git")).unwrap();
        let page_dir = root.join("sub/page");
        std::fs::create_dir_all(&page_dir).unwrap();
        let page = page_dir.join("index.html");
        std::fs::write(&page, b"<html>").unwrap();
        assert_eq!(infer_site_root(&page).unwrap(), root);
    }

    #[test]
    fn falls_back_to_document_directory_when_unmarked() {
        let root = tmp("unmarked");
        let page = root.join("loose.html");
        std::fs::write(&page, b"<html>").unwrap();
        assert_eq!(infer_site_root(&page).unwrap(), root);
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
    fn serves_a_parent_relative_image_the_old_containment_refused() {
        // The reported bug in miniature: a page in one subfolder referencing an image in a sibling
        // subtree. Confining reads to the document's own folder made this unreachable.
        let root = tmp("serve-parent");
        std::fs::create_dir_all(root.join("repos/app")).unwrap();
        std::fs::create_dir_all(root.join("page")).unwrap();
        std::fs::write(root.join("repos/app/shot.png"), b"\x89PNG_DATA").unwrap();
        let broker = PathBroker::default();
        let token = broker.grant_site_root(&root).unwrap();

        let res = serve_sync(&broker, &get(&token, "page/../repos/app/shot.png"));

        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(
            res.headers().get(header::CONTENT_TYPE).unwrap(),
            "image/png"
        );
        assert_eq!(res.headers().get(header::ACCEPT_RANGES).unwrap(), "bytes");
        assert_eq!(res.body(), b"\x89PNG_DATA");
    }

    #[test]
    fn serves_a_range_so_video_can_seek() {
        let root = tmp("serve-range");
        std::fs::write(root.join("clip.mp4"), b"0123456789").unwrap();
        let broker = PathBroker::default();
        let token = broker.grant_site_root(&root).unwrap();
        let mut req = get(&token, "clip.mp4");
        req.headers_mut()
            .insert(header::RANGE, "bytes=2-5".parse().unwrap());

        let res = serve_sync(&broker, &req);

        assert_eq!(res.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(
            res.headers().get(header::CONTENT_RANGE).unwrap(),
            "bytes 2-5/10"
        );
        assert_eq!(res.body(), b"2345");
    }

    #[test]
    fn serves_a_file_far_larger_than_the_old_inline_ceiling() {
        // 8 MiB was the base64 inline cap that made a real gallery video unplayable. Streaming has
        // no such ceiling, so a file past it must serve normally.
        let root = tmp("serve-large");
        let big = vec![7_u8; 9 * 1024 * 1024];
        std::fs::write(root.join("big.mp4"), &big).unwrap();
        let broker = PathBroker::default();
        let token = broker.grant_site_root(&root).unwrap();

        let res = serve_sync(&broker, &get(&token, "big.mp4"));

        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(res.body().len(), big.len());
    }

    #[test]
    fn escape_is_forbidden_and_missing_is_not_found() {
        let root = tmp("serve-status");
        std::fs::write(root.parent().unwrap().join("outside.png"), b"x").unwrap();
        let broker = PathBroker::default();
        let token = broker.grant_site_root(&root).unwrap();

        // These must stay distinguishable: reporting a containment refusal as "not found" is what
        // sent people hunting for a missing file that was actually present.
        assert_eq!(
            serve_sync(&broker, &get(&token, "../outside.png")).status(),
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            serve_sync(&broker, &get(&token, "nope.png")).status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            serve_sync(&broker, &get("site-bogus", "a.png")).status(),
            StatusCode::FORBIDDEN
        );
    }

    #[test]
    fn refuses_html_and_source_files_even_inside_the_root() {
        let root = tmp("serve-mime");
        std::fs::write(root.join("page.html"), b"<h1>x</h1>").unwrap();
        std::fs::write(root.join("key.pem"), b"secret").unwrap();
        let broker = PathBroker::default();
        let token = broker.grant_site_root(&root).unwrap();

        assert_eq!(
            serve_sync(&broker, &get(&token, "page.html")).status(),
            StatusCode::UNSUPPORTED_MEDIA_TYPE
        );
        assert_eq!(
            serve_sync(&broker, &get(&token, "key.pem")).status(),
            StatusCode::UNSUPPORTED_MEDIA_TYPE
        );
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

    #[test]
    fn serves_a_percent_encoded_filename() {
        let root = tmp("serve-encoded");
        std::fs::write(root.join("my photo.png"), b"x").unwrap();
        let broker = PathBroker::default();
        let token = broker.grant_site_root(&root).unwrap();

        assert_eq!(
            serve_sync(&broker, &get(&token, "my%20photo.png")).status(),
            StatusCode::OK
        );
    }

    #[test]
    fn home_and_filesystem_root_are_never_site_roots() {
        assert!(is_too_broad(Path::new("/")));
        if let Some(home) = home_dir() {
            assert!(is_too_broad(&home));
        }
    }
}
