use tauri::{AppHandle, State};

use crate::documents::{self, RawDocument};
use crate::persistence::{Db, FileEntry};
use crate::watcher::{self, WatcherState};

#[tauri::command]
pub fn read_document(path: String, db: State<Db>) -> Result<RawDocument, String> {
    let mut doc = documents::read(&path)?;
    let st = db.view_state(&path).map_err(|e| e.to_string())?;
    doc.last_view = st.last_view;
    doc.last_scroll_pos = st.last_scroll_pos;
    Ok(doc)
}

#[tauri::command]
pub fn list_pinned(db: State<Db>) -> Result<Vec<FileEntry>, String> {
    db.list_pinned().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_recent(limit: Option<i64>, db: State<Db>) -> Result<Vec<FileEntry>, String> {
    db.list_recent(limit.unwrap_or(20)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_pin(path: String, display_name: String, format: String, db: State<Db>) -> Result<bool, String> {
    db.toggle_pin(&path, &display_name, &format).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn record_recent(path: String, display_name: String, format: String, db: State<Db>) -> Result<(), String> {
    db.record_recent(&path, &display_name, &format).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_view_state(path: String, last_view: String, last_scroll_pos: i64, db: State<Db>) -> Result<(), String> {
    db.save_view_state(&path, &last_view, last_scroll_pos).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn watch_file(app: AppHandle, path: String, state: State<WatcherState>) -> Result<(), String> {
    watcher::watch(&app, &state, &path)
}
