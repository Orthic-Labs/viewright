use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::documents;
use crate::path_broker::PathBroker;

#[derive(Default)]
pub struct PendingOpenPaths(Mutex<VecDeque<PathBuf>>);

impl PendingOpenPaths {
    pub fn from_env() -> Self {
        Self::from_args(std::env::args_os().skip(1))
    }

    fn from_args<I, S>(args: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<std::ffi::OsString>,
    {
        let paths = args
            .into_iter()
            .map(Into::into)
            .filter(|arg| !arg.to_string_lossy().starts_with('-'))
            .map(PathBuf::from)
            .collect();
        Self(Mutex::new(paths))
    }

    fn pop_front(&self) -> Result<Option<PathBuf>, String> {
        self.0
            .lock()
            .map_err(|_| "pending open path lock poisoned".to_string())
            .map(|mut paths| paths.pop_front())
    }
}

#[tauri::command]
pub fn initial_open_path(
    pending: State<PendingOpenPaths>,
    broker: State<PathBroker>,
) -> Result<Option<String>, String> {
    while let Some(path) = pending.pop_front()? {
        if let Ok(granted) = broker.grant_existing_file_path(path) {
            return Ok(Some(granted));
        }
    }
    Ok(None)
}

#[tauri::command]
pub async fn open_file_dialog(
    app: AppHandle,
    broker: State<'_, PathBroker>,
) -> Result<Option<String>, String> {
    let selected = app
        .dialog()
        .file()
        .add_filter("Documents", documents::openable_extensions())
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
        _ => dialog.add_filter("Text and code", documents::TEXT_EXTENSIONS),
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
pub fn grant_known_file_token(
    token: String,
    broker: State<PathBroker>,
) -> Result<Option<String>, String> {
    broker.grant_known_token(&token).map(Some)
}

#[tauri::command]
pub fn grant_existing_file_path(
    path: String,
    broker: State<PathBroker>,
) -> Result<Option<String>, String> {
    broker.grant_existing_file_path(path).map(Some)
}

#[cfg(test)]
mod tests {
    use super::PendingOpenPaths;
    use std::ffi::OsString;
    use std::path::PathBuf;

    #[test]
    fn pending_open_paths_filters_flags_and_preserves_order() {
        let pending = PendingOpenPaths::from_args([
            OsString::from("--flag"),
            OsString::from("C:\\docs\\first.md"),
            OsString::from("-psn_0_1"),
            OsString::from("C:\\docs\\second.txt"),
        ]);

        assert_eq!(
            pending.pop_front().unwrap(),
            Some(PathBuf::from("C:\\docs\\first.md"))
        );
        assert_eq!(
            pending.pop_front().unwrap(),
            Some(PathBuf::from("C:\\docs\\second.txt"))
        );
        assert_eq!(pending.pop_front().unwrap(), None);
    }
}
