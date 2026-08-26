//! Existing-text editing in a PDF via `lopdf`.
//!
//! `edit_pdf_text` locates existing `Tj`/`TJ` text-show operators across every page's content
//! stream(s) and replaces a target substring per operand it matches, then writes the PDF back
//! through the same atomic write path (`documents::write_bytes`) used by DOCX binary saves. Each
//! `PdfTextEdit` may carry an optional [`PdfEditLocation`] pinning it to one exact run (by
//! `page` + `occurrence_index`, or `page` + `x`/`y`) instead of "first still-unsatisfied match
//! anywhere" — see that type's doc comment. Resolving a location requires tracking each page's
//! text-object state (`BT`/`Tm`/`Td`/`TD`/`TL`/`Tc`/`Tw`/`Tz` and horizontal advance from
//! `Tj`/`TJ` glyph widths) while scanning, implemented by `TextState`/`Matrix` below. Before
//! applying a replacement it also checks whether the current font (tracked via `Tf`) is an
//! embedded subset that plausibly lacks a glyph the replacement needs; when it does, the edit is
//! skipped and reported instead of silently emitting a blank/missing glyph. See the module-end doc
//! comment for the honest limitations of that detection.
//!
//! Not yet wired to the frontend (`src/documents/**`) — that is a separate lane. Callers must
//! already know the target text (and, for exact targeting, its page/occurrence) to replace.

use std::collections::HashMap;

use base64::Engine;
use lopdf::content::{Content, Operation};
use lopdf::{dictionary, Dictionary, Document, Object, ObjectId, Stream};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::error::ViewRightError;
use crate::path_broker::PathBroker;

use super::common::authorize_existing_for_read;
use crate::error::broker_error;

/// One requested substitution: replace an occurrence of `target` with `replacement`.
///
/// With `location: None` (the pre-existing, back-compat behavior), the first still-unsatisfied
/// occurrence found scanning pages in order, then operators within a page, is used. With
/// `location: Some(..)`, only that exact occurrence is targeted — see [`PdfEditLocation`].
#[derive(Debug, Clone, Deserialize)]
pub struct PdfTextEdit {
    pub target: String,
    pub replacement: String,
    /// Optional exact target location. Omit for the original first-match-anywhere behavior.
    #[serde(default)]
    pub location: Option<PdfEditLocation>,
}

/// Pins a `PdfTextEdit` to one exact text-show run instead of "first match anywhere", so editing
/// the Nth click-selected occurrence of a repeated string doesn't silently land on the 1st.
///
/// `page` is **1-based**, matching both `lopdf::Document::get_pages()` (keys start at 1) and
/// pdf.js's `PDFDocumentProxy.getPage(pageNumber)` / `PDFPageProxy.pageNumber` convention — so the
/// frontend can pass pdf.js's own page number through unchanged.
///
/// `occurrence_index` is **0-based**: the Nth text-show run (a single `Tj` operator, or a single
/// string item inside a `TJ` array) on that page, in content-stream scan order, whose operand
/// contains `target`. This is the primary/robust key — content-stream order is stable regardless
/// of layout, rotation, or font metrics.
///
/// `x`/`y` are optional and secondary: when `occurrence_index` is absent, they resolve against
/// each candidate run's text-matrix origin (`Tm.e`, `Tm.f` in unrotated PDF user-space points,
/// tracked via `BT`/`Tm`/`Td`/`TD`/`T*` and horizontal advance from `Tj`/`TJ` widths — see
/// `TextState` below) by nearest-match within `POSITION_MATCH_TOLERANCE_PT`. This does **not**
/// apply any preceding `cm`/page-rotation CTM, so it is only reliable for unrotated pages with no
/// extra content-stream transform before `BT` — a known, documented limitation. Prefer
/// `occurrence_index` when available.
#[derive(Debug, Clone, Deserialize, Default)]
pub struct PdfEditLocation {
    pub page: u32,
    #[serde(default)]
    pub occurrence_index: Option<usize>,
    #[serde(default)]
    pub x: Option<f64>,
    #[serde(default)]
    pub y: Option<f64>,
}

/// Euclidean tolerance, in PDF user-space points, for resolving a `PdfEditLocation` by `x`/`y`
/// instead of `occurrence_index`. Generous enough to absorb sub-pixel text-matrix rounding from a
/// frontend hit-test without being so wide it risks picking a neighboring run.
const POSITION_MATCH_TOLERANCE_PT: f64 = 3.0;

/// A requested edit that was matched but skipped because the active font's embedded glyph subset
/// plausibly lacks a character the replacement needs.
#[derive(Debug, Clone, Serialize)]
pub struct PdfGlyphCoverageIssue {
    pub target: String,
    pub replacement: String,
    pub font_name: String,
    pub missing_chars: Vec<char>,
}

/// Result of `edit_pdf_text`: how many edits landed, which were skipped for font-coverage reasons,
/// and which targets were never found anywhere in the document.
#[derive(Debug, Clone, Serialize)]
pub struct PdfTextEditResult {
    pub edits_applied: usize,
    pub edits_skipped: Vec<PdfGlyphCoverageIssue>,
    pub edits_not_found: Vec<String>,
}

/// Local error type for the edit/parse/save mechanics; folded into `ViewRightError::Other` at the
/// command boundary so this module doesn't need to know the full frontend error taxonomy.
#[derive(Debug)]
pub enum PdfTextEditError {
    Save(String),
}

impl std::fmt::Display for PdfTextEditError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PdfTextEditError::Save(e) => write!(f, "failed to save PDF: {e}"),
        }
    }
}

impl std::error::Error for PdfTextEditError {}

/// Tauri command: apply `edits` to the PDF at `path` and write the result back in place.
///
/// Authorization mirrors `write_document`/`write_document_base64`: the path must already be a
/// broker-granted write target. The edited document is round-tripped through
/// `documents::write_bytes` (base64 + atomic temp-file/backup/rename) rather than a bespoke writer,
/// so a crash mid-save can't leave a half-written PDF, matching every other binary save path.
#[tauri::command]
pub fn edit_pdf_text(
    path: String,
    edits: Vec<PdfTextEdit>,
    broker: State<'_, PathBroker>,
) -> Result<PdfTextEditResult, ViewRightError> {
    let read_path =
        authorize_existing_for_read(&path, &broker).map_err(ViewRightError::BrokerDenied)?;
    let write_path = broker.require_write_target(&path).map_err(broker_error)?;

    let bytes = std::fs::read(&read_path).map_err(|e| ViewRightError::Io(e.to_string()))?;
    let mut doc =
        Document::load_mem(&bytes).map_err(|e| ViewRightError::Other(format!("failed to parse PDF: {e}")))?;

    let result = apply_text_edits(&mut doc, &edits).map_err(|e| ViewRightError::Other(e.to_string()))?;

    if result.edits_applied > 0 {
        doc.compress();
        let mut out = Vec::new();
        doc.save_to(&mut out)
            .map_err(|e| ViewRightError::Other(format!("failed to save PDF: {e}")))?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&out);
        crate::documents::write_bytes(&write_path, &b64).map_err(ViewRightError::Io)?;
        let _ = broker.record_write_target(std::path::Path::new(&write_path));
    }

    Ok(result)
}

/// Core edit logic, separated from the Tauri command so it's directly unit-testable against an
/// in-memory `Document` with no filesystem/broker involved.
pub fn apply_text_edits(
    doc: &mut Document,
    edits: &[PdfTextEdit],
) -> Result<PdfTextEditResult, PdfTextEditError> {
    let mut edits_applied = 0usize;
    let mut edits_skipped: Vec<PdfGlyphCoverageIssue> = Vec::new();
    let mut satisfied = vec![false; edits.len()];
    // Per-edit count of `target` matches seen so far on that edit's requested `location.page`, in
    // scan order. Only consulted for edits carrying a `location`; drives `occurrence_index`/`x,y`
    // resolution in `apply_edits_to_operand`.
    let mut occurrence_seen = vec![0usize; edits.len()];

    // `get_pages()` returns a `BTreeMap<u32, ObjectId>` keyed by 1-based page number, so iterating
    // it directly (rather than `.values()`) preserves page order AND gives every edit's
    // `PdfEditLocation::page` a stable number to resolve against.
    let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();

    for (page_num, page_id) in pages {
        if satisfied.iter().all(|s| *s) {
            break;
        }

        let content_data = match doc.get_page_content(page_id) {
            Ok(d) => d,
            Err(_) => continue,
        };
        let mut content = match Content::decode(&content_data) {
            Ok(c) => c,
            Err(_) => continue,
        };

        // Resolve font coverage once per page, into owned data, before touching `doc` mutably.
        let font_map = build_font_coverage_map(doc, page_id);
        let mut current_font: Option<Vec<u8>> = None;
        let mut page_changed = false;
        let mut text_state = TextState::new();

        // FEATURE 2: resolve (creating if needed) a base-14 fallback font resource up front, but
        // only when this page actually has a subset font that could plausibly need it — avoids
        // adding an unused font resource object to every page. `content`/`font_map` no longer
        // borrow `doc` at this point (both are owned copies), so mutating `doc` here is safe.
        // Trade-off: resolved eagerly per page rather than lazily on first actual use, so a page
        // with a subset font but no missing-glyph edit still gains (at most) one small unused
        // Font resource object — negligible bloat, avoids a much fussier lazy-closure threading
        // of `doc` through the operator scan below.
        let fallback_font_name: Option<Vec<u8>> = if font_map.values().any(|fc| fc.is_subset) {
            ensure_base14_font_resource(doc, page_id, &font_map, "Helvetica")
        } else {
            None
        };
        // Operator indices (in `content.operations`) whose `Tj`/`TJ` used the fallback font for at
        // least one edit, plus the font name + size that was active going into that operator (to
        // restore immediately after it) — consumed by the bracket-insertion pass below.
        let mut fallback_wraps: Vec<(usize, Vec<u8>, f64)> = Vec::new();

        for (op_idx, op) in content.operations.iter_mut().enumerate() {
            match op.operator.as_str() {
                "BT" => text_state.begin_text(),
                "Tm" => {
                    if let Some(m) = matrix_from_operands(&op.operands) {
                        text_state.set_tm(m);
                    }
                }
                "Td" => {
                    if let [tx, ty] = operand_numbers(&op.operands).as_slice() {
                        text_state.move_line(*tx, *ty);
                    }
                }
                "TD" => {
                    if let [tx, ty] = operand_numbers(&op.operands).as_slice() {
                        text_state.tl = -*ty;
                        text_state.move_line(*tx, *ty);
                    }
                }
                "T*" => text_state.next_line(),
                "TL" => {
                    if let [tl] = operand_numbers(&op.operands).as_slice() {
                        text_state.tl = *tl;
                    }
                }
                "Tc" => {
                    if let [tc] = operand_numbers(&op.operands).as_slice() {
                        text_state.tc = *tc;
                    }
                }
                "Tw" => {
                    if let [tw] = operand_numbers(&op.operands).as_slice() {
                        text_state.tw = *tw;
                    }
                }
                "Tz" => {
                    if let [tz] = operand_numbers(&op.operands).as_slice() {
                        text_state.tz = *tz / 100.0;
                    }
                }
                "Tf" => {
                    if let Some(Object::Name(name)) = op.operands.first() {
                        current_font = Some(name.clone());
                    }
                    if let Some(size) = op.operands.get(1).and_then(object_as_f64) {
                        text_state.tfs = size;
                    }
                }
                "Tj" => {
                    if let Some(Object::String(bytes, _fmt)) = op.operands.get_mut(0) {
                        let origin = text_state.origin();
                        let coverage_font = current_font.as_deref().and_then(|n| font_map.get(n));
                        let advance = compute_bytes_advance(bytes, coverage_font, &text_state);
                        let used_fallback = apply_edits_to_operand(
                            bytes,
                            &font_map,
                            current_font.as_deref(),
                            fallback_font_name.as_deref(),
                            page_num,
                            origin,
                            edits,
                            &mut occurrence_seen,
                            &mut satisfied,
                            &mut edits_applied,
                            &mut edits_skipped,
                            &mut page_changed,
                        );
                        if used_fallback {
                            fallback_wraps.push((
                                op_idx,
                                current_font.clone().unwrap_or_default(),
                                text_state.tfs,
                            ));
                        }
                        text_state.advance(advance);
                    }
                }
                "TJ" => {
                    let mut op_used_fallback = false;
                    if let Some(Object::Array(items)) = op.operands.get_mut(0) {
                        for item in items.iter_mut() {
                            match item {
                                Object::String(bytes, _fmt) => {
                                    let origin = text_state.origin();
                                    let coverage_font =
                                        current_font.as_deref().and_then(|n| font_map.get(n));
                                    let advance =
                                        compute_bytes_advance(bytes, coverage_font, &text_state);
                                    let used_fallback = apply_edits_to_operand(
                                        bytes,
                                        &font_map,
                                        current_font.as_deref(),
                                        fallback_font_name.as_deref(),
                                        page_num,
                                        origin,
                                        edits,
                                        &mut occurrence_seen,
                                        &mut satisfied,
                                        &mut edits_applied,
                                        &mut edits_skipped,
                                        &mut page_changed,
                                    );
                                    op_used_fallback |= used_fallback;
                                    text_state.advance(advance);
                                }
                                Object::Integer(n) => {
                                    let adj = -(*n as f64 / 1000.0) * text_state.tfs * text_state.tz;
                                    text_state.advance(adj);
                                }
                                Object::Real(n) => {
                                    let adj = -(*n as f64 / 1000.0) * text_state.tfs * text_state.tz;
                                    text_state.advance(adj);
                                }
                                _ => {}
                            }
                        }
                    }
                    if op_used_fallback {
                        fallback_wraps.push((
                            op_idx,
                            current_font.clone().unwrap_or_default(),
                            text_state.tfs,
                        ));
                    }
                }
                _ => {}
            }
        }

        if !fallback_wraps.is_empty() {
            let Some(fallback_name) = fallback_font_name.clone() else {
                unreachable!(
                    "fallback_wraps is only populated when apply_edits_to_operand was given \
                     Some(fallback_font_name), so it can't be empty here"
                );
            };
            let original_ops = std::mem::take(&mut content.operations);
            content.operations = insert_fallback_font_brackets(original_ops, &fallback_wraps, &fallback_name);
        }

        if page_changed {
            let encoded = content.encode().map_err(|e| PdfTextEditError::Save(e.to_string()))?;
            rewrite_page_content(doc, page_id, encoded);
        }
    }

    let edits_not_found: Vec<String> = edits
        .iter()
        .zip(satisfied.iter())
        .filter(|(_, done)| !**done)
        .map(|(e, _)| e.target.clone())
        .collect();

    Ok(PdfTextEditResult {
        edits_applied,
        edits_skipped,
        edits_not_found,
    })
}

/// Try every not-yet-satisfied edit against one string operand, mutating it in place for each match
/// that passes both location resolution (if the edit carries one) and the font-coverage check (so
/// multiple edits can land in the same operand). Returns `true` if any edit in this operand had to
/// fall back to `fallback_font_name` (Feature 2) to apply — the caller then knows this run's `Tj`/
/// `TJ` operator needs bracketing `Tf` operators so it actually renders in that font.
#[allow(clippy::too_many_arguments)]
fn apply_edits_to_operand(
    bytes: &mut Vec<u8>,
    font_map: &HashMap<Vec<u8>, FontCoverage>,
    current_font: Option<&[u8]>,
    fallback_font_name: Option<&[u8]>,
    page_num: u32,
    run_origin: (f64, f64),
    edits: &[PdfTextEdit],
    occurrence_seen: &mut [usize],
    satisfied: &mut [bool],
    edits_applied: &mut usize,
    edits_skipped: &mut Vec<PdfGlyphCoverageIssue>,
    page_changed: &mut bool,
) -> bool {
    let mut used_fallback = false;

    // Pristine snapshot of this operand, taken once before any edit in this call can mutate it.
    // Occurrence/location matching below is checked against THIS, not the live `bytes` — so when
    // several edits share an identical `target` (e.g. three located edits picking occurrences 0,
    // 1, 2), an earlier edit's in-place rewrite of this run's text can't make it invisible to a
    // later edit's occurrence count (which would otherwise silently skip/miscount this run).
    let original_bytes = bytes.clone();

    for (i, edit) in edits.iter().enumerate() {
        if satisfied[i] {
            continue;
        }

        if let Some(loc) = &edit.location {
            // Wrong page: this run is entirely irrelevant to this edit — skip without touching
            // `occurrence_seen`, which only counts matches on the edit's own target page.
            if loc.page != page_num {
                continue;
            }
        }

        if !bytes_contain(&original_bytes, edit.target.as_bytes()) {
            continue;
        }

        if let Some(loc) = &edit.location {
            let idx = occurrence_seen[i];
            occurrence_seen[i] += 1;

            let matches_location = if let Some(want_idx) = loc.occurrence_index {
                idx == want_idx
            } else if let (Some(x), Some(y)) = (loc.x, loc.y) {
                let dx = run_origin.0 - x;
                let dy = run_origin.1 - y;
                (dx * dx + dy * dy).sqrt() <= POSITION_MATCH_TOLERANCE_PT
            } else {
                // A location with neither `occurrence_index` nor `x`/`y` can't be resolved; treat
                // as "never matches" rather than silently falling back to first-match.
                false
            };

            if !matches_location {
                continue;
            }
        }

        // Resolved: this edit belongs to this run. Compute the actual replacement against the
        // LIVE bytes (which may already carry an earlier, distinct edit's rewrite in this same
        // operand — the whole point of chaining multiple edits through one operand). In the rare
        // case a different edit's rewrite already ate this exact substring out from under us,
        // there's nothing sane to apply; leave this edit unsatisfied so it surfaces honestly via
        // `edits_not_found` rather than silently vanishing.
        let Some(new_bytes) = try_replace_bytes(bytes, &edit.target, &edit.replacement) else {
            continue;
        };

        let coverage = current_font.and_then(|name| font_map.get(name));
        let missing = coverage
            .map(|fc| coverage_missing_chars(fc, &edit.replacement))
            .unwrap_or_default();

        if missing.is_empty() {
            *bytes = new_bytes;
            satisfied[i] = true;
            *edits_applied += 1;
            *page_changed = true;
        } else if fallback_font_name.is_some() && missing_chars_are_fallback_fixable(&missing) {
            // FEATURE 2: every flagged char fits a base-14 standard font's built-in single-byte
            // encoding — re-typeset this whole run in `fallback_font_name` instead of skipping.
            // The caller brackets this run's operator with `Tf` swaps once it sees `used_fallback`;
            // the byte-level replacement itself is identical to the normal-coverage path since
            // base-14 WinAnsiEncoding shares this module's existing ASCII-byte-equals-char
            // assumption (see `try_replace_bytes`'s doc comment). See FEATURE-2 FINDINGS at the
            // module end for exactly what this can't cover (non-Latin1 chars, CID/Type0 fonts).
            *bytes = new_bytes;
            satisfied[i] = true;
            *edits_applied += 1;
            *page_changed = true;
            used_fallback = true;
        } else {
            satisfied[i] = true;
            edits_skipped.push(PdfGlyphCoverageIssue {
                target: edit.target.clone(),
                replacement: edit.replacement.clone(),
                font_name: coverage.map(|fc| fc.base_font.clone()).unwrap_or_default(),
                missing_chars: missing,
            });
        }
        // Falls through to try the next edit against this same (possibly just-mutated) operand,
        // matching the original behavior: multiple distinct edits may land in one operand.
    }

    used_fallback
}

/// A base-14 standard font's built-in encoding (WinAnsiEncoding/StandardEncoding) only maps
/// single-byte codes — the same Latin-1-ish scope this module's `try_replace_bytes` already
/// assumes for every simple-font operand (see its doc comment). A missing-glyph set is
/// fallback-fixable only if every flagged char fits that scope; anything beyond it (real
/// non-Latin1 Unicode — Cyrillic, CJK, emoji, etc.) genuinely needs CID/Type0 font support this
/// module doesn't have. See FEATURE-2 FINDINGS at the module end.
fn missing_chars_are_fallback_fixable(missing: &[char]) -> bool {
    !missing.is_empty() && missing.iter().all(|c| (*c as u32) <= 255)
}

/// 2D affine transform in PDF text-space convention: row-vector composition, `(x' y' 1) = (x y 1)
/// × M`. Used to track the text matrix (`Tm`)/text-line matrix (`Tlm`) per PDF spec 9.4.2/9.4.3.
#[derive(Debug, Clone, Copy)]
struct Matrix {
    a: f64,
    b: f64,
    c: f64,
    d: f64,
    e: f64,
    f: f64,
}

impl Matrix {
    const IDENTITY: Matrix = Matrix { a: 1.0, b: 0.0, c: 0.0, d: 1.0, e: 0.0, f: 0.0 };

    fn translation(tx: f64, ty: f64) -> Matrix {
        Matrix { a: 1.0, b: 0.0, c: 0.0, d: 1.0, e: tx, f: ty }
    }

    /// `self` composed with (applied before) `other`: `self × other`.
    fn then(self, other: Matrix) -> Matrix {
        Matrix {
            a: self.a * other.a + self.b * other.c,
            b: self.a * other.b + self.b * other.d,
            c: self.c * other.a + self.d * other.c,
            d: self.c * other.b + self.d * other.d,
            e: self.e * other.a + self.f * other.c + other.e,
            f: self.e * other.b + self.f * other.d + other.f,
        }
    }
}

/// Approximate glyph advance width (in `/1000 text-space units`) used only when a code falls
/// outside a font's declared `/Widths` range or the entry couldn't be resolved. This only affects
/// the *tracked position* used for optional `x`/`y` location resolution — it does not change which
/// bytes get edited via `occurrence_index`, and it never affects rendering.
const DEFAULT_GLYPH_WIDTH_1000: f64 = 500.0;

/// Running text-object state for one page's content-stream scan: the text matrix (`Tm`), the
/// text-line matrix (`Tlm`), and the spacing/scale/leading/font-size parameters that feed the
/// horizontal-advance formula (PDF spec 9.4.4) used to move `Tm` past each shown run.
struct TextState {
    tm: Matrix,
    tlm: Matrix,
    /// Character spacing (`Tc`).
    tc: f64,
    /// Word spacing (`Tw`), applied only to single-byte code 32.
    tw: f64,
    /// Horizontal scaling (`Tz`), stored as a fraction (`Tz operand / 100`); PDF default is `1.0`.
    tz: f64,
    /// Leading (`TL`), used by `T*`/`TD`.
    tl: f64,
    /// Current font size (`Tf`'s second operand).
    tfs: f64,
}

impl TextState {
    fn new() -> Self {
        TextState {
            tm: Matrix::IDENTITY,
            tlm: Matrix::IDENTITY,
            tc: 0.0,
            tw: 0.0,
            tz: 1.0,
            tl: 0.0,
            tfs: 0.0,
        }
    }

    /// `BT`: both matrices reset to identity (PDF spec 9.4.1).
    fn begin_text(&mut self) {
        self.tm = Matrix::IDENTITY;
        self.tlm = Matrix::IDENTITY;
    }

    /// `Tm a b c d e f`: both matrices are set directly.
    fn set_tm(&mut self, m: Matrix) {
        self.tm = m;
        self.tlm = m;
    }

    /// `Td`/the translation half of `TD`: `Tlm = [1 0 0 1 tx ty] × Tlm_old`; `Tm = Tlm`.
    fn move_line(&mut self, tx: f64, ty: f64) {
        self.tlm = Matrix::translation(tx, ty).then(self.tlm);
        self.tm = self.tlm;
    }

    /// `T*`: equivalent to `0 -TL Td`.
    fn next_line(&mut self) {
        self.move_line(0.0, -self.tl);
    }

    /// The run origin a subsequent `Tj`/`TJ` show operator would render at: `(Tm.e, Tm.f)`, i.e.
    /// the text matrix's translation component. Does not account for any preceding `cm`/page
    /// rotation CTM — see `PdfEditLocation`'s doc comment.
    fn origin(&self) -> (f64, f64) {
        (self.tm.e, self.tm.f)
    }

    /// Post-show horizontal advance (PDF spec 9.4.3): `Tm = [1 0 0 1 tx 0] × Tm_old`.
    fn advance(&mut self, tx: f64) {
        self.tm = Matrix::translation(tx, 0.0).then(self.tm);
    }
}

fn object_as_f64(obj: &Object) -> Option<f64> {
    match obj {
        Object::Integer(i) => Some(*i as f64),
        Object::Real(r) => Some(*r as f64),
        _ => None,
    }
}

fn operand_numbers(operands: &[Object]) -> Vec<f64> {
    operands.iter().filter_map(object_as_f64).collect()
}

fn matrix_from_operands(operands: &[Object]) -> Option<Matrix> {
    let nums = operand_numbers(operands);
    if let [a, b, c, d, e, f] = nums.as_slice() {
        Some(Matrix { a: *a, b: *b, c: *c, d: *d, e: *e, f: *f })
    } else {
        None
    }
}

/// Horizontal advance (PDF spec 9.4.4, `tx = ((w0 - Tj/1000) * Tfs + Tc + Tw) * Th`, summed per
/// byte/glyph code; the `Tj`-array-number term is handled separately in the `TJ` operand loop)
/// this string operand would move the text matrix by, using `fc`'s `/Widths` where resolvable and
/// [`DEFAULT_GLYPH_WIDTH_1000`] otherwise. Byte-per-glyph-code only — matches this module's
/// existing simple-font/single-byte-encoding scope (see module-end notes); not valid for CID/Type0
/// fonts, whose position tracking is a documented limitation of the optional `x`/`y` location path.
fn compute_bytes_advance(bytes: &[u8], font: Option<&FontCoverage>, state: &TextState) -> f64 {
    let mut total = 0.0;
    for &code in bytes {
        let code_i64 = code as i64;
        let w0 = font
            .filter(|fc| code_i64 >= fc.first_char && code_i64 <= fc.last_char)
            .and_then(|fc| fc.widths.get((code_i64 - fc.first_char) as usize).copied())
            .filter(|&w| w >= 0)
            .map(|w| w as f64)
            .unwrap_or(DEFAULT_GLYPH_WIDTH_1000)
            / 1000.0;
        let mut tx = w0 * state.tfs + state.tc;
        if code == b' ' {
            tx += state.tw;
        }
        total += tx;
    }
    total * state.tz
}

/// Byte-level literal substring replace inside a PDF string operand. Naive: does not decode the
/// font's character encoding, so it only matches for simple fonts whose glyph codes equal ASCII
/// byte values of the target substring (WinAnsi/StandardEncoding Latin text) — see module-end notes.
fn try_replace_bytes(bytes: &[u8], target: &str, replacement: &str) -> Option<Vec<u8>> {
    let target_bytes = target.as_bytes();
    let pos = bytes
        .windows(target_bytes.len().max(1))
        .position(|w| w == target_bytes)?;
    let mut out = Vec::with_capacity(bytes.len() - target_bytes.len() + replacement.len());
    out.extend_from_slice(&bytes[..pos]);
    out.extend_from_slice(replacement.as_bytes());
    out.extend_from_slice(&bytes[pos + target_bytes.len()..]);
    Some(out)
}

/// Whether `needle` occurs anywhere in `haystack`, with the exact same (empty-needle-never-matches)
/// semantics as `try_replace_bytes`'s search — used to check occurrence-existence against a
/// pristine snapshot without needing to allocate a replacement.
fn bytes_contain(haystack: &[u8], needle: &[u8]) -> bool {
    haystack.windows(needle.len().max(1)).any(|w| w == needle)
}

/// Owned per-font glyph-coverage data, resolved once per page so the operator-rewrite loop doesn't
/// need to keep borrowing `doc`.
struct FontCoverage {
    /// True only for a simple font (Type1/TrueType/MMType1) whose `BaseFont` carries a PDF-spec
    /// subset tag (`ABCDEF+Name`) AND whose descriptor embeds a font program. Base-14 fonts (no
    /// descriptor, no embedded program) are never subsetted — anything else stays unchecked.
    is_subset: bool,
    base_font: String,
    first_char: i64,
    last_char: i64,
    /// `/Widths` entries, indexed by `code - first_char`.
    widths: Vec<i64>,
}

fn deref<'a>(doc: &'a Document, obj: &'a Object) -> Option<&'a Object> {
    match obj {
        Object::Reference(id) => doc.get_object(*id).ok(),
        other => Some(other),
    }
}

fn deref_dict<'a>(doc: &'a Document, obj: &'a Object) -> Option<&'a Dictionary> {
    deref(doc, obj)?.as_dict().ok()
}

fn build_font_coverage_map(doc: &Document, page_id: ObjectId) -> HashMap<Vec<u8>, FontCoverage> {
    let mut map = HashMap::new();

    let Ok(page_obj) = doc.get_object(page_id) else {
        return map;
    };
    let Ok(page_dict) = page_obj.as_dict() else {
        return map;
    };
    let Some(resources_obj) = page_dict.get(b"Resources").ok() else {
        return map;
    };
    let Some(resources_dict) = deref_dict(doc, resources_obj) else {
        return map;
    };
    let Some(font_res_obj) = resources_dict.get(b"Font").ok() else {
        return map;
    };
    let Some(font_res_dict) = deref_dict(doc, font_res_obj) else {
        return map;
    };

    for (name, font_ref) in font_res_dict.iter() {
        let Some(font_dict) = deref_dict(doc, font_ref) else {
            continue;
        };

        let subtype = font_dict
            .get(b"Subtype")
            .ok()
            .and_then(|o| o.as_name().ok())
            .map(|b| b.to_vec())
            .unwrap_or_default();
        let is_simple_font = matches!(subtype.as_slice(), b"Type1" | b"TrueType" | b"MMType1");

        let base_font = font_dict
            .get(b"BaseFont")
            .ok()
            .and_then(|o| o.as_name().ok())
            .map(|b| String::from_utf8_lossy(b).into_owned())
            .unwrap_or_default();
        let has_subset_tag = base_font.len() > 7
            && base_font.as_bytes()[6] == b'+'
            && base_font.as_bytes()[..6].iter().all(|b| b.is_ascii_uppercase());

        let embedded = font_dict
            .get(b"FontDescriptor")
            .ok()
            .and_then(|o| deref_dict(doc, o))
            .map(|desc| {
                desc.has(b"FontFile") || desc.has(b"FontFile2") || desc.has(b"FontFile3")
            })
            .unwrap_or(false);

        let first_char = font_dict
            .get(b"FirstChar")
            .ok()
            .and_then(|o| o.as_i64().ok())
            .unwrap_or(0);
        let last_char = font_dict
            .get(b"LastChar")
            .ok()
            .and_then(|o| o.as_i64().ok())
            .unwrap_or(-1);
        let widths: Vec<i64> = font_dict
            .get(b"Widths")
            .ok()
            .and_then(|o| deref(doc, o))
            .and_then(|o| o.as_array().ok())
            .map(|arr| {
                arr.iter()
                    .map(|w| match w {
                        Object::Integer(i) => *i,
                        Object::Real(r) => *r as i64,
                        _ => -1, // unresolved/indirect width entry: treat as "unknown", not zero.
                    })
                    .collect()
            })
            .unwrap_or_default();

        map.insert(
            name.to_vec(),
            FontCoverage {
                is_subset: is_simple_font && has_subset_tag && embedded,
                base_font,
                first_char,
                last_char,
                widths,
            },
        );
    }

    map
}

/// Which characters of `replacement` are plausibly missing from `fc`'s embedded glyph subset.
///
/// Heuristic, not a real glyph lookup (lopdf does not parse TrueType/CFF glyph tables): a
/// non-Latin1 codepoint or a code outside `[FirstChar, LastChar]` is definitely unusable by a
/// simple font's single-byte encoding; a code inside the range with a recorded `/Widths` entry of
/// exactly `0` (excluding the space character) is *flagged as likely missing* — real PDF writers
/// virtually always give an in-use glyph a nonzero advance width, so a zero-width slot inside an
/// otherwise-populated range is the closest signal lopdf's object model gives us to "this code was
/// never actually used/embedded." An unresolved (`-1`) width entry is NOT flagged, since we can't
/// tell either way from an indirect reference we didn't dereference.
fn coverage_missing_chars(fc: &FontCoverage, replacement: &str) -> Vec<char> {
    if !fc.is_subset {
        return Vec::new();
    }
    replacement
        .chars()
        .filter(|c| {
            let code = *c as i64;
            if code > 255 {
                return true;
            }
            if code < fc.first_char || code > fc.last_char {
                return true;
            }
            let idx = (code - fc.first_char) as usize;
            matches!(fc.widths.get(idx), Some(0)) && code != 32
        })
        .collect()
}

/// Replace a page's `/Contents` with a single new stream holding `encoded`, merging any existing
/// content-stream array down to one object. Orphaned stream objects are swept up by
/// `Document::compress()`, called once at the end of `edit_pdf_text` before save.
fn rewrite_page_content(doc: &mut Document, page_id: ObjectId, encoded: Vec<u8>) {
    let new_stream_id = doc.add_object(Stream::new(dictionary! {}, encoded));
    if let Ok(Object::Dictionary(page_dict)) = doc.get_object_mut(page_id) {
        page_dict.set("Contents", new_stream_id);
    }
}

/// FEATURE 2 (pragmatic fallback): rebuild `operations` inserting a `Tf <fallback> <size>` /
/// `Tf <original> <size>` bracket pair immediately before/after each operator index recorded in
/// `wraps`, so a run that had to be re-typeset in the fallback font actually renders in it instead
/// of inheriting whatever font the PDF's own preceding `Tf` last set. `wraps` must be sorted
/// ascending by operator index (true by construction — `apply_text_edits` appends in scan order).
fn insert_fallback_font_brackets(
    operations: Vec<Operation>,
    wraps: &[(usize, Vec<u8>, f64)],
    fallback_name: &[u8],
) -> Vec<Operation> {
    let mut out = Vec::with_capacity(operations.len() + wraps.len() * 2);
    let mut wrap_iter = wraps.iter().peekable();

    for (idx, op) in operations.into_iter().enumerate() {
        if let Some((wrap_idx, orig_font, orig_size)) = wrap_iter.peek() {
            if *wrap_idx == idx {
                out.push(Operation::new(
                    "Tf",
                    vec![Object::Name(fallback_name.to_vec()), Object::Real(*orig_size as f32)],
                ));
                out.push(op);
                out.push(Operation::new(
                    "Tf",
                    vec![Object::Name(orig_font.clone()), Object::Real(*orig_size as f32)],
                ));
                wrap_iter.next();
                continue;
            }
        }
        out.push(op);
    }

    out
}

/// FEATURE 2 (pragmatic fallback): ensure the page has a `/Resources /Font` entry for a base-14
/// standard font (`base_font_name` — e.g. `"Helvetica"`; no `FontFile*`, so it needs no embedding
/// and every conformant PDF viewer already has it built in), returning the resource name to use in
/// a `Tf` operator. Reuses an existing non-subset entry already pointing at that exact base font
/// where one exists (checked via `font_map`, the page's already-resolved snapshot), so repeated
/// fallback edits on one page don't keep adding duplicate font resources.
///
/// Returns `None` (leaving the caller to keep the old skip behavior for that edit) if the page's
/// `/Resources`/`/Font` isn't in a shape this function knows how to mutate or extend — matches
/// `build_font_coverage_map`'s existing "must be inline or already-derefable" scope, so this never
/// panics on a malformed/unusual PDF, it just declines to add the fallback.
fn ensure_base14_font_resource(
    doc: &mut Document,
    page_id: ObjectId,
    font_map: &HashMap<Vec<u8>, FontCoverage>,
    base_font_name: &str,
) -> Option<Vec<u8>> {
    if let Some((name, _)) = font_map
        .iter()
        .find(|(_, fc)| !fc.is_subset && fc.base_font == base_font_name)
    {
        return Some(name.clone());
    }

    let font_obj_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => Object::Name(base_font_name.as_bytes().to_vec()),
    });

    let mut candidate = 0u32;
    let new_name = loop {
        let n = format!("VRFallback{candidate}").into_bytes();
        if !font_map.contains_key(&n) {
            break n;
        }
        candidate += 1;
    };

    let resources_val = doc
        .get_object(page_id)
        .ok()?
        .as_dict()
        .ok()?
        .get(b"Resources")
        .ok()?
        .clone();

    let resources_id = match resources_val {
        Object::Reference(id) => id,
        Object::Dictionary(inline) => {
            // Promote the inline Resources dict to an indirect object so it can be reached via
            // `get_object_mut` (lopdf has no in-place "mutate this nested inline dict" API), then
            // point the page dict at the new indirect reference.
            let id = doc.add_object(Object::Dictionary(inline));
            if let Ok(Object::Dictionary(pd)) = doc.get_object_mut(page_id) {
                pd.set("Resources", id);
            }
            id
        }
        _ => return None,
    };

    // Cloned to an owned `Option<Object>` (rather than matching the borrowed lookup directly) so
    // this borrow of `doc` ends here — a match's scrutinee temporary otherwise stays borrowed
    // through every arm, which would conflict with `doc.get_object_mut` below.
    let font_entry: Option<Object> = doc
        .get_object(resources_id)
        .ok()
        .and_then(|o| o.as_dict().ok())
        .and_then(|d| d.get(b"Font").ok())
        .cloned();

    let font_dict_id = match font_entry {
        Some(Object::Reference(id)) => id,
        Some(Object::Dictionary(inline)) => {
            let id = doc.add_object(Object::Dictionary(inline));
            if let Ok(Object::Dictionary(rd)) = doc.get_object_mut(resources_id) {
                rd.set("Font", id);
            }
            id
        }
        _ => {
            let id = doc.add_object(Object::Dictionary(Dictionary::new()));
            if let Ok(Object::Dictionary(rd)) = doc.get_object_mut(resources_id) {
                rd.set("Font", id);
            }
            id
        }
    };

    if let Ok(Object::Dictionary(font_dict)) = doc.get_object_mut(font_dict_id) {
        font_dict.set(new_name.clone(), font_obj_id);
        Some(new_name)
    } else {
        None
    }
}

/// Build a minimal deterministic one-page PDF with a single `Tj` text-show operator, using the
/// built-in Helvetica base-14 font (no embedded font program — no subset wall for this fixture).
#[cfg(test)]
pub fn write_single_line_test_pdf(text: &str) -> Document {
    write_test_pdf_with_font(text, false)
}

/// Like `write_single_line_test_pdf`, but when `subset` is true the font dictionary is shaped like
/// a real embedded subset: a subset-tagged `BaseFont` (`ABCDEF+Helvetica`), a `FontDescriptor` with
/// a (fake, empty) `FontFile2`, and a narrow `FirstChar..LastChar`/`Widths` range that only covers
/// the characters actually present in `text` (each given a nonzero width) plus one deliberately
/// zero-width "declared but unused" code, mirroring a real subsetter's output shape.
#[cfg(test)]
pub fn write_test_pdf_with_font(text: &str, subset: bool) -> Document {
    let mut doc = Document::with_version("1.5");

    let font_id = if subset {
        let mut chars: Vec<u8> = text.bytes().collect::<std::collections::BTreeSet<_>>().into_iter().collect();
        chars.sort_unstable();
        let first_char = *chars.first().unwrap_or(&32) as i64;
        let last_char = *chars.last().unwrap_or(&32) as i64;
        let mut widths = Vec::new();
        for code in first_char..=last_char {
            let used = chars.contains(&(code as u8));
            widths.push(Object::Integer(if used { 500 } else { 0 }));
        }
        let font_file_id = doc_add_empty_stream(&mut doc);
        let descriptor_id = doc.add_object(dictionary! {
            "Type" => "FontDescriptor",
            "FontName" => "ABCDEF+Helvetica",
            "Flags" => 32,
            "FontFile2" => font_file_id,
        });
        doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "TrueType",
            "BaseFont" => "ABCDEF+Helvetica",
            "FirstChar" => first_char,
            "LastChar" => last_char,
            "Widths" => widths,
            "FontDescriptor" => descriptor_id,
        })
    } else {
        doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        })
    };

    let resources_id = doc.add_object(dictionary! {
        "Font" => dictionary! { "F1" => font_id },
    });

    let mut content = Content { operations: vec![] };
    content.operations.push(Operation::new("BT", vec![]));
    content.operations.push(Operation::new(
        "Tf",
        vec![Object::Name(b"F1".to_vec()), 24.into()],
    ));
    content
        .operations
        .push(Operation::new("Td", vec![72.into(), 700.into()]));
    content
        .operations
        .push(Operation::new("Tj", vec![Object::string_literal(text)]));
    content.operations.push(Operation::new("ET", vec![]));
    let content_bytes = content.encode().expect("encode test content stream");

    let content_id = doc.add_object(Stream::new(dictionary! {}, content_bytes));

    let page_id = doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => Object::Null,
        "Contents" => content_id,
        "Resources" => resources_id,
        "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
    });

    let pages_id = doc.add_object(dictionary! {
        "Type" => "Pages",
        "Kids" => vec![page_id.into()],
        "Count" => 1,
    });
    if let Ok(Object::Dictionary(page_dict)) = doc.get_object_mut(page_id) {
        page_dict.set("Parent", pages_id);
    }

    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });

    doc.trailer.set("Root", catalog_id);
    doc.compress();
    doc
}

#[cfg(test)]
fn doc_add_empty_stream(doc: &mut Document) -> ObjectId {
    doc.add_object(Stream::new(dictionary! {}, Vec::new()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn page_content_text(doc: &mut Document) -> String {
        let pages = doc.get_pages();
        let page_id = *pages.get(&1).expect("page 1 exists");
        String::from_utf8_lossy(&doc.get_page_content(page_id).unwrap()).into_owned()
    }

    /// Core round-trip proof: build a PDF with "Hello World" in a Tj operator, replace "World" with
    /// "Rustacean" via the real command-backing function, save, reload, and confirm the edit stuck.
    #[test]
    fn replaces_existing_tj_text_and_round_trips() {
        let mut doc = write_single_line_test_pdf("Hello World");

        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "Rustacean".into(),
                location: None,
            }],
        )
        .expect("apply_text_edits should succeed");
        assert_eq!(result.edits_applied, 1);
        assert!(result.edits_skipped.is_empty());
        assert!(result.edits_not_found.is_empty());

        let mut buf: Vec<u8> = Vec::new();
        doc.save_to(&mut buf).expect("save edited document to buffer");
        let mut reloaded =
            Document::load_from(Cursor::new(buf)).expect("reloaded PDF must still parse");
        let content_text = page_content_text(&mut reloaded);

        assert!(content_text.contains("Rustacean"), "{content_text}");
        assert!(!content_text.contains("World"), "{content_text}");
    }

    /// A target that appears nowhere must be reported via `edits_not_found`, not silently ignored.
    #[test]
    fn reports_edit_not_found_when_target_absent() {
        let mut doc = write_single_line_test_pdf("Hello World");
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "Goodbye".into(),
                replacement: "Hi".into(),
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 0);
        assert_eq!(result.edits_not_found, vec!["Goodbye".to_string()]);
    }

    /// TJ arrays (kerned/positioned runs — what most real PDF generators emit instead of plain Tj)
    /// must be handled, and multiple distinct edits in one document must all land.
    #[test]
    fn replaces_text_inside_tj_array_and_handles_multiple_edits() {
        let mut doc = Document::with_version("1.5");
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
        });
        let resources_id = doc.add_object(dictionary! { "Font" => dictionary! { "F1" => font_id } });

        let mut content = Content { operations: vec![] };
        content.operations.push(Operation::new("BT", vec![]));
        content.operations.push(Operation::new(
            "Tf",
            vec![Object::Name(b"F1".to_vec()), 24.into()],
        ));
        content
            .operations
            .push(Operation::new("Td", vec![72.into(), 700.into()]));
        // [(Hello ) -20 (World)] TJ, then a second line "Second Line" via plain Tj — exercises both
        // TJ-array replacement and multiple independent edits in the same document.
        content.operations.push(Operation::new(
            "TJ",
            vec![Object::Array(vec![
                Object::string_literal("Hello "),
                Object::Integer(-20),
                Object::string_literal("World"),
            ])],
        ));
        content
            .operations
            .push(Operation::new("Td", vec![0.into(), (-30).into()]));
        content
            .operations
            .push(Operation::new("Tj", vec![Object::string_literal("Second Line")]));
        content.operations.push(Operation::new("ET", vec![]));
        let content_bytes = content.encode().unwrap();
        let content_id = doc.add_object(Stream::new(dictionary! {}, content_bytes));

        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Contents" => content_id,
            "Resources" => resources_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
        });
        let pages_id = doc.add_object(dictionary! {
            "Type" => "Pages", "Kids" => vec![page_id.into()], "Count" => 1,
        });
        if let Ok(Object::Dictionary(page_dict)) = doc.get_object_mut(page_id) {
            page_dict.set("Parent", pages_id);
        }
        let catalog_id = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        doc.trailer.set("Root", catalog_id);

        let result = apply_text_edits(
            &mut doc,
            &[
                PdfTextEdit { target: "World".into(), replacement: "Ferris".into(), location: None },
                PdfTextEdit { target: "Second".into(), replacement: "Third".into(), location: None },
            ],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 2);
        assert!(result.edits_skipped.is_empty());
        assert!(result.edits_not_found.is_empty());

        let mut buf = Vec::new();
        doc.save_to(&mut buf).unwrap();
        let mut reloaded = Document::load_from(Cursor::new(buf)).unwrap();
        let content_text = page_content_text(&mut reloaded);
        assert!(content_text.contains("Ferris"));
        assert!(!content_text.contains("World"));
        assert!(content_text.contains("Third Line"));
        assert!(!content_text.contains("Second Line"));
    }

    /// Base-14 (non-embedded) fonts must never be flagged — there is no subset to run out of.
    #[test]
    fn base14_font_never_reports_missing_glyphs() {
        let mut doc = write_test_pdf_with_font("Hello World", false);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "Xyz!Zebra".into(),
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1);
        assert!(result.edits_skipped.is_empty());
    }

    /// FEATURE 2: an embedded subset font whose declared range/widths don't cover the
    /// replacement's (Latin-1) characters must no longer land in `edits_skipped` — the edited run
    /// is re-typeset in a base-14 fallback font instead, and the content stream actually brackets
    /// that run with `Tf` operators (swapping off the original subset font, then back on
    /// afterward) so it renders correctly rather than silently mis-rendering through a font that
    /// lacks the glyph.
    #[test]
    fn embedded_subset_font_missing_latin1_glyph_now_applies_via_fallback() {
        // Subset built from "Hello World" only covers that character set; 'Q', 'x', 'i', 'c' etc.
        // are outside [FirstChar, LastChar] or fall on the deliberately zero-width unused slot.
        let mut doc = write_test_pdf_with_font("Hello World", true);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "Quixotic".into(),
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1, "{:?}", result.edits_skipped);
        assert!(result.edits_skipped.is_empty());

        let content_text = page_content_text(&mut doc);
        assert!(content_text.contains("Quixotic"), "{content_text}");
        assert!(!content_text.contains("World"), "{content_text}");

        // Structural proof the run actually renders correctly: the edited `Tj` must be directly
        // bracketed by `Tf` operators — swapped OFF the original subset font ("F1") immediately
        // before it, and back ON to "F1" immediately after, so only this run uses the fallback.
        let pages = doc.get_pages();
        let page_id = *pages.get(&1).expect("page 1 exists");
        let content_data = doc.get_page_content(page_id).unwrap();
        let content = Content::decode(&content_data).unwrap();
        let ops = &content.operations;

        let edited_idx = ops
            .iter()
            .position(|op| {
                op.operator == "Tj"
                    && matches!(
                        op.operands.first(),
                        Some(Object::String(b, _)) if b.windows(8).any(|w| w == b"Quixotic")
                    )
            })
            .expect("edited Tj operator present in rewritten content stream");

        assert_eq!(ops[edited_idx - 1].operator, "Tf", "must swap font immediately before the run");
        let before_name = match &ops[edited_idx - 1].operands[0] {
            Object::Name(n) => n.clone(),
            other => panic!("expected Tf's first operand to be a Name, got {other:?}"),
        };
        assert_ne!(before_name, b"F1".to_vec(), "must swap OFF the original subset font");

        assert_eq!(ops[edited_idx + 1].operator, "Tf", "must restore font immediately after the run");
        let after_name = match &ops[edited_idx + 1].operands[0] {
            Object::Name(n) => n.clone(),
            other => panic!("expected Tf's first operand to be a Name, got {other:?}"),
        };
        assert_eq!(after_name, b"F1".to_vec(), "must restore the original font after the run");

        // The fallback resource must resolve to a real base-14 Helvetica font dictionary — no
        // `FontFile*`, so every conformant PDF viewer already has it built in (no embedding, no
        // glyph-table surgery needed).
        let page_dict = doc.get_object(page_id).unwrap().as_dict().unwrap();
        let resources = deref_dict(&doc, page_dict.get(b"Resources").unwrap()).unwrap().clone();
        let font_res = deref_dict(&doc, resources.get(b"Font").unwrap()).unwrap().clone();
        let fallback_ref = font_res.get(&before_name).expect("fallback font resource registered");
        let fallback_dict = deref_dict(&doc, fallback_ref).unwrap();
        assert_eq!(
            fallback_dict.get(b"BaseFont").unwrap().as_name().unwrap().to_vec(),
            b"Helvetica".to_vec()
        );
        assert!(
            !fallback_dict.has(b"FontFile") && !fallback_dict.has(b"FontFile2") && !fallback_dict.has(b"FontFile3"),
            "fallback must be a base-14 standard font — no embedded program"
        );
    }

    /// A replacement needing a genuinely non-Latin1 codepoint (outside every base-14 standard
    /// font's single-byte encoding too) is NOT fallback-fixable — no font swap can render it, so
    /// it must still land in `edits_skipped`, honestly reported, rather than silently
    /// mis-rendering. Documents the real remaining limitation (see FEATURE-2 FINDINGS).
    #[test]
    fn non_latin1_missing_glyph_still_skips_no_fallback_possible() {
        // '☃' (U+2603) is outside any base-14 standard font's encoding — no font swap fixes it.
        let mut doc = write_test_pdf_with_font("Hello World", true);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "Snow☃man".into(),
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 0, "edit must not apply when no fallback can cover it");
        assert_eq!(result.edits_skipped.len(), 1);
        let issue = &result.edits_skipped[0];
        assert_eq!(issue.target, "World");
        assert!(issue.missing_chars.contains(&'☃'), "{:?}", issue.missing_chars);

        let content_text = page_content_text(&mut doc);
        assert!(content_text.contains("World"));
        assert!(!content_text.contains("Snow"));
    }

    /// A replacement that reuses only characters already in the subset must still apply cleanly —
    /// detection should not be a blanket refusal on every embedded-subset font.
    #[test]
    fn embedded_subset_font_allows_replacement_within_covered_glyphs() {
        // "Hello World" covers H,e,l,o, ,W,r,d. A replacement built only from that set should pass.
        let mut doc = write_test_pdf_with_font("Hello World", true);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "Hello".into(), // every char already covered
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1, "{:?}", result.edits_skipped);
        assert!(result.edits_skipped.is_empty());
    }

    /// Build a one-page PDF (base-14 Helvetica, no subset wall) with `lines.len()` separate `Tj`
    /// text-show operators, one per line, stacked down the page — used for occurrence-targeting
    /// tests where several runs share the same literal text.
    fn write_multi_run_page(lines: &[&str]) -> Document {
        let mut doc = Document::with_version("1.5");
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
        });
        let resources_id = doc.add_object(dictionary! { "Font" => dictionary! { "F1" => font_id } });

        let mut content = Content { operations: vec![] };
        content.operations.push(Operation::new("BT", vec![]));
        content.operations.push(Operation::new(
            "Tf",
            vec![Object::Name(b"F1".to_vec()), 24.into()],
        ));
        content
            .operations
            .push(Operation::new("Td", vec![72.into(), 700.into()]));
        for (i, line) in lines.iter().enumerate() {
            if i > 0 {
                content
                    .operations
                    .push(Operation::new("Td", vec![0.into(), (-30).into()]));
            }
            content
                .operations
                .push(Operation::new("Tj", vec![Object::string_literal(*line)]));
        }
        content.operations.push(Operation::new("ET", vec![]));
        let content_bytes = content.encode().unwrap();
        let content_id = doc.add_object(Stream::new(dictionary! {}, content_bytes));

        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Contents" => content_id,
            "Resources" => resources_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
        });
        let pages_id = doc.add_object(dictionary! {
            "Type" => "Pages", "Kids" => vec![page_id.into()], "Count" => 1,
        });
        if let Ok(Object::Dictionary(page_dict)) = doc.get_object_mut(page_id) {
            page_dict.set("Parent", pages_id);
        }
        let catalog_id = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        doc.trailer.set("Root", catalog_id);
        doc
    }

    /// Build a multi-page PDF (base-14 Helvetica) with one `Tj` line of `pages[i]` text on page
    /// `i + 1` — used for page-scoped location resolution tests.
    fn write_multi_page_doc(pages: &[&str]) -> Document {
        let mut doc = Document::with_version("1.5");
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
        });
        let resources_id = doc.add_object(dictionary! { "Font" => dictionary! { "F1" => font_id } });

        let mut page_ids = Vec::new();
        for text in pages {
            let mut content = Content { operations: vec![] };
            content.operations.push(Operation::new("BT", vec![]));
            content.operations.push(Operation::new(
                "Tf",
                vec![Object::Name(b"F1".to_vec()), 24.into()],
            ));
            content
                .operations
                .push(Operation::new("Td", vec![72.into(), 700.into()]));
            content
                .operations
                .push(Operation::new("Tj", vec![Object::string_literal(*text)]));
            content.operations.push(Operation::new("ET", vec![]));
            let content_bytes = content.encode().unwrap();
            let content_id = doc.add_object(Stream::new(dictionary! {}, content_bytes));
            let page_id = doc.add_object(dictionary! {
                "Type" => "Page",
                "Contents" => content_id,
                "Resources" => resources_id,
                "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            });
            page_ids.push(page_id);
        }
        let pages_id = doc.add_object(dictionary! {
            "Type" => "Pages",
            "Kids" => page_ids.iter().map(|id| Object::Reference(*id)).collect::<Vec<_>>(),
            "Count" => page_ids.len() as i64,
        });
        for page_id in &page_ids {
            if let Ok(Object::Dictionary(page_dict)) = doc.get_object_mut(*page_id) {
                page_dict.set("Parent", pages_id);
            }
        }
        let catalog_id = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        doc.trailer.set("Root", catalog_id);
        doc
    }

    fn page_text(doc: &mut Document, page_num: u32) -> String {
        let pages = doc.get_pages();
        let page_id = *pages.get(&page_num).expect("page exists");
        String::from_utf8_lossy(&doc.get_page_content(page_id).unwrap()).into_owned()
    }

    /// The core Feature 1 proof: three separate `Tj` runs share the literal substring "Target".
    /// Editing `occurrence_index` 0, 1, 2 in one call (three distinct located edits) must land each
    /// replacement on its own run and leave the other two run's "Target" text untouched.
    #[test]
    fn occurrence_index_targets_exact_run_not_first_match() {
        let mut doc =
            write_multi_run_page(&["Target one", "Target two", "Target three"]);

        let result = apply_text_edits(
            &mut doc,
            &[
                PdfTextEdit {
                    target: "Target".into(),
                    replacement: "FIRST".into(),
                    location: Some(PdfEditLocation { page: 1, occurrence_index: Some(0), x: None, y: None }),
                },
                PdfTextEdit {
                    target: "Target".into(),
                    replacement: "SECOND".into(),
                    location: Some(PdfEditLocation { page: 1, occurrence_index: Some(1), x: None, y: None }),
                },
                PdfTextEdit {
                    target: "Target".into(),
                    replacement: "THIRD".into(),
                    location: Some(PdfEditLocation { page: 1, occurrence_index: Some(2), x: None, y: None }),
                },
            ],
        )
        .unwrap();

        assert_eq!(result.edits_applied, 3, "{:?}", result.edits_skipped);
        assert!(result.edits_skipped.is_empty());
        assert!(result.edits_not_found.is_empty());

        let text = page_text(&mut doc, 1);
        assert!(text.contains("FIRST one"), "{text}");
        assert!(text.contains("SECOND two"), "{text}");
        assert!(text.contains("THIRD three"), "{text}");
        assert!(!text.contains("Target"), "{text}");
    }

    /// A single located edit targeting only `occurrence_index: 1` must touch exactly that run and
    /// leave the 1st/3rd runs' original text in place.
    #[test]
    fn occurrence_index_leaves_other_occurrences_untouched() {
        let mut doc =
            write_multi_run_page(&["Target one", "Target two", "Target three"]);

        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "Target".into(),
                replacement: "SECOND".into(),
                location: Some(PdfEditLocation { page: 1, occurrence_index: Some(1), x: None, y: None }),
            }],
        )
        .unwrap();

        assert_eq!(result.edits_applied, 1);
        let text = page_text(&mut doc, 1);
        assert!(text.contains("Target one"), "{text}");
        assert!(text.contains("SECOND two"), "{text}");
        assert!(text.contains("Target three"), "{text}");
    }

    /// A located edit naming `page: 2` must resolve against page 2's occurrence, not page 1's
    /// earlier (would-be-first) match — proves location resolution is page-scoped, not just
    /// occurrence-scoped across the whole document.
    #[test]
    fn location_resolves_on_requested_page_not_first_page() {
        let mut doc = write_multi_page_doc(&["Duplicate", "Duplicate"]);

        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "Duplicate".into(),
                replacement: "Found".into(),
                location: Some(PdfEditLocation { page: 2, occurrence_index: Some(0), x: None, y: None }),
            }],
        )
        .unwrap();

        assert_eq!(result.edits_applied, 1);
        assert!(result.edits_skipped.is_empty());
        assert!(result.edits_not_found.is_empty());

        let page1_text = page_text(&mut doc, 1);
        let page2_text = page_text(&mut doc, 2);
        assert!(page1_text.contains("Duplicate"), "page 1 must be untouched: {page1_text}");
        assert!(page2_text.contains("Found"), "{page2_text}");
        assert!(!page2_text.contains("Duplicate"), "{page2_text}");
    }

    /// Back-compat: an edit with `location: None` must keep the original "first still-unsatisfied
    /// match anywhere" behavior even when the document also contains a located edit in the same
    /// call.
    #[test]
    fn no_location_keeps_first_match_anywhere_behavior() {
        let mut doc = write_multi_page_doc(&["Duplicate", "Duplicate"]);

        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "Duplicate".into(),
                replacement: "Found".into(),
                location: None,
            }],
        )
        .unwrap();

        assert_eq!(result.edits_applied, 1);
        let page1_text = page_text(&mut doc, 1);
        let page2_text = page_text(&mut doc, 2);
        assert!(page1_text.contains("Found"), "first match (page 1) should be edited: {page1_text}");
        assert!(page2_text.contains("Duplicate"), "page 2 should be untouched: {page2_text}");
    }
}

// ---------------------------------------------------------------------------------------------
// FONT-SUBSET FINDINGS (honest write-up; see the task report for the full version)
// ---------------------------------------------------------------------------------------------
//
// 1. Base-14 fonts (Helvetica/Times/Courier, no embedded program): never flagged. Any WinAnsi/
//    Latin-1 replacement renders fine with the original font — there is no subset to run out of.
//
// 2. Embedded SUBSET fonts (the common real-world case — Word/InDesign/LaTeX/Chrome all subset):
//    the glyph program only contains outlines for characters the ORIGINAL document used. This
//    module DETECTS the risk via `/FirstChar`, `/LastChar`, and `/Widths` (a code outside the
//    declared range, or an in-range code with a suspicious zero width, gets flagged) but it does
//    NOT parse the embedded TrueType/CFF glyph tables — `lopdf` has no glyph-table parser, and
//    building one (or shelling out to something like `fonttools`/`ttf-parser`+`allsorts`) is a
//    separate, materially larger project. The heuristic can have false negatives (a code marked
//    present with nonzero width that was actually a `.notdef`-mapped placeholder) and rare false
//    positives (a legitimately zero-width combining glyph). It is a real, useful gate — it will
//    catch the common "user retyped a word using a letter that was never in the original text"
//    case — but it is not a substitute for true glyph-table coverage checking.
//
// 3. FEATURE 2 repair path — IMPLEMENTED, pragmatic fallback (re-typeset, not glyph splicing):
//    `ensure_base14_font_resource` + `insert_fallback_font_brackets` re-typeset just the edited
//    run in a base-14 standard font (Helvetica; no `FontFile*`, so every conformant PDF viewer
//    already has it — zero embedding) instead of the original subset font, for exactly the codes a
//    base-14 font's built-in WinAnsiEncoding/StandardEncoding can represent (`code <= 255` —
//    `missing_chars_are_fallback_fixable`). A genuinely non-Latin1 missing char (`code > 255`;
//    Cyrillic/CJK/emoji/etc.) still lands in `edits_skipped`, honestly, because no base-14 font can
//    represent it either.
//
//    Full glyph-table splicing (parse the embedded `FontFile2`/`FontFile3`, pull the missing
//    outline from a fallback font, patch `glyf`/`loca`/`cmap`/`hmtx`/`/Widths` in place, re-embed)
//    was evaluated, not built. Crate availability was NOT the blocker: `write-fonts`/`read-fonts`/
//    `ttf-parser` (the `fontations` project) fetch and compile cleanly under `rightkit cargo check`
//    (confirmed — `write-fonts v0.30.0`, `read-fonts v0.23.2`, `ttf-parser v0.25.1`, all "Checking"
//    green). Two other things were: (a) this repo has no bundled font asset in raw sfnt form to
//    source outlines/whole-font-embed from — the shipped UI fonts are all `.woff2` (would need a
//    brotli-decode step to reach raw glyf/loca), and (b) real correctness for a splice needs several
//    synchronized subsystems in one pass — glyf/loca contour + offset encoding, cmap-code ↔
//    PDF-simple-font-`/Encoding`-`Differences` synchronization (or CIDToGIDMap/`W` array for
//    Type0), `/Widths`/`FirstChar`/`LastChar` extension, and table-directory checksum integrity —
//    each individually bounded, but "too deep for TrueType+CFF+CID in one pass" (the task's own
//    stated fallback trigger) as a whole. The re-typeset fallback needed none of that: base-14
//    fonts carry no program to patch, so there's no glyph table, no checksum, and no CID mapping to
//    get wrong.
//
// 4. CID/Type0 fonts specifically: `FontCoverage::is_subset` (and therefore all of Feature 2) only
//    ever fires for simple fonts (`Type1`/`TrueType`/`MMType1` — see `build_font_coverage_map`).
//    `Type0`/CID fonts are never flagged as subset-risky at all today, so they're not a Feature-2
//    regression surface, but they're also not covered — a Type0 font's own subset-glyph gaps pass
//    through undetected, same as before this feature. Extending detection to Type0 (its own
//    `/DescendantFonts`/`CIDToGIDMap`/`W` shape) is future work, not touched here.
//
// 5. Width/positioning: `/Widths` in a simple font is a flat per-code advance-width table used by
//    the renderer regardless of what we swap in, so a same-length, same-character-set replacement
//    (e.g. "World"→"Hello") looks clean. A replacement with a different rendered width will not
//    reflow surrounding text — content streams are absolute-positioned per Tj/TJ run, not a live
//    layout engine — and will visually overlap or leave a gap unless a caller also recomputes a
//    trailing `Td`/kerning adjustment. Not attempted here. (The Feature 2 fallback font swap has
//    the same caveat: Helvetica's metrics won't exactly match the original subset font's, so a
//    fallback-rendered run may sit very slightly off from where the original font would have laid
//    it out — visually close, not pixel-identical, matching the task's own framing of this path.)
//
// 6. Click-coordinate → operator mapping: PARTIALLY IMPLEMENTED as Feature 1's `x`/`y` location
//    path (`TextState`/`Matrix` track `Tm`/`Td`/`TD`/`T*`/`Tc`/`Tw`/`Tz` and `Tj`/`TJ` advance to
//    give every run a page-space origin), but the primary, robust, and only currently-tested
//    resolution key is `{page, occurrence_index}` — a content-stream-order ordinal, not geometry.
//    The `x`/`y` path does not apply a preceding `cm`/page-rotation CTM (a real limitation for a
//    rotated or transformed page — documented on `PdfEditLocation`), and decoding the operand via
//    the font's `/Encoding`/`ToUnicode` CMap to show real Unicode in a click-mapping UI is still not
//    built (`try_replace_bytes` stays ASCII/byte-level, as before). CID/Type0 fonts are meaningfully
//    harder for both position tracking (multi-byte codes) and glyph-coverage detection (finding 4).
