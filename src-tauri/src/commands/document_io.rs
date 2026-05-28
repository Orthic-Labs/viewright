use tauri::{AppHandle, State};

use super::common::authorize_existing_for_read;
use crate::documents::{self, FileFingerprint, RawDocument};
use crate::path_broker::PathBroker;
use crate::persistence::Db;
use crate::watcher::{self, WatcherState};

#[tauri::command]
pub fn read_document(
    path: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<RawDocument, String> {
    let path = authorize_existing_for_read(&path, &broker)?;
    let mut doc = documents::read(&path)?;
    let format = documents::format_of(&path);
    if matches!(format, "pdf" | "docx" | "image") {
        doc.stream_token = Some(broker.grant_stream_token(&path)?);
    }
    let st = db.view_state(&path).map_err(|e| e.to_string())?;
    doc.last_view = st.last_view;
    doc.last_scroll_pos = st.last_scroll_pos;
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
    documents::write(&path, &content, encoding.as_deref().unwrap_or("UTF-8"))
}

#[tauri::command]
pub fn write_document_base64(
    path: String,
    content_base64: String,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_write_target(&path)?;
    documents::write_bytes(&path, &content_base64)
}

#[tauri::command]
pub fn revoke_path(path: String, broker: State<PathBroker>) -> Result<(), String> {
    broker.revoke_path(&path)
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
    watcher::watch_many(&app, &state, &[path])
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
    watcher::watch_many(&app, &state, &authorized)
}
