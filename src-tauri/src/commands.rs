use tauri::{AppHandle, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::documents::{self, RawDocument};
use crate::path_broker::{self, PathBroker};
use crate::persistence::{Db, FileEntry};
use crate::watcher::{self, WatcherState};

fn path_string(path: &std::path::Path) -> String {
    path_broker::path_to_string(path)
}

fn authorize_existing_for_read(path: &str, broker: &PathBroker) -> Result<String, String> {
    let normalized = path_broker::normalize_existing_file(path)?;
    if broker.is_granted_normalized(&normalized)? {
        return Ok(path_string(&normalized));
    }
    Err("path is not authorized; open it through ReadRight first".into())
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
            &["md", "mdx", "markdown", "txt", "pdf", "html", "htm", "docx"],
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
    broker: State<'_, PathBroker>,
) -> Result<Option<String>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md"])
        .add_filter("Text", &["txt"])
        .add_filter("HTML", &["html"])
        .add_filter("Word", &["docx"]);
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
pub async fn open_known_file(
    token: String,
    app: AppHandle,
    broker: State<'_, PathBroker>,
    db: State<'_, Db>,
) -> Result<Option<String>, String> {
    let path = broker.known_token_path_string(&token)?;
    let name = db
        .display_name_for_path(&path)
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| {
            std::path::Path::new(&path)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("this file")
                .to_string()
        });
    let ok = app
        .dialog()
        .message(format!("{name}\n\n{path}"))
        .title("Open recent file?")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Open".into(),
            "Cancel".into(),
        ))
        .blocking_show();
    if ok {
        broker.grant_known_token(&token).map(Some)
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn read_document(
    path: String,
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<RawDocument, String> {
    let path = authorize_existing_for_read(&path, &broker)?;
    let mut doc = documents::read(&path)?;
    let st = db.view_state(&path).map_err(|e| e.to_string())?;
    doc.last_view = st.last_view;
    doc.last_scroll_pos = st.last_scroll_pos;
    Ok(doc)
}

#[tauri::command]
pub fn write_document(
    path: String,
    content: String,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_write_target(&path)?;
    documents::write(&path, &content)
}

#[tauri::command]
pub fn write_document_base64(
    path: String,
    content_base64: String,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_write_target(&path)?;
    documents::write_bytes(&path, &content_base64)
}

/// Allowlist for `open_external`: only http(s)/mailto, scheme compared case-insensitively
/// (URI schemes are case-insensitive) and ignoring leading whitespace.
fn external_scheme_allowed(url: &str) -> bool {
    let lower = url.trim_start().to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")
}

/// Open a web/mail link in the OS default app. Restricted to http(s)/mailto — never a local command.
#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    if external_scheme_allowed(&url) {
        opener::open(&url).map_err(|e| e.to_string())
    } else {
        Err("blocked: only http(s)/mailto links open externally".into())
    }
}

#[cfg(test)]
mod tests {
    use super::external_scheme_allowed;

    #[test]
    fn allows_web_and_mail_any_case() {
        assert!(external_scheme_allowed("https://example.com"));
        assert!(external_scheme_allowed("HTTP://Example.com"));
        assert!(external_scheme_allowed("MailTo:a@b.com"));
        assert!(external_scheme_allowed("  https://x.com")); // leading whitespace tolerated
    }

    #[test]
    fn blocks_dangerous_schemes() {
        assert!(!external_scheme_allowed("file:///etc/passwd"));
        assert!(!external_scheme_allowed("javascript:alert(1)"));
        assert!(!external_scheme_allowed("ms-msdt:/id")); // protocol-handler abuse (Follina-style)
        assert!(!external_scheme_allowed("data:text/html,<script>"));
        assert!(!external_scheme_allowed("/relative/path"));
    }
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
    db.list_recent(limit.unwrap_or(20))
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
    if db.is_pinned(&path).map_err(|e| e.to_string())? {
        return db
            .toggle_pin(&path, &display_name, &format)
            .map_err(|e| e.to_string());
    }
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
    db: State<Db>,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_existing_file(&path)?;
    db.save_view_state(&path, &last_view, last_scroll_pos)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn watch_file(
    app: AppHandle,
    path: String,
    state: State<WatcherState>,
    broker: State<PathBroker>,
) -> Result<(), String> {
    let path = broker.require_existing_file(&path)?;
    watcher::watch(&app, &state, &path)
}
