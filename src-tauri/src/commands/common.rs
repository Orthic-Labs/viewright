use rightkit_document_workspace::WorkspaceError;

use crate::path_broker::PathBroker;

/// Run a package command body on the blocking pool: none of them belongs on the IPC thread.
pub(crate) async fn blocking<T, F>(job: F) -> Result<T, WorkspaceError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, WorkspaceError> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|e| WorkspaceError::Other(e.to_string()))?
}

pub(crate) fn authorize_existing_for_read(
    path: &str,
    broker: &PathBroker,
) -> Result<String, String> {
    rightkit_document_workspace::authorize_existing_for_read(path, broker)
}
