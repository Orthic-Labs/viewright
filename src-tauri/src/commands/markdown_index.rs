// Markdown folder index — walks the document parent directory and returns
// all Markdown file metadata for the link picker / completion provider.
//
// Mirrors the TS contract in `src/documents/markdown/references/folderIndex.ts`.
// Hard caps enforced here (server of truth):
//   - 1 000 files
//   - 20 MiB total bytes
//   - 2 MiB per file
//   - depth 8 from the document parent
//
// Hidden directories (`.git`, `node_modules`, etc.) and common build-output
// directories (`dist`, `build`, `target`, `.next`, `.cache`) are skipped.

use crate::error::{broker_error, ViewRightError};
use crate::path_broker::PathBroker;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use walkdir::WalkDir;

const MAX_FILES: usize = 1_000;
const MAX_TOTAL_BYTES: u64 = 20 * 1024 * 1024;
const MAX_PER_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_DEPTH: usize = 8;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexMarkdownFolderRequest {
    pub document_path: String,
    /// Folder enumeration is opt-in. Opening or analysing a Markdown document
    /// must never turn into a directory walk.
    pub explicit_consent: bool,
    #[serde(default = "default_recursive")]
    pub recursive: bool,
}

fn default_recursive() -> bool {
    true
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedMarkdownFile {
    pub absolute_path: String,
    pub relative_path: String,
    pub byte_length: u64,
    pub title: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedMarkdownFolderResult {
    pub files: Vec<IndexedMarkdownFile>,
    pub truncated: bool,
}

/// Walk the document's parent directory and return metadata for every
/// Markdown file under it (subject to the documented caps).
///
/// The directory walk (walkdir + per-file `metadata` + `read_to_string` title extraction) runs on a
/// blocking-pool thread. `State<'_, PathBroker>` is a non-'static borrow, so the closure re-resolves
/// the broker from the `AppHandle` (same pattern as `read_clipboard_content`).
#[tauri::command]
pub async fn index_markdown_folder(
    req: IndexMarkdownFolderRequest,
    app: AppHandle,
) -> Result<IndexedMarkdownFolderResult, ViewRightError> {
    if !req.explicit_consent {
        return Err(ViewRightError::BrokerDenied(
            "folder index requires explicit user consent".to_string(),
        ));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let broker = app.state::<PathBroker>();
        index_markdown_folder_impl(req, &broker)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

fn index_markdown_folder_impl(
    req: IndexMarkdownFolderRequest,
    broker: &PathBroker,
) -> Result<IndexedMarkdownFolderResult, ViewRightError> {
    if !req.explicit_consent {
        return Err(ViewRightError::BrokerDenied(
            "folder index requires explicit user consent".to_string(),
        ));
    }
    let authorized_doc = broker
        .require_existing_file(&req.document_path)
        .map_err(broker_error)?;
    let doc_path = PathBuf::from(authorized_doc);
    let parent = doc_path
        .parent()
        .ok_or_else(|| ViewRightError::Other("no-document-parent".to_string()))?
        .to_path_buf();
    let parent = std::fs::canonicalize(parent)
        .map_err(|error| ViewRightError::Io(format!("canonicalize markdown folder: {error}")))?;

    let mut files = Vec::new();
    let mut total: u64 = 0;
    let walker = WalkDir::new(&parent)
        .max_depth(if req.recursive { MAX_DEPTH } else { 1 })
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| !is_skipped_dir(e.path()));

    for entry in walker {
        let entry =
            entry.map_err(|error| ViewRightError::Io(format!("walk markdown folder: {error}")))?;
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if !is_markdown_file(path) {
            continue;
        }
        let metadata = std::fs::metadata(path)
            .map_err(|error| ViewRightError::Io(format!("inspect markdown file: {error}")))?;
        let len = metadata.len();
        if len > MAX_PER_FILE_BYTES {
            return Err(ViewRightError::DocumentTooLarge(format!(
                "markdown index file exceeds {MAX_PER_FILE_BYTES} bytes"
            )));
        }
        if total + len > MAX_TOTAL_BYTES {
            return Err(ViewRightError::DocumentTooLarge(format!(
                "markdown index exceeds {MAX_TOTAL_BYTES} total bytes"
            )));
        }
        if files.len() >= MAX_FILES {
            return Err(ViewRightError::DocumentTooLarge(format!(
                "markdown index exceeds {MAX_FILES} files"
            )));
        }
        total += len;
        files.push(IndexedMarkdownFile {
            absolute_path: path.to_string_lossy().to_string(),
            relative_path: relative_to(&parent, path),
            byte_length: len,
            title: extract_title(path),
        });
    }

    Ok(IndexedMarkdownFolderResult {
        files,
        truncated: false,
    })
}

fn is_skipped_dir(path: &Path) -> bool {
    if !path.is_dir() {
        return false;
    }
    let name = match path.file_name().and_then(|n| n.to_str()) {
        Some(n) => n,
        None => return false,
    };
    name.starts_with('.')
        || matches!(
            name,
            "node_modules"
                | "dist"
                | "build"
                | "target"
                | ".next"
                | ".cache"
                | ".turbo"
                | ".parcel-cache"
                | ".DS_Store"
        )
}

fn is_markdown_file(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase());
    matches!(ext.as_deref(), Some("md") | Some("markdown") | Some("mdx"))
}

fn relative_to(base: &Path, target: &Path) -> String {
    target
        .strip_prefix(base)
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| target.to_string_lossy().replace('\\', "/"))
}

/// Extract the first H1 (or H2 fallback) from the file as a
/// best-effort title. Returns `None` when the file cannot be read.
fn extract_title(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    for line in text.lines() {
        let trimmed = line.trim_start_matches('\u{feff}');
        if let Some(rest) = trimmed.strip_prefix("# ") {
            return Some(rest.trim().to_string());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::{index_markdown_folder_impl, IndexMarkdownFolderRequest, MAX_PER_FILE_BYTES};
    use crate::path_broker::PathBroker;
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
            let path = std::env::temp_dir().join(format!("viewright-markdown-index-{suffix}"));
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

    fn request(document: &std::path::Path) -> IndexMarkdownFolderRequest {
        IndexMarkdownFolderRequest {
            document_path: document.to_string_lossy().to_string(),
            explicit_consent: true,
            recursive: true,
        }
    }

    #[test]
    fn indexing_requires_a_broker_granted_document() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# Doc").unwrap();
        let result = index_markdown_folder_impl(request(&document), &PathBroker::default());
        assert!(result.is_err());
    }

    #[test]
    fn indexing_excludes_hidden_directories() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# Doc").unwrap();
        fs::create_dir(dir.path().join(".private")).unwrap();
        fs::write(dir.path().join(".private/secret.md"), "# Secret").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let result = index_markdown_folder_impl(
            IndexMarkdownFolderRequest {
                document_path: granted,
                explicit_consent: true,
                recursive: true,
            },
            &broker,
        )
        .unwrap();
        assert_eq!(result.files.len(), 1);
        assert_eq!(result.files[0].relative_path, "doc.md");
        assert!(!result.truncated);
    }

    #[test]
    fn indexing_hard_fails_on_an_oversized_markdown_file() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# Doc").unwrap();
        let large = fs::File::create(dir.path().join("large.md")).unwrap();
        large.set_len(MAX_PER_FILE_BYTES + 1).unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let result = index_markdown_folder_impl(
            IndexMarkdownFolderRequest {
                document_path: granted,
                explicit_consent: true,
                recursive: true,
            },
            &broker,
        );
        assert!(result.is_err());
    }

    #[test]
    fn indexing_requires_explicit_consent() {
        let dir = TestDir::new();
        let document = dir.path().join("doc.md");
        fs::write(&document, "# Doc").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&document).unwrap();
        let result = index_markdown_folder_impl(
            IndexMarkdownFolderRequest {
                document_path: granted,
                explicit_consent: false,
                recursive: true,
            },
            &broker,
        );
        assert!(result.is_err());
    }
}
