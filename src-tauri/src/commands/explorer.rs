//! Explorer sidebar commands: the listing, location, watch and reveal bodies are
//! `rightkit_document_workspace::explorer`; this file extracts the Tauri state.

use rightkit_document_workspace::explorer::{
    self, ExplorerListing, ExplorerLocation, HomeLocation,
};
use rightkit_document_workspace::{Db, WorkspaceError as ViewRightError};
use tauri::{AppHandle, Manager};

use super::common::blocking;
use crate::path_broker::PathBroker;
use crate::workspace_host::{AppWatcher, DocsBackend, APP_NAME};

#[tauri::command]
pub async fn explorer_locations() -> Result<Vec<ExplorerLocation>, ViewRightError> {
    // Resolved through app_paths so test and QA builds never list the real home.
    blocking(|| {
        Ok(explorer::explorer_locations(&HomeLocation {
            home: crate::app_paths::home_dir(),
            isolated: crate::app_paths::root().is_err(),
        }))
    })
    .await
}

/// `keep` is the NAME of one child to list even past the entry cap.
#[tauri::command]
pub async fn explorer_list_dir(
    dir: String,
    keep: Option<String>,
    app: AppHandle,
) -> Result<ExplorerListing, ViewRightError> {
    blocking(move || {
        explorer::explorer_list_dir(
            APP_NAME,
            app.state::<Db>().inner(),
            app.state::<PathBroker>().inner(),
            &DocsBackend,
            &dir,
            keep.as_deref(),
            &|detail| {
                crate::logs::record_detail(
                    "explorer:list-dir:timing",
                    rightkit_logs::Level::Info,
                    detail,
                )
            },
        )
    })
    .await
}

/// Listing a folder grants nothing; opening one listed file grants that file.
#[tauri::command]
pub async fn explorer_open_file(path: String, app: AppHandle) -> Result<String, ViewRightError> {
    blocking(move || {
        explorer::explorer_open_file(
            APP_NAME,
            app.state::<Db>().inner(),
            app.state::<PathBroker>().inner(),
            &DocsBackend,
            &path,
        )
    })
    .await
}

#[tauri::command]
pub async fn explorer_watch_dir(dir: String, app: AppHandle) -> Result<(), ViewRightError> {
    blocking(move || {
        explorer::explorer_watch_dir(
            APP_NAME,
            app.state::<Db>().inner(),
            app.state::<PathBroker>().inner(),
            &AppWatcher(&app),
            &dir,
        )
    })
    .await
}

#[tauri::command]
pub async fn explorer_unwatch_dir(dir: String, app: AppHandle) -> Result<(), ViewRightError> {
    blocking(move || {
        explorer::explorer_unwatch_dir(
            app.state::<Db>().inner(),
            app.state::<PathBroker>().inner(),
            &AppWatcher(&app),
            &dir,
        );
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn explorer_reveal(path: String, app: AppHandle) -> Result<(), ViewRightError> {
    blocking(move || {
        explorer::explorer_reveal(
            APP_NAME,
            app.state::<Db>().inner(),
            app.state::<PathBroker>().inner(),
            &path,
        )
    })
    .await
}
