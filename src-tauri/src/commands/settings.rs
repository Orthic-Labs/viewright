use tauri::{AppHandle, Manager};

use crate::error::ViewRightError;
use crate::persistence::Db;

/// Read the SQLite mirror of a settings blob. Returns `None` when the key has never been written
/// (fresh install, or an install that predates this lane) — the frontend treats that as "nothing to
/// hydrate from" and keeps its localStorage/defaults.
///
/// Cheap, but a synchronous command would still run the SQLite read on the IPC/UI thread — so it
/// runs on the blocking pool. `State<'_, Db>` is a non-'static borrow, hence `AppHandle` + `state()`.
#[tauri::command]
pub async fn settings_get(key: String, app: AppHandle) -> Result<Option<String>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Db>()
            .settings_get(&key)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

/// Mirror a settings blob into SQLite. Fire-and-forget from the frontend's perspective — localStorage
/// stays the synchronous fast path; this call only protects against a WebView2 profile wipe.
#[tauri::command]
pub async fn settings_set(
    key: String,
    value: String,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    let mirror_key = key.clone();
    let mirror_value = value.clone();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Db>()
            .settings_set(&mirror_key, &mirror_value)
            .map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))??;
    if key == "vr.settings.v1" {
        let enabled = serde_json::from_str::<serde_json::Value>(&value)
            .ok()
            .and_then(|settings| {
                settings
                    .get("diagnostics")
                    .and_then(|value| value.as_bool())
            })
            .unwrap_or(true);
        crate::logs::set_enabled(enabled);
    }
    Ok(())
}
