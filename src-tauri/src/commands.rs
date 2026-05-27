use base64::Engine as _;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::documents::{self, FileFingerprint, RawDocument};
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
    Err("path is not authorized; open it through ViewRight first".into())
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
            &["md", "mdx", "markdown", "txt", "pdf", "html", "htm", "docx", "png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "ico", "avif"],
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
    let format = documents::format_of(&path);
    if matches!(format, "pdf" | "docx" | "image") {
        doc.stream_token = Some(broker.grant_stream_token(&path)?);
    }
    let st = db.view_state(&path).map_err(|e| e.to_string())?;
    doc.last_view = st.last_view;
    doc.last_scroll_pos = st.last_scroll_pos;
    doc.view_meta = st.view_meta;
    Ok(doc)
}

/// Write text, re-encoding to `encoding` (default UTF-8) to preserve a legacy file's byte format.
/// Returns the encoding actually written — UTF-8 if the edited content couldn't be represented in
/// the requested encoding, so the renderer can update the document's encoding state.
#[tauri::command]
pub fn write_document(
    path: String,
    content: String,
    encoding: Option<String>,
    broker: State<PathBroker>,
) -> Result<String, String> {
    let path = broker.require_write_target(&path)?;
    documents::write(&path, &content, encoding.as_deref().unwrap_or("UTF-8"))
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
    // Validate and open the SAME trimmed string. `external_scheme_allowed` ignores leading
    // whitespace when checking the scheme, so opening the untrimmed original could hand the OS
    // opener a string with a leading space/newline that diverges from what was validated.
    let trimmed = url.trim_start();
    if external_scheme_allowed(trimmed) {
        opener::open(trimmed).map_err(|e| e.to_string())
    } else {
        Err("blocked: only http(s)/mailto links open externally".into())
    }
}

/// Open a broker-authorized local image in the platform image editor. On Windows we prefer Paint
/// because it is present on normal installs and is explicitly an editor, not just a viewer.
#[tauri::command]
pub fn edit_image_external(path: String, broker: State<PathBroker>) -> Result<(), String> {
    let path = authorize_existing_for_read(&path, &broker)?;
    #[cfg(target_os = "windows")]
    {
        // Launch via the absolute System32 path, not the bare name — `Command::new("mspaint.exe")`
        // would let Windows' search order hit the current directory first (a planted mspaint.exe could
        // run instead). %SystemRoot% is trusted; fall back to the bare name only if it's unset.
        let mspaint = std::env::var("SystemRoot")
            .map(|root| format!("{root}\\System32\\mspaint.exe"))
            .unwrap_or_else(|_| "mspaint.exe".to_string());
        match std::process::Command::new(&mspaint).arg(&path).spawn() {
            Ok(_) => return Ok(()),
            Err(_) => opener::open(&path).map_err(|e| e.to_string()),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        opener::open(&path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn list_system_fonts() -> Result<Vec<String>, String> {
    Ok(system_font_families())
}

#[cfg(windows)]
fn system_font_families() -> Vec<String> {
    use std::collections::BTreeMap;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    use winreg::RegKey;

    let mut fonts = BTreeMap::<String, String>::new();
    for hive in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        let root = RegKey::predef(hive);
        let Ok(key) = root.open_subkey_with_flags(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts", KEY_READ) else {
            continue;
        };
        for item in key.enum_values().filter_map(Result::ok) {
            if let Some(family) = font_family_from_registry_name(&item.0) {
                fonts.entry(family.to_lowercase()).or_insert(family);
            }
        }
    }
    fonts.into_values().collect()
}

#[cfg(not(windows))]
fn system_font_families() -> Vec<String> {
    Vec::new()
}

fn font_family_from_registry_name(name: &str) -> Option<String> {
    let mut family = name
        .split(" (")
        .next()
        .unwrap_or(name)
        .trim()
        .trim_start_matches('@')
        .trim()
        .to_string();
    if family.is_empty() {
        return None;
    }
    const STYLE_SUFFIXES: &[&str] = &[
        " Bold Italic",
        " Bold Oblique",
        " Semibold Italic",
        " SemiBold Italic",
        " Semilight Italic",
        " SemiLight Italic",
        " Light Italic",
        " Medium Italic",
        " Regular Italic",
        " Bold",
        " Oblique",
        " Italic",
        " Semibold",
        " SemiBold",
        " Semilight",
        " SemiLight",
        " Regular",
        " Medium",
        " Light",
    ];
    loop {
        let Some(suffix) = STYLE_SUFFIXES
            .iter()
            .find(|suffix| family.len() > suffix.len() + 1 && family.ends_with(**suffix))
        else {
            break;
        };
        let next_len = family.len() - suffix.len();
        family.truncate(next_len);
        family = family.trim().to_string();
    }
    if family.is_empty() {
        None
    } else {
        Some(family)
    }
}

const MAX_ASSET_BYTES: u64 = 8 * 1024 * 1024; // 8 MB cap per inlined asset
const MAX_SCRIPT_BYTES: u64 = 2 * 1024 * 1024; // local interactive preview scripts stay bounded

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

fn script_ext_allowed(ext: &str) -> bool {
    matches!(ext.to_ascii_lowercase().as_str(), "js" | "cjs")
}

/// Resolve `rel` against `base_dir` and prove the result stays inside `containment_dir` — no `..` escape
/// no symlink escape, no absolute-path replacement. Both sides are canonicalized so the prefix
/// check compares real paths. Pure (no broker/state) so it's unit-tested directly.
fn resolve_contained_asset(
    base_dir: &std::path::Path,
    rel: &str,
    containment_dir: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let containment = std::fs::canonicalize(containment_dir).map_err(|e| e.to_string())?;
    // `join` with an absolute `rel` would replace `base_dir`; canonicalize + the prefix check
    // below still reject it because the result won't be under the containment root.
    let target = std::fs::canonicalize(base_dir.join(rel)).map_err(|e| e.to_string())?;
    if !target.starts_with(&containment) {
        return Err("asset path escapes the granted site root".into());
    }
    Ok(target)
}

fn authorized_relative_root_dir(
    html: &std::path::Path,
    root_path: Option<&str>,
    broker: &PathBroker,
) -> Result<std::path::PathBuf, String> {
    let html_parent = html
        .parent()
        .ok_or_else(|| "document has no parent directory".to_string())?;
    let Some(root_path) = root_path else {
        return Ok(html_parent.to_path_buf());
    };
    let root = path_broker::normalize_existing_file(root_path)?;
    if !broker.is_granted_normalized(&root)? {
        return Err("site root is not authorized; open it through ViewRight first".into());
    }
    let root_dir = root
        .parent()
        .ok_or_else(|| "site root has no parent directory".to_string())?;
    let root_dir = std::fs::canonicalize(root_dir).map_err(|e| e.to_string())?;
    let html = std::fs::canonicalize(html).map_err(|e| e.to_string())?;
    if !html.starts_with(&root_dir) {
        return Err("document is outside the granted site root".into());
    }
    Ok(root_dir)
}

/// Document types ViewRight can open — used to gate brokered relative-link navigation.
const OPENABLE_EXTS: &[&str] = &[
    "md", "mdx", "markdown", "txt", "pdf", "html", "htm", "docx",
    "png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "ico", "avif",
];

/// Resolve a relative link to a concrete file inside the document's directory, applying
/// web-server-style index resolution: a link to a directory ("formats/", "./") opens that
/// directory's `index.html`, the way a static host serves `formats/` as `formats/index.html`.
/// `resolve_contained_asset` already proves the result is inside the granted root; appending a fixed
/// `index.html`/`index.htm` filename keeps it contained. Pure (no broker/state) so it's unit-tested.
fn resolve_link_file(
    base_dir: &std::path::Path,
    rel: &str,
    containment_dir: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let target = resolve_contained_asset(base_dir, rel, containment_dir)?;
    if target.is_dir() {
        ["index.html", "index.htm"]
            .iter()
            .map(|name| target.join(name))
            .find(|candidate| candidate.is_file())
            .ok_or_else(|| "linked folder has no index.html".to_string())
    } else {
        Ok(target)
    }
}

/// Grant + return the canonical path of a document linked relatively from an already-open HTML doc
/// (e.g. clicking `chapter-2.html`). The link target must resolve INSIDE the source document's
/// granted root and be an openable document type. This is how internal links open as ViewRight tabs
/// without ever handing the sandboxed preview open-ended file/navigation authority.
#[tauri::command]
pub fn grant_relative_file(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    broker: State<PathBroker>,
) -> Result<String, String> {
    let html = path_broker::normalize_existing_file(&doc_path)?;
    if !broker.is_granted_normalized(&html)? {
        return Err("document is not authorized; open it through ViewRight first".into());
    }
    let base_dir = html
        .parent()
        .ok_or_else(|| "document has no parent directory".to_string())?;
    let root_dir = authorized_relative_root_dir(&html, root_path.as_deref(), &broker)?;
    let target = resolve_link_file(base_dir, &rel, &root_dir)?;
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !OPENABLE_EXTS.contains(&ext.as_str()) {
        return Err("linked file type is not openable in ViewRight".into());
    }
    broker.grant_normalized(target)
}

/// Read a stylesheet/image/font sitting beside (or under) an already-opened HTML document so the
/// renderer can inline it into the sandboxed, no-network preview. Guards: the document must be
/// broker-granted; the asset must resolve INSIDE the granted root; its type must be on the
/// asset allowlist; and its size is capped. Returns base64 + MIME for a `data:` URI / `<style>`.
#[tauri::command]
pub fn read_relative_asset(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    broker: State<PathBroker>,
) -> Result<AssetData, String> {
    let html = path_broker::normalize_existing_file(&doc_path)?;
    if !broker.is_granted_normalized(&html)? {
        return Err("document is not authorized; open it through ViewRight first".into());
    }
    let base_dir = html
        .parent()
        .ok_or_else(|| "document has no parent directory".to_string())?;
    let root_dir = authorized_relative_root_dir(&html, root_path.as_deref(), &broker)?;
    let target = resolve_contained_asset(base_dir, &rel, &root_dir)?;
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

/// Read a same-folder classic script for an explicitly requested interactive HTML preview. This is
/// deliberately separate from `read_relative_asset`: safe preview still has no script path, and
/// module graphs (`.mjs`, imports, fetch) remain the localhost Live Preview use case.
#[tauri::command]
pub fn read_relative_script(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    broker: State<PathBroker>,
) -> Result<String, String> {
    let html = path_broker::normalize_existing_file(&doc_path)?;
    if !broker.is_granted_normalized(&html)? {
        return Err("document is not authorized; open it through ViewRight first".into());
    }
    let base_dir = html
        .parent()
        .ok_or_else(|| "document has no parent directory".to_string())?;
    let root_dir = authorized_relative_root_dir(&html, root_path.as_deref(), &broker)?;
    let target = resolve_contained_asset(base_dir, &rel, &root_dir)?;
    let ext = target.extension().and_then(|e| e.to_str()).unwrap_or("");
    if !script_ext_allowed(ext) {
        return Err("script type is not allowed".into());
    }
    let meta = std::fs::metadata(&target).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("script is not a file".into());
    }
    if meta.len() > MAX_SCRIPT_BYTES {
        return Err("script exceeds the inline size limit".into());
    }
    std::fs::read_to_string(&target).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::{asset_mime, clamp_recent_limit, external_scheme_allowed, font_family_from_registry_name, resolve_contained_asset, resolve_link_file, script_ext_allowed, OPENABLE_EXTS};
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

    #[test]
    fn script_ext_allowlist_is_separate_from_static_assets() {
        assert!(script_ext_allowed("js"));
        assert!(script_ext_allowed("CJS"));
        assert!(!script_ext_allowed("mjs"));
        assert!(!script_ext_allowed("html"));
        assert!(!script_ext_allowed("env"));
    }

    #[test]
    fn normalizes_windows_font_registry_names_to_families() {
        assert_eq!(font_family_from_registry_name("Arial Bold Italic (TrueType)").as_deref(), Some("Arial"));
        assert_eq!(font_family_from_registry_name("Segoe UI Variable Display Light (TrueType)").as_deref(), Some("Segoe UI Variable Display"));
        assert_eq!(font_family_from_registry_name("Arial Black (TrueType)").as_deref(), Some("Arial Black"));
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
        let resolved = resolve_contained_asset(&dir, "site.css", &dir).unwrap();
        assert!(resolved.ends_with("site.css"));
    }

    #[test]
    fn resolves_nested_asset() {
        let dir = asset_dir("nested");
        std::fs::create_dir_all(dir.join("assets")).unwrap();
        std::fs::write(dir.join("assets").join("a.css"), "x").unwrap();
        assert!(resolve_contained_asset(&dir, "assets/a.css", &dir).is_ok());
    }

    #[test]
    fn rejects_parent_escape() {
        let dir = asset_dir("escape");
        // A sibling file ABOVE the doc dir must not be reachable via `..`.
        std::fs::write(dir.parent().unwrap().join("secret.css"), "leak").unwrap();
        assert!(resolve_contained_asset(&dir, "../secret.css", &dir).is_err());
    }

    #[test]
    fn resolves_parent_asset_when_still_inside_site_root() {
        let root = asset_dir("site-root");
        let page_dir = root.join("local-first");
        std::fs::create_dir_all(root.join("assets")).unwrap();
        std::fs::create_dir_all(&page_dir).unwrap();
        std::fs::write(root.join("assets").join("site.css"), "body{}").unwrap();
        let resolved = resolve_contained_asset(&page_dir, "../assets/site.css", &root).unwrap();
        assert!(resolved.ends_with("site.css"));
    }

    #[cfg(windows)]
    #[test]
    fn rejects_absolute_drive_path() {
        let dir = asset_dir("abs");
        assert!(resolve_contained_asset(&dir, r"C:\Windows\win.ini", &dir).is_err());
    }

    #[test]
    fn directory_link_resolves_to_index_html() {
        // A "clean URL" link like `formats/` must open `formats/index.html`, like a static host.
        let dir = asset_dir("dirindex");
        std::fs::create_dir_all(dir.join("formats")).unwrap();
        std::fs::write(dir.join("formats").join("index.html"), "<h1>formats</h1>").unwrap();
        let resolved = resolve_link_file(&dir, "formats/", &dir).unwrap();
        assert!(resolved.ends_with("index.html"));
        // Trailing slash is irrelevant — the filesystem check drives it.
        assert!(resolve_link_file(&dir, "formats", &dir).unwrap().ends_with("index.html"));
    }

    #[test]
    fn current_dir_link_resolves_to_own_index() {
        let dir = asset_dir("selfindex");
        std::fs::write(dir.join("index.html"), "<h1>home</h1>").unwrap();
        assert!(resolve_link_file(&dir, "./", &dir).unwrap().ends_with("index.html"));
    }

    #[test]
    fn directory_without_index_is_rejected() {
        let dir = asset_dir("noindex");
        std::fs::create_dir_all(dir.join("empty")).unwrap();
        assert!(resolve_link_file(&dir, "empty/", &dir).is_err());
    }

    #[test]
    fn plain_file_link_is_unchanged() {
        let dir = asset_dir("plainfile");
        std::fs::write(dir.join("chapter-2.html"), "<h1>2</h1>").unwrap();
        assert!(resolve_link_file(&dir, "chapter-2.html", &dir).unwrap().ends_with("chapter-2.html"));
    }

    #[test]
    fn html_relative_links_can_open_supported_image_documents() {
        assert!(OPENABLE_EXTS.contains(&"png"));
        assert!(OPENABLE_EXTS.contains(&"svg"));
        assert!(OPENABLE_EXTS.contains(&"avif"));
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

/// Revoke a path's authorization when its last tab closes. Best-effort: an unknown path is a no-op.
#[tauri::command]
pub fn revoke_path(path: String, broker: State<PathBroker>) -> Result<(), String> {
    broker.revoke_path(&path)
}

/// Return a file's current cheap fingerprint (mtime ms + size). Authorized like any read — the path
/// must already be broker-granted (it always is for an open tab). Used on tab activation to notice a
/// background file that changed while it wasn't the actively-watched file.
#[tauri::command]
pub fn file_fingerprint(
    path: String,
    broker: State<PathBroker>,
) -> Result<FileFingerprint, String> {
    let path = broker.require_existing_file(&path)?;
    documents::fingerprint(&path)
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
