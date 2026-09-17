use tauri::{AppHandle, Manager};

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

// Every command below does a small SQLite read/write and/or broker path normalization
// (`fs::metadata` + `canonicalize`). Individually cheap, but none of it belongs on the IPC/UI
// thread, so each body runs inside `spawn_blocking`. `State<'_, T>` is a non-'static borrow, so the
// closures re-resolve `Db`/`PathBroker` from the `AppHandle` (same pattern as
// `read_clipboard_content`).

#[tauri::command]
pub async fn list_recent(
    limit: Option<i64>,
    app: AppHandle,
) -> Result<Vec<FileEntry>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Db>();
        let broker = app.state::<PathBroker>();
        db.list_recent(clamp_recent_limit(limit))
            .map(|rows| tokenized_entries(rows, &broker))
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn clear_recent(app: AppHandle) -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Db>()
            .clear_recent()
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn is_pinned_path(path: String, app: AppHandle) -> Result<bool, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = app
            .state::<PathBroker>()
            .require_existing_file(&path)
            .map_err(broker_error)?;
        app.state::<Db>()
            .is_pinned(&path)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn toggle_pin(
    path: String,
    display_name: String,
    format: String,
    app: AppHandle,
) -> Result<bool, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let _ = format;
        let path = app
            .state::<PathBroker>()
            .require_existing_file(&path)
            .map_err(broker_error)?;
        let format = documents::format_of(&path).to_string();
        app.state::<Db>()
            .toggle_pin(&path, &display_name, &format)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn record_recent(
    path: String,
    display_name: String,
    _format: String,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = app
            .state::<PathBroker>()
            .require_existing_file(&path)
            .map_err(broker_error)?;
        let format = documents::format_of(&path).to_string();
        app.state::<Db>()
            .record_recent(&path, &display_name, &format)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn save_view_state(
    path: String,
    last_view: String,
    view_meta: Option<String>,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = app
            .state::<PathBroker>()
            .require_existing_file(&path)
            .map_err(broker_error)?;
        let format = documents::format_of(&path).to_string();
        let display_name = std::path::Path::new(&path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&path)
            .to_string();
        app.state::<Db>()
            .save_view_state(
                &path,
                &last_view,
                view_meta.as_deref(),
                &display_name,
                &format,
            )
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn save_session(tabs: Vec<(String, bool)>, app: AppHandle) -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let broker = app.state::<PathBroker>();
        // Only persist paths that the broker recognizes (have a live grant). Silently skip others.
        let valid: Vec<(String, bool)> = tabs
            .into_iter()
            .filter(|(path, _)| broker.require_existing_file(path).is_ok())
            .collect();
        let refs: Vec<(&str, bool)> = valid.iter().map(|(p, a)| (p.as_str(), *a)).collect();
        app.state::<Db>()
            .save_session(&refs)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn load_session(app: AppHandle) -> Result<Vec<(String, bool)>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let rows = app
            .state::<Db>()
            .load_session()
            .map_err(ViewRightError::from)?;
        // Map real paths to one-shot known tokens. Skip files that no longer exist.
        let broker = app.state::<PathBroker>();
        let mut result = Vec::new();
        for (path, active) in rows {
            if let Ok(token) = broker.register_known_stored_path(&path) {
                result.push((token, active));
            }
        }
        Ok(result)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn clear_session(app: AppHandle) -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Db>()
            .clear_session()
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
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
