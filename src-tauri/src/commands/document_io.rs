use tauri::{AppHandle, State};

use super::common::authorize_existing_for_read;
use crate::documents::{self, FileFingerprint, RawDocument};
use crate::error::ViewRightError;
use crate::path_broker::PathBroker;
use crate::persistence::Db;
use crate::watcher::{self, WatcherState};

#[tauri::command]
pub fn read_document(
    path: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<RawDocument, ViewRightError> {
    let path = authorize_existing_for_read(&path, &broker)?;
    let format = documents::format_of(&path);
    let mut doc = documents::read(&path).map_err(|e| match format {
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
pub fn write_document(
    path: String,
    content: String,
    encoding: Option<String>,
    broker: State<PathBroker>,
) -> Result<String, String> {
    let path = broker.require_write_target(&path)?;
    let result = documents::write(&path, &content, encoding.as_deref().unwrap_or("UTF-8"));
    if result.is_ok() {
        let _ = broker.record_write_target(std::path::Path::new(&path));
    }
    result
}

#[tauri::command]
pub fn write_document_base64(
    path: String,
    content_base64: String,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_write_target(&path)?;
    let result = documents::write_bytes(&path, &content_base64);
    if result.is_ok() {
        let _ = broker.record_write_target(std::path::Path::new(&path));
    }
    result
}

#[tauri::command]
pub fn revoke_path(path: String, broker: State<PathBroker>) -> Result<(), String> {
    broker.revoke_path(&path)
}

/// List sibling image files in the same directory as an already-opened image, naturally sorted
/// (so `img2` precedes `img10`, matching Windows Explorer/Photos), and grant each so the viewer can
/// page through the folder in place. The input must already be authorized — the user opened it —
/// which is exactly what scopes this to a folder they chose, and the filter is image-only so this
/// never authorizes arbitrary file types. The returned list includes the current image, so the
/// caller finds its position by matching `doc.path` (both are `path_to_string` of the canonical
/// path, so they compare equal).
#[tauri::command]
pub fn list_sibling_images(path: String, broker: State<PathBroker>) -> Result<Vec<String>, String> {
    let current = authorize_existing_for_read(&path, &broker)?;
    let dir = std::path::Path::new(&current)
        .parent()
        .ok_or_else(|| "image has no parent directory".to_string())?
        .to_path_buf();
    // Canonical containment root: a sibling is only granted if its REAL path stays inside this folder.
    // read_dir + canonicalize follow symlinks, so without this a symlink in the folder pointing at an
    // image elsewhere on disk would get a broker grant — the same escape `html_assets` guards against.
    let dir_canon = std::fs::canonicalize(&dir).map_err(|e| e.to_string())?;
    let mut images: Vec<std::path::PathBuf> = std::fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|p| p.is_file() && documents::format_of(&p.to_string_lossy()) == "image")
        .filter_map(|p| std::fs::canonicalize(&p).ok()) // resolve symlinks to their real target
        .filter(|c| c.starts_with(&dir_canon)) // drop anything whose real path escapes the folder
        .collect();
    images.sort_by(|a, b| natural_cmp(&file_name_lossy(a), &file_name_lossy(b)));
    images.dedup(); // a symlink + its target both resolve here — grant the file once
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
/// stable, deterministic order (e.g. `img02` vs `img2`).
fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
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
) -> Result<FileFingerprint, String> {
    let path = broker.require_existing_file(&path)?;
    documents::fingerprint(&path)
}

#[tauri::command]
pub fn watch_file(
    app: AppHandle,
    path: String,
    state: State<WatcherState>,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_existing_file(&path)?;
    watcher::watch_many(&app, &state, &[path], app.clone())
}

#[tauri::command]
pub fn watch_files(
    app: AppHandle,
    paths: Vec<String>,
    state: State<WatcherState>,
    broker: State<PathBroker>,
) -> Result<(), String> {
    // Authorize each path independently; skip any no longer granted/existing rather than failing the
    // whole arm (a navigated sub-page may have been deleted or had its grant revoked).
    let authorized: Vec<String> = paths
        .iter()
        .filter_map(|p| broker.require_existing_file(p).ok())
        .collect();
    if authorized.is_empty() {
        return Ok(());
    }
    watcher::watch_many(&app, &state, &authorized, app.clone())
}

#[cfg(test)]
mod tests {
    use super::natural_cmp;
    use std::cmp::Ordering;

    #[test]
    fn numbers_sort_by_value_not_lexically() {
        assert_eq!(natural_cmp("img2.png", "img10.png"), Ordering::Less);
        assert_eq!(natural_cmp("img10.png", "img2.png"), Ordering::Greater);
        assert_eq!(natural_cmp("p9", "p100"), Ordering::Less);
    }

    #[test]
    fn case_insensitive_letters() {
        assert_eq!(natural_cmp("Apple.jpg", "banana.jpg"), Ordering::Less);
        assert_eq!(natural_cmp("ZEBRA.jpg", "apple.jpg"), Ordering::Greater);
    }

    #[test]
    fn equal_value_breaks_tie_by_length() {
        assert_eq!(natural_cmp("img2.png", "img2.png"), Ordering::Equal);
        // Same numeric value (2 == 02): the longer, zero-padded run sorts after — deterministic & stable.
        assert_eq!(natural_cmp("img02.png", "img2.png"), Ordering::Greater);
        assert_eq!(natural_cmp("img2.png", "img02.png"), Ordering::Less);
    }

    #[test]
    fn natural_order_full_list() {
        let mut v = vec!["a10", "a2", "a1", "b1", "A3"];
        v.sort_by(|x, y| natural_cmp(x, y));
        assert_eq!(v, vec!["a1", "a2", "A3", "a10", "b1"]);
    }
}
