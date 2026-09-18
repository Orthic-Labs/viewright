// ---------------------------------------------------------------------------
// Other platforms — file association commands are macOS/Windows-only stubs
// ---------------------------------------------------------------------------

use super::*;

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub async fn markdown_association_status() -> Result<MarkdownAssociationStatus, String> {
    Err("Markdown file associations are managed on macOS only.".to_string())
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub async fn file_association_status() -> Result<FileAssociationStatus, String> {
    Err("File associations are managed on macOS only.".to_string())
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub fn set_markdown_default_handler(
    _app: tauri::AppHandle,
) -> Result<SetMarkdownDefaultHandlerResult, String> {
    Err("Markdown file associations are managed on macOS only.".to_string())
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub async fn set_file_association_defaults(
    _app: tauri::AppHandle,
    _format_ids: Vec<String>,
) -> Result<SetFileAssociationDefaultsResult, String> {
    Err("File associations are managed on macOS only.".to_string())
}
