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
//! applying a replacement it decodes through lopdf's resolved font encoding/ToUnicode map, then
//! round-trips the replacement through that encoding. If an embedded subset lacks a needed Western
//! glyph, the affected run uses a style-compatible base-14 WinAnsi fallback; unsupported scripts
//! are skipped and reported instead of silently losing text. See module-end notes for limits.

use std::collections::{HashMap, HashSet};

use base64::Engine;
use lopdf::content::{Content, Operation};
use lopdf::{dictionary, Dictionary, Document, Encoding, Object, ObjectId, Stream};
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
/// Plenty for real ToUnicode CMaps while bounding malicious compressed font streams.
const MAX_FONT_ENCODING_BYTES: usize = 16 * 1024 * 1024;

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
    let mut doc = Document::load_mem(&bytes)
        .map_err(|e| ViewRightError::Other(format!("failed to parse PDF: {e}")))?;

    let result =
        apply_text_edits(&mut doc, &edits).map_err(|e| ViewRightError::Other(e.to_string()))?;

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

        // lopdf 0.44 made `get_page_content` infallible: a stream that fails to decode falls back
        // to its raw bytes, and a page with no content streams yields an empty `Vec`. Either way
        // `Content::decode` below still gets a chance to run (an empty page decodes to zero ops,
        // matching the prior "skip on error" behavior for the case that used to `continue` here).
        let content_data = doc.get_page_content(page_id);
        let mut content = match Content::decode(&content_data) {
            Ok(c) => c,
            Err(_) => continue,
        };

        // Resolve font coverage once per page, into owned data, before touching `doc` mutably.
        let mut font_map = build_font_coverage_map(doc, page_id);
        let mut current_font: Option<Vec<u8>> = None;
        let mut page_changed = false;
        let mut text_state = TextState::new();

        // Resolve a style-compatible base-14 fallback only for a subset-font run that contains a
        // requested target and cannot encode its replacement. This covers Type0/CID fonts without
        // adding unused resources to untouched pages or unrelated fonts.
        let initial_font_encodings = build_font_encoding_map(doc, page_id);
        let fallback_font_names = font_names_requiring_fallback(
            &content,
            &font_map,
            &initial_font_encodings,
            page_num,
            edits,
            &satisfied,
        );
        drop(initial_font_encodings);
        let fallback_specs: Vec<(Vec<u8>, &'static str)> = font_map
            .iter()
            .filter(|(name, fc)| fc.has_subset_tag && fallback_font_names.contains(*name))
            .map(|(name, fc)| (name.clone(), base14_fallback_font(&fc.base_font)))
            .collect();
        let mut fallback_fonts: HashMap<Vec<u8>, Vec<u8>> = HashMap::new();
        for (font_name, base14_name) in fallback_specs {
            if let Some(resource_name) =
                ensure_base14_font_resource(doc, page_id, &font_map, base14_name)
            {
                fallback_fonts.insert(font_name, resource_name);
                // Keep subsequent fallback resource names unique and allow same-style reuse.
                font_map = build_font_coverage_map(doc, page_id);
            }
        }

        // lopdf resolves `/Encoding` + `/ToUnicode` through the active page font. Build this only
        // after adding fallback resources, then drop it before mutating `doc` again below.
        let font_encodings = build_font_encoding_map(doc, page_id);
        // Operator indices (in `content.operations`) whose `Tj`/`TJ` used the fallback font for at
        // least one edit, plus fallback/original resource names and size — consumed by the
        // bracket-insertion pass below.
        let mut fallback_wraps: Vec<(usize, Vec<u8>, f64, Vec<u8>)> = Vec::new();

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
                        let encoding = current_font.as_deref().and_then(|n| font_encodings.get(n));
                        let fallback_font_name =
                            current_font.as_deref().and_then(|n| fallback_fonts.get(n));
                        let advance = compute_bytes_advance(bytes, coverage_font, &text_state);
                        let used_fallback = apply_edits_to_operand(
                            bytes,
                            &font_map,
                            current_font.as_deref(),
                            encoding,
                            fallback_font_name.map(Vec::as_slice),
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
                                fallback_font_name.cloned().unwrap_or_default(),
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
                                    let encoding =
                                        current_font.as_deref().and_then(|n| font_encodings.get(n));
                                    let fallback_font_name =
                                        current_font.as_deref().and_then(|n| fallback_fonts.get(n));
                                    let advance =
                                        compute_bytes_advance(bytes, coverage_font, &text_state);
                                    let used_fallback = apply_edits_to_operand(
                                        bytes,
                                        &font_map,
                                        current_font.as_deref(),
                                        encoding,
                                        fallback_font_name.map(Vec::as_slice),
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
                                    let adj =
                                        -(*n as f64 / 1000.0) * text_state.tfs * text_state.tz;
                                    text_state.advance(adj);
                                }
                                Object::Real(n) => {
                                    let adj =
                                        -(*n as f64 / 1000.0) * text_state.tfs * text_state.tz;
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
                            current_font
                                .as_deref()
                                .and_then(|n| fallback_fonts.get(n))
                                .cloned()
                                .unwrap_or_default(),
                        ));
                    }
                }
                _ => {}
            }
        }

        if !fallback_wraps.is_empty() {
            let original_ops = std::mem::take(&mut content.operations);
            content.operations = insert_fallback_font_brackets(original_ops, &fallback_wraps);
        }

        drop(font_encodings);
        if page_changed {
            let encoded = content
                .encode()
                .map_err(|e| PdfTextEditError::Save(e.to_string()))?;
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
    encoding: Option<&Encoding<'_>>,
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

        let decoded_original =
            encoding.and_then(|enc| Document::decode_text(enc, &original_bytes).ok());
        let target_exists = decoded_original
            .as_deref()
            .map(|text| text_contains(text, &edit.target))
            .unwrap_or_else(|| bytes_contain(&original_bytes, edit.target.as_bytes()));
        if !target_exists {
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

        // Resolved: this edit belongs to this run. The actual replacement bytes are computed
        // below, against the LIVE bytes (which may already carry an earlier, distinct edit's
        // rewrite in this same operand — the whole point of chaining multiple edits through one
        // operand), using whichever encoding matches the font this run will actually render
        // through (decided next). In the rare case a different edit's rewrite already ate this
        // exact substring out from under us, there's nothing sane to apply; leave this edit
        // unsatisfied so it surfaces honestly via `edits_not_found` rather than silently vanishing.
        let coverage = current_font.and_then(|name| font_map.get(name));

        if let Some(enc) = encoding {
            let Some(live_text) = Document::decode_text(enc, bytes).ok() else {
                continue;
            };
            let Some(replaced_text) =
                replace_first_text(&live_text, &edit.target, &edit.replacement)
            else {
                continue;
            };
            let missing = coverage
                .map(|font| coverage_missing_chars(font, &edit.replacement))
                .unwrap_or_default();
            let encoded_in_original = if missing.is_empty() {
                encode_text_round_trip(enc, &replaced_text)
            } else {
                None
            };

            if let Some(encoded) = encoded_in_original {
                *bytes = encoded;
                satisfied[i] = true;
                *edits_applied += 1;
                *page_changed = true;
            } else if fallback_font_name.is_some()
                && missing_chars_are_fallback_fixable(
                    &missing
                        .iter()
                        .copied()
                        .chain(encoding_missing_chars(enc, &replaced_text))
                        .collect::<Vec<_>>(),
                )
            {
                if let Some(encoded) = encode_winansi_text(&replaced_text) {
                    *bytes = encoded;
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
                        missing_chars: edit
                            .replacement
                            .chars()
                            .filter(|c| winansi_byte_for_char(*c).is_none())
                            .collect(),
                    });
                }
            } else {
                satisfied[i] = true;
                edits_skipped.push(PdfGlyphCoverageIssue {
                    target: edit.target.clone(),
                    replacement: edit.replacement.clone(),
                    font_name: coverage.map(|fc| fc.base_font.clone()).unwrap_or_default(),
                    missing_chars: if missing.is_empty() {
                        encoding_missing_chars(enc, &edit.replacement)
                    } else {
                        missing
                    },
                });
            }
            continue;
        }

        let missing = coverage
            .map(|fc| coverage_missing_chars(fc, &edit.replacement))
            .unwrap_or_default();

        if missing.is_empty() {
            // Normal path: still the original subset/base-14 font, so bytes are `replacement`'s
            // raw UTF-8 bytes — matches this module's existing ASCII-byte-equals-char assumption
            // for simple fonts (see `try_replace_bytes`'s doc comment).
            let Some(new_bytes) = try_replace_bytes(bytes, &edit.target, &edit.replacement) else {
                continue;
            };
            *bytes = new_bytes;
            satisfied[i] = true;
            *edits_applied += 1;
            *page_changed = true;
        } else if fallback_font_name.is_some() && missing_chars_are_fallback_fixable(&missing) {
            // FEATURE 2: every flagged char is representable by WinAnsiEncoding/CP1252 (ASCII,
            // the direct 0xA0-0xFF Latin-1 range, or one of the 0x80-0x9F specials — smart quotes,
            // en/em dash, œ/Œ, €, …, etc. — see `winansi_byte_for_char`). Re-typeset this whole run
            // in `fallback_font_name` (a base-14 font whose resource dict is given an explicit
            // `/Encoding /WinAnsiEncoding` by `ensure_base14_font_resource`) instead of skipping.
            // The caller brackets this run's operator with `Tf` swaps once it sees `used_fallback`.
            // CRITICAL: unlike the normal path, the replacement bytes here must be the actual
            // single-byte WinAnsi CODES (`try_replace_bytes_winansi`), not `replacement`'s raw
            // UTF-8 bytes — a curly quote's UTF-8 encoding is 3 bytes and would render as mojibake
            // (or nothing) through a single-byte WinAnsiEncoding font. See FEATURE-2 FINDINGS at
            // the module end for exactly what this still can't cover (real non-Latin1: Cyrillic,
            // CJK, emoji, etc. — those have no WinAnsi byte at all — and CID/Type0 fonts).
            let Some(new_bytes) = try_replace_bytes_winansi(bytes, &edit.target, &edit.replacement)
            else {
                continue;
            };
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

/// A base-14 standard font, rendered through an explicit `/Encoding /WinAnsiEncoding` (see
/// `ensure_base14_font_resource`), can represent exactly WinAnsiEncoding/CP1252's repertoire — NOT
/// simply "codepoint <= 255". WinAnsi's `0x80..=0x9F` byte range departs from plain Latin-1: CP1252
/// assigns those bytes to printable characters (curly quotes, en/em dash, œ/Œ, €, …, etc., all with
/// Unicode codepoints in the `0x2000+` range, i.e. > 255) that Latin-1 leaves as C1 control codes.
/// A missing-glyph set is fallback-fixable only if every flagged char has a WinAnsi byte at all —
/// see `winansi_byte_for_char`. Real non-Latin1 text (Cyrillic, CJK, emoji, etc.) has none, and
/// genuinely needs CID/Type0 font support this module doesn't have. See FEATURE-2 FINDINGS at the
/// module end.
fn missing_chars_are_fallback_fixable(missing: &[char]) -> bool {
    !missing.is_empty() && missing.iter().all(|c| winansi_byte_for_char(*c).is_some())
}

/// Reverse (Unicode → single byte) map for exactly the `0x80..=0x9F` range of WinAnsiEncoding/
/// CP1252, where it departs from plain Latin-1/ISO-8859-1 (which leaves those codes as unprintable
/// C1 controls; CP1252 repurposes them for curly quotes, dashes, ligatures, and similar Western
/// typography that Latin-1 has no room for). The six codes CP1252 leaves undefined in this range
/// (`0x81`, `0x8D`, `0x8F`, `0x90`, `0x9D`) are intentionally absent — see `winansi_byte_for_char`.
const WINANSI_HIGH_SPECIALS: &[(u8, char)] = &[
    (0x80, '\u{20AC}'), // €
    (0x82, '\u{201A}'), // ‚
    (0x83, '\u{0192}'), // ƒ
    (0x84, '\u{201E}'), // „
    (0x85, '\u{2026}'), // …
    (0x86, '\u{2020}'), // †
    (0x87, '\u{2021}'), // ‡
    (0x88, '\u{02C6}'), // ˆ
    (0x89, '\u{2030}'), // ‰
    (0x8A, '\u{0160}'), // Š
    (0x8B, '\u{2039}'), // ‹
    (0x8C, '\u{0152}'), // Œ
    (0x8E, '\u{017D}'), // Ž
    (0x91, '\u{2018}'), // '
    (0x92, '\u{2019}'), // '
    (0x93, '\u{201C}'), // "
    (0x94, '\u{201D}'), // "
    (0x95, '\u{2022}'), // •
    (0x96, '\u{2013}'), // –
    (0x97, '\u{2014}'), // —
    (0x98, '\u{02DC}'), // ˜
    (0x99, '\u{2122}'), // ™
    (0x9A, '\u{0161}'), // š
    (0x9B, '\u{203A}'), // ›
    (0x9C, '\u{0153}'), // œ
    (0x9E, '\u{017E}'), // ž
    (0x9F, '\u{0178}'), // Ÿ
];

/// Encode `c` to its WinAnsiEncoding/CP1252 single byte, or `None` if `c` has no representation in
/// that encoding at all (real non-Latin1 text, or one of the six codes CP1252 leaves undefined).
/// `0x20..=0x7E` is plain ASCII; `0xA0..=0xFF` matches Latin-1/Unicode 1:1; `0x80..=0x9F` is the
/// CP1252-specific special-character block in `WINANSI_HIGH_SPECIALS`.
fn winansi_byte_for_char(c: char) -> Option<u8> {
    let code = c as u32;
    if (0x20..=0x7E).contains(&code) || (0xA0..=0xFF).contains(&code) {
        return Some(code as u8);
    }
    WINANSI_HIGH_SPECIALS
        .iter()
        .find(|(_, ch)| *ch == c)
        .map(|(byte, _)| *byte)
}

/// Like `try_replace_bytes`, but encodes `replacement` via [`winansi_byte_for_char`] instead of
/// taking its raw UTF-8 bytes. Used by the Feature 2 fallback path, once every replacement char has
/// already been confirmed WinAnsi-representable via `missing_chars_are_fallback_fixable`, so a
/// curly quote/dash/ligature/etc. lands as its correct single CP1252 byte instead of a multi-byte
/// UTF-8 sequence a single-byte WinAnsiEncoding font would render as mojibake (or as nothing).
/// `target` matching stays byte-literal (unchanged from `try_replace_bytes`) — this only changes
/// how the REPLACEMENT is encoded. Returns `None` if `target` isn't found, or defensively if
/// `replacement` turns out to contain a char `winansi_byte_for_char` can't encode (callers should
/// have already verified this; this just avoids ever emitting a wrong/garbage byte instead).
fn try_replace_bytes_winansi(bytes: &[u8], target: &str, replacement: &str) -> Option<Vec<u8>> {
    let target_bytes = target.as_bytes();
    let pos = bytes
        .windows(target_bytes.len().max(1))
        .position(|w| w == target_bytes)?;

    let mut replacement_bytes = Vec::with_capacity(replacement.len());
    for c in replacement.chars() {
        replacement_bytes.push(winansi_byte_for_char(c)?);
    }

    let mut out = Vec::with_capacity(bytes.len() - target_bytes.len() + replacement_bytes.len());
    out.extend_from_slice(&bytes[..pos]);
    out.extend_from_slice(&replacement_bytes);
    out.extend_from_slice(&bytes[pos + target_bytes.len()..]);
    Some(out)
}

fn text_contains(text: &str, target: &str) -> bool {
    !target.is_empty() && text.contains(target)
}

fn replace_first_text(text: &str, target: &str, replacement: &str) -> Option<String> {
    if target.is_empty() {
        return None;
    }
    let pos = text.find(target)?;
    let mut out = String::with_capacity(text.len() - target.len() + replacement.len());
    out.push_str(&text[..pos]);
    out.push_str(replacement);
    out.push_str(&text[pos + target.len()..]);
    Some(out)
}

/// Encode through the source font only when decoding the result produces exactly the requested
/// Unicode text. lopdf intentionally drops unmappable characters; accepting that output would turn
/// a successful edit into silent text loss.
fn encode_text_round_trip(encoding: &Encoding<'_>, text: &str) -> Option<Vec<u8>> {
    let encoded = Document::encode_text(encoding, text);
    let decoded = Document::decode_text(encoding, &encoded).ok()?;
    (decoded == text).then_some(encoded)
}

fn encoding_missing_chars(encoding: &Encoding<'_>, text: &str) -> Vec<char> {
    text.chars()
        .filter(|c| {
            let value = c.to_string();
            encode_text_round_trip(encoding, &value).is_none()
        })
        .collect()
}

fn encode_winansi_text(text: &str) -> Option<Vec<u8>> {
    text.chars().map(winansi_byte_for_char).collect()
}

fn build_font_encoding_map<'a>(
    doc: &'a Document,
    page_id: ObjectId,
) -> HashMap<Vec<u8>, Encoding<'a>> {
    let Ok(fonts) = doc.get_page_fonts(page_id) else {
        return HashMap::new();
    };
    fonts
        .into_iter()
        .filter_map(|(name, font)| {
            font.get_font_encoding_with_limit(doc, MAX_FONT_ENCODING_BYTES)
                .ok()
                .map(|encoding| (name, encoding))
        })
        .collect()
}

fn font_names_requiring_fallback(
    content: &Content,
    font_map: &HashMap<Vec<u8>, FontCoverage>,
    font_encodings: &HashMap<Vec<u8>, Encoding<'_>>,
    page_num: u32,
    edits: &[PdfTextEdit],
    satisfied: &[bool],
) -> HashSet<Vec<u8>> {
    let mut current_font: Option<Vec<u8>> = None;
    let mut names = HashSet::new();

    let mut inspect = |bytes: &[u8], current_font: Option<&[u8]>| {
        let Some(font_name) = current_font else {
            return;
        };
        let coverage = font_map.get(font_name);
        let encoding = font_encodings.get(font_name);
        let needs_fallback = edits.iter().enumerate().any(|(index, edit)| {
            if satisfied.get(index).copied().unwrap_or(false)
                || edit
                    .location
                    .as_ref()
                    .is_some_and(|location| location.page != page_num)
            {
                return false;
            }

            if let Some(enc) = encoding {
                return Document::decode_text(enc, bytes).ok().is_some_and(|text| {
                    replace_first_text(&text, &edit.target, &edit.replacement).is_some_and(
                        |replaced| {
                            encode_text_round_trip(enc, &replaced).is_none()
                                || coverage
                                    .map(|font| coverage_missing_chars(font, &edit.replacement))
                                    .is_some_and(|missing| {
                                        missing_chars_are_fallback_fixable(&missing)
                                    })
                        },
                    )
                });
            }

            bytes_contain(bytes, edit.target.as_bytes())
                && coverage
                    .map(|font| coverage_missing_chars(font, &edit.replacement))
                    .is_some_and(|missing| missing_chars_are_fallback_fixable(&missing))
        });

        if needs_fallback {
            names.insert(font_name.to_vec());
        }
    };

    for op in &content.operations {
        match op.operator.as_str() {
            "Tf" => {
                if let Some(Object::Name(name)) = op.operands.first() {
                    current_font = Some(name.clone());
                }
            }
            "Tj" => {
                if let Some(Object::String(bytes, _)) = op.operands.first() {
                    inspect(bytes, current_font.as_deref());
                }
            }
            "TJ" => {
                if let Some(Object::Array(items)) = op.operands.first() {
                    for item in items {
                        if let Object::String(bytes, _) = item {
                            inspect(bytes, current_font.as_deref());
                        }
                    }
                }
            }
            _ => {}
        }
    }

    names
}

fn base14_fallback_font(base_font: &str) -> &'static str {
    let family = base_font
        .split_once('+')
        .map(|(_, family)| family)
        .unwrap_or(base_font)
        .to_ascii_lowercase();
    let bold = family.contains("bold");
    let italic = family.contains("italic") || family.contains("oblique");
    let serif = ["cambria", "georgia", "garamond", "times", "serif"]
        .iter()
        .any(|hint| family.contains(hint));

    match (serif, bold, italic) {
        (true, true, true) => "Times-BoldItalic",
        (true, true, false) => "Times-Bold",
        (true, false, true) => "Times-Italic",
        (true, false, false) => "Times-Roman",
        (false, true, true) => "Helvetica-BoldOblique",
        (false, true, false) => "Helvetica-Bold",
        (false, false, true) => "Helvetica-Oblique",
        (false, false, false) => "Helvetica",
    }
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
    const IDENTITY: Matrix = Matrix {
        a: 1.0,
        b: 0.0,
        c: 0.0,
        d: 1.0,
        e: 0.0,
        f: 0.0,
    };

    fn translation(tx: f64, ty: f64) -> Matrix {
        Matrix {
            a: 1.0,
            b: 0.0,
            c: 0.0,
            d: 1.0,
            e: tx,
            f: ty,
        }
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
        Some(Matrix {
            a: *a,
            b: *b,
            c: *c,
            d: *d,
            e: *e,
            f: *f,
        })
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
    /// Any PDF-spec subset tag, including Type0/CID fonts. These fonts may decode through
    /// `/ToUnicode` while still lacking glyphs required by a replacement.
    has_subset_tag: bool,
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
            && base_font.as_bytes()[..6]
                .iter()
                .all(|b| b.is_ascii_uppercase());

        let embedded = font_dict
            .get(b"FontDescriptor")
            .ok()
            .and_then(|o| deref_dict(doc, o))
            .map(|desc| desc.has(b"FontFile") || desc.has(b"FontFile2") || desc.has(b"FontFile3"))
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
                has_subset_tag,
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
    wraps: &[(usize, Vec<u8>, f64, Vec<u8>)],
) -> Vec<Operation> {
    let mut out = Vec::with_capacity(operations.len() + wraps.len() * 2);
    let mut wrap_iter = wraps.iter().peekable();

    for (idx, op) in operations.into_iter().enumerate() {
        if let Some((wrap_idx, orig_font, orig_size, fallback_name)) = wrap_iter.peek() {
            if *wrap_idx == idx {
                out.push(Operation::new(
                    "Tf",
                    vec![
                        Object::Name(fallback_name.clone()),
                        Object::Real(*orig_size as f32),
                    ],
                ));
                out.push(op);
                out.push(Operation::new(
                    "Tf",
                    vec![
                        Object::Name(orig_font.clone()),
                        Object::Real(*orig_size as f32),
                    ],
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
/// and every conformant PDF viewer already has it built in), explicitly encoded
/// `/Encoding /WinAnsiEncoding` (required for `try_replace_bytes_winansi`'s high-byte specials —
/// curly quotes, dashes, œ, etc. — to actually render as those characters instead of whatever a
/// base-14 font's default StandardEncoding maps those codes to), returning the resource name to
/// use in a `Tf` operator.
///
/// Reuses an existing entry this function itself already created (its name starts with
/// `"VRFallback"`, this function's own reserved prefix) where one exists on the page, so repeated
/// fallback edits on one page don't keep adding duplicate font resources. Deliberately does NOT
/// reuse an arbitrary pre-existing base-14 resource the source document itself declared (even one
/// that already matches `base_font_name`) — `FontCoverage` doesn't track `/Encoding`, so this has
/// no way to confirm a document-authored resource is WinAnsiEncoding rather than StandardEncoding
/// or something else, and getting that wrong would silently mis-render every high-byte special.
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
    if let Some((name, _)) = font_map.iter().find(|(name, fc)| {
        !fc.is_subset && fc.base_font == base_font_name && name.starts_with(b"VRFallback")
    }) {
        return Some(name.clone());
    }

    let font_obj_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => Object::Name(base_font_name.as_bytes().to_vec()),
        "Encoding" => "WinAnsiEncoding",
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
        let mut chars: Vec<u8> = text
            .bytes()
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .collect();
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

    fn write_identity_h_subset_test_pdf() -> Document {
        let mut doc = Document::with_version("1.4");
        let font_file_id = doc_add_empty_stream(&mut doc);
        let descriptor_id = doc.add_object(dictionary! {
            "Type" => "FontDescriptor",
            "FontName" => "MUFUZY+Georgia-Bold",
            "Flags" => 32,
            "FontFile2" => font_file_id,
        });
        let descendant_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "CIDFontType2",
            "BaseFont" => "MUFUZY+Georgia-Bold",
            "CIDSystemInfo" => dictionary! {
                "Registry" => Object::string_literal("Adobe"),
                "Ordering" => Object::string_literal("Identity"),
                "Supplement" => 0,
            },
            "FontDescriptor" => descriptor_id,
        });
        let cmap = br#"/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
13 beginbfchar
<0003> <0020>
<000f> <002c>
<0011> <002e>
<0024> <0041>
<0026> <0043>
<002c> <0049>
<002f> <004c>
<0032> <004f>
<0035> <0052>
<0036> <0053>
<0037> <0054>
<0038> <0055>
<003c> <0059>
endbfchar
6 beginbfchar
<0048> <0065>
<004f> <006c>
<0052> <006f>
<0056> <0073>
<0058> <0075>
<0059> <0076>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end
"#;
        let to_unicode_id = doc.add_object(Stream::new(dictionary! {}, cmap.to_vec()));
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type0",
            "BaseFont" => "MUFUZY+Georgia-Bold",
            "Encoding" => "Identity-H",
            "DescendantFonts" => vec![Object::Reference(descendant_id)],
            "ToUnicode" => Object::Reference(to_unicode_id),
        });
        let resources_id = doc.add_object(dictionary! {
            "Font" => dictionary! { "F1" => font_id },
        });
        let source_bytes = vec![
            0x00, 0x26, 0x00, 0x24, 0x00, 0x35, 0x00, 0x03, 0x00, 0x3c, 0x00, 0x32, 0x00, 0x38,
            0x00, 0x03, 0x00, 0x2f, 0x00, 0x2c, 0x00, 0x36, 0x00, 0x37, 0x00, 0x11,
        ];
        let content = Content {
            operations: vec![
                Operation::new("BT", vec![]),
                Operation::new(
                    "Tf",
                    vec![Object::Name(b"F1".to_vec()), Object::Integer(48)],
                ),
                Operation::new("Td", vec![Object::Integer(72), Object::Integer(400)]),
                Operation::new(
                    "Tj",
                    vec![Object::String(
                        source_bytes,
                        lopdf::StringFormat::Hexadecimal,
                    )],
                ),
                Operation::new("ET", vec![]),
            ],
        };
        let content_id = doc.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Contents" => content_id,
            "Resources" => resources_id,
            "MediaBox" => vec![0.into(), 0.into(), 960.into(), 540.into()],
        });
        let pages_id = doc.add_object(dictionary! {
            "Type" => "Pages",
            "Kids" => vec![Object::Reference(page_id)],
            "Count" => 1,
        });
        if let Ok(Object::Dictionary(page)) = doc.get_object_mut(page_id) {
            page.set("Parent", pages_id);
        }
        let catalog_id = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        doc.trailer.set("Root", catalog_id);
        doc
    }

    fn page_content_text(doc: &mut Document) -> String {
        let pages = doc.get_pages();
        let page_id = *pages.get(&1).expect("page 1 exists");
        String::from_utf8_lossy(&doc.get_page_content(page_id)).into_owned()
    }

    /// Decode page 1's content stream and return the raw operand bytes of the first `Tj` whose
    /// operand contains `needle`. Unlike `page_content_text` (which lossily replaces any byte
    /// sequence that isn't valid UTF-8 — exactly what a single high WinAnsi byte like `0x92` is —
    /// with U+FFFD), this exposes the actual bytes so a test can assert the precise WinAnsi
    /// encoding landed, not just "some text changed".
    fn find_tj_operand_bytes(doc: &mut Document, needle: &[u8]) -> Vec<u8> {
        let pages = doc.get_pages();
        let page_id = *pages.get(&1).expect("page 1 exists");
        let content_data = doc.get_page_content(page_id);
        let content = Content::decode(&content_data).unwrap();
        content
            .operations
            .iter()
            .find_map(|op| match (op.operator.as_str(), op.operands.first()) {
                ("Tj", Some(Object::String(b, _)))
                    if b.windows(needle.len().max(1)).any(|w| w == needle) =>
                {
                    Some(b.clone())
                }
                _ => None,
            })
            .unwrap_or_else(|| panic!("no Tj operand containing {needle:02x?} found"))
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
        doc.save_to(&mut buf)
            .expect("save edited document to buffer");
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

    #[test]
    fn edits_identity_h_text_and_falls_back_when_subset_lacks_replacement_glyph() {
        let mut doc = write_identity_h_subset_test_pdf();
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "CAR YOU LIST.".into(),
                replacement: "CAR YOU LIST, you lose".into(),
                location: Some(PdfEditLocation {
                    page: 1,
                    occurrence_index: Some(0),
                    x: None,
                    y: None,
                }),
            }],
        )
        .unwrap();

        assert_eq!(result.edits_applied, 1);
        assert!(result.edits_not_found.is_empty());
        assert!(result.edits_skipped.is_empty());

        let page_id = doc.get_pages()[&1];
        let content = Content::decode(&doc.get_page_content(page_id)).unwrap();
        assert!(content.operations.iter().any(|op| {
            op.operator == "Tj"
                && matches!(op.operands.first(), Some(Object::String(bytes, _)) if bytes == b"CAR YOU LIST, you lose")
        }));
        assert!(content.operations.windows(3).any(|ops| {
            ops[0].operator == "Tf"
                && matches!(ops[0].operands.first(), Some(Object::Name(name)) if name.starts_with(b"VRFallback"))
                && ops[1].operator == "Tj"
                && ops[2].operator == "Tf"
        }));
    }

    /// TJ arrays (kerned/positioned runs — what most real PDF generators emit instead of plain Tj)
    /// must be handled, and multiple distinct edits in one document must all land.
    #[test]
    fn replaces_text_inside_tj_array_and_handles_multiple_edits() {
        let mut doc = Document::with_version("1.5");
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
        });
        let resources_id =
            doc.add_object(dictionary! { "Font" => dictionary! { "F1" => font_id } });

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
        content.operations.push(Operation::new(
            "Tj",
            vec![Object::string_literal("Second Line")],
        ));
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
                PdfTextEdit {
                    target: "World".into(),
                    replacement: "Ferris".into(),
                    location: None,
                },
                PdfTextEdit {
                    target: "Second".into(),
                    replacement: "Third".into(),
                    location: None,
                },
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
        let content_data = doc.get_page_content(page_id);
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

        assert_eq!(
            ops[edited_idx - 1].operator,
            "Tf",
            "must swap font immediately before the run"
        );
        let before_name = match &ops[edited_idx - 1].operands[0] {
            Object::Name(n) => n.clone(),
            other => panic!("expected Tf's first operand to be a Name, got {other:?}"),
        };
        assert_ne!(
            before_name,
            b"F1".to_vec(),
            "must swap OFF the original subset font"
        );

        assert_eq!(
            ops[edited_idx + 1].operator,
            "Tf",
            "must restore font immediately after the run"
        );
        let after_name = match &ops[edited_idx + 1].operands[0] {
            Object::Name(n) => n.clone(),
            other => panic!("expected Tf's first operand to be a Name, got {other:?}"),
        };
        assert_eq!(
            after_name,
            b"F1".to_vec(),
            "must restore the original font after the run"
        );

        // The fallback resource must resolve to a real base-14 Helvetica font dictionary — no
        // `FontFile*`, so every conformant PDF viewer already has it built in (no embedding, no
        // glyph-table surgery needed).
        let page_dict = doc.get_object(page_id).unwrap().as_dict().unwrap();
        let resources = deref_dict(&doc, page_dict.get(b"Resources").unwrap())
            .unwrap()
            .clone();
        let font_res = deref_dict(&doc, resources.get(b"Font").unwrap())
            .unwrap()
            .clone();
        let fallback_ref = font_res
            .get(&before_name)
            .expect("fallback font resource registered");
        let fallback_dict = deref_dict(&doc, fallback_ref).unwrap();
        assert_eq!(
            fallback_dict
                .get(b"BaseFont")
                .unwrap()
                .as_name()
                .unwrap()
                .to_vec(),
            b"Helvetica".to_vec()
        );
        assert!(
            !fallback_dict.has(b"FontFile")
                && !fallback_dict.has(b"FontFile2")
                && !fallback_dict.has(b"FontFile3"),
            "fallback must be a base-14 standard font — no embedded program"
        );
        assert_eq!(
            fallback_dict
                .get(b"Encoding")
                .unwrap()
                .as_name()
                .unwrap()
                .to_vec(),
            b"WinAnsiEncoding".to_vec(),
            "fallback must declare WinAnsiEncoding so high-byte specials (curly quotes, dashes, \
             ligatures, etc.) render as intended rather than through default StandardEncoding"
        );
    }

    /// FEATURE 2 / WinAnsi fix: a right single quotation mark (`'`, U+2019) has codepoint > 255
    /// but IS representable by WinAnsiEncoding/CP1252 (byte `0x92`) — must apply via fallback, and
    /// critically must land as that single WinAnsi byte, not `'`'s 3-byte UTF-8 encoding (which a
    /// single-byte simple font would render as mojibake or nothing).
    #[test]
    fn winansi_smart_quote_applies_via_fallback_with_correct_byte() {
        let mut doc = write_test_pdf_with_font("Hello World", true);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "\u{2019}".into(),
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1, "{:?}", result.edits_skipped);
        assert!(result.edits_skipped.is_empty());

        let operand = find_tj_operand_bytes(&mut doc, &[0x92]);
        assert_eq!(
            operand,
            b"Hello \x92".to_vec(),
            "U+2019 must encode as WinAnsi byte 0x92, not its 3-byte UTF-8 form"
        );
    }

    /// FEATURE 2 / WinAnsi fix: an em dash (`—`, U+2014) — WinAnsi byte `0x97`.
    #[test]
    fn winansi_em_dash_applies_via_fallback_with_correct_byte() {
        let mut doc = write_test_pdf_with_font("Hello World", true);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "\u{2014}".into(),
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1, "{:?}", result.edits_skipped);
        assert!(result.edits_skipped.is_empty());

        let operand = find_tj_operand_bytes(&mut doc, &[0x97]);
        assert_eq!(
            operand,
            b"Hello \x97".to_vec(),
            "U+2014 must encode as WinAnsi byte 0x97, not its 3-byte UTF-8 form"
        );
    }

    /// FEATURE 2 / WinAnsi fix: the œ ligature (U+0153) — WinAnsi byte `0x9C`.
    #[test]
    fn winansi_oe_ligature_applies_via_fallback_with_correct_byte() {
        let mut doc = write_test_pdf_with_font("Hello World", true);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "\u{0153}".into(),
                location: None,
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1, "{:?}", result.edits_skipped);
        assert!(result.edits_skipped.is_empty());

        let operand = find_tj_operand_bytes(&mut doc, &[0x9C]);
        assert_eq!(
            operand,
            b"Hello \x9C".to_vec(),
            "U+0153 must encode as WinAnsi byte 0x9C, not its 2-byte UTF-8 form"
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
        assert_eq!(
            result.edits_applied, 0,
            "edit must not apply when no fallback can cover it"
        );
        assert_eq!(result.edits_skipped.len(), 1);
        let issue = &result.edits_skipped[0];
        assert_eq!(issue.target, "World");
        assert!(
            issue.missing_chars.contains(&'☃'),
            "{:?}",
            issue.missing_chars
        );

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
        let resources_id =
            doc.add_object(dictionary! { "Font" => dictionary! { "F1" => font_id } });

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
        let resources_id =
            doc.add_object(dictionary! { "Font" => dictionary! { "F1" => font_id } });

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
        String::from_utf8_lossy(&doc.get_page_content(page_id)).into_owned()
    }

    /// The core Feature 1 proof: three separate `Tj` runs share the literal substring "Target".
    /// Editing `occurrence_index` 0, 1, 2 in one call (three distinct located edits) must land each
    /// replacement on its own run and leave the other two run's "Target" text untouched.
    #[test]
    fn occurrence_index_targets_exact_run_not_first_match() {
        let mut doc = write_multi_run_page(&["Target one", "Target two", "Target three"]);

        let result = apply_text_edits(
            &mut doc,
            &[
                PdfTextEdit {
                    target: "Target".into(),
                    replacement: "FIRST".into(),
                    location: Some(PdfEditLocation {
                        page: 1,
                        occurrence_index: Some(0),
                        x: None,
                        y: None,
                    }),
                },
                PdfTextEdit {
                    target: "Target".into(),
                    replacement: "SECOND".into(),
                    location: Some(PdfEditLocation {
                        page: 1,
                        occurrence_index: Some(1),
                        x: None,
                        y: None,
                    }),
                },
                PdfTextEdit {
                    target: "Target".into(),
                    replacement: "THIRD".into(),
                    location: Some(PdfEditLocation {
                        page: 1,
                        occurrence_index: Some(2),
                        x: None,
                        y: None,
                    }),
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
        let mut doc = write_multi_run_page(&["Target one", "Target two", "Target three"]);

        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "Target".into(),
                replacement: "SECOND".into(),
                location: Some(PdfEditLocation {
                    page: 1,
                    occurrence_index: Some(1),
                    x: None,
                    y: None,
                }),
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
                location: Some(PdfEditLocation {
                    page: 2,
                    occurrence_index: Some(0),
                    x: None,
                    y: None,
                }),
            }],
        )
        .unwrap();

        assert_eq!(result.edits_applied, 1);
        assert!(result.edits_skipped.is_empty());
        assert!(result.edits_not_found.is_empty());

        let page1_text = page_text(&mut doc, 1);
        let page2_text = page_text(&mut doc, 2);
        assert!(
            page1_text.contains("Duplicate"),
            "page 1 must be untouched: {page1_text}"
        );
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
        assert!(
            page1_text.contains("Found"),
            "first match (page 1) should be edited: {page1_text}"
        );
        assert!(
            page2_text.contains("Duplicate"),
            "page 2 should be untouched: {page2_text}"
        );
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
//    `ensure_base14_font_resource` + `insert_fallback_font_brackets` re-typeset just the edited run
//    in a style-compatible base-14 standard font (Times or Helvetica variant, given an explicit
//    `/Encoding /WinAnsiEncoding` — no `FontFile*`, so every conformant PDF viewer has it) instead of the
//    original subset font, for exactly the repertoire WinAnsiEncoding/CP1252 can represent —
//    `winansi_byte_for_char`/`missing_chars_are_fallback_fixable`. That is NOT simply "codepoint <=
//    255": CP1252's `0x80..=0x9F` byte range departs from plain Latin-1 by assigning those bytes to
//    printable Western-typography characters — smart/curly quotes ‘’“”, en/em dash –—, the œ/Œ
//    ligature, €, …, †, ‡, ‰, Š/š, Ž/ž, Ÿ, ƒ, ˆ, ˜, •, ‹/› — whose Unicode codepoints are all > 255
//    (`WINANSI_HIGH_SPECIALS` is the reverse map). Those bytes are genuinely representable by a
//    WinAnsiEncoding-declared base-14 font despite the high codepoint, so they're now
//    fallback-fixable too, encoded via `try_replace_bytes_winansi` (NOT `replacement`'s raw UTF-8
//    bytes — critical, since e.g. œ's UTF-8 encoding is 2 bytes and would render as mojibake through
//    a single-byte simple font; the correct single WinAnsi byte for œ is `0x9C`). A genuinely
//    non-Latin1 missing char (real Cyrillic/CJK/emoji/etc., or one of the six codes CP1252 leaves
//    undefined at `0x81`/`0x8D`/`0x8F`/`0x90`/`0x9D`) still lands in `edits_skipped`, honestly,
//    because no base-14 font — under any encoding — can represent it at all.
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
// 4. CID/Type0 matching: lopdf's `get_font_encoding` + `decode_text` resolves `/Encoding` and
//    `/ToUnicode`, so multi-byte Identity-H operands are matched as Unicode instead of raw bytes.
//    `encode_text` is accepted only after an exact decode round-trip because lopdf omits unmapped
//    characters. A subset-tagged Type0 run that cannot round-trip uses the same Western base-14
//    fallback as simple fonts. Full non-Western font embedding remains out of scope.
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
//    rotated or transformed page — documented on `PdfEditLocation`). Text matching now decodes
//    `/Encoding`/`ToUnicode`; coordinate advance remains byte-based, so geometry targeting of
//    multi-byte CID/Type0 runs is approximate. `{page, occurrence_index}` remains robust.
