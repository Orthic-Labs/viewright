use tauri::State;

use crate::error::ViewRightError;
use crate::persistence::Db;

/// Read the SQLite mirror of a settings blob. Returns `None` when the key has never been written
/// (fresh install, or an install that predates this lane) — the frontend treats that as "nothing to
/// hydrate from" and keeps its localStorage/defaults.
#[tauri::command]
pub fn settings_get(key: String, db: State<Db>) -> Result<Option<String>, ViewRightError> {
    db.settings_get(&key).map_err(ViewRightError::from)
}

/// Mirror a settings blob into SQLite. Fire-and-forget from the frontend's perspective — localStorage
/// stays the synchronous fast path; this call only protects against a WebView2 profile wipe.
#[tauri::command]
pub fn settings_set(key: String, value: String, db: State<Db>) -> Result<(), ViewRightError> {
    db.settings_set(&key, &value).map_err(ViewRightError::from)
}
