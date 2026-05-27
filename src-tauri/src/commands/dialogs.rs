use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::path_broker::PathBroker;

#[tauri::command]
pub fn initial_open_path(broker: State<PathBroker>) -> Result<Option<String>, String> {
    match std::env::args().skip(1).find(|arg| !arg.starts_with('-')) {
        Some(path) => Ok(broker.grant_existing_file_path(path).ok()),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn open_file_dialog(
    app: AppHandle,
    broker: State<'_, PathBroker>,
) -> Result<Option<String>, String> {
    let selected = app
        .dialog()
        .file()
        .add_filter(
            "Documents",
            &[
                "md", "mdx", "markdown", "txt", "pdf", "html", "htm", "docx", "png", "jpg", "jpeg",
                "webp", "gif", "bmp", "svg", "ico", "avif",
            ],
        )
        .blocking_pick_file();
    match selected {
        Some(path) => broker
            .grant_existing_file_path(path.into_path().map_err(|e| e.to_string())?)
            .map(Some),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn save_file_dialog(
    app: AppHandle,
    default_name: Option<String>,
    format: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<Option<String>, String> {
    let mut dialog = app.dialog().file();
    dialog = match format.as_deref() {
        Some("md") | Some("mdx") => dialog.add_filter("Markdown", &["md", "mdx", "markdown"]),
        Some("html") => dialog.add_filter("HTML", &["html", "htm"]),
        Some("docx") => dialog.add_filter("Word", &["docx"]),
        Some("image") => dialog.add_filter("Image", &["png", "jpg", "jpeg", "webp"]),
        _ => dialog.add_filter("Text", &["txt"]),
    };
    if let Some(name) = default_name {
        dialog = dialog.set_file_name(name);
    }
    match dialog.blocking_save_file() {
        Some(path) => broker
            .grant_save_target_path(path.into_path().map_err(|e| e.to_string())?)
            .map(Some),
        None => Ok(None),
    }
}

#[tauri::command]
pub fn open_known_file(token: String, broker: State<PathBroker>) -> Result<Option<String>, String> {
    broker.grant_known_token(&token).map(Some)
}
