use base64::Engine as _;
use tauri::State;

use crate::documents;
use crate::error::{broker_error, ViewRightError};
use crate::path_broker::{self, PathBroker};

const MAX_ASSET_BYTES: u64 = 8 * 1024 * 1024;
const MAX_SCRIPT_BYTES: u64 = 2 * 1024 * 1024;

#[derive(serde::Serialize)]
pub struct SiteRootGrant {
    token: String,
    root: String,
}

#[derive(serde::Serialize)]
pub struct AssetData {
    mime: String,
    base64: String,
}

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
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "ogg" | "oga" => "audio/ogg",
        "webm" => "video/webm",
        "mp4" | "m4v" => "video/mp4",
        _ => return None,
    })
}

fn script_ext_allowed(ext: &str) -> bool {
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "js" | "cjs" | "jsx" | "ts" | "tsx" | "md" | "mdx"
    )
}

fn resolve_contained_asset(
    base_dir: &std::path::Path,
    rel: &str,
    containment_dir: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let containment = std::fs::canonicalize(containment_dir).map_err(|e| e.to_string())?;
    let target = std::fs::canonicalize(base_dir.join(rel)).map_err(|e| e.to_string())?;
    if !target.starts_with(&containment) {
        return Err("asset path escapes the granted site root".into());
    }
    Ok(target)
}

fn authorized_relative_root_dir(
    html: &std::path::Path,
    root_path: Option<&str>,
    site_token: Option<&str>,
    broker: &PathBroker,
) -> Result<std::path::PathBuf, String> {
    let html_parent = html
        .parent()
        .ok_or_else(|| "document has no parent directory".to_string())?;
    // A site-root grant (inferred project root for this tab) widens containment from "the entry
    // file's folder" to the whole project, which is what makes `../assets/x.png` resolve the way it
    // does in a browser. It is checked first because it is always at least as wide as `root_path`.
    if let Some(token) = site_token {
        let root = broker.resolve_site_root(token)?;
        let html = std::fs::canonicalize(html).map_err(|e| e.to_string())?;
        if !html.starts_with(&root) {
            return Err("document is outside the granted site root".into());
        }
        return Ok(root);
    }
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

/// Authorize a relative link/script/asset reference: confirm the doc is broker-granted and
/// return the (base_dir, root_dir) pair used by the per-kind resolvers. Centralises the
/// 6-line duplicated check that `grant_relative_file`, `read_relative_asset`, and
/// `read_relative_script` previously inlined.
fn authorize_relative_doc(
    doc_path: &str,
    root_path: Option<&str>,
    site_token: Option<&str>,
    broker: &PathBroker,
) -> Result<(std::path::PathBuf, std::path::PathBuf), ViewRightError> {
    let html = path_broker::normalize_existing_file(doc_path).map_err(broker_error)?;
    if !broker.is_granted_normalized(&html).map_err(broker_error)? {
        return Err(ViewRightError::BrokerDenied(
            "document is not authorized; open it through ViewRight first".into(),
        ));
    }
    let base_dir = html
        .parent()
        .ok_or_else(|| ViewRightError::FileNotFound("document has no parent directory".into()))?
        .to_path_buf();
    let root_dir =
        authorized_relative_root_dir(&html, root_path, site_token, broker).map_err(broker_error)?;
    Ok((base_dir, root_dir))
}

/// Infer and grant this tab's site root, returning an opaque token plus the granted directory for
/// display. Called once when an HTML tab opens; the token backs both `viewright-site://` URLs and
/// the widened containment used by the relative-read commands below.
#[tauri::command]
pub fn grant_site_root(
    doc_path: String,
    broker: State<PathBroker>,
) -> Result<SiteRootGrant, ViewRightError> {
    let html = path_broker::normalize_existing_file(&doc_path).map_err(broker_error)?;
    if !broker.is_granted_normalized(&html).map_err(broker_error)? {
        return Err(ViewRightError::BrokerDenied(
            "document is not authorized; open it through ViewRight first".into(),
        ));
    }
    let root = crate::site_root::infer_site_root(&html)
        .ok_or_else(|| ViewRightError::FileNotFound("document has no parent directory".into()))?;
    let token = broker.grant_site_root(&root).map_err(broker_error)?;
    Ok(SiteRootGrant {
        token,
        root: path_broker::path_to_string(&root),
    })
}

/// Release a site-root grant when its tab closes. Best-effort and idempotent.
#[tauri::command]
pub fn revoke_site_root(token: String, broker: State<PathBroker>) -> Result<(), ViewRightError> {
    broker.revoke_site_root(&token).map_err(broker_error)
}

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

fn is_safe_relative_document_link(path: &std::path::Path) -> bool {
    if !documents::is_openable_format(&path.to_string_lossy()) {
        return false;
    }

    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let ext = path
        .extension()
        .and_then(|name| name.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    !matches!(
        file_name.as_str(),
        ".env" | ".npmrc" | ".gitignore" | ".gitattributes" | ".editorconfig"
    ) && !matches!(ext.as_str(), "env")
}

#[tauri::command]
pub fn grant_relative_file(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    site_token: Option<String>,
    broker: State<PathBroker>,
) -> Result<String, ViewRightError> {
    let (base_dir, root_dir) = authorize_relative_doc(
        &doc_path,
        root_path.as_deref(),
        site_token.as_deref(),
        &broker,
    )?;
    let target = resolve_link_file(&base_dir, &rel, &root_dir).map_err(broker_error)?;
    if !is_safe_relative_document_link(&target) {
        return Err(ViewRightError::UnsupportedFormat(
            "linked file type is not openable in ViewRight".into(),
        ));
    }
    broker.grant_normalized(target).map_err(broker_error)
}

/// Shared resolve for the two sized inline reads (`read_relative_asset` / `read_relative_script`):
/// containment under the site root, the per-kind extension gate, then a stat enforcing the
/// caller's byte cap. `noun` keeps each site's error wording; only the final read stays with the
/// caller. Returns the canonical target plus its extension for the caller's own per-kind use.
fn resolve_sized_asset(
    base_dir: &std::path::Path,
    rel: &str,
    root_dir: &std::path::Path,
    max_bytes: u64,
    noun: &str,
    check_ext: impl Fn(&str) -> bool,
) -> Result<(std::path::PathBuf, String), ViewRightError> {
    let target = resolve_contained_asset(base_dir, rel, root_dir).map_err(broker_error)?;
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_string();
    if !check_ext(&ext) {
        return Err(ViewRightError::UnsupportedFormat(format!(
            "{noun} type is not allowed"
        )));
    }
    let meta = std::fs::metadata(&target)?;
    if !meta.is_file() {
        return Err(ViewRightError::FileNotFound(format!(
            "{noun} is not a file"
        )));
    }
    if meta.len() > max_bytes {
        return Err(ViewRightError::DocumentTooLarge(format!(
            "{noun} exceeds the inline size limit"
        )));
    }
    Ok((target, ext))
}

#[tauri::command]
pub async fn read_relative_asset(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    site_token: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<AssetData, ViewRightError> {
    let (base_dir, root_dir) = authorize_relative_doc(
        &doc_path,
        root_path.as_deref(),
        site_token.as_deref(),
        &broker,
    )?;
    // Authorization above is a cheap broker/path check; the resolve (canonicalize) + stat + fs::read
    // + base64 encode (up to MAX_ASSET_BYTES) is the heavy part and runs off the IPC thread.
    tauri::async_runtime::spawn_blocking(move || {
        let (target, ext) = resolve_sized_asset(
            &base_dir,
            &rel,
            &root_dir,
            MAX_ASSET_BYTES,
            "asset",
            |ext| asset_mime(ext).is_some(),
        )?;
        let mime = asset_mime(&ext).unwrap_or("");
        let bytes = std::fs::read(&target)?;
        Ok(AssetData {
            mime: mime.to_string(),
            base64: base64::engine::general_purpose::STANDARD.encode(&bytes),
        })
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn read_relative_script(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    site_token: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<String, ViewRightError> {
    let (base_dir, root_dir) = authorize_relative_doc(
        &doc_path,
        root_path.as_deref(),
        site_token.as_deref(),
        &broker,
    )?;
    // Same split as read_relative_asset: authorization stays on the caller, resolve + stat + read
    // moves off the IPC thread.
    tauri::async_runtime::spawn_blocking(move || {
        let (target, _) = resolve_sized_asset(
            &base_dir,
            &rel,
            &root_dir,
            MAX_SCRIPT_BYTES,
            "script",
            script_ext_allowed,
        )?;
        std::fs::read_to_string(&target).map_err(ViewRightError::from)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::{asset_mime, resolve_contained_asset, resolve_link_file, script_ext_allowed};
    use std::path::PathBuf;

    #[test]
    fn asset_mime_allowlist() {
        assert_eq!(asset_mime("css"), Some("text/css"));
        assert_eq!(asset_mime("PNG"), Some("image/png"));
        assert_eq!(asset_mime("woff2"), Some("font/woff2"));
        assert_eq!(asset_mime("svg"), Some("image/svg+xml"));
        assert_eq!(asset_mime("wav"), Some("audio/wav"));
        assert_eq!(asset_mime("mp4"), Some("video/mp4"));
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
        assert!(script_ext_allowed("jsx"));
        assert!(script_ext_allowed("ts"));
        assert!(script_ext_allowed("tsx"));
        assert!(script_ext_allowed("md"));
        assert!(script_ext_allowed("mdx"));
        assert!(!script_ext_allowed("mjs"));
        assert!(!script_ext_allowed("html"));
        assert!(!script_ext_allowed("env"));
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
        let dir = asset_dir("dirindex");
        std::fs::create_dir_all(dir.join("formats")).unwrap();
        std::fs::write(dir.join("formats").join("index.html"), "<h1>formats</h1>").unwrap();
        let resolved = resolve_link_file(&dir, "formats/", &dir).unwrap();
        assert!(resolved.ends_with("index.html"));
        assert!(resolve_link_file(&dir, "formats", &dir)
            .unwrap()
            .ends_with("index.html"));
    }

    #[test]
    fn current_dir_link_resolves_to_own_index() {
        let dir = asset_dir("selfindex");
        std::fs::write(dir.join("index.html"), "<h1>home</h1>").unwrap();
        assert!(resolve_link_file(&dir, "./", &dir)
            .unwrap()
            .ends_with("index.html"));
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
        assert!(resolve_link_file(&dir, "chapter-2.html", &dir)
            .unwrap()
            .ends_with("chapter-2.html"));
    }

    #[test]
    fn html_relative_links_can_open_supported_image_documents() {
        assert!(crate::documents::is_openable_format("preview.png"));
        assert!(crate::documents::is_openable_format("diagram.svg"));
        assert!(crate::documents::is_openable_format("photo.avif"));
        assert!(crate::documents::is_openable_format("secret.env"));
        assert!(!super::is_safe_relative_document_link(
            std::path::Path::new("secret.env")
        ));
    }
}
