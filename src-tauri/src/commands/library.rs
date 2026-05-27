use tauri::State;

use crate::documents;
use crate::path_broker::PathBroker;
use crate::persistence::{Db, FileEntry};

fn clamp_recent_limit(limit: Option<i64>) -> i64 {
    limit.unwrap_or(20).clamp(1, 50)
}

fn tokenized_entries(entries: Vec<FileEntry>, broker: &PathBroker) -> Vec<FileEntry> {
    entries
        .into_iter()
        .filter_map(|mut entry| {
            let token = broker.register_known_existing_path(&entry.path).ok()?;
            entry.path = token;
            Some(entry)
        })
        .collect()
}

#[tauri::command]
pub fn list_pinned(db: State<Db>, broker: State<PathBroker>) -> Result<Vec<FileEntry>, String> {
    db.list_pinned()
        .map(|rows| tokenized_entries(rows, &broker))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_recent(
    limit: Option<i64>,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<Vec<FileEntry>, String> {
    db.list_recent(clamp_recent_limit(limit))
        .map(|rows| tokenized_entries(rows, &broker))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn is_pinned_path(
    path: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<bool, String> {
    let path = broker.require_existing_file(&path)?;
    db.is_pinned(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_pin(
    path: String,
    display_name: String,
    format: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<bool, String> {
    let _ = format;
    let path = broker.require_existing_file(&path)?;
    let format = documents::format_of(&path).to_string();
    db.toggle_pin(&path, &display_name, &format)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn record_recent(
    path: String,
    display_name: String,
    _format: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_existing_file(&path)?;
    let format = documents::format_of(&path).to_string();
    db.record_recent(&path, &display_name, &format)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_view_state(
    path: String,
    last_view: String,
    last_scroll_pos: i64,
    view_meta: Option<String>,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_existing_file(&path)?;
    db.save_view_state(&path, &last_view, last_scroll_pos, view_meta.as_deref())
        .map_err(|e| e.to_string())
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
