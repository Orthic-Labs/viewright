//! The seams `rightkit-document-workspace` asks its host for: the path-grant broker and the
//! watchers that emit to the webview (the document backend is the package's own). The command
//! bodies themselves live in the package; `commands/` only extracts Tauri state and runs them on
//! the blocking pool.

use std::path::{Path, PathBuf};

use rightkit_document_workspace::{PathGrants, WorkspaceWatcher};
use tauri::{AppHandle, Manager};

use crate::path_broker::{self, PathBroker};
use crate::watcher::{self, ExplorerWatchState, WatcherState};

pub use rightkit_document_workspace::DocsBackend;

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
    fn granted_at_or_above_by_text(&self, path: &str) -> bool {
        self.upstream().granted_at_or_above_by_text(path)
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
        self.0.state::<WatcherState>().inner().clear();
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
        self.0.state::<ExplorerWatchState>().inner().unwatch(keys);
    }
}
