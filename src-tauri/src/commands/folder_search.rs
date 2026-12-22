//! Folder text search commands. One search at a time per window: a new start cancels the
//! window's running search. Batches go only to the window that started the search.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

use rightkit_document_workspace::folder_search::{
    run_folder_search, FolderSearchBatch, FolderSearchRequest,
};
use rightkit_document_workspace::WorkspaceError;
use serde::Serialize;
use tauri::{Emitter, EventTarget, Manager, State, WebviewWindow};

use crate::path_broker::PathBroker;

pub const FOLDER_SEARCH_BATCH_EVENT: &str = "folder-search-batch";

/// Payload of `folder-search-batch`, sent only to the window that started the search.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FolderSearchBatchEvent {
    search_id: u32,
    batch: FolderSearchBatch,
}

struct Running {
    search_id: u32,
    cancel: Arc<AtomicBool>,
}

/// Managed state: the running search of each window, keyed by window label.
#[derive(Default)]
pub struct FolderSearches(Mutex<HashMap<String, Running>>);

impl FolderSearches {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Running>> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Record a new search for the window and cancel the window's previous one.
    fn begin(&self, label: &str, search_id: u32, cancel: Arc<AtomicBool>) {
        let previous = self
            .lock()
            .insert(label.to_string(), Running { search_id, cancel });
        if let Some(previous) = previous {
            previous.cancel.store(true, Ordering::Relaxed);
        }
    }

    fn cancel(&self, label: &str, search_id: u32) {
        if let Some(running) = self.lock().get(label) {
            if running.search_id == search_id {
                running.cancel.store(true, Ordering::Relaxed);
            }
        }
    }

    /// Forget the search when it ends, unless the window has already started a newer one.
    fn finish(&self, label: &str, search_id: u32) {
        let mut map = self.lock();
        if map.get(label).is_some_and(|r| r.search_id == search_id) {
            map.remove(label);
        }
    }

    fn running(&self, label: &str) -> Option<u32> {
        self.lock().get(label).map(|r| r.search_id)
    }
}

/// Start a search in this window. Resolves when the search has finished or stopped.
/// Batches arrive as `folder-search-batch` events; the final batch carries `end`.
#[tauri::command]
pub async fn folder_search_start(
    window: WebviewWindow,
    search_id: u32,
    root: String,
    query: String,
    match_case: bool,
    whole_word: bool,
    pattern: bool,
) -> Result<(), WorkspaceError> {
    let label = window.label().to_string();
    let searches = window.state::<FolderSearches>();
    let cancel = Arc::new(AtomicBool::new(false));
    searches.begin(&label, search_id, Arc::clone(&cancel));

    let request = FolderSearchRequest {
        root,
        query,
        match_case,
        whole_word,
        pattern,
    };
    let emit_app = window.app_handle().clone();
    let emit_label = label.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || {
        let grants = emit_app.state::<PathBroker>();
        let mut emit = |batch: FolderSearchBatch| {
            emit_app
                .emit_to(
                    EventTarget::webview_window(emit_label.clone()),
                    FOLDER_SEARCH_BATCH_EVENT,
                    FolderSearchBatchEvent { search_id, batch },
                )
                .is_ok()
        };
        run_folder_search(&request, &*grants, &cancel, &mut emit)
    })
    .await;

    searches.finish(&label, search_id);
    match outcome {
        Ok(result) => result,
        Err(_) => Err(WorkspaceError::Other(
            "The search stopped unexpectedly. Try again.".to_string(),
        )),
    }
}

/// Stop this window's search if it is `search_id`. Stopping a finished search does nothing.
#[tauri::command]
pub fn folder_search_cancel(
    window: WebviewWindow,
    searches: State<'_, FolderSearches>,
    search_id: u32,
) {
    searches.cancel(window.label(), search_id);
}

/// The id of this window's search that is still registered, if any.
#[tauri::command]
pub fn folder_search_running(
    window: WebviewWindow,
    searches: State<'_, FolderSearches>,
) -> Option<u32> {
    searches.running(window.label())
}
