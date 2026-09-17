use crate::error::{broker_error, ViewRightError};
use crate::path_broker::PathBroker;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

const MAX_ASSET_BYTES: usize = 20 * 1024 * 1024;
const MAX_MARKDOWN_TARGET_BYTES: u64 = 2 * 1024 * 1024;
const MAX_INSPECTION_REQUESTS: usize = 128;
const ALLOWED_MIMES: &[&str] = &["png", "jpeg", "webp", "gif", "svg"];

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMarkdownAssetRequest {
    pub payload_base64: String,
    pub hint_name: String,
    pub mime_kind: String,
    pub document_path: String,
    #[serde(default)]
    pub assets_folder: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedMarkdownAsset {
    pub relative_path: String,
    pub absolute_path: String,
    pub reused_existing: bool,
    pub byte_length: usize,
    pub rollback_token: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RollbackMarkdownAssetRequest {
    pub rollback_token: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitMarkdownAssetRequest {
    pub rollback_token: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownResourceRequest {
    pub raw_url: String,
    pub need_text: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownResourceResult {
    pub raw_url: String,
    pub path_part: String,
    pub exists: bool,
    pub is_file: bool,
    pub format: Option<String>,
    pub granted_path: Option<String>,
    pub text: Option<String>,
    pub error: Option<String>,
}

/// Inspect explicitly referenced local resources only. This never enumerates a
/// directory; each target remains contained within the opened document folder.
///
/// The canonicalize + per-resource stat/read work runs on a blocking-pool thread.
/// `State<'_, PathBroker>` is a non-'static borrow, so the closure re-resolves the broker from the
/// `AppHandle` (same pattern as `read_clipboard_content`).
#[tauri::command]
pub async fn inspect_markdown_resources(
    document_path: String,
    requests: Vec<MarkdownResourceRequest>,
    app: AppHandle,
) -> Result<Vec<MarkdownResourceResult>, ViewRightError> {
    check_inspection_request_count(requests.len())?;
    tauri::async_runtime::spawn_blocking(move || {
        let broker = app.state::<PathBroker>();
        let authorized = broker
            .require_existing_file(&document_path)
            .map_err(broker_error)?;
        let document = PathBuf::from(authorized);
        let root = std::fs::canonicalize(
            document
                .parent()
                .ok_or_else(|| ViewRightError::Other("no-document-parent".to_string()))?,
        )
        .map_err(|e| ViewRightError::Io(format!("canonicalize markdown root: {e}")))?;
        Ok(requests
            .into_iter()
            .map(|request| inspect_resource(&root, request, &broker))
            .collect())
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

fn check_inspection_request_count(count: usize) -> Result<(), ViewRightError> {
    if count > MAX_INSPECTION_REQUESTS {
        return Err(ViewRightError::DocumentTooLarge(format!(
            "markdown resource inspection exceeds {MAX_INSPECTION_REQUESTS} requests"
        )));
    }
    Ok(())
}

fn inspect_resource(
    root: &Path,
    request: MarkdownResourceRequest,
    broker: &PathBroker,
) -> MarkdownResourceResult {
    let path_part = split_local_url(&request.raw_url);
    let mut result = MarkdownResourceResult {
        raw_url: request.raw_url,
        path_part: path_part.clone(),
        exists: false,
        is_file: false,
        format: None,
        granted_path: None,
        text: None,
        error: None,
    };
    let relative = match safe_relative_reference(&path_part) {
        Ok(path) => path,
        Err(error) => {
            result.error = Some(error);
            return result;
        }
    };
    let target = match std::fs::canonicalize(root.join(relative)) {
        Ok(path) => path,
        Err(_) => {
            result.error = Some("missing-target".to_string());
            return result;
        }
    };
    if !target.starts_with(root) {
        result.error = Some("path-escape".to_string());
        return result;
    }
    let metadata = match std::fs::metadata(&target) {
        Ok(meta) => meta,
        Err(_) => {
            result.error = Some("missing-target".to_string());
            return result;
        }
    };
    result.exists = true;
    result.is_file = metadata.is_file();
    if !metadata.is_file() {
        result.error = Some("not-a-file".to_string());
        return result;
    }
    let format = markdown_format(&target);
    result.format = format.map(str::to_string);
    if format.is_none() {
        result.error = Some("unsupported-format".to_string());
        return result;
    }
    if request.need_text && format.is_some() {
        if metadata.len() > MAX_MARKDOWN_TARGET_BYTES {
            result.error = Some("target-too-large".to_string());
            return result;
        }
        match std::fs::read_to_string(&target) {
            Ok(text) => result.text = Some(text),
            Err(_) => {
                result.error = Some("read-failed".to_string());
                return result;
            }
        }
    }
    // Inspection can only extend a file grant for a Markdown document. This
    // prevents this command from becoming a same-folder arbitrary-file grant.
    match broker.grant_existing_file_path(&target) {
        Ok(path) => result.granted_path = Some(path),
        Err(_) => result.error = Some("grant-failed".to_string()),
    }
    result
}

fn split_local_url(raw: &str) -> String {
    raw.split(['?', '#']).next().unwrap_or_default().to_string()
}

fn safe_relative_reference(raw: &str) -> Result<PathBuf, String> {
    let decoded = percent_decode(raw)?;
    if decoded.is_empty()
        || decoded.contains('\0')
        || decoded.starts_with('/')
        || decoded.starts_with('\\')
        || decoded.contains("://")
        || decoded.as_bytes().get(1) == Some(&b':')
    {
        return Err("invalid-reference-path".to_string());
    }
    let path = Path::new(&decoded);
    if path
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
    {
        return Err("invalid-reference-path".to_string());
    }
    Ok(path.to_path_buf())
}

fn percent_decode(raw: &str) -> Result<String, String> {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            if index + 2 >= bytes.len() {
                return Err("invalid-percent-encoding".to_string());
            }
            let hi = hex(bytes[index + 1]).ok_or_else(|| "invalid-percent-encoding".to_string())?;
            let lo = hex(bytes[index + 2]).ok_or_else(|| "invalid-percent-encoding".to_string())?;
            out.push(hi * 16 + lo);
            index += 3;
        } else {
            out.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "invalid-percent-encoding".to_string())
}

fn hex(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn markdown_format(path: &Path) -> Option<&'static str> {
    match path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
        .as_deref()
    {
        Some("md") => Some("md"),
        Some("markdown") => Some("markdown"),
        Some("mdx") => Some("mdx"),
        _ => None,
    }
}

#[derive(Debug)]
struct PendingAsset {
    path: PathBuf,
    parent: PathBuf,
    byte_length: u64,
    digest: [u8; 32],
}

#[derive(Default)]
pub struct MarkdownAssetTransactions {
    pending: Mutex<HashMap<String, PendingAsset>>,
}

/// Runs on a blocking-pool thread: the body canonicalizes directories, reads candidate assets for
/// dedupe, and writes the file. `State<'_, T>` is a non-'static borrow, so broker + transactions are
/// re-resolved from the `AppHandle` inside the closure (same pattern as `read_clipboard_content`).
#[tauri::command]
pub async fn save_markdown_asset(
    req: SaveMarkdownAssetRequest,
    app: AppHandle,
) -> Result<SavedMarkdownAsset, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let broker = app.state::<PathBroker>();
        let transactions = app.state::<MarkdownAssetTransactions>();
        save_markdown_asset_impl(req, &broker, &transactions)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

fn save_markdown_asset_impl(
    req: SaveMarkdownAssetRequest,
    broker: &PathBroker,
    transactions: &MarkdownAssetTransactions,
) -> Result<SavedMarkdownAsset, ViewRightError> {
    let mime_kind = req.mime_kind.to_lowercase();
    if !ALLOWED_MIMES.contains(&mime_kind.as_str()) {
        return Err(ViewRightError::Other(format!(
            "mime-not-allowed: {mime_kind}"
        )));
    }
    let bytes = BASE64
        .decode(req.payload_base64.as_bytes())
        .map_err(|e| ViewRightError::Other(format!("base64-decode-failed: {e}")))?;
    if bytes.len() > MAX_ASSET_BYTES {
        return Err(ViewRightError::Other(format!(
            "size-limit: {} bytes exceeds {}",
            bytes.len(),
            MAX_ASSET_BYTES
        )));
    }
    if mime_kind == "svg" && !is_safe_svg(&bytes) {
        return Err(ViewRightError::Other(
            "svg-unsafe: forbidden element or attribute".to_string(),
        ));
    }

    let authorized_doc = broker
        .require_existing_file(&req.document_path)
        .map_err(broker_error)?;
    let doc_path = PathBuf::from(authorized_doc);
    let doc_parent = doc_path
        .parent()
        .ok_or_else(|| ViewRightError::Other("no-document-parent".to_string()))?;
    let folder_name = req.assets_folder.unwrap_or_else(|| {
        format!(
            "{}.assets",
            doc_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("document")
        )
    });
    validate_relative_folder(&folder_name)?;

    let canonical_parent = std::fs::canonicalize(doc_parent)
        .map_err(|e| ViewRightError::Io(format!("canonicalize document parent: {e}")))?;
    let assets_dir = canonical_parent.join(&folder_name);
    std::fs::create_dir_all(&assets_dir)
        .map_err(|e| ViewRightError::Io(format!("create assets dir: {e}")))?;
    let canonical_assets = std::fs::canonicalize(&assets_dir)
        .map_err(|e| ViewRightError::Io(format!("canonicalize assets: {e}")))?;
    if !canonical_assets.starts_with(&canonical_parent) {
        return Err(ViewRightError::BrokerDenied(
            "asset folder escapes the granted document directory".to_string(),
        ));
    }

    let digest: [u8; 32] = Sha256::digest(&bytes).into();
    let base_name = compute_file_name(&req.hint_name, &digest, &mime_kind);
    let (target, reused_existing) = choose_target(&canonical_assets, &base_name, &bytes, &digest)?;
    if reused_existing {
        return Ok(SavedMarkdownAsset {
            relative_path: relative_path(&canonical_parent, &target),
            absolute_path: target.to_string_lossy().to_string(),
            reused_existing: true,
            byte_length: bytes.len(),
            rollback_token: None,
        });
    }

    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .map_err(|e| ViewRightError::Io(format!("create asset: {e}")))?;
    if let Err(error) = file.write_all(&bytes).and_then(|_| file.sync_all()) {
        let _ = std::fs::remove_file(&target);
        return Err(ViewRightError::Io(format!("write asset: {error}")));
    }
    let canonical_target = std::fs::canonicalize(&target)
        .map_err(|e| ViewRightError::Io(format!("canonicalize created asset: {e}")))?;
    if !canonical_target.starts_with(&canonical_assets) {
        let _ = std::fs::remove_file(&target);
        return Err(ViewRightError::BrokerDenied(
            "created asset escaped its authorized folder".to_string(),
        ));
    }

    let token = random_token()?;
    transactions
        .pending
        .lock()
        .map_err(|_| ViewRightError::Other("asset transaction lock poisoned".to_string()))?
        .insert(
            token.clone(),
            PendingAsset {
                path: canonical_target.clone(),
                parent: canonical_assets,
                byte_length: bytes.len() as u64,
                digest,
            },
        );
    Ok(SavedMarkdownAsset {
        relative_path: relative_path(&canonical_parent, &canonical_target),
        absolute_path: canonical_target.to_string_lossy().to_string(),
        reused_existing: false,
        byte_length: bytes.len(),
        rollback_token: Some(token),
    })
}

/// Runs on a blocking-pool thread: rollback re-stats, re-reads, and deletes the staged file.
/// `State<'_, T>` is a non-'static borrow, so the transaction store is re-resolved from the
/// `AppHandle` inside the closure.
#[tauri::command]
pub async fn rollback_markdown_asset(
    req: RollbackMarkdownAssetRequest,
    app: AppHandle,
) -> Result<bool, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let transactions = app.state::<MarkdownAssetTransactions>();
        rollback_markdown_asset_impl(&transactions, &req.rollback_token)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

fn rollback_markdown_asset_impl(
    transactions: &MarkdownAssetTransactions,
    token: &str,
) -> Result<bool, ViewRightError> {
    let Some(pending) = take_pending(transactions, token)? else {
        return Ok(false);
    };
    let canonical_parent = std::fs::canonicalize(
        pending
            .path
            .parent()
            .ok_or_else(|| ViewRightError::Other("rollback path has no parent".to_string()))?,
    )
    .map_err(|error| ViewRightError::Io(format!("rollback parent: {error}")))?;
    let canonical_path = std::fs::canonicalize(&pending.path)
        .map_err(|error| ViewRightError::Io(format!("rollback target: {error}")))?;
    if canonical_parent != pending.parent || canonical_path != pending.path {
        return Err(ViewRightError::BrokerDenied(
            "rollback-refused: asset path changed after creation".to_string(),
        ));
    }
    let metadata = std::fs::metadata(&canonical_path)
        .map_err(|error| ViewRightError::Io(format!("rollback metadata: {error}")))?;
    if !metadata.is_file() || metadata.len() != pending.byte_length {
        return Err(ViewRightError::Other(
            "rollback-refused: asset length changed after creation".to_string(),
        ));
    }
    let current = match std::fs::read(&canonical_path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(ViewRightError::Io(format!("rollback read: {error}"))),
    };
    let current_digest: [u8; 32] = Sha256::digest(&current).into();
    if current_digest != pending.digest {
        return Err(ViewRightError::Other(
            "rollback-refused: asset changed after creation".to_string(),
        ));
    }
    std::fs::remove_file(&canonical_path)
        .map_err(|e| ViewRightError::Io(format!("rollback: {e}")))?;
    Ok(true)
}

/// `State<'_, T>` is a non-'static borrow, so the transaction store is re-resolved from the
/// `AppHandle` inside a blocking-pool closure for symmetry with `save`/`rollback`.
#[tauri::command]
pub async fn commit_markdown_asset(
    req: CommitMarkdownAssetRequest,
    app: AppHandle,
) -> Result<bool, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || {
        let transactions = app.state::<MarkdownAssetTransactions>();
        commit_markdown_asset_impl(&transactions, &req.rollback_token)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

fn commit_markdown_asset_impl(
    transactions: &MarkdownAssetTransactions,
    token: &str,
) -> Result<bool, ViewRightError> {
    Ok(take_pending(transactions, token)?.is_some())
}

fn take_pending(
    transactions: &MarkdownAssetTransactions,
    token: &str,
) -> Result<Option<PendingAsset>, ViewRightError> {
    Ok(transactions
        .pending
        .lock()
        .map_err(|_| ViewRightError::Other("asset transaction lock poisoned".to_string()))?
        .remove(token))
}

fn validate_relative_folder(folder: &str) -> Result<(), ViewRightError> {
    let path = Path::new(folder);
    if folder.is_empty()
        || path.is_absolute()
        || path
            .components()
            .any(|part| !matches!(part, Component::Normal(_)))
    {
        return Err(ViewRightError::Other(
            "path-traversal: assets folder must be a relative child path".to_string(),
        ));
    }
    Ok(())
}

fn choose_target(
    assets_dir: &Path,
    base_name: &str,
    bytes: &[u8],
    digest: &[u8; 32],
) -> Result<(PathBuf, bool), ViewRightError> {
    let path = Path::new(base_name);
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("asset");
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("bin");
    for suffix in 1..=999 {
        let name = if suffix == 1 {
            base_name.to_string()
        } else {
            format!("{stem}-{suffix}.{ext}")
        };
        let candidate = assets_dir.join(name);
        match std::fs::symlink_metadata(&candidate) {
            Ok(meta) if !meta.file_type().is_file() => continue,
            Ok(_) => {
                let existing = std::fs::read(&candidate)
                    .map_err(|e| ViewRightError::Io(format!("read existing asset: {e}")))?;
                let existing_digest: [u8; 32] = Sha256::digest(&existing).into();
                if existing_digest == *digest && existing == bytes {
                    return Ok((candidate, true));
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Ok((candidate, false));
            }
            Err(error) => {
                return Err(ViewRightError::Io(format!("inspect asset target: {error}")));
            }
        }
    }
    Err(ViewRightError::Other(
        "asset-collision-limit: exhausted 999 candidate names".to_string(),
    ))
}

fn is_safe_svg(bytes: &[u8]) -> bool {
    let text = match std::str::from_utf8(bytes) {
        Ok(text) => text,
        Err(_) => return false,
    };
    let lower = text.to_ascii_lowercase();
    let compact = lower
        .chars()
        .filter(|ch| !ch.is_ascii_whitespace() && !ch.is_ascii_control())
        .collect::<String>();
    if !lower.contains("<svg") {
        return false;
    }
    !["<script", "<foreignobject", "<!entity"]
        .iter()
        .any(|needle| lower.contains(needle))
        && !["javascript:", "data:text/html"]
            .iter()
            .any(|needle| compact.contains(needle))
        && !has_inline_event_handler(&lower)
}

fn has_inline_event_handler(text: &str) -> bool {
    let bytes = text.as_bytes();
    let mut index = 0;
    while index + 2 < bytes.len() {
        let boundary =
            index == 0 || bytes[index - 1].is_ascii_whitespace() || bytes[index - 1] == b'<';
        if boundary && bytes[index] == b'o' && bytes[index + 1] == b'n' {
            let mut cursor = index + 2;
            let name_start = cursor;
            while cursor < bytes.len() && bytes[cursor].is_ascii_alphabetic() {
                cursor += 1;
            }
            if cursor > name_start {
                while cursor < bytes.len() && bytes[cursor].is_ascii_whitespace() {
                    cursor += 1;
                }
                if bytes.get(cursor) == Some(&b'=') {
                    return true;
                }
            }
        }
        index += 1;
    }
    false
}

fn compute_file_name(hint: &str, digest: &[u8; 32], mime: &str) -> String {
    let safe = sanitize_hint(hint);
    let stem = safe
        .rsplit_once('.')
        .map(|(stem, _)| stem)
        .filter(|stem| !stem.is_empty())
        .unwrap_or("asset");
    let hex = digest
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    format!("{}-{}.{}", stem, &hex[..12], extension_for_mime(mime))
}

fn sanitize_hint(name: &str) -> String {
    let out = name
        .chars()
        .take(80)
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '.' || ch == '_' || ch == '-' {
                ch
            } else {
                '_'
            }
        })
        .collect::<String>();
    if out.is_empty() {
        "asset".to_string()
    } else {
        out
    }
}

fn extension_for_mime(mime: &str) -> &'static str {
    match mime {
        "png" => "png",
        "jpeg" => "jpg",
        "webp" => "webp",
        "gif" => "gif",
        "svg" => "svg",
        _ => "bin",
    }
}

fn random_token() -> Result<String, ViewRightError> {
    let mut bytes = [0_u8; 24];
    getrandom::fill(&mut bytes)
        .map_err(|e| ViewRightError::Other(format!("asset token generation failed: {e}")))?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn relative_path(base: &Path, target: &Path) -> String {
    target
        .strip_prefix(base)
        .map(|path| path.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| target.to_string_lossy().replace('\\', "/"))
}

#[cfg(test)]
mod tests {
    use super::{
        check_inspection_request_count, commit_markdown_asset_impl, has_inline_event_handler,
        inspect_resource, rollback_markdown_asset_impl, save_markdown_asset_impl,
        validate_relative_folder, MarkdownAssetTransactions, MarkdownResourceRequest,
        SaveMarkdownAssetRequest, MAX_INSPECTION_REQUESTS,
    };
    use crate::path_broker::PathBroker;
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
    use std::fs;

    struct TestDir(std::path::PathBuf);

    impl TestDir {
        fn new() -> Self {
            let mut nonce = [0_u8; 12];
            getrandom::fill(&mut nonce).unwrap();
            let suffix = nonce
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>();
            let path = std::env::temp_dir().join(format!("viewright-markdown-assets-{suffix}"));
            fs::create_dir(&path).unwrap();
            Self(path)
        }

        fn path(&self) -> &std::path::Path {
            &self.0
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn save_request(document_path: String, bytes: &[u8]) -> SaveMarkdownAssetRequest {
        SaveMarkdownAssetRequest {
            payload_base64: BASE64.encode(bytes),
            hint_name: "diagram.png".to_string(),
            mime_kind: "png".to_string(),
            document_path,
            assets_folder: Some("assets".to_string()),
        }
    }

    #[test]
    fn rejects_absolute_and_parent_asset_folders() {
        assert!(validate_relative_folder("../escape").is_err());
        assert!(validate_relative_folder("/tmp/escape").is_err());
        assert!(validate_relative_folder("assets/images").is_ok());
    }

    #[test]
    fn detects_arbitrary_inline_svg_event_handlers() {
        assert!(has_inline_event_handler("<svg onbegin=\"run()\">"));
        assert!(has_inline_event_handler("<path onpointerenter='run()'>"));
        assert!(has_inline_event_handler("<path onload = 'run()'>"));
        assert!(!has_inline_event_handler("<svg viewbox=\"0 0 1 1\">"));
    }

    #[test]
    fn save_requires_a_broker_granted_document() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# doc").unwrap();
        let result = save_markdown_asset_impl(
            save_request(document.to_string_lossy().to_string(), b"png"),
            &PathBroker::default(),
            &MarkdownAssetTransactions::default(),
        );
        assert!(result.is_err());
        assert!(!dir.path().join("assets").exists());
    }

    #[test]
    fn duplicate_bytes_reuse_without_rollback_authority() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# doc").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let transactions = MarkdownAssetTransactions::default();
        let first = save_markdown_asset_impl(
            save_request(granted.clone(), b"png bytes"),
            &broker,
            &transactions,
        )
        .unwrap();
        let second =
            save_markdown_asset_impl(save_request(granted, b"png bytes"), &broker, &transactions)
                .unwrap();
        assert!(!first.reused_existing);
        assert!(first.rollback_token.is_some());
        assert!(second.reused_existing);
        assert!(second.rollback_token.is_none());
        assert_eq!(first.absolute_path, second.absolute_path);
    }

    #[test]
    fn rollback_refuses_a_changed_file_and_consumes_authority() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# doc").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let transactions = MarkdownAssetTransactions::default();
        let saved =
            save_markdown_asset_impl(save_request(granted, b"original"), &broker, &transactions)
                .unwrap();
        fs::write(&saved.absolute_path, b"changed").unwrap();
        let token = saved.rollback_token.unwrap();
        assert!(rollback_markdown_asset_impl(&transactions, &token).is_err());
        assert_eq!(fs::read(&saved.absolute_path).unwrap(), b"changed");
        assert!(!rollback_markdown_asset_impl(&transactions, &token).unwrap());
    }

    #[test]
    fn rollback_deletes_only_the_unchanged_created_file() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# doc").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let transactions = MarkdownAssetTransactions::default();
        let saved =
            save_markdown_asset_impl(save_request(granted, b"temporary"), &broker, &transactions)
                .unwrap();
        let token = saved.rollback_token.unwrap();
        assert!(rollback_markdown_asset_impl(&transactions, &token).unwrap());
        assert!(!std::path::Path::new(&saved.absolute_path).exists());
    }

    #[test]
    fn commit_removes_rollback_authority_without_deleting_file() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# doc").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let transactions = MarkdownAssetTransactions::default();
        let saved =
            save_markdown_asset_impl(save_request(granted, b"committed"), &broker, &transactions)
                .unwrap();
        let token = saved.rollback_token.unwrap();
        assert!(commit_markdown_asset_impl(&transactions, &token).unwrap());
        assert!(!rollback_markdown_asset_impl(&transactions, &token).unwrap());
        assert_eq!(fs::read(saved.absolute_path).unwrap(), b"committed");
    }

    #[cfg(unix)]
    #[test]
    fn symlink_asset_folder_escape_is_rejected() {
        use std::os::unix::fs::symlink;

        let dir = TestDir::new();
        let outside = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# doc").unwrap();
        symlink(outside.path(), dir.path().join("assets")).unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let result = save_markdown_asset_impl(
            save_request(granted, b"escape"),
            &broker,
            &MarkdownAssetTransactions::default(),
        );
        assert!(result.is_err());
        assert_eq!(fs::read_dir(outside.path()).unwrap().count(), 0);
    }

    #[test]
    fn resource_inspection_rejects_path_and_symlink_escapes() {
        let dir = TestDir::new();
        let outside = TestDir::new();
        fs::write(outside.path().join("secret.md"), "# secret").unwrap();
        let root = std::fs::canonicalize(dir.path()).unwrap();
        let broker = PathBroker::default();
        let traversal = inspect_resource(
            &root,
            MarkdownResourceRequest {
                raw_url: "../secret.md".into(),
                need_text: true,
            },
            &broker,
        );
        assert_eq!(traversal.error.as_deref(), Some("invalid-reference-path"));
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(
                outside.path().join("secret.md"),
                dir.path().join("linked.md"),
            )
            .unwrap();
            let linked = inspect_resource(
                &root,
                MarkdownResourceRequest {
                    raw_url: "linked.md".into(),
                    need_text: true,
                },
                &broker,
            );
            assert_eq!(linked.error.as_deref(), Some("path-escape"));
        }
    }

    #[test]
    fn resource_inspection_reads_only_explicit_contained_markdown() {
        let dir = TestDir::new();
        let target = dir.path().join("chapter.md");
        fs::write(&target, "# chapter").unwrap();
        let root = std::fs::canonicalize(dir.path()).unwrap();
        let broker = PathBroker::default();
        let result = inspect_resource(
            &root,
            MarkdownResourceRequest {
                raw_url: "chapter.md#heading".into(),
                need_text: true,
            },
            &broker,
        );
        assert!(result.exists && result.is_file);
        assert_eq!(result.path_part, "chapter.md");
        assert_eq!(result.text.as_deref(), Some("# chapter"));
        assert!(result.granted_path.is_some());
    }

    #[test]
    fn resource_inspection_never_grants_non_markdown_files() {
        let dir = TestDir::new();
        let target = dir.path().join("secret.txt");
        fs::write(&target, "secret").unwrap();
        let root = std::fs::canonicalize(dir.path()).unwrap();
        let broker = PathBroker::default();
        let result = inspect_resource(
            &root,
            MarkdownResourceRequest {
                raw_url: "secret.txt".into(),
                need_text: true,
            },
            &broker,
        );
        assert_eq!(result.error.as_deref(), Some("unsupported-format"));
        assert!(result.granted_path.is_none());
        assert!(broker
            .require_existing_file(target.to_string_lossy().as_ref())
            .is_err());
    }

    #[test]
    fn resource_inspection_caps_request_batches() {
        assert!(check_inspection_request_count(MAX_INSPECTION_REQUESTS).is_ok());
        assert!(check_inspection_request_count(MAX_INSPECTION_REQUESTS + 1).is_err());
    }
}
