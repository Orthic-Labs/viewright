//! Tauri adapter layer for the PDF editor.
//!
//! Everything here is app-specific wiring: `PathBroker` authorization, `tauri::State`
//! extraction, and the atomic disk write. All PDF logic lives in the `viewright-pdf` crate
//! (`src-tauri/crates/pdf`), which has no `tauri` dependency.
//!
//! These five commands are the frozen IPC surface (`lib.rs`'s `generate_handler!`). The
//! caller-less `fetch_prepared_pdf_save_candidate` was removed (`prepare_pdf_save` already returns
//! the candidate bytes), and `compose_pdf_preview` returns its candidate as a raw
//! `tauri::ipc::Response` body instead of a JSON number array.

use base64::Engine;
use tauri::ipc::Response;
use tauri::{AppHandle, Manager, State};

use crate::path_broker::PathBroker;

use super::common::authorize_existing_for_read;

use viewright_pdf::compose::{compose_candidate, compose_candidate_on_base};
use viewright_pdf::font::FontCatalog;
use viewright_pdf::inspect::page_graph_from_bytes;
use viewright_pdf::model::{document_sha256, PdfFontCatalogEntry};
use viewright_pdf::save::{
    expected_text_checks, resolve_commit, select_compose_base, stage_prepared_save,
};

// Re-exported so `commands::*` keeps exposing the same names it did before the extraction —
// notably `lib.rs`'s `.manage(commands::PdfSaveTokenStore::default())`.
pub use viewright_pdf::compose::ComposePdfPreviewRequest;
pub use viewright_pdf::model::{PdfEditError, PdfPageGraph};
pub use viewright_pdf::save::{
    PdfCommitResult, PdfSaveTokenStore, PreparePdfSaveRequestMeta, PreparedPdfSaveMeta,
};

/// `authorize_existing_for_read` + `fs::read` as one unit for the commit path, where the
/// broker is re-resolved inside the blocking closure and auth+read already sit together.
/// Commands that must keep the disk read on the blocking pool split these two calls instead:
/// authorize before `spawn_blocking`, `fs::read` inside it.
fn read_authorized_pdf_bytes(broker: &PathBroker, path: &str) -> Result<Vec<u8>, PdfEditError> {
    let read_path =
        authorize_existing_for_read(path, broker).map_err(|_| PdfEditError::MalformedContent)?;
    std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)
}

/// Inspects one page of the PDF at `path`, producing its authoritative source graph (§5).
///
/// Authorization mirrors every other read-oriented PDF command in this codebase: `path` must
/// already be a broker-granted read target, checked in-body via [`authorize_existing_for_read`]
/// rather than through a custom Tauri extractor. The `fs::read` + content-stream walk run on a
/// blocking-pool thread so a large document can't starve the async runtime's core workers.
#[tauri::command]
pub async fn inspect_pdf_page(
    path: String,
    page: u32,
    broker: State<'_, PathBroker>,
) -> Result<PdfPageGraph, PdfEditError> {
    let read_path =
        authorize_existing_for_read(&path, &broker).map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;
        page_graph_from_bytes(&bytes, page)
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}

/// `docs/PDF-EDITOR-NOW.md` §7.2's `list_pdf_fonts`. Takes no Tauri state: the catalog is a
/// process-wide `OnceLock` inside `viewright-pdf`, not per-app state. Its first-call font
/// enumeration can be slow, so the lookup runs off the async runtime's core workers.
#[tauri::command]
pub async fn list_pdf_fonts() -> Result<Vec<PdfFontCatalogEntry>, PdfEditError> {
    tauri::async_runtime::spawn_blocking(|| Ok(FontCatalog::shared().list_entries()))
        .await
        .map_err(|_| PdfEditError::VerificationFailed)?
}

/// §9.4's `compose_pdf_preview`: recomposes `request.source_commands` against fresh disk bytes for
/// in-memory, unsaved-edit preview re-render. Memory only — no token, no retained candidate, no
/// writes (this command never touches `request.source_path` except to read it).
///
/// The candidate goes back as a raw [`Response`] body (an `ArrayBuffer` on the JS side), not a
/// serde `Vec<u8>` — that would serialize as a JSON number array (~3.6 bytes per PDF byte) and
/// materialize a same-length JS number array on every edit/undo/redo. Errors still serialize as
/// the usual JSON `PdfEditError`.
#[tauri::command]
pub async fn compose_pdf_preview(
    request: ComposePdfPreviewRequest,
    broker: State<'_, PathBroker>,
) -> Result<Response, PdfEditError> {
    // Authorization stays ahead of the heavy work; the disk read + SHA-256 + full recompose run on
    // a blocking-pool thread so a large document can't starve the async runtime's core workers.
    let read_path = authorize_existing_for_read(&request.source_path, &broker)
        .map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;
        if document_sha256(&bytes) != request.expected_source_sha256 {
            return Err(PdfEditError::StaleSource);
        }

        let candidate = compose_candidate(&bytes, &request.source_commands, FontCatalog::shared())?;
        Ok(Response::new(candidate.bytes))
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}

/// §10.1: composes `source_commands` against fresh source bytes, structurally rechecks the
/// candidate, and stages it under a token. Returns metadata plus candidate bytes as one JSON value.
///
/// `request.annotation_pdf_base64` carries pdf.js's `saveDocument()` output: a one-byte sentinel
/// `[0]` when there are no annotation edits, or the original file bytes verbatim followed by
/// appended annotation objects/xref when there are (pdf.js's own incremental-save format).
/// `source_commands` compose on top of whichever of those `select_compose_base` picks, so
/// annotation edits and text edits both land in the saved candidate.
#[tauri::command]
pub async fn prepare_pdf_save(
    request: PreparePdfSaveRequestMeta,
    broker: State<'_, PathBroker>,
    app: AppHandle,
) -> Result<PreparedPdfSaveMeta, PdfEditError> {
    let annotation_bytes = base64::engine::general_purpose::STANDARD
        .decode(&request.annotation_pdf_base64)
        .map_err(|_| PdfEditError::AnnotationSerializationFailed)?;
    if annotation_bytes.is_empty() {
        return Err(PdfEditError::AnnotationSerializationFailed);
    }

    // Authorization stays ahead of the heavy work; the disk read + SHA-256 + compose + structural
    // recheck + token staging run on a blocking-pool thread so a large document can't
    // starve the async runtime's core workers. `State<'_, T>` is a non-'static borrow, so the
    // token store is re-resolved from the `AppHandle` inside the closure (same pattern as
    // `read_clipboard_content`).
    let read_path = authorize_existing_for_read(&request.source_path, &broker)
        .map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || {
        let tokens = app.state::<PdfSaveTokenStore>();
        let source_bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;
        let actual_source_sha256 = document_sha256(&source_bytes);

        if request.expected_source_sha256 != actual_source_sha256 {
            return Err(PdfEditError::StaleSource);
        }

        let base = select_compose_base(&source_bytes, &annotation_bytes)?;
        let composed = compose_candidate_on_base(
            &actual_source_sha256,
            base,
            &request.source_commands,
            FontCatalog::shared(),
        )?;
        let expected_text = expected_text_checks(&request.source_commands);

        stage_prepared_save(
            &tokens,
            &request.source_path,
            &request.expected_source_sha256,
            &actual_source_sha256,
            composed.bytes,
            composed.affected_pages,
            expected_text,
        )
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}

/// §10.3: consumes `token` and atomically writes its staged candidate to `target_path` (or back to
/// the original source path for a same-path Save), reusing this codebase's existing atomic
/// temp-file/backup/rename writer (`documents::write_raw_bytes`, which takes the candidate bytes
/// directly rather than paying a base64 encode/decode round-trip).
///
/// The whole body — token consume, same-path source recheck (broker auth + `fs::read`), write-target
/// authorization, and the atomic write — runs inside one `spawn_blocking` closure so none of it can
/// stall the IPC thread or a core runtime worker. `State<'_, T>` is a non-'static borrow, so the
/// broker and token store are re-resolved from the `AppHandle` inside the closure (same pattern as
/// `read_clipboard_content`).
#[tauri::command]
pub async fn commit_pdf_save(
    token: String,
    target_path: Option<String>,
    app: AppHandle,
) -> Result<PdfCommitResult, PdfEditError> {
    tauri::async_runtime::spawn_blocking(move || {
        let tokens = app.state::<PdfSaveTokenStore>();
        let broker = app.state::<PathBroker>();
        let (source_path, candidate_bytes, result) =
            resolve_commit(&tokens, &token, target_path, |source_path| {
                read_authorized_pdf_bytes(&broker, source_path)
            })?;

        let write_path = broker
            .require_write_target(&result.target_path)
            .map_err(|_| PdfEditError::WriteConflict)?;
        crate::documents::write_raw_bytes(&write_path, &candidate_bytes)
            .map_err(|_| PdfEditError::VerificationFailed)?;
        let _ = broker.record_write_target(std::path::Path::new(&write_path));

        tokens.invalidate_source(&source_path);

        Ok(result)
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}
