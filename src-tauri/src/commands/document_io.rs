use rightkit_document_workspace::document_io::{self, WritePayload};
use rightkit_document_workspace::{
    Db, FileFingerprint, RawDocument, WorkspaceError as ViewRightError, WriteDocumentResult,
};
use tauri::{AppHandle, Manager};

use super::common::blocking;
use crate::markdown_remote_images::MarkdownRemoteImages;
use crate::path_broker::PathBroker;
use crate::workspace_host::{AppWatcher, DocsBackend};

#[tauri::command]
pub async fn read_document(path: String, app: AppHandle) -> Result<RawDocument, ViewRightError> {
    blocking(move || {
        document_io::read_document(
            app.state::<Db>().inner(),
            app.state::<PathBroker>().inner(),
            &DocsBackend,
            &path,
        )
    })
    .await
}

#[tauri::command]
pub async fn write_document(
    path: String,
    content: String,
    encoding: Option<String>,
    expected_source_sha256: Option<String>,
    app: AppHandle,
) -> Result<WriteDocumentResult, ViewRightError> {
    blocking(move || {
        document_io::write_document(
            app.state::<PathBroker>().inner(),
            &DocsBackend,
            &path,
            &content,
            encoding,
            expected_source_sha256.as_deref(),
        )
    })
    .await
}

/// Header carrying the hex-encoded UTF-8 target path for a raw-body DOCX save.
const WRITE_PATH_HEADER: &str = "x-viewright-path-hex";

/// Raw bodies carry the bytes in the IPC body and the path in a header, so the DOCX never passes
/// through a JS base64 encode. A JSON `{path, contentBase64}` body is still accepted.
fn parse_write_request(
    body: &tauri::ipc::InvokeBody,
    headers: &tauri::http::HeaderMap,
) -> Result<(String, WritePayload), String> {
    match body {
        tauri::ipc::InvokeBody::Raw(bytes) => {
            let hex = headers
                .get(WRITE_PATH_HEADER)
                .and_then(|v| v.to_str().ok())
                .ok_or("missing write path header")?;
            Ok((
                document_io::decode_hex_path(hex)?,
                WritePayload::Raw(bytes.clone()),
            ))
        }
        tauri::ipc::InvokeBody::Json(value) => {
            let path = value
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or("missing path")?;
            let b64 = value
                .get("contentBase64")
                .and_then(|v| v.as_str())
                .ok_or("missing contentBase64")?;
            Ok((path.to_string(), WritePayload::Base64(b64.to_string())))
        }
    }
}

#[tauri::command]
pub async fn write_document_base64(
    request: tauri::ipc::Request<'_>,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    let (path, payload) =
        parse_write_request(request.body(), request.headers()).map_err(ViewRightError::Io)?;
    blocking(move || {
        document_io::write_document_payload(
            app.state::<PathBroker>().inner(),
            &DocsBackend,
            &path,
            payload,
        )
    })
    .await
}

#[tauri::command]
pub async fn copy_document(
    source_path: String,
    target_path: String,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    blocking(move || {
        document_io::copy_document(
            app.state::<PathBroker>().inner(),
            &DocsBackend,
            &source_path,
            &target_path,
        )
    })
    .await
}

#[tauri::command]
pub fn revoke_path(path: String, app: AppHandle) -> Result<(), ViewRightError> {
    let broker = app.state::<PathBroker>();
    document_io::revoke_path(broker.inner(), &path)?;
    app.state::<MarkdownRemoteImages>()
        .revoke_closed_document(broker.inner());
    Ok(())
}

#[tauri::command]
pub async fn list_sibling_images(
    path: String,
    app: AppHandle,
) -> Result<Vec<String>, ViewRightError> {
    blocking(move || {
        document_io::list_sibling_images(app.state::<PathBroker>().inner(), &DocsBackend, &path)
    })
    .await
}

#[tauri::command]
pub fn file_fingerprint(path: String, app: AppHandle) -> Result<FileFingerprint, ViewRightError> {
    document_io::file_fingerprint(app.state::<PathBroker>().inner(), &DocsBackend, &path)
}

#[tauri::command]
pub fn watch_file(app: AppHandle, path: String) -> Result<(), ViewRightError> {
    document_io::watch_file(app.state::<PathBroker>().inner(), &AppWatcher(&app), &path)
}

#[tauri::command]
pub fn watch_files(app: AppHandle, paths: Vec<String>) -> Result<(), ViewRightError> {
    document_io::watch_files(app.state::<PathBroker>().inner(), &AppWatcher(&app), &paths)
}
