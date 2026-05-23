use base64::Engine as _;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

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

/// Clamp a renderer-supplied recents limit to a sane range. The renderer is trusted code, but a
/// negative value reaches SQLite as `LIMIT -1` (meaning "no limit" — the whole table), and an
/// enormous value would pull every row. Bound it server-side regardless of caller.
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
    format: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<Option<String>, String> {
    // Scope the filter to the active text format. Save As is only ever invoked for editable text
    // (DOCX saves in place through the editor bridge), so never offer a Word filter here — that let
    // a .txt be written out as a fake .docx.
    let mut dialog = app.dialog().file();
    dialog = match format.as_deref() {
        Some("md") | Some("mdx") => dialog.add_filter("Markdown", &["md", "mdx", "markdown"]),
        Some("html") => dialog.add_filter("HTML", &["html", "htm"]),
        // DOCX Save As writes real .docx bytes from the editor — a Word filter is correct here.
        Some("docx") => dialog.add_filter("Word", &["docx"]),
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
    // Clicking a recent IS the user's intent, so exchange the token for a grant directly. No
    // comparable reader prompts on every recent-open; the renderer is the app's own locked-down
    // code (no raw-HTML/XSS sink — see security review), so a per-open modal was friction without
    // real benefit. The opaque-token indirection still keeps un-opened paths out of the renderer.
    broker.grant_known_token(&token).map(Some)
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
    doc.view_meta = st.view_meta;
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

const MAX_ASSET_BYTES: u64 = 8 * 1024 * 1024; // 8 MB cap per inlined asset

#[derive(serde::Serialize)]
pub struct AssetData {
    mime: String,
    base64: String,
}

/// Map a web-asset extension to a MIME type. `None` for anything off the allowlist — the
/// relative-asset reader only ever serves stylesheets, images and fonts, never `.html`/`.js`/etc.,
/// so it can't be used to exfiltrate arbitrary sibling files (e.g. a `.env`) from the doc's folder.
fn asset_mime(ext: &str) -> Option<&'static str> {
    Some(match ext.to_ascii_lowercase().as_str() {
        "css" => "text/css",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "bmp" => "image/bmp",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "eot" => "application/vnd.ms-fontobject",
        _ => return None,
    })
}

/// Resolve `rel` against `base_dir` and prove the result stays inside `base_dir` — no `..` escape,
/// no symlink escape, no absolute-path replacement. Both sides are canonicalized so the prefix
/// check compares real paths. Pure (no broker/state) so it's unit-tested directly.
fn resolve_contained_asset(base_dir: &std::path::Path, rel: &str) -> Result<std::path::PathBuf, String> {
    let base = std::fs::canonicalize(base_dir).map_err(|e| e.to_string())?;
    // `join` with an absolute `rel` would replace `base`; canonicalize + the prefix check below
    // still reject it because the result won't be under `base`.
    let target = std::fs::canonicalize(base.join(rel)).map_err(|e| e.to_string())?;
    if !target.starts_with(&base) {
        return Err("asset path escapes the document directory".into());
    }
    Ok(target)
}

/// Document types ReadRight can open — used to gate brokered relative-link navigation.
const OPENABLE_EXTS: &[&str] = &["md", "mdx", "markdown", "txt", "pdf", "html", "htm", "docx"];

/// Grant + return the canonical path of a document linked relatively from an already-open HTML doc
/// (e.g. clicking `chapter-2.html`). The link target must resolve INSIDE the source document's
/// directory and be an openable document type. This is how internal links open as ReadRight tabs
/// without ever handing the sandboxed preview open-ended file/navigation authority.
#[tauri::command]
pub fn grant_relative_file(
    doc_path: String,
    rel: String,
    broker: State<PathBroker>,
) -> Result<String, String> {
    let html = path_broker::normalize_existing_file(&doc_path)?;
    if !broker.is_granted_normalized(&html)? {
        return Err("document is not authorized; open it through ReadRight first".into());
    }
    let base_dir = html
        .parent()
        .ok_or_else(|| "document has no parent directory".to_string())?;
    let target = resolve_contained_asset(base_dir, &rel)?;
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !OPENABLE_EXTS.contains(&ext.as_str()) {
        return Err("linked file type is not openable in ReadRight".into());
    }
    broker.grant_normalized(target)
}

/// Read a stylesheet/image/font sitting beside (or under) an already-opened HTML document so the
/// renderer can inline it into the sandboxed, no-network preview. Guards: the document must be
/// broker-granted; the asset must resolve INSIDE the document's directory; its type must be on the
/// asset allowlist; and its size is capped. Returns base64 + MIME for a `data:` URI / `<style>`.
#[tauri::command]
pub fn read_relative_asset(
    doc_path: String,
    rel: String,
    broker: State<PathBroker>,
) -> Result<AssetData, String> {
    let html = path_broker::normalize_existing_file(&doc_path)?;
    if !broker.is_granted_normalized(&html)? {
        return Err("document is not authorized; open it through ReadRight first".into());
    }
    let base_dir = html
        .parent()
        .ok_or_else(|| "document has no parent directory".to_string())?;
    let target = resolve_contained_asset(base_dir, &rel)?;
    let ext = target.extension().and_then(|e| e.to_str()).unwrap_or("");
    let mime = asset_mime(ext).ok_or_else(|| "asset type is not allowed".to_string())?;
    let meta = std::fs::metadata(&target).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("asset is not a file".into());
    }
    if meta.len() > MAX_ASSET_BYTES {
        return Err("asset exceeds the inline size limit".into());
    }
    let bytes = std::fs::read(&target).map_err(|e| e.to_string())?;
    Ok(AssetData {
        mime: mime.to_string(),
        base64: base64::engine::general_purpose::STANDARD.encode(&bytes),
    })
}

#[cfg(test)]
mod tests {
    use super::{asset_mime, clamp_recent_limit, external_scheme_allowed, resolve_contained_asset};
    use std::path::PathBuf;

    #[test]
    fn clamps_recent_limit_to_sane_range() {
        assert_eq!(clamp_recent_limit(None), 20); // default
        assert_eq!(clamp_recent_limit(Some(10)), 10); // in range
        assert_eq!(clamp_recent_limit(Some(-1)), 1); // negative would be "no limit" in SQLite
        assert_eq!(clamp_recent_limit(Some(0)), 1); // zero floored to 1
        assert_eq!(clamp_recent_limit(Some(9999)), 50); // unbounded request capped
    }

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

    #[test]
    fn asset_mime_allowlist() {
        assert_eq!(asset_mime("css"), Some("text/css"));
        assert_eq!(asset_mime("PNG"), Some("image/png")); // case-insensitive
        assert_eq!(asset_mime("woff2"), Some("font/woff2"));
        assert_eq!(asset_mime("svg"), Some("image/svg+xml"));
        // Off-allowlist types are refused so the reader can't serve arbitrary sibling files.
        assert_eq!(asset_mime("html"), None);
        assert_eq!(asset_mime("js"), None);
        assert_eq!(asset_mime("json"), None);
        assert_eq!(asset_mime("env"), None);
        assert_eq!(asset_mime(""), None);
    }

    fn asset_dir(name: &str) -> PathBuf {
        let dir = std::env::current_dir()
            .unwrap()
            .join("target")
            .join("asset-resolve-tests")
            .join(name);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn resolves_asset_inside_doc_dir() {
        let dir = asset_dir("ok");
        std::fs::write(dir.join("site.css"), "body{}").unwrap();
        let resolved = resolve_contained_asset(&dir, "site.css").unwrap();
        assert!(resolved.ends_with("site.css"));
    }

    #[test]
    fn resolves_nested_asset() {
        let dir = asset_dir("nested");
        std::fs::create_dir_all(dir.join("assets")).unwrap();
        std::fs::write(dir.join("assets").join("a.css"), "x").unwrap();
        assert!(resolve_contained_asset(&dir, "assets/a.css").is_ok());
    }

    #[test]
    fn rejects_parent_escape() {
        let dir = asset_dir("escape");
        // A sibling file ABOVE the doc dir must not be reachable via `..`.
        std::fs::write(dir.parent().unwrap().join("secret.css"), "leak").unwrap();
        assert!(resolve_contained_asset(&dir, "../secret.css").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn rejects_absolute_drive_path() {
        let dir = asset_dir("abs");
        assert!(resolve_contained_asset(&dir, r"C:\Windows\win.ini").is_err());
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
    // Authorize BEFORE any DB read/write — for both pin and unpin. Otherwise a compromised renderer
    // could unpin a guessed path it never opened (DB mutation without proving a broker grant).
    let _ = format; // format is derived from the authorized path, not trusted from the renderer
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
