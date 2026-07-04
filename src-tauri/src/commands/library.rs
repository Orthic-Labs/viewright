use tauri::State;

use crate::documents;
use crate::error::{broker_error, ViewRightError};
use crate::path_broker::PathBroker;
use crate::persistence::{Db, FileEntry};

fn clamp_recent_limit(limit: Option<i64>) -> i64 {
    limit.unwrap_or(20).clamp(1, 50)
}

fn tokenized_entries(entries: Vec<FileEntry>, broker: &PathBroker) -> Vec<FileEntry> {
    entries
        .into_iter()
        .filter_map(|mut entry| {
            let token = broker.register_known_stored_path(&entry.path).ok()?;
            entry.path = token;
            Some(entry)
        })
        .collect()
}

#[tauri::command]
pub fn list_pinned(
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<Vec<FileEntry>, ViewRightError> {
    db.list_pinned()
        .map(|rows| tokenized_entries(rows, &broker))
        .map_err(ViewRightError::from)
}

#[tauri::command]
pub fn list_recent(
    limit: Option<i64>,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<Vec<FileEntry>, ViewRightError> {
    db.list_recent(clamp_recent_limit(limit))
        .map(|rows| tokenized_entries(rows, &broker))
        .map_err(ViewRightError::from)
}

#[tauri::command]
pub fn is_pinned_path(
    path: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<bool, ViewRightError> {
    let path = broker.require_existing_file(&path).map_err(broker_error)?;
    db.is_pinned(&path).map_err(ViewRightError::from)
}

#[tauri::command]
pub fn toggle_pin(
    path: String,
    display_name: String,
    format: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<bool, ViewRightError> {
    let _ = format;
    let path = broker.require_existing_file(&path).map_err(broker_error)?;
    let format = documents::format_of(&path).to_string();
    db.toggle_pin(&path, &display_name, &format)
        .map_err(ViewRightError::from)
}

#[tauri::command]
pub fn record_recent(
    path: String,
    display_name: String,
    _format: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<(), ViewRightError> {
    let path = broker.require_existing_file(&path).map_err(broker_error)?;
    let format = documents::format_of(&path).to_string();
    db.record_recent(&path, &display_name, &format)
        .map_err(ViewRightError::from)
}

#[tauri::command]
pub fn save_view_state(
    path: String,
    last_view: String,
    view_meta: Option<String>,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<(), ViewRightError> {
    let path = broker.require_existing_file(&path).map_err(broker_error)?;
    let format = documents::format_of(&path).to_string();
    let display_name = std::path::Path::new(&path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&path)
        .to_string();
    db.save_view_state(
        &path,
        &last_view,
        view_meta.as_deref(),
        &display_name,
        &format,
    )
    .map_err(ViewRightError::from)
}

#[tauri::command]
pub fn save_session(
    tabs: Vec<(String, bool)>,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<(), ViewRightError> {
    // Only persist paths that the broker recognizes (have a live grant). Silently skip others.
    let valid: Vec<(String, bool)> = tabs
        .into_iter()
        .filter(|(path, _)| broker.require_existing_file(path).is_ok())
        .collect();
    let refs: Vec<(&str, bool)> = valid.iter().map(|(p, a)| (p.as_str(), *a)).collect();
    db.save_session(&refs).map_err(ViewRightError::from)
}

#[tauri::command]
pub fn load_session(
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<Vec<(String, bool)>, ViewRightError> {
    let rows = db.load_session().map_err(ViewRightError::from)?;
    // Map real paths to one-shot known tokens. Skip files that no longer exist.
    let mut result = Vec::new();
    for (path, active) in rows {
        if let Ok(token) = broker.register_known_stored_path(&path) {
            result.push((token, active));
        }
    }
    Ok(result)
}

#[tauri::command]
pub fn clear_session(db: State<Db>) -> Result<(), ViewRightError> {
    db.clear_session().map_err(ViewRightError::from)
}

#[cfg(test)]
mod tests {
    use super::clamp_recent_limit;

    #[test]
    fn clamps_recent_limit_to_sane_range() {
        assert_eq!(clamp_recent_limit(None), 20);
        assert_eq!(clamp_recent_limit(Some(10)), 10);
        assert_eq!(clamp_recent_limit(Some(-1)), 1);
        assert_eq!(clamp_recent_limit(Some(0)), 1);
        assert_eq!(clamp_recent_limit(Some(9999)), 50);
    }
}
