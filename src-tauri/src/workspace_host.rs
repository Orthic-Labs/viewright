//! The three seams `rightkit-document-workspace` asks its host for: the path-grant broker, the
//! document backend (format table and IO from `rightkit-docs`) and the watchers that emit to the
//! webview. The command bodies themselves live in the package; `commands/` only extracts Tauri
//! state and runs them on the blocking pool.

use std::path::{Path, PathBuf};

use rightkit_docs::files;
use rightkit_document_workspace::{
    DocumentBackend, FileFingerprint, PathGrants, RawDocument, WorkspaceWatcher,
    WriteDocumentResult,
};
use tauri::{AppHandle, Manager};

use crate::path_broker::{self, PathBroker};
use crate::watcher::{self, ExplorerWatchState, WatcherState};

/// The product name the package puts in its user-facing wording.
pub const APP_NAME: &str = "ViewRight";

impl PathGrants for PathBroker {
    fn normalize_existing_file(&self, path: &str) -> Result<PathBuf, String> {
        path_broker::normalize_existing_file(path)
    }
    fn path_to_string(&self, path: &Path) -> String {
        path_broker::path_to_string(path)
    }
    fn require_granted_normalized(&self, path: &Path, what: &str) -> Result<(), String> {
        PathBroker::require_granted_normalized(self, path, what)
    }
    fn require_existing_file(&self, path: &str) -> Result<String, String> {
        PathBroker::require_existing_file(self, path)
    }
    fn require_write_target(&self, path: &str) -> Result<String, String> {
        PathBroker::require_write_target(self, path)
    }
    fn record_write_target(&self, path: &Path) -> Result<(), String> {
        PathBroker::record_write_target(self, path)
    }
    fn grant_existing_file_path(&self, path: &Path) -> Result<String, String> {
        PathBroker::grant_existing_file_path(self, path)
    }
    fn register_known_stored_path(&self, path: &str) -> Result<String, String> {
        PathBroker::register_known_stored_path(self, path)
    }
    fn grant_stream_token(&self, display: &str) -> Result<String, String> {
        PathBroker::grant_stream_token(self, display)
    }
    fn revoke_path(&self, display: &str) -> Result<(), String> {
        PathBroker::revoke_path(self, display)
    }
}

/// `rightkit_docs::files` as the workspace's document backend.
pub struct DocsBackend;

impl DocumentBackend for DocsBackend {
    fn format_of(&self, path: &str) -> &'static str {
        files::format_of(path)
    }
    fn read(&self, path: &str) -> Result<RawDocument, String> {
        files::read(path).map(|doc| RawDocument {
            path: doc.path,
            content: doc.content,
            last_view: doc.last_view,
            view_meta: doc.view_meta,
            lossy: doc.lossy,
            encoding: doc.encoding,
            mtime_ms: doc.mtime_ms,
            size: doc.size,
            source_sha256: doc.source_sha256,
            stream_token: doc.stream_token,
        })
    }
    fn write(
        &self,
        path: &str,
        content: &str,
        encoding: &str,
        expected_source_sha256: Option<&str>,
    ) -> Result<WriteDocumentResult, String> {
        files::write(path, content, encoding, expected_source_sha256).map(|written| {
            WriteDocumentResult {
                encoding: written.encoding,
                source_sha256: written.source_sha256,
            }
        })
    }
    fn write_bytes(&self, path: &str, content_base64: &str) -> Result<(), String> {
        files::write_bytes(path, content_base64)
    }
    fn write_raw_bytes(&self, path: &str, bytes: &[u8]) -> Result<(), String> {
        files::write_raw_bytes(path, bytes)
    }
    fn copy_document(&self, source: &str, target: &str) -> Result<(), String> {
        files::copy_document(source, target)
    }
    fn fingerprint(&self, path: &str) -> Result<FileFingerprint, String> {
        files::fingerprint(path).map(|fp| FileFingerprint {
            mtime_ms: fp.mtime_ms,
            size: fp.size,
        })
    }
}

/// The document watcher and the explorer folder watches, emitting `file-changed` and
/// `explorer:changed` to the webview (see `watcher`).
pub struct AppWatcher<'a>(pub &'a AppHandle);

impl WorkspaceWatcher for AppWatcher<'_> {
    fn watch_files(&self, paths: &[String]) -> Result<(), String> {
        watcher::watch_many(self.0, self.0.state::<WatcherState>().inner(), paths)
    }
    fn clear_files(&self) {
        if let Ok(mut guard) = self.0.state::<WatcherState>().inner().0.lock() {
            *guard = None;
        }
    }
    fn watch_dir(&self, canon_dir: &Path, display_dir: &str) -> Result<(), String> {
        watcher::watch_explorer_dir(
            self.0,
            self.0.state::<ExplorerWatchState>().inner(),
            canon_dir,
            display_dir,
        )
    }
    fn unwatch_dirs(&self, keys: &[String]) {
        watcher::unwatch_explorer_dir(self.0.state::<ExplorerWatchState>().inner(), keys);
    }
}
