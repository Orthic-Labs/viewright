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

use super::common::authorize_existing_for_read;

use rightkit_pdf::compose::{compose_candidate, compose_candidate_on_base};
use rightkit_pdf::font::FontCatalog;
use rightkit_pdf::inspect::page_graph_from_bytes;
use rightkit_pdf::model::{document_sha256, PdfEditCommand, PdfFontCatalogEntry, PdfTextIsland};
use rightkit_pdf::save::{
    expected_text_checks, resolve_commit, select_compose_base, stage_prepared_save,
};

// Re-exported so `commands::*` keeps exposing the same names it did before the extraction —
// notably `lib.rs`'s `.manage(commands::PdfSaveTokenStore::default())`.
pub use rightkit_pdf::compose::ComposePdfPreviewRequest;
pub use rightkit_pdf::model::{PdfEditError, PdfPageGraph};
pub use rightkit_pdf::save::{
    PdfCommitResult, PdfSaveTokenStore, PreparePdfSaveRequestMeta, PreparedPdfSaveMeta,
};

// RIGHTKIT GAP (ledger 199, 2026-10-12): everything from here to `check_changed_font_placement`'s
// call sites in `compose_pdf_preview` and `prepare_pdf_save` (plus the `changed_font_unverified` code in `pdfEditModel.ts` and
// the two tests at the bottom of this file) is a ViewRight-side guard for a rightkit-pdf defect.
// Remove it all when rightkit-pdf carries the placement fix.
//
// The defect: a replacement whose `after.appearance` differs from `before.appearance` is written
// into a NEW content stream, outside the page's original `q ... Q`, as `1 0 0 1 x y Tm` in the
// default graphics state (rk-snapshot/crates/rightkit-pdf/src/compose.rs `build_text_object_operations`,
// ~1736; strategy choice at compose.rs:127). Pages whose producer positions text with `cm` outside
// the text object lose that matrix, so the new text is drawn at the wrong scale (and the old spot
// is left blank) while the engine's own read-back still passes.
//
// Rule implemented: GEOMETRY COMPARISON, not the conservative CTM rule. The engine's inspect reports
// device-space geometry after every matrix: `TextState::origin` is `ctm.transform(text_matrix.origin())`
// (model.rs:674) and each glyph quad goes through `text_matrix` then `ctm` (model.rs:683), and
// `build_island` takes `baseline` from those origins (inspect.rs:3181). `walk_page_graph` walks every
// `/Contents` stream with `q`/`Q` and `cm` honoured (inspect.rs:2302-2320, 348-400), so the appended
// stream is read with the identity matrix it really gets. Inspecting the composed candidate therefore
// reports the misplaced text honestly. NOTE: `PdfTextAppearance::size_pt` is the raw `Tf` operand
// (inspect.rs:3191), not a device size, so it cannot reveal the defect; glyph quad height is used.

/// Candidate glyph height may differ from the expected height by at most this factor either way.
/// The defect on the evidence page is about 10x. The slack covers legitimate differences: the
/// original and the catalog font have different glyph bounding boxes (quads use per-glyph bboxes),
/// and the replacement text can have a different mix of ascenders and descenders ("mmm" against
/// "Hgd" is about 0.55).
const CHANGED_FONT_HEIGHT_RATIO_MAX: f64 = 3.0;
/// Origin tolerance as a fraction of the original glyph height, with an absolute floor in points.
/// The composer anchors the new run at the island's quad-box lower-left corner
/// (`available_bounds.x/.y`, `PdfViewer.tsx` islandPdfBounds; compose.rs:1022-1025), which sits up to
/// a descender below the baseline the original reports and a bearing left of it. Half the glyph
/// height (about 0.45 em) covers that; a misplaced run is off by tens to hundreds of points.
const CHANGED_FONT_ORIGIN_TOLERANCE_HEIGHTS: f64 = 0.5;
const CHANGED_FONT_ORIGIN_TOLERANCE_MIN_PT: f64 = 2.0;
/// Minimum cosine between the original and new baseline directions (about 25 degrees). The composer
/// always writes unrotated text, so rotated or mirrored source text is refused too.
const CHANGED_FONT_HEADING_COS_MIN: f64 = 0.9;

/// Wire error for the PDF commands that can raise either an engine error or a ViewRight-side
/// refusal. Serializes as the same `{ code, message }` envelope as `PdfEditError`, so the front end
/// (`parseViewRightError` / `errorMessage`) needs no new path: the message is shown as is.
#[derive(Debug)]
pub enum PdfAdapterError {
    Engine(PdfEditError),
    /// RIGHTKIT GAP (ledger 199, 2026-10-12): see above. Remove with the placement check.
    ChangedFontUnverified,
}

impl From<PdfEditError> for PdfAdapterError {
    fn from(error: PdfEditError) -> Self {
        PdfAdapterError::Engine(error)
    }
}

impl PdfAdapterError {
    pub fn code(&self) -> &'static str {
        match self {
            PdfAdapterError::Engine(error) => error.code(),
            PdfAdapterError::ChangedFontUnverified => "changed_font_unverified",
        }
    }

    pub fn message(&self) -> String {
        match self {
            PdfAdapterError::Engine(error) => error.to_string(),
            PdfAdapterError::ChangedFontUnverified => CHANGED_FONT_UNVERIFIED_MESSAGE.to_string(),
        }
    }
}

pub const CHANGED_FONT_UNVERIFIED_MESSAGE: &str = "This text can't be changed to a different font in this PDF yet. Keep the original font, or edit the file in its source app.";

impl serde::Serialize for PdfAdapterError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("PdfAdapterError", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.message())?;
        state.end()
    }
}

#[derive(Clone, Copy)]
struct IslandPlacement {
    /// Device-space start of the first glyph's baseline.
    origin: (f64, f64),
    /// Largest glyph quad height (length of the quad's left edge), device space.
    height: f64,
    /// Unit vector along the first measurable glyph's baseline edge.
    heading: (f64, f64),
}

fn island_placement(island: &PdfTextIsland) -> Option<IslandPlacement> {
    let origin = (island.baseline[0], island.baseline[1]);
    // Quad corner order is (x_min,y_min), (x_max,y_min), (x_max,y_max), (x_min,y_max) (model.rs:683).
    let height = island
        .quads
        .iter()
        .map(|q| ((q[6] - q[0]).powi(2) + (q[7] - q[1]).powi(2)).sqrt())
        .fold(0.0_f64, f64::max);
    let heading = island.quads.iter().find_map(|q| {
        let (dx, dy) = (q[2] - q[0], q[3] - q[1]);
        let length = (dx * dx + dy * dy).sqrt();
        (length > 1e-6).then(|| (dx / length, dy / length))
    })?;
    let finite = origin.0.is_finite() && origin.1.is_finite() && height.is_finite();
    (finite && height > 1e-6).then_some(IslandPlacement {
        origin,
        height,
        heading,
    })
}

fn placement_matches(
    original: IslandPlacement,
    expected_height: f64,
    found: IslandPlacement,
) -> bool {
    let ratio = found.height / expected_height;
    if !(1.0 / CHANGED_FONT_HEIGHT_RATIO_MAX..=CHANGED_FONT_HEIGHT_RATIO_MAX).contains(&ratio) {
        return false;
    }
    let tolerance = (CHANGED_FONT_ORIGIN_TOLERANCE_HEIGHTS * original.height)
        .max(CHANGED_FONT_ORIGIN_TOLERANCE_MIN_PT);
    if (found.origin.0 - original.origin.0).abs() > tolerance
        || (found.origin.1 - original.origin.1).abs() > tolerance
    {
        return false;
    }
    found.heading.0 * original.heading.0 + found.heading.1 * original.heading.1
        >= CHANGED_FONT_HEADING_COS_MIN
}

/// Refuses a changed-appearance `replaceSourceText` whose composed text is not where, and as large
/// as, the original run was. Runs after compose and before anything is staged. Any command it
/// cannot verify (page not inspectable, original island missing, replacement island not found)
/// is refused too: the contract is "never report success for a changed-font replacement we
/// cannot verify".
///
/// Gate: `before.appearance != after.appearance`, the engine's own test for the new-stream path
/// (compose.rs:127), so a size or colour change is covered as well as a font change. An unchanged
/// appearance patches the original operand in place and is never examined.
fn check_changed_font_placement(
    source_bytes: &[u8],
    candidate_bytes: &[u8],
    commands: &[PdfEditCommand],
) -> Result<(), PdfAdapterError> {
    let mut source_pages: std::collections::HashMap<u32, PdfPageGraph> = Default::default();
    let mut candidate_pages: std::collections::HashMap<u32, PdfPageGraph> = Default::default();
    for command in commands {
        let PdfEditCommand::ReplaceSourceText {
            locator,
            before,
            after,
            ..
        } = command
        else {
            continue;
        };
        if before.appearance == after.appearance {
            continue;
        }
        let page = locator.page;
        for (cache, bytes) in [
            (&mut source_pages, source_bytes),
            (&mut candidate_pages, candidate_bytes),
        ] {
            if let std::collections::hash_map::Entry::Vacant(slot) = cache.entry(page) {
                slot.insert(
                    page_graph_from_bytes(bytes, page)
                        .map_err(|_| PdfAdapterError::ChangedFontUnverified)?,
                );
            }
        }
        let original = source_pages[&page]
            .islands
            .iter()
            .find(|island| island.locator.island_digest == locator.island_digest)
            .and_then(island_placement)
            .ok_or(PdfAdapterError::ChangedFontUnverified)?;

        let islands = &candidate_pages[&page].islands;
        let exact: Vec<&PdfTextIsland> = islands
            .iter()
            .filter(|island| island.text == after.text)
            .collect();
        // Same containment rule as the engine's own read-back; only used when no island holds
        // exactly the replacement.
        let found: Vec<&PdfTextIsland> = if exact.is_empty() {
            islands
                .iter()
                .filter(|island| island.text.contains(&after.text))
                .collect()
        } else {
            exact
        };

        let size_ratio = if before.appearance.size_pt > 0.0 && after.appearance.size_pt > 0.0 {
            after.appearance.size_pt / before.appearance.size_pt
        } else {
            1.0
        };
        let expected_height = original.height * size_ratio;
        let verified = expected_height.is_finite()
            && expected_height > 1e-6
            && found.iter().any(|island| {
                island_placement(island)
                    .is_some_and(|p| placement_matches(original, expected_height, p))
            });
        if !verified {
            return Err(PdfAdapterError::ChangedFontUnverified);
        }
    }
    Ok(())
}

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
        })
        .collect()
}

fn record_pdf_save_detail(event: &str, detail: serde_json::Value) {
    crate::logs::record_detail(event, rightkit_logs::Level::Info, detail.to_string());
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
/// Deliberately `Vec<u8>` (a JSON byte array), NOT a raw `tauri::ipc::Response`: the raw response
/// path fails during stream decoding on WKWebView (see `viewright-pdf`'s `save.rs` module doc,
/// lines 12-16). To cut the JSON cost, serve the candidate through the existing ranged
/// `viewright-stream` protocol, which already works on WKWebView — don't switch to `Response`.
#[tauri::command]
pub async fn compose_pdf_preview(
    request: ComposePdfPreviewRequest,
    broker: State<'_, PathBroker>,
) -> Result<Vec<u8>, PdfAdapterError> {
    // Authorization stays ahead of the heavy work; the disk read + SHA-256 + full recompose run on
    // a blocking-pool thread so a large document can't starve the async runtime's core workers.
    let read_path = authorize_existing_for_read(&request.source_path, &broker)
        .map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, PdfAdapterError> {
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
            return Err(PdfEditError::StaleSource.into());
        }

        let candidate =
            match compose_candidate(&bytes, &request.source_commands, FontCatalog::shared()) {
                Ok(candidate) => candidate,
                Err(error) => {
                    record_pdf_save_detail(
                        "pdf:save:preview-compose-error",
                        json!({"errorCode": error.code(), "error": format!("{error:?}")}),
                    );
                    return Err(error.into());
                }
            };
        // RIGHTKIT GAP (ledger 199, 2026-10-12): refuse a changed-appearance replacement whose
        // composed placement cannot be verified, so the misplaced text is never previewed. Same
        // check and error as `prepare_pdf_save`. Remove when rightkit-pdf carries the placement fix.
        if let Err(error) =
            check_changed_font_placement(&bytes, &candidate.bytes, &request.source_commands)
        {
            record_pdf_save_detail(
                "pdf:save:preview-changed-font-refused",
                json!({"errorCode": error.code(), "candidateBytes": candidate.bytes.len()}),
            );
            return Err(error);
        }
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
) -> Result<PreparedPdfSaveMeta, PdfAdapterError> {
    let annotation_bytes = base64::engine::general_purpose::STANDARD
        .decode(&request.annotation_pdf_base64)
        .map_err(|_| PdfEditError::AnnotationSerializationFailed)?;
    if annotation_bytes.is_empty() {
        return Err(PdfEditError::AnnotationSerializationFailed.into());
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
    // `read_clipboard_content`).
    let read_path = authorize_existing_for_read(&request.source_path, &broker)
        .map_err(|_| PdfEditError::MalformedContent)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<PreparedPdfSaveMeta, PdfAdapterError> {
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
            return Err(PdfEditError::StaleSource.into());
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
                return Err(error.into());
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
                return Err(error.into());
            }
        };
        // RIGHTKIT GAP (ledger 199, 2026-10-12): refuse a changed-appearance replacement whose
        // composed placement cannot be verified. Remove when rightkit-pdf carries the placement fix.
        if let Err(error) =
            check_changed_font_placement(&source_bytes, &composed.bytes, &request.source_commands)
        {
            record_pdf_save_detail(
                "pdf:save:prepare-changed-font-refused",
                json!({"errorCode": error.code(), "candidateBytes": composed.bytes.len()}),
            );
            return Err(error);
        }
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

        let staged = stage_prepared_save(
            &tokens,
            &request.source_path,
            &request.expected_source_sha256,
            &actual_source_sha256,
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
        staged.map_err(PdfAdapterError::from)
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

// RIGHTKIT GAP (ledger 199, 2026-10-12): these tests pin ViewRight's guard against rightkit-pdf
// misplacing changed-font replacements. Remove them with the guard when rightkit-pdf carries the
// placement fix (the changed-font test then has to change into a "succeeds and lands in place" test).
#[cfg(test)]
mod tests {
    use super::*;
    use rightkit_pdf::model::{PdfRect, PdfTextAppearance, PdfTextEditState};

    /// Page 7 of the corpus file `fed-annual.pdf`, alone. The producer positions every run with
    /// `cm` outside the text object (`0.1 0 0 0.1 0 0 cm`, per-run `cm`), the layout that triggers
    /// the defect. Evidence: tasks/handoffs/2026-10-12/pdf-neighbour-text/README.md.
    const CM_PLACED_PAGE: &[u8] = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/qa-e2e/fixtures/pdf-cm-placed-text-p7.pdf"
    ));
    const FIGURE_TEXT: &str = "figure 1.1";
    const REPLACEMENT_TEXT: &str = "iguref 1.1";

    fn figure_island(bytes: &[u8]) -> PdfTextIsland {
        page_graph_from_bytes(bytes, 1)
            .expect("inspect fixture page")
            .islands
            .into_iter()
            .find(|island| island.text == FIGURE_TEXT)
            .expect("island with text \"figure 1.1\"")
    }

    /// The same box the front end sends as `availableBounds` (`islandPdfBounds`): the island's
    /// device-space quad bounds.
    fn island_bounds(island: &PdfTextIsland) -> PdfRect {
        let xs = island.quads.iter().flat_map(|q| [q[0], q[2], q[4], q[6]]);
        let ys = island.quads.iter().flat_map(|q| [q[1], q[3], q[5], q[7]]);
        let (x0, x1) = xs.fold((f64::MAX, f64::MIN), |(lo, hi), v| (lo.min(v), hi.max(v)));
        let (y0, y1) = ys.fold((f64::MAX, f64::MIN), |(lo, hi), v| (lo.min(v), hi.max(v)));
        PdfRect {
            x: x0,
            y: y0,
            width: x1 - x0,
            height: y1 - y0,
        }
    }

    fn replace_command(island: &PdfTextIsland, after: PdfTextAppearance) -> PdfEditCommand {
        PdfEditCommand::ReplaceSourceText {
            id: "edit-1".to_string(),
            locator: island.locator.clone(),
            before: PdfTextEditState {
                text: island.text.clone(),
                appearance: island.appearance.clone(),
            },
            after: PdfTextEditState {
                text: REPLACEMENT_TEXT.to_string(),
                appearance: after,
            },
            available_bounds: island_bounds(island),
        }
    }

    fn changed_font_appearance(island: &PdfTextIsland) -> PdfTextAppearance {
        let entry = FontCatalog::shared()
            .list_entries()
            .into_iter()
            .find(|entry| entry.embeddable && entry.subsettable)
            .expect("an embeddable catalog font");
        PdfTextAppearance {
            font_id: entry.id,
            family: entry.family,
            size_pt: island.appearance.size_pt,
            color: island.appearance.color,
        }
    }

    #[test]
    fn changed_font_replacement_on_cm_placed_page_is_refused() {
        let island = figure_island(CM_PLACED_PAGE);
        let mut command = replace_command(&island, changed_font_appearance(&island));
        // Room for the text: with the island's own box the engine refuses earlier with TextOverflow
        // (it measures the raw text-space size, ten times the visible one on this page). A whole-page
        // box lets it compose, which is the case the placement check exists for.
        let PdfEditCommand::ReplaceSourceText {
            available_bounds, ..
        } = &mut command
        else {
            unreachable!("replace_command builds a replacement");
        };
        available_bounds.x = 0.0;
        available_bounds.y = 0.0;
        available_bounds.width = 612.0;
        available_bounds.height = 792.0;
        let commands = [command];
        let candidate = compose_candidate(CM_PLACED_PAGE, &commands, FontCatalog::shared())
            .expect("the engine composes the changed-font edit");

        let outcome = check_changed_font_placement(CM_PLACED_PAGE, &candidate.bytes, &commands);

        let error = outcome.expect_err("misplaced changed-font text must be refused");
        assert!(matches!(error, PdfAdapterError::ChangedFontUnverified));
        assert_eq!(error.code(), "changed_font_unverified");
        assert_eq!(error.message(), CHANGED_FONT_UNVERIFIED_MESSAGE);
        // What the front end receives: the code and the exact user-facing text.
        let wire = serde_json::to_value(&error).expect("serialize");
        assert_eq!(wire["code"], "changed_font_unverified");
        assert_eq!(
            wire["message"],
            "This text can't be changed to a different font in this PDF yet. Keep the original font, or edit the file in its source app."
        );
    }

    #[test]
    fn same_font_replacement_on_cm_placed_page_still_succeeds() {
        let island = figure_island(CM_PLACED_PAGE);
        let command = replace_command(&island, island.appearance.clone());
        let commands = [command];
        let candidate = compose_candidate(CM_PLACED_PAGE, &commands, FontCatalog::shared())
            .expect("the engine composes the same-font edit");

        check_changed_font_placement(CM_PLACED_PAGE, &candidate.bytes, &commands)
            .expect("same-font replacement is not subject to the placement check");

        let edited = page_graph_from_bytes(&candidate.bytes, 1).expect("inspect candidate");
        assert!(edited
            .islands
            .iter()
            .any(|island| island.text == REPLACEMENT_TEXT));
    }
}
