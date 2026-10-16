use tauri::{AppHandle, State};

use super::common::authorize_existing_for_read;
use crate::documents::{self, FileFingerprint, RawDocument};
use crate::error::{broker_error, ViewRightError};
use crate::path_broker::PathBroker;
use crate::persistence::Db;
use crate::watcher::{self, WatcherState};

#[tauri::command]
pub async fn read_document(
    path: String,
    db: State<'_, Db>,
    broker: State<'_, PathBroker>,
) -> Result<RawDocument, ViewRightError> {
    let path = authorize_existing_for_read(&path, &broker)?;
    let format = documents::format_of(&path);
    // The broker/db lookups above and below are cheap (Mutex + HashMap / a single SQLite row) and
    // resolved on the calling thread; only the fs::read + text-decode in `documents::read` (up to
    // MAX_TEXT_BYTES / MAX_IMAGE_BYTES) moves to a blocking-pool thread so a large document can't
    // stall the IPC thread.
    let read_path = path.clone();
    let mut doc = tauri::async_runtime::spawn_blocking(move || documents::read(&read_path))
        .await
        .map_err(|e| ViewRightError::Other(e.to_string()))?
        .map_err(|e| match format {
            "unknown" => ViewRightError::UnsupportedFormat(e),
            _ if e.contains("too large") => ViewRightError::DocumentTooLarge(e),
            _ => ViewRightError::Io(e),
        })?;
    if matches!(format, "pdf" | "docx" | "image") {
        doc.stream_token = Some(broker.grant_stream_token(&path)?);
    }
    let st = db.view_state(&path)?;
    doc.last_view = st.last_view;
    doc.view_meta = st.view_meta;
    Ok(doc)
}
#[tauri::command]
pub async fn write_document(
    path: String,
    content: String,
    encoding: Option<String>,
    expected_source_sha256: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<documents::WriteDocumentResult, ViewRightError> {
    let path = broker.require_write_target(&path).map_err(broker_error)?;
    let encoding = encoding.unwrap_or_else(|| "UTF-8".to_string());
    // Heavy body (encode + atomic copy-backup/write/fsync/rename in write_binary_with_backup) runs
    // off the IPC thread; the broker write-target record only needs the path, resolved afterward.
    let write_path = path.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        documents::write(
            &write_path,
            &content,
            &encoding,
            expected_source_sha256.as_deref(),
        )
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?;
    if result.is_ok() {
        let _ = broker.record_write_target(std::path::Path::new(&path));
    }
    result.map_err(|e| {
        if e.starts_with("write conflict:") {
            ViewRightError::WriteConflict(e)
        } else if e.to_ascii_lowercase().contains("encod") {
            ViewRightError::Encoding(e)
        } else {
            ViewRightError::Io(e)
        }
    })
}

/// Header carrying the hex-encoded UTF-8 target path for a raw-body DOCX save. Hex keeps the
/// header ASCII-safe for any filesystem path.
const WRITE_PATH_HEADER: &str = "x-viewright-path-hex";

/// Decoded write request: the target path plus the document bytes (raw) or base64 text (legacy).
#[derive(Debug, PartialEq)]
enum WritePayload {
    Raw(Vec<u8>),
    Base64(String),
}

fn decode_hex_path(hex: &str) -> Result<String, String> {
    if hex.is_empty() || hex.len() % 2 != 0 {
        return Err("invalid write path header".into());
    }
    let mut bytes = Vec::with_capacity(hex.len() / 2);
    for pair in hex.as_bytes().chunks(2) {
        let pair = std::str::from_utf8(pair).map_err(|_| "invalid write path header")?;
        bytes.push(u8::from_str_radix(pair, 16).map_err(|_| "invalid write path header")?);
    }
    String::from_utf8(bytes).map_err(|_| "invalid write path header".to_string())
}

/// Raw bodies (the app's path) carry bytes in the IPC body and the path in a header, so the DOCX
/// never passes through a JS base64 encode. A JSON `{path, contentBase64}` body is still accepted
/// for older callers.
fn parse_write_request(
    body: &tauri::ipc::InvokeBody,
    headers: &tauri::http::HeaderMap,
) -> Result<(String, WritePayload), String> {
    match body {
        tauri::ipc::InvokeBody::Raw(bytes) => {
            let hex = headers
                .get(WRITE_PATH_HEADER)
                .and_then(|v| v.to_str().ok())
                .ok_or("missing write path header")?;
            Ok((decode_hex_path(hex)?, WritePayload::Raw(bytes.clone())))
        }
        tauri::ipc::InvokeBody::Json(value) => {
            let path = value
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or("missing path")?;
            let b64 = value
                .get("contentBase64")
                .and_then(|v| v.as_str())
                .ok_or("missing contentBase64")?;
            Ok((path.to_string(), WritePayload::Base64(b64.to_string())))
        }
    }
}

#[tauri::command]
pub async fn write_document_base64(
    request: tauri::ipc::Request<'_>,
    broker: State<'_, PathBroker>,
) -> Result<(), ViewRightError> {
    let (path, payload) =
        parse_write_request(request.body(), request.headers()).map_err(ViewRightError::Io)?;
    let path = broker.require_write_target(&path).map_err(broker_error)?;
    // Heavy body (optional base64 decode + atomic copy-backup/write/fsync/rename) runs off the IPC
    // thread.
    let write_path = path.clone();
    let result = tauri::async_runtime::spawn_blocking(move || match payload {
        WritePayload::Raw(bytes) => documents::write_raw_bytes(&write_path, &bytes),
        WritePayload::Base64(b64) => documents::write_bytes(&write_path, &b64),
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?;
    if result.is_ok() {
        let _ = broker.record_write_target(std::path::Path::new(&path));
    }
    result.map_err(ViewRightError::Io)
}

#[cfg(test)]
mod write_request_tests {
    use super::*;
    use tauri::http::{HeaderMap, HeaderValue};

    fn hex(s: &str) -> String {
        s.bytes().map(|b| format!("{b:02x}")).collect()
    }

    #[test]
    fn raw_body_keeps_bytes_and_non_ascii_path() {
        let mut headers = HeaderMap::new();
        let path = "/tmp/résumé \u{1F600}.docx";
        headers.insert(WRITE_PATH_HEADER, HeaderValue::from_str(&hex(path)).unwrap());
        let bytes = vec![0u8, 1, 2, 255, 80, 75];
        let body = tauri::ipc::InvokeBody::Raw(bytes.clone());
        let (p, payload) = parse_write_request(&body, &headers).unwrap();
        assert_eq!(p, path);
        assert_eq!(payload, WritePayload::Raw(bytes));
    }

    #[test]
    fn raw_body_without_header_or_bad_hex_is_rejected() {
        let body = tauri::ipc::InvokeBody::Raw(vec![1]);
        assert!(parse_write_request(&body, &HeaderMap::new()).is_err());
        let mut headers = HeaderMap::new();
        headers.insert(WRITE_PATH_HEADER, HeaderValue::from_static("zz"));
        assert!(parse_write_request(&body, &headers).is_err());
    }

    #[test]
    fn json_body_still_accepted_for_legacy_callers() {
        let body = tauri::ipc::InvokeBody::Json(
            serde_json::json!({"path": "/tmp/a.docx", "contentBase64": "AQID"}),
        );
        let (p, payload) = parse_write_request(&body, &HeaderMap::new()).unwrap();
        assert_eq!(p, "/tmp/a.docx");
        assert_eq!(payload, WritePayload::Base64("AQID".into()));
    }

    #[test]
    fn raw_write_round_trips_bytes_exactly() {
        let dir = std::env::temp_dir().join(format!("vr-raw-write-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("rt.docx");
        let bytes: Vec<u8> = (0..=255u8).cycle().take(300_000).collect();
        documents::write_raw_bytes(file.to_str().unwrap(), &bytes).unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), bytes);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[tauri::command]
pub async fn copy_document(
    source_path: String,
    target_path: String,
    broker: State<'_, PathBroker>,
) -> Result<(), ViewRightError> {
    let source = authorize_existing_for_read(&source_path, &broker).map_err(broker_error)?;
    let target = broker
        .require_write_target(&target_path)
        .map_err(broker_error)?;
    let write_target = target.clone();
    tauri::async_runtime::spawn_blocking(move || documents::copy_document(&source, &write_target))
        .await
        .map_err(|e| ViewRightError::Other(e.to_string()))?
        .map_err(ViewRightError::Io)?;
    broker
        .record_write_target(std::path::Path::new(&target))
        .map_err(broker_error)?;
    Ok(())
}

#[tauri::command]
pub fn revoke_path(path: String, broker: State<PathBroker>) -> Result<(), ViewRightError> {
    broker.revoke_path(&path).map_err(broker_error)
}

/// List sibling image files in the same directory as an already-opened image, naturally sorted
/// (so `img2` precedes `img10`, matching Windows Explorer/Photos), and grant each so the viewer can
/// page through the folder in place. The input must already be authorized — the user opened it —
/// which is exactly what scopes this to a folder they chose, and the filter is image-only so this
/// never authorizes arbitrary file types. The returned list includes the current image, so the
/// caller finds its position by matching `doc.path` (both are `path_to_string` of the canonical
/// path, so they compare equal).
#[tauri::command]
pub async fn list_sibling_images(
    path: String,
    broker: State<'_, PathBroker>,
) -> Result<Vec<String>, ViewRightError> {
    let current = authorize_existing_for_read(&path, &broker).map_err(broker_error)?;
    let dir = std::path::Path::new(&current)
        .parent()
        .ok_or_else(|| ViewRightError::FileNotFound("image has no parent directory".into()))?
        .to_path_buf();
    // The directory walk + per-entry canonicalize (heavy for large folders) runs off the IPC thread;
    // granting each resolved path back through the broker is cheap and happens after, on the caller.
    let images: Vec<std::path::PathBuf> = tauri::async_runtime::spawn_blocking(
        move || -> Result<Vec<std::path::PathBuf>, ViewRightError> {
            // Canonical containment root: a sibling is only granted if its REAL path stays inside this
            // folder. read_dir + canonicalize follow symlinks, so without this a symlink in the folder
            // pointing at an image elsewhere on disk would get a broker grant — the same escape
            // `html_assets` guards against.
            let dir_canon = std::fs::canonicalize(&dir)?;
            let mut images: Vec<std::path::PathBuf> = std::fs::read_dir(&dir)?
                .filter_map(|entry| entry.ok().map(|e| e.path()))
                .filter(|p| p.is_file() && documents::format_of(&p.to_string_lossy()) == "image")
                .filter_map(|p| std::fs::canonicalize(&p).ok()) // resolve symlinks to their real target
                .filter(|c| c.starts_with(&dir_canon)) // drop anything whose real path escapes the folder
                .collect();
            images.sort_by(|a, b| natural_cmp(&file_name_lossy(a), &file_name_lossy(b)));
            images.dedup(); // a symlink + its target both resolve here — grant the file once
            Ok(images)
        },
    )
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))??;
    Ok(images
        .iter()
        .filter_map(|p| broker.grant_existing_file_path(p).ok())
        .collect())
}

fn file_name_lossy(p: &std::path::Path) -> String {
    p.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Case-insensitive natural ordering: letter runs compare lexically (lowercased), digit runs compare
/// by numeric value so `2` sorts before `10`. Ties on value fall back to raw length then bytes for a
/// stable, deterministic order (e.g. `img02` vs `img2`). Shared with `explorer` for its tree sort.
pub(crate) fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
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

#[tauri::command]
pub fn file_fingerprint(
    path: String,
    broker: State<PathBroker>,
) -> Result<FileFingerprint, ViewRightError> {
    let path = broker.require_existing_file(&path).map_err(broker_error)?;
    documents::fingerprint(&path).map_err(ViewRightError::Io)
}

#[tauri::command]
pub fn watch_file(
    app: AppHandle,
    path: String,
    state: State<WatcherState>,
    broker: State<PathBroker>,
) -> Result<(), ViewRightError> {
    let path = broker.require_existing_file(&path).map_err(broker_error)?;
    watcher::watch_many(&app, &state, &[path]).map_err(ViewRightError::Watch)
}

#[tauri::command]
pub fn watch_files(
    app: AppHandle,
    paths: Vec<String>,
    state: State<WatcherState>,
    broker: State<PathBroker>,
) -> Result<(), ViewRightError> {
    // Authorize each path independently; skip any no longer granted/existing rather than failing the
    // whole arm (a navigated sub-page may have been deleted or had its grant revoked).
    let authorized: Vec<String> = paths
        .iter()
        .filter_map(|p| broker.require_existing_file(p).ok())
        .collect();
    if authorized.is_empty() {
        // Nothing left to watch (last tab closed, or every grant revoked): drop the previous
        // watcher instead of leaving it armed on files no open tab owns anymore.
        if let Ok(mut guard) = state.0.lock() {
            *guard = None;
        }
        return Ok(());
    }
    watcher::watch_many(&app, &state, &authorized).map_err(ViewRightError::Watch)
}
