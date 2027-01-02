//! Document read/write/copy, sibling-image listing and file watching, with the grant checks the
//! commands apply. Every function is synchronous; the host runs them off its IPC thread.

use std::path::{Path, PathBuf};

use base64::Engine;
use rightkit_fs::digest::{is_hex, sha256_bytes, sha256_file};
use serde_json::Value;

use crate::documents::{DocumentBackend, FileFingerprint, RawDocument, WriteDocumentResult};
use crate::error::{broker_error, WorkspaceError};
use crate::grants::{authorize_existing_for_read, granted_file, granted_write_target, PathGrants};
use crate::path_text::{read_text, recorded_form, text_below};
use crate::store::Db;
use crate::watch::WorkspaceWatcher;
use rightkit_fs::links_allowed;

/// Read a granted document, attach a stream token for binary formats and restore the stored view
/// state.
pub fn read_document(
    db: &Db,
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    path: &str,
) -> Result<RawDocument, WorkspaceError> {
    let path = authorize_existing_for_read(path, grants)?;
    let format = docs.format_of(&path);
    let mut doc = docs.read(&path).map_err(|e| match format {
        "unknown" => WorkspaceError::UnsupportedFormat(e),
        _ if e.contains("too large") => WorkspaceError::DocumentTooLarge(e),
        _ => WorkspaceError::Io(e),
    })?;
    if matches!(format, "pdf" | "docx" | "image") {
        doc.stream_token = Some(grants.grant_stream_token(&path)?);
    }
    // Taken before the viewer fetches the bytes: a change in between ends in a conflict, never in a
    // silent overwrite.
    if matches!(format, "docx" | "image") {
        doc.source_sha256 = Some(file_digest(&path)?);
    }
    let st = db.view_state(&path)?;
    doc.last_view = st.last_view;
    doc.view_meta = st.view_meta;
    Ok(doc)
}

pub fn write_document(
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    path: &str,
    content: &str,
    encoding: Option<String>,
    expected_source_sha256: Option<&str>,
) -> Result<WriteDocumentResult, WorkspaceError> {
    let path = granted_write_target(path, grants).map_err(broker_error)?;
    let encoding = encoding.unwrap_or_else(|| "UTF-8".to_string());
    let result = docs.write(&path, content, &encoding, expected_source_sha256);
    if result.is_ok()
        && grants
            .record_write_target(std::path::Path::new(&path))
            .is_err()
    {
        eprintln!("rightkit-document-workspace: a saved path could not be recorded for re-grant");
    }
    result.map_err(|e| {
        if e.starts_with("write conflict:") {
            WorkspaceError::WriteConflict(e)
        } else if e.to_ascii_lowercase().contains("encod") {
            WorkspaceError::Encoding(e)
        } else {
            WorkspaceError::Io(e)
        }
    })
}

/// Decoded write request payload: the document bytes (raw) or base64 text (legacy).
#[derive(Debug, PartialEq)]
pub enum WritePayload {
    Raw(Vec<u8>),
    Base64(String),
}

impl WritePayload {
    /// The bytes themselves; a base64 payload is decoded.
    fn into_bytes(self) -> Result<Vec<u8>, String> {
        match self {
            WritePayload::Raw(bytes) => Ok(bytes),
            WritePayload::Base64(text) => base64::engine::general_purpose::STANDARD
                .decode(text)
                .map_err(|e| e.to_string()),
        }
    }
}

fn file_digest(path: &str) -> Result<String, WorkspaceError> {
    sha256_file(Path::new(path)).map_err(|e| WorkspaceError::Io(e.to_string()))
}

/// Decode the hex-encoded UTF-8 target path a raw-body save carries in a request header. Hex keeps
/// the header ASCII-safe for any filesystem path.
pub fn decode_hex_path(hex: &str) -> Result<String, String> {
    rightkit_fs::digest::unhex(hex)
        .filter(|bytes| !bytes.is_empty())
        .and_then(|bytes| String::from_utf8(bytes).ok())
        .ok_or_else(|| "invalid write path header".to_string())
}

/// The body of a save request, as the host's IPC layer hands it over.
pub enum WriteBody<'a> {
    Raw(&'a [u8]),
    Json(&'a Value),
}

/// The request header with the SHA-256 (lowercase hex) of the file a raw-body save started from.
pub const SOURCE_SHA256_HEADER: &str = "x-rk-source-sha256";

/// A binary save, as the webview asked for it.
#[derive(Debug, PartialEq)]
pub struct WriteRequest {
    pub path: String,
    pub payload: WritePayload,
    /// Digest of the file the edit started from; `None` replaces whatever is there.
    pub expected_source_sha256: Option<String>,
}

/// What a binary save put on disk.
#[derive(Debug, serde::Serialize)]
pub struct WrittenDocument {
    pub source_sha256: String,
}

/// A digest that is there must be one: a malformed one is refused, never read as "no check".
fn expected_digest(value: Option<&str>) -> Result<Option<String>, String> {
    match value {
        None => Ok(None),
        Some(text) if text.len() == 64 && is_hex(text) => Ok(Some(text.to_ascii_lowercase())),
        Some(_) => Err("invalid source digest".into()),
    }
}

/// Split a save request into target path, payload and expected digest. A raw body carries the
/// bytes, so the path comes hex-encoded in the request header `path_header` and the digest in
/// [`SOURCE_SHA256_HEADER`], both looked up with `header`. A JSON
/// `{path, contentBase64, expectedSourceSha256?}` body is accepted too. The path is not authorized
/// here: [`save_document`] does that.
pub fn parse_write_request<'h>(
    body: WriteBody<'_>,
    path_header: &str,
    header: impl Fn(&str) -> Option<&'h str>,
) -> Result<WriteRequest, String> {
    match body {
        WriteBody::Raw(bytes) => {
            let hex = header(path_header).ok_or("missing write path header")?;
            Ok(WriteRequest {
                path: decode_hex_path(hex)?,
                payload: WritePayload::Raw(bytes.to_vec()),
                expected_source_sha256: expected_digest(header(SOURCE_SHA256_HEADER))?,
            })
        }
        WriteBody::Json(value) => {
            let path = value
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or("missing path")?;
            let b64 = value
                .get("contentBase64")
                .and_then(|v| v.as_str())
                .ok_or("missing contentBase64")?;
            let expected = match value.get("expectedSourceSha256") {
                None | Some(Value::Null) => None,
                Some(Value::String(text)) => Some(text.as_str()),
                Some(_) => return Err("invalid source digest".into()),
            };
            Ok(WriteRequest {
                path: path.to_string(),
                payload: WritePayload::Base64(b64.to_string()),
                expected_source_sha256: expected_digest(expected)?,
            })
        }
    }
}

/// What the host decides about a linked document.
pub struct LinkedDocumentPolicy<'a> {
    /// Names the product in the refusal wording.
    pub app_name: &'a str,
    /// Whether this canonical file may be opened through a link at all.
    pub is_openable: &'a dyn Fn(&Path) -> bool,
    /// The site root of a source document; `None` means its own folder.
    pub site_root: &'a dyn Fn(&Path) -> Option<PathBuf>,
    /// Grant exactly this canonical path (no second resolution) and return its display path.
    pub grant: &'a dyn Fn(PathBuf) -> Result<String, String>,
}

/// Refuse a call issued from an opaque origin (`Origin: null`), which is what a page in a
/// sandboxed preview frame sends.
pub fn refuse_opaque_origin(origin: Option<&str>) -> Result<(), WorkspaceError> {
    if origin.is_some_and(|v| v.trim().eq_ignore_ascii_case("null")) {
        return Err(WorkspaceError::BrokerDenied(
            "a page in the preview cannot open files".into(),
        ));
    }
    Ok(())
}

/// Grant a document the user referenced from inside the app, without offering a general "grant any
/// path" command. `origin` is the request's `Origin` header; an opaque one is refused first.
///
/// With `from`, that source document must already be granted and `target` must lie under its site
/// root (else its folder), so a link never reaches outside the tree the document was granted.
/// Without `from`, `target` is a path the user typed or pasted into the app's own window; a network
/// path is then refused by its text, since nothing vouches for its server. In every case `target`
/// must be an existing file that `policy.is_openable` accepts, and a link on the way to it must not
/// lead to a network place that is neither granted nor below the root.
pub fn open_linked_document(
    grants: &dyn PathGrants,
    policy: &LinkedDocumentPolicy<'_>,
    origin: Option<&str>,
    from: Option<&str>,
    target: &str,
) -> Result<String, WorkspaceError> {
    refuse_opaque_origin(origin)?;
    let outside = || {
        WorkspaceError::BrokerDenied(
            "linked document is outside the source document's site root".into(),
        )
    };
    let unopened = || {
        WorkspaceError::BrokerDenied(
            "this network file is not open; open it through the app first".into(),
        )
    };
    let granted = |path: &str| grants.granted_at_or_above_by_text(path);
    let root = match from {
        Some(from) => {
            // Looking at a network path contacts its server: the grant is asked by text first.
            if read_text(from).0 {
                grants
                    .require_granted_normalized(&recorded_form(from), "source document")
                    .map_err(broker_error)?;
            }
            if !links_allowed(Path::new(from), &granted) {
                return Err(unopened());
            }
            let from = grants.normalize_existing_file(from).map_err(broker_error)?;
            grants
                .require_granted_normalized(&from, "source document")
                .map_err(broker_error)?;
            let root = (policy.site_root)(&from)
                .or_else(|| from.parent().map(Path::to_path_buf))
                .ok_or_else(|| {
                    WorkspaceError::FileNotFound("source document has no parent directory".into())
                })?;
            let shown = grants.path_to_string(&root);
            let rel = text_below(&shown, target);
            if read_text(target).0 && rel.is_none() {
                return Err(outside());
            }
            if !links_allowed(Path::new(target), &|path| {
                granted(path) || text_below(&shown, path).is_some()
            }) {
                return Err(outside());
            }
            if let (true, Some(rel)) = (read_text(target).0, rel) {
                rightkit_fs::contain(&root, rel).map_err(|_| outside())?;
            }
            Some(root)
        }
        None => {
            if read_text(target).0 || !links_allowed(Path::new(target), &granted) {
                return Err(unopened());
            }
            None
        }
    };
    let target_path = grants
        .normalize_existing_file(target)
        .map_err(broker_error)?;
    if !(policy.is_openable)(&target_path) {
        return Err(WorkspaceError::UnsupportedFormat(format!(
            "linked file type is not openable in {}",
            policy.app_name
        )));
    }
    if root.is_some_and(|root| !target_path.starts_with(&root)) {
        return Err(outside());
    }
    (policy.grant)(target_path).map_err(broker_error)
}

pub fn write_document_payload(
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    path: &str,
    payload: WritePayload,
) -> Result<(), WorkspaceError> {
    write_document_payload_checked(grants, docs, path, payload, None)
}

/// [`write_document_payload`] that refuses a stale save: with `expected_source_sha256` set, a file
/// changed on disk since that digest is left untouched and the error is
/// [`WorkspaceError::WriteConflict`].
pub fn write_document_payload_checked(
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    path: &str,
    payload: WritePayload,
    expected_source_sha256: Option<&str>,
) -> Result<(), WorkspaceError> {
    let path = granted_write_target(path, grants).map_err(broker_error)?;
    let result = match payload {
        WritePayload::Raw(bytes) => {
            docs.write_raw_bytes_checked(&path, &bytes, expected_source_sha256)
        }
        WritePayload::Base64(b64) => docs.write_bytes_checked(&path, &b64, expected_source_sha256),
    };
    if result.is_ok()
        && grants
            .record_write_target(std::path::Path::new(&path))
            .is_err()
    {
        eprintln!("rightkit-document-workspace: a saved path could not be recorded for re-grant");
    }
    result.map_err(|e| {
        if e.starts_with("write conflict:") {
            WorkspaceError::WriteConflict(e)
        } else {
            WorkspaceError::Io(e)
        }
    })
}

/// Save a binary document and answer the digest of what was written, which the next save sends back.
pub fn save_document(
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    request: WriteRequest,
) -> Result<WrittenDocument, WorkspaceError> {
    let bytes = request.payload.into_bytes().map_err(WorkspaceError::Io)?;
    let source_sha256 = sha256_bytes(&bytes);
    write_document_payload_checked(
        grants,
        docs,
        &request.path,
        WritePayload::Raw(bytes),
        request.expected_source_sha256.as_deref(),
    )?;
    Ok(WrittenDocument { source_sha256 })
}

pub fn copy_document(
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    source_path: &str,
    target_path: &str,
) -> Result<(), WorkspaceError> {
    let source = authorize_existing_for_read(source_path, grants).map_err(broker_error)?;
    let target = granted_write_target(target_path, grants).map_err(broker_error)?;
    docs.copy_document(&source, &target)
        .map_err(WorkspaceError::Io)?;
    grants
        .record_write_target(std::path::Path::new(&target))
        .map_err(broker_error)?;
    Ok(())
}

pub fn revoke_path(grants: &dyn PathGrants, path: &str) -> Result<(), WorkspaceError> {
    grants.revoke_path(path).map_err(broker_error)
}

/// List sibling image files in the same directory as an already-opened image, naturally sorted
/// (so `img2` precedes `img10`), and grant each so the viewer can page through the folder in
/// place. The input must already be authorized, which scopes this to a folder the user chose, and
/// the filter is image-only so this never authorizes arbitrary file types. The returned list
/// includes the current image.
pub fn list_sibling_images(
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    path: &str,
) -> Result<Vec<String>, WorkspaceError> {
    let current = authorize_existing_for_read(path, grants).map_err(broker_error)?;
    let dir = std::path::Path::new(&current)
        .parent()
        .ok_or_else(|| WorkspaceError::FileNotFound("image has no parent directory".into()))?
        .to_path_buf();
    // Canonical containment root: a sibling is only granted if its REAL path stays inside this
    // folder. read_dir + canonicalize follow symlinks, so without this a symlink in the folder
    // pointing at an image elsewhere on disk would get a grant.
    let dir_canon = std::fs::canonicalize(&dir)?;
    let mut images: Vec<std::path::PathBuf> = std::fs::read_dir(&dir)?
        .flatten()
        .filter(|entry| {
            // A link to a share that is not open is not followed.
            entry.file_type().is_ok_and(|kind| {
                !kind.is_symlink()
                    || links_allowed(&entry.path(), &|p| grants.granted_at_or_above_by_text(p))
            })
        })
        .map(|entry| entry.path())
        .filter(|p| p.is_file() && docs.format_of(&p.to_string_lossy()) == "image")
        .filter_map(|p| std::fs::canonicalize(&p).ok()) // resolve symlinks to their real target
        .filter(|c| c.starts_with(&dir_canon)) // drop anything whose real path escapes the folder
        .collect();
    images.sort_by(|a, b| natural_cmp(&file_name_lossy(a), &file_name_lossy(b)));
    images.dedup(); // a symlink + its target both resolve here: grant the file once
    Ok(grants.grant_existing_files(&images))
}

fn file_name_lossy(p: &std::path::Path) -> String {
    p.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Case-insensitive natural ordering: letter runs compare lexically (lowercased), digit runs compare
/// by numeric value so `2` sorts before `10`. Ties on value fall back to raw length then bytes for a
/// stable, deterministic order (e.g. `img02` vs `img2`). Shared with `explorer` for its tree sort.
pub fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    let mut ai = a.chars().peekable();
    let mut bi = b.chars().peekable();
    loop {
        match (ai.peek().copied(), bi.peek().copied()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(ac), Some(bc)) => {
                if ac.is_ascii_digit() && bc.is_ascii_digit() {
                    let an = take_digits(&mut ai);
                    let bn = take_digits(&mut bi);
                    let at = an.trim_start_matches('0');
                    let bt = bn.trim_start_matches('0');
                    let ord = at
                        .len()
                        .cmp(&bt.len())
                        .then_with(|| at.cmp(bt))
                        .then_with(|| an.len().cmp(&bn.len()));
                    if ord != Ordering::Equal {
                        return ord;
                    }
                } else {
                    let ord = ac.to_ascii_lowercase().cmp(&bc.to_ascii_lowercase());
                    if ord != Ordering::Equal {
                        return ord;
                    }
                    ai.next();
                    bi.next();
                }
            }
        }
    }
}

fn take_digits(it: &mut std::iter::Peekable<std::str::Chars>) -> String {
    let mut s = String::new();
    while let Some(&c) = it.peek() {
        if !c.is_ascii_digit() {
            break;
        }
        s.push(c);
        it.next();
    }
    s
}

pub fn file_fingerprint(
    grants: &dyn PathGrants,
    docs: &dyn DocumentBackend,
    path: &str,
    digest: bool,
) -> Result<FileFingerprint, WorkspaceError> {
    let path = granted_file(path, grants).map_err(broker_error)?;
    let mut fingerprint = docs.fingerprint(&path).map_err(WorkspaceError::Io)?;
    if digest {
        fingerprint.source_sha256 = Some(file_digest(&path)?);
    }
    Ok(fingerprint)
}

pub fn watch_file(
    grants: &dyn PathGrants,
    watcher: &dyn WorkspaceWatcher,
    path: &str,
) -> Result<(), WorkspaceError> {
    let path = granted_file(path, grants).map_err(broker_error)?;
    watcher.watch_files(&[path]).map_err(WorkspaceError::Watch)
}

pub fn watch_files(
    grants: &dyn PathGrants,
    watcher: &dyn WorkspaceWatcher,
    paths: &[String],
) -> Result<(), WorkspaceError> {
    // Authorize each path independently; skip any no longer granted/existing rather than failing
    // the whole arm (a navigated sub-page may have been deleted or had its grant revoked).
    let authorized: Vec<String> = paths
        .iter()
        .filter_map(|p| granted_file(p, grants).ok())
        .collect();
    if authorized.is_empty() {
        // Nothing left to watch (last tab closed, or every grant revoked): drop the previous
        // watcher instead of leaving it armed on files no open tab owns anymore.
        watcher.clear_files();
        return Ok(());
    }
    watcher
        .watch_files(&authorized)
        .map_err(WorkspaceError::Watch)
}
