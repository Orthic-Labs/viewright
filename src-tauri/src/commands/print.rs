use crate::error::ViewRightError;

#[tauri::command]
pub fn print_current_webview(window: tauri::WebviewWindow) -> Result<(), ViewRightError> {
    window
        .print()
        .map_err(|e| ViewRightError::Other(e.to_string()))
}
