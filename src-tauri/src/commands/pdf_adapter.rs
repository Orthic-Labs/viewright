//! Tauri adapter layer for the PDF editor.
//!
//! Everything here is app-specific wiring: `PathBroker` authorization, `tauri::State`
//! extraction, and the atomic disk write. All PDF logic lives in the `viewright-pdf` crate
//! (`src-tauri/crates/pdf`), which has no `tauri` dependency.
//!
//! These six commands are the frozen IPC surface (`lib.rs`'s `generate_handler!`); their bodies
//! are unchanged from when they lived in `commands/pdf_{inspect,font,compose,save}.rs`.

use base64::Engine;
use tauri::ipc::Response;
use tauri::State;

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

/// Inspects one page of the PDF at `path`, producing its authoritative source graph (§5).
///
/// Authorization mirrors every other read-oriented PDF command in this codebase: `path` must
/// already be a broker-granted read target, checked in-body via [`authorize_existing_for_read`]
/// rather than through a custom Tauri extractor.
#[tauri::command]
pub async fn inspect_pdf_page(
    path: String,
    page: u32,
    broker: State<'_, PathBroker>,
) -> Result<PdfPageGraph, PdfEditError> {
    let read_path =
        authorize_existing_for_read(&path, &broker).map_err(|_| PdfEditError::MalformedContent)?;
    let bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;

    page_graph_from_bytes(&bytes, page)
}

/// `docs/PDF-EDITOR-NOW.md` §7.2's `list_pdf_fonts`. Takes no Tauri state: the catalog is a
/// process-wide `OnceLock` inside `viewright-pdf`, not per-app state.
#[tauri::command]
pub fn list_pdf_fonts() -> Result<Vec<PdfFontCatalogEntry>, PdfEditError> {
    Ok(FontCatalog::shared().list_entries())
}

/// §9.4's `compose_pdf_preview`: recomposes `request.source_commands` against fresh disk bytes for
/// in-memory, unsaved-edit preview re-render. Memory only — no token, no retained candidate, no
/// writes (this command never touches `request.source_path` except to read it).
#[tauri::command]
pub async fn compose_pdf_preview(
    request: ComposePdfPreviewRequest,
    broker: State<'_, PathBroker>,
) -> Result<Vec<u8>, PdfEditError> {
    let read_path = authorize_existing_for_read(&request.source_path, &broker)
        .map_err(|_| PdfEditError::MalformedContent)?;
    let bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;
    if document_sha256(&bytes) != request.expected_source_sha256 {
        return Err(PdfEditError::StaleSource);
    }

    let candidate = compose_candidate(&bytes, &request.source_commands, FontCatalog::shared())?;
    Ok(candidate.bytes)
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
    tokens: State<'_, PdfSaveTokenStore>,
) -> Result<PreparedPdfSaveMeta, PdfEditError> {
    let annotation_bytes = base64::engine::general_purpose::STANDARD
        .decode(&request.annotation_pdf_base64)
        .map_err(|_| PdfEditError::AnnotationSerializationFailed)?;
    if annotation_bytes.is_empty() {
        return Err(PdfEditError::AnnotationSerializationFailed);
    }

    let read_path = authorize_existing_for_read(&request.source_path, &broker)
        .map_err(|_| PdfEditError::MalformedContent)?;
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
}

/// Second half of the prepare split: hands back the raw candidate bytes for an outstanding,
/// unexpired `token` without consuming it — `commit_pdf_save` is what actually consumes it.
#[tauri::command]
pub fn fetch_prepared_pdf_save_candidate(
    token: String,
    tokens: State<'_, PdfSaveTokenStore>,
) -> Result<Response, PdfEditError> {
    let bytes = tokens.peek(&token)?;
    Ok(Response::new(bytes))
}

/// §10.3: consumes `token` and atomically writes its staged candidate to `target_path` (or back to
/// the original source path for a same-path Save), reusing this codebase's existing atomic
/// temp-file/backup/rename writer (`documents::write_bytes`) rather than a bespoke writer.
#[tauri::command]
pub fn commit_pdf_save(
    token: String,
    target_path: Option<String>,
    broker: State<'_, PathBroker>,
    tokens: State<'_, PdfSaveTokenStore>,
) -> Result<PdfCommitResult, PdfEditError> {
    let (source_path, candidate_bytes, result) =
        resolve_commit(&tokens, &token, target_path, |source_path| {
            let read_path = authorize_existing_for_read(source_path, &broker)
                .map_err(|_| PdfEditError::MalformedContent)?;
            std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)
        })?;

    let write_path = broker
        .require_write_target(&result.target_path)
        .map_err(|_| PdfEditError::WriteConflict)?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(&candidate_bytes);
    crate::documents::write_bytes(&write_path, &encoded)
        .map_err(|_| PdfEditError::VerificationFailed)?;
    let _ = broker.record_write_target(std::path::Path::new(&write_path));

    tokens.invalidate_source(&source_path);

    Ok(result)
}
