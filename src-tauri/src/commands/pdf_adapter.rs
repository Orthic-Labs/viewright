//! Tauri adapter layer for the PDF editor.
//!
//! Everything here is app-specific wiring: `PathBroker` authorization, `tauri::State`
//! extraction, and the atomic disk write. All PDF logic lives in the published `rightkit-pdf`
//! crate, which has no `tauri` dependency.
//!
//! These five commands are the frozen IPC surface (`lib.rs`'s `generate_handler!`). The
//! caller-less `fetch_prepared_pdf_save_candidate` was removed (`prepare_pdf_save` already returns
//! the candidate bytes).

use base64::Engine;
use serde_json::json;
use tauri::{AppHandle, Manager, State};

use crate::path_broker::PathBroker;

use rightkit_document_workspace::authorize_existing_for_read;

use rightkit_pdf::compose::{compose_candidate, compose_candidate_on_base};
use rightkit_pdf::font::FontCatalog;
use rightkit_pdf::inspect::page_graph_from_bytes;
use rightkit_pdf::model::{document_sha256, PdfFontCatalogEntry};
use rightkit_pdf::save::{
    expected_text_checks, resolve_commit, select_compose_base, stage_prepared_save_against_base,
};

// Re-exported so `commands::*` keeps exposing the same names it did before the extraction —
// notably `lib.rs`'s `.manage(commands::PdfSaveTokenStore::default())`.
pub use rightkit_pdf::compose::ComposePdfPreviewRequest;
pub use rightkit_pdf::model::{PdfEditError, PdfPageGraph};
pub use rightkit_pdf::save::{
    PdfCommitResult, PdfSaveTokenStore, PreparePdfSaveRequestMeta, PreparedPdfSaveMeta,
};

/// Save diagnostics intentionally carry only command shape, byte counts, geometry, and digest
/// comparisons. They never record source/after text or document paths, so a native repro can
/// distinguish stale IPC payloads, annotation-base selection, composition, and structural verify
/// failures without leaking document content.
fn edit_command_diagnostics(
    commands: &[rightkit_pdf::model::PdfEditCommand],
    actual_source_sha256: Option<&str>,
) -> Vec<serde_json::Value> {
    commands
        .iter()
        .map(|command| match command {
            rightkit_pdf::model::PdfEditCommand::ReplaceSourceText {
                locator,
                before,
                after,
                available_bounds,
                ..
            } => json!({
                "kind": "replaceSourceText",
                "page": locator.page,
                "spanCount": locator.spans.len(),
                "locatorShaMatches": actual_source_sha256
                    .map(|sha| locator.document_sha256 == sha)
                    .unwrap_or(false),
                "beforeBytes": before.text.len(),
                "afterBytes": after.text.len(),
                "appearanceUnchanged": before.appearance == after.appearance,
                "availableBounds": [
                    available_bounds.x,
                    available_bounds.y,
                    available_bounds.width,
                    available_bounds.height
                ]
            }),
            rightkit_pdf::model::PdfEditCommand::AddText {
                page, text, anchor, ..
            } => json!({
                "kind": "addText",
                "page": page,
                "textBytes": text.len(),
                "anchor": [anchor.x, anchor.y]
            }),
            rightkit_pdf::model::PdfEditCommand::CorrectOcrLine {
                page, text, rect, ..
            } => json!({
                "kind": "correctOcrText",
                "page": page,
                "textBytes": text.len(),
                "rect": [rect.x, rect.y, rect.width, rect.height]
            }),
            rightkit_pdf::model::PdfEditCommand::AddMarkup { page, quads, .. } => json!({
                "kind": "addMarkup",
                "page": page,
                "quadValues": quads.len()
            }),
        })
        .collect()
}

fn record_pdf_save_detail(event: &str, detail: serde_json::Value) {
    crate::logs::record_detail(event, rightkit_logs::Level::Info, detail.to_string());
}

/// Duration log for the offloaded PDF operations (the "timed check" for issue #63). Carries
/// byte count and elapsed milliseconds only; never a path or document content.
fn record_pdf_timing(event: &str, bytes: usize, started: std::time::Instant, ok: bool) {
    record_pdf_save_detail(
        event,
        json!({"bytes": bytes, "ok": ok, "durationMs": started.elapsed().as_millis() as u64}),
    );
}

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
    let read_path = authorize_existing_for_read(&path, broker.inner())
        .map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || {
        let started = std::time::Instant::now();
        let bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;
        let result = page_graph_from_bytes(&bytes, page);
        record_pdf_timing("pdf:inspect:timing", bytes.len(), started, result.is_ok());
        result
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
/// Deliberately `Vec<u8>` (a JSON byte array), NOT a raw `tauri::ipc::Response`: the raw response
/// path fails during stream decoding on WKWebView (see `viewright-pdf`'s `save.rs` module doc,
/// lines 12-16). To cut the JSON cost, serve the candidate through the existing ranged
/// `viewright-stream` protocol, which already works on WKWebView — don't switch to `Response`.
#[tauri::command]
pub async fn compose_pdf_preview(
    request: ComposePdfPreviewRequest,
    broker: State<'_, PathBroker>,
) -> Result<Vec<u8>, PdfEditError> {
    // Authorization stays ahead of the heavy work; the disk read + SHA-256 + full recompose run on
    // a blocking-pool thread so a large document can't starve the async runtime's core workers.
    let read_path = authorize_existing_for_read(&request.source_path, broker.inner())
        .map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;
        let actual_sha256 = document_sha256(&bytes);
        record_pdf_save_detail(
            "pdf:save:preview-input",
            json!({
                "sourceBytes": bytes.len(),
                "expectedShaMatches": actual_sha256 == request.expected_source_sha256,
                "commands": edit_command_diagnostics(&request.source_commands, Some(&actual_sha256))
            }),
        );
        if actual_sha256 != request.expected_source_sha256 {
            record_pdf_save_detail(
                "pdf:save:preview-stale",
                json!({"sourceBytes": bytes.len()}),
            );
            return Err(PdfEditError::StaleSource);
        }

        let candidate =
            match compose_candidate(&bytes, &request.source_commands, FontCatalog::shared()) {
                Ok(candidate) => candidate,
                Err(error) => {
                    record_pdf_save_detail(
                        "pdf:save:preview-compose-error",
                        json!({"errorCode": error.code(), "error": format!("{error:?}")}),
                    );
                    return Err(error);
                }
            };
        record_pdf_save_detail(
            "pdf:save:preview-composed",
            json!({
                "candidateBytes": candidate.bytes.len(),
                "affectedPages": candidate.affected_pages
            }),
        );
        Ok(candidate.bytes)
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

    record_pdf_save_detail(
        "pdf:save:prepare-wire-input",
        json!({
            "annotationBytes": annotation_bytes.len(),
            "commands": edit_command_diagnostics(&request.source_commands, None)
        }),
    );

    // Authorization stays ahead of the heavy work; the disk read + SHA-256 + compose + structural
    // recheck + token staging run on a blocking-pool thread so a large document can't
    // starve the async runtime's core workers. `State<'_, T>` is a non-'static borrow, so the
    // token store is re-resolved from the `AppHandle` inside the closure (same pattern as
    // the shell clipboard command).
    let read_path = authorize_existing_for_read(&request.source_path, broker.inner())
        .map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || {
        let started = std::time::Instant::now();
        let tokens = app.state::<PdfSaveTokenStore>();
        let source_bytes = std::fs::read(&read_path).map_err(|_| PdfEditError::MalformedContent)?;
        let actual_source_sha256 = document_sha256(&source_bytes);

        record_pdf_save_detail(
            "pdf:save:prepare-input",
            json!({
                "sourceBytes": source_bytes.len(),
                "annotationBytes": annotation_bytes.len(),
                "expectedShaMatches": request.expected_source_sha256 == actual_source_sha256,
                "commands": edit_command_diagnostics(&request.source_commands, Some(&actual_source_sha256))
            }),
        );

        if request.expected_source_sha256 != actual_source_sha256 {
            return Err(PdfEditError::StaleSource);
        }

        let base_kind = if annotation_bytes.len() <= 1 {
            "source"
        } else if annotation_bytes.len() > source_bytes.len()
            && annotation_bytes.starts_with(&source_bytes)
        {
            "incremental-annotation"
        } else {
            "invalid-annotation"
        };
        let base = match select_compose_base(&source_bytes, &annotation_bytes) {
            Ok(base) => base,
            Err(error) => {
                record_pdf_save_detail(
                    "pdf:save:prepare-base-error",
                    json!({"baseKind": base_kind, "errorCode": error.code()}),
                );
                return Err(error);
            }
        };
        record_pdf_save_detail(
            "pdf:save:prepare-base",
            json!({"baseKind": base_kind, "baseBytes": base.len()}),
        );
        let composed = match compose_candidate_on_base(
            &actual_source_sha256,
            base,
            &request.source_commands,
            FontCatalog::shared(),
        ) {
            Ok(composed) => composed,
            Err(error) => {
                record_pdf_save_detail(
                    "pdf:save:prepare-compose-error",
                    json!({"errorCode": error.code(), "error": format!("{error:?}")}),
                );
                return Err(error);
            }
        };
        let expected_text = expected_text_checks(&request.source_commands);

        record_pdf_save_detail(
            "pdf:save:prepare-composed",
            json!({
                "candidateBytes": composed.bytes.len(),
                "candidateSha256": document_sha256(&composed.bytes),
                "affectedPages": composed.affected_pages,
                "expectedChecks": expected_text
                    .iter()
                    .map(|check| json!({"page": check.page, "textBytes": check.text.len()}))
                    .collect::<Vec<_>>()
            }),
        );

        let staged = stage_prepared_save_against_base(
            &tokens,
            &request.source_path,
            &request.expected_source_sha256,
            &actual_source_sha256,
            base,
            composed.bytes,
            composed.affected_pages,
            expected_text,
        );
        if let Err(error) = &staged {
            record_pdf_save_detail(
                "pdf:save:prepare-stage-error",
                json!({"errorCode": error.code(), "error": format!("{error:?}")}),
            );
        } else {
            record_pdf_save_detail("pdf:save:prepare-staged", json!({"ok": true}));
        }
        record_pdf_timing(
            "pdf:save:prepare-timing",
            source_bytes.len(),
            started,
            staged.is_ok(),
        );
        staged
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
/// the shell clipboard command).
#[tauri::command]
pub async fn commit_pdf_save(
    token: String,
    target_path: Option<String>,
    app: AppHandle,
) -> Result<PdfCommitResult, PdfEditError> {
    tauri::async_runtime::spawn_blocking(move || {
        let started = std::time::Instant::now();
        let tokens = app.state::<PdfSaveTokenStore>();
        let broker = app.state::<PathBroker>();
        // Check an explicit target before resolve_commit consumes the staged token, so a denied
        // target leaves the candidate available for a retry.
        if let Some(target) = target_path.as_deref() {
            broker
                .require_write_target(target)
                .map_err(|_| PdfEditError::WriteConflict)?;
        }
        let (source_path, candidate_bytes, result) =
            resolve_commit(&tokens, &token, target_path, |source_path| {
                read_authorized_pdf_bytes(&broker, source_path)
            })?;

        let write_path = broker
            .require_write_target(&result.target_path)
            .map_err(|_| PdfEditError::WriteConflict)?;
        rightkit_docs::files::write_raw_bytes(&write_path, &candidate_bytes)
            .map_err(|_| PdfEditError::VerificationFailed)?;
        crate::logs::note_failure(
            "pdf_write_target_not_recorded",
            broker.record_write_target(std::path::Path::new(&write_path)),
        );

        tokens.invalidate_source(&source_path);

        record_pdf_timing(
            "pdf:save:commit-timing",
            candidate_bytes.len(),
            started,
            true,
        );
        Ok(result)
    })
    .await
    .map_err(|_| PdfEditError::VerificationFailed)?
}
