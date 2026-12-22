use std::io::Read as _;
use std::sync::OnceLock;

use base64::Engine as _;
use rightkit_tauri_shell::site::{self, SitePolicy};
use tauri::State;

use crate::path_broker::{self, PathBroker};
use rightkit_docs::files as documents;
use rightkit_document_workspace::{broker_error, WorkspaceError as ViewRightError};

const MAX_ASSET_BYTES: u64 = 8 * 1024 * 1024;
const MAX_SCRIPT_BYTES: u64 = 2 * 1024 * 1024;

#[derive(serde::Serialize)]
pub struct SiteRootGrant {
    token: String,
    root: String,
    #[serde(rename = "markerFound")]
    marker_found: bool,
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

/// Containment policy shared with the site protocol: the upstream credential deny list plus the
/// dotfiles `is_safe_relative_document_link` already refused.
fn asset_policy() -> &'static SitePolicy {
    static POLICY: OnceLock<SitePolicy> = OnceLock::new();
    POLICY.get_or_init(|| {
        SitePolicy::default()
            .deny(".gitignore")
            .deny(".gitattributes")
            .deny(".editorconfig")
    })
}

/// Resolve `rel` (relative to the entry document's folder `base_dir`) beneath `containment_dir`
/// through the shared `resolve_in_root`. `..` is folded lexically against the root (never above
/// it) because the upstream resolver refuses parent components; canonicalization and the
/// post-symlink containment and deny checks then run upstream.
fn resolve_contained_asset(
    base_dir: &std::path::Path,
    rel: &str,
    containment_dir: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let root = std::fs::canonicalize(containment_dir).map_err(|e| e.to_string())?;
    let base = std::fs::canonicalize(base_dir).map_err(|e| e.to_string())?;
    let mut parts: Vec<std::ffi::OsString> = base
        .strip_prefix(&root)
        .map_err(|_| "asset path escapes the granted site root".to_string())?
        .components()
        .map(|c| c.as_os_str().to_os_string())
        .collect();
    for component in std::path::Path::new(rel).components() {
        match component {
            std::path::Component::CurDir => {}
            std::path::Component::Normal(name) => parts.push(name.to_os_string()),
            std::path::Component::ParentDir => {
                if parts.pop().is_none() {
                    return Err("asset path escapes the granted site root".into());
                }
            }
            _ => return Err("asset path escapes the granted site root".into()),
        }
    }
    let relative: std::path::PathBuf = if parts.is_empty() {
        std::path::PathBuf::from(".")
    } else {
        parts.iter().collect()
    };
    let relative = relative.to_string_lossy().into_owned();
    site::resolve_in_root(&root, &relative, asset_policy()).map_err(|e| e.message().to_string())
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
    broker.require_granted_normalized(&root, "site root")?;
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
    broker
        .require_granted_normalized(&html, "document")
        .map_err(broker_error)?;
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
    broker
        .require_granted_normalized(&html, "document")
        .map_err(broker_error)?;
    let (root, marker_found) = crate::site_root::infer_site_root(&html)
        .ok_or_else(|| ViewRightError::FileNotFound("document has no parent directory".into()))?;
    let token = broker.grant_site_root(&root).map_err(broker_error)?;
    Ok(SiteRootGrant {
        token,
        root: path_broker::path_to_string(&root),
        marker_found,
    })
}

/// Grant a user-chosen directory as this document's site root. Shared by `choose_site_root` after
/// the native picker returns; refuses any directory that does not contain the (already brokered)
/// document, so the grant can never cover folders unrelated to the open file.
pub(crate) fn grant_chosen_site_root(
    broker: &PathBroker,
    doc_path: &str,
    chosen: &std::path::Path,
) -> Result<SiteRootGrant, ViewRightError> {
    let html = path_broker::normalize_existing_file(doc_path).map_err(broker_error)?;
    broker
        .require_granted_normalized(&html, "document")
        .map_err(broker_error)?;
    let root = crate::site_root::validate_chosen_site_root(&html, chosen)
        .map_err(ViewRightError::BrokerDenied)?;
    let token = broker.grant_site_root(&root).map_err(broker_error)?;
    Ok(SiteRootGrant {
        token,
        root: path_broker::path_to_string(&root),
        marker_found: true,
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

pub(crate) fn is_safe_relative_document_link(path: &std::path::Path) -> bool {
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
    check_capped_len(meta.len(), max_bytes, noun)?;
    Ok((target, ext))
}

/// Opens a resolved asset for a read capped at `max_bytes + 1`. The stat in `resolve_sized_asset`
/// runs earlier, so the file can grow or be replaced before the read; the caller checks the bytes
/// it actually read with `check_capped_len`.
fn open_capped(
    target: &std::path::Path,
    max_bytes: u64,
) -> Result<std::io::Take<std::fs::File>, ViewRightError> {
    Ok(std::fs::File::open(target)?.take(max_bytes.saturating_add(1)))
}

fn check_capped_len(len: u64, max_bytes: u64, noun: &str) -> Result<(), ViewRightError> {
    if len > max_bytes {
        return Err(ViewRightError::DocumentTooLarge(format!(
            "{noun} exceeds the inline size limit"
        )));
    }
    Ok(())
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
        let mut bytes = Vec::new();
        open_capped(&target, MAX_ASSET_BYTES)?.read_to_end(&mut bytes)?;
        check_capped_len(bytes.len() as u64, MAX_ASSET_BYTES, "asset")?;
        Ok(AssetData {
            mime: mime.to_string(),
            base64: base64::engine::general_purpose::STANDARD.encode(bytes),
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
        let mut text = String::new();
        open_capped(&target, MAX_SCRIPT_BYTES)?.read_to_string(&mut text)?;
        check_capped_len(text.len() as u64, MAX_SCRIPT_BYTES, "script")?;
        Ok(text)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}
