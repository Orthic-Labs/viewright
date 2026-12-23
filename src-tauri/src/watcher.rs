//! The webview events of `rightkit-document-workspace`'s watch state: `file-changed` for every open
//! file-backed tab and `explorer:changed` for the explorer sidebar's folders.

use std::path::Path;

pub use rightkit_document_workspace::{ExplorerWatchState, FileWatchState as WatcherState};
use tauri::{AppHandle, Emitter, Manager};

use crate::path_broker::PathBroker;

/// Watch the open files, replacing the previous watch. `file-changed` carries the path string the
/// renderer passed, and is sent only while the `PathBroker` still grants that file.
pub fn watch_many(app: &AppHandle, state: &WatcherState, paths: &[String]) -> Result<(), String> {
    let grants = {
        let app = app.clone();
        // Look the broker up fresh on every check so a revocation after arming is honoured.
        move |canonical: &Path| {
            app.try_state::<PathBroker>()
                .map(|broker| broker.is_granted_normalized(canonical).unwrap_or(false))
                .unwrap_or(false)
        }
    };
    let emitter = app.clone();
    state.watch_many(paths, grants, move |path| {
        crate::logs::note_failure("file_changed_not_sent", emitter.emit("file-changed", path));
    })
}

/// Watch a sidebar folder; `explorer:changed` carries `{"dir": display_dir}`.
pub fn watch_explorer_dir(
    app: &AppHandle,
    state: &ExplorerWatchState,
    canon_dir: &Path,
    display_dir: &str,
) -> Result<(), String> {
    let app = app.clone();
    state.watch(canon_dir, display_dir, move |dir| {
        crate::logs::note_failure(
            "explorer_changed_not_sent",
            app.emit("explorer:changed", serde_json::json!({ "dir": dir })),
        );
    })
}
