//! Tauri adapter layer for the PDF editor.
//!
//! Everything here is app-specific wiring: `PathBroker` authorization, `tauri::State`
//! extraction, the blocking pool, the diagnostics log and the document writer. The prepare,
//! preview and commit flow lives in `rightkit_pdf::host::save_flow`.
//!
//! These five commands are the frozen IPC surface (`lib.rs`'s `generate_handler!`).

use std::path::Path;

use tauri::{AppHandle, Manager, State};

use crate::path_broker::PathBroker;

use rightkit_document_workspace::authorize_existing_for_read;

use rightkit_pdf::font::FontCatalog;
use rightkit_pdf::host::save_flow::{self, SaveHost};
use rightkit_pdf::model::PdfFontCatalogEntry;

// Re-exported so `commands::*` keeps exposing the same names it did before the extraction —
// notably `lib.rs`'s `.manage(commands::PdfSaveTokenStore::default())`.
pub use rightkit_pdf::compose::ComposePdfPreviewRequest;
pub use rightkit_pdf::model::{PdfEditError, PdfPageGraph};
pub use rightkit_pdf::save::{
    PdfCommitResult, PdfSaveTokenStore, PreparePdfSaveRequestMeta, PreparedPdfSaveMeta,
};

fn log_pdf(event: &str, detail: &str) {
    crate::logs::record_detail(event, rightkit_logs::Level::Info, detail);
}

fn readable(path: &str, broker: &PathBroker) -> Result<String, PdfEditError> {
    authorize_existing_for_read(path, broker).map_err(|_| PdfEditError::MalformedContent)
}

/// Inspects one page of the PDF at `path`, producing its authoritative source graph.
#[tauri::command]
pub async fn inspect_pdf_page(
    path: String,
    page: u32,
    broker: State<'_, PathBroker>,
) -> Result<PdfPageGraph, PdfEditError> {
    let read_path = readable(&path, broker.inner())?;
    tauri::async_runtime::spawn_blocking(move || {
        save_flow::inspect_page_file(Path::new(&read_path), page, &log_pdf)
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}

/// `docs/PDF-EDITOR-NOW.md` §7.2's `list_pdf_fonts`. Takes no Tauri state: the catalog is a
/// process-wide `OnceLock` inside `rightkit-pdf`. Its first-call font enumeration can be slow, so
/// the lookup runs off the async runtime's core workers.
#[tauri::command]
pub async fn list_pdf_fonts() -> Result<Vec<PdfFontCatalogEntry>, PdfEditError> {
    tauri::async_runtime::spawn_blocking(|| Ok(FontCatalog::shared().list_entries()))
        .await
        .map_err(|_| PdfEditError::VerificationFailed)?
}

/// Recomposes unsaved edits against fresh disk bytes for preview; writes nothing.
///
/// Deliberately `Vec<u8>` (a JSON byte array), not a raw `tauri::ipc::Response`: the raw response
/// path fails during stream decoding on WKWebView.
#[tauri::command]
pub async fn compose_pdf_preview(
    request: ComposePdfPreviewRequest,
    broker: State<'_, PathBroker>,
) -> Result<Vec<u8>, PdfEditError> {
    let read_path = readable(&request.source_path, broker.inner())?;
    tauri::async_runtime::spawn_blocking(move || {
        save_flow::compose_preview(Path::new(&read_path), &request, &log_pdf)
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}

/// Composes, verifies and stages a save under a token. Returns metadata plus candidate bytes.
#[tauri::command]
pub async fn prepare_pdf_save(
    request: PreparePdfSaveRequestMeta,
    broker: State<'_, PathBroker>,
    app: AppHandle,
) -> Result<PreparedPdfSaveMeta, PdfEditError> {
    let annotation_bytes = save_flow::decode_annotation(&request, &log_pdf)?;
    let read_path = readable(&request.source_path, broker.inner())?;
    tauri::async_runtime::spawn_blocking(move || {
        let tokens = app.state::<PdfSaveTokenStore>();
        save_flow::prepare_save(
            &tokens,
            Path::new(&read_path),
            &request,
            &annotation_bytes,
            &log_pdf,
        )
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}

/// The broker's grants and the document writer, as the commit needs them.
struct BrokerSaveHost<'a>(&'a PathBroker);

impl SaveHost for BrokerSaveHost<'_> {
    fn authorize_write(&self, target: &str) -> Option<String> {
        self.0.require_write_target(target).ok()
    }

    fn read_source(&self, source_path: &str) -> Result<Vec<u8>, PdfEditError> {
        let read_path = readable(source_path, self.0)?;
        std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)
    }

    fn write(&self, path: &str, bytes: &[u8]) -> bool {
        rightkit_docs::files::write_raw_bytes(path, bytes).is_ok()
    }

    fn written(&self, path: &Path) {
        crate::logs::note_failure(
            "pdf_write_target_not_recorded",
            self.0.record_write_target(path),
        );
    }
}

/// Consumes `token` and writes its candidate to `target_path`, or back over the source.
#[tauri::command]
pub async fn commit_pdf_save(
    token: String,
    target_path: Option<String>,
    app: AppHandle,
) -> Result<PdfCommitResult, PdfEditError> {
    tauri::async_runtime::spawn_blocking(move || {
        let broker = app.state::<PathBroker>();
        let tokens = app.state::<PdfSaveTokenStore>();
        let host = BrokerSaveHost(broker.inner());
        save_flow::commit_save(&tokens, &token, target_path, &host, &log_pdf)
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}
