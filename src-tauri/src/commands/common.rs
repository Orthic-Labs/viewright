use rightkit_document_workspace::WorkspaceError;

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
