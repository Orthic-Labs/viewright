//! Existing-text editing in a PDF via `lopdf`.
//!
//! `edit_pdf_text` locates existing `Tj`/`TJ` text-show operators across every page's content
//! stream(s), replaces the first still-unsatisfied edit's target substring per operand it matches,
//! and writes the PDF back through the same atomic write path (`documents::write_bytes`) used by
//! DOCX binary saves. Before applying a replacement it checks whether the current font (tracked via
//! `Tf`) is an embedded subset that plausibly lacks a glyph the replacement needs; when it does, the
//! edit is skipped and reported instead of silently emitting a blank/missing glyph. See the
//! module-end doc comment for the honest limitations of that detection.
//!
//! Not yet wired to the frontend (`src/documents/**`) — that is a separate lane. Click-coordinate →
//! operator mapping is not built; callers must already know the target text to replace.

use std::collections::HashMap;

use base64::Engine;
use lopdf::content::Content;
#[cfg(test)]
use lopdf::content::Operation;
use lopdf::{dictionary, Dictionary, Document, Object, ObjectId, Stream};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::error::ViewRightError;
use crate::path_broker::PathBroker;

use super::common::authorize_existing_for_read;
use crate::error::broker_error;

/// One requested substitution: replace the first occurrence of `target` found (scanning pages in
/// order, then operators within a page) with `replacement`.
#[derive(Debug, Clone, Deserialize)]
pub struct PdfTextEdit {
    pub target: String,
    pub replacement: String,
}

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

    let page_ids: Vec<ObjectId> = doc.get_pages().values().copied().collect();

    for page_id in page_ids {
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

        for op in content.operations.iter_mut() {
            match op.operator.as_str() {
                "Tf" => {
                    if let Some(Object::Name(name)) = op.operands.first() {
                        current_font = Some(name.clone());
                    }
                }
                "Tj" => {
                    if let Some(Object::String(bytes, _fmt)) = op.operands.get_mut(0) {
                        apply_edits_to_operand(
                            bytes,
                            &font_map,
                            current_font.as_deref(),
                            edits,
                            &mut satisfied,
                            &mut edits_applied,
                            &mut edits_skipped,
                            &mut page_changed,
                        );
                    }
                }
                "TJ" => {
                    if let Some(Object::Array(items)) = op.operands.get_mut(0) {
                        for item in items.iter_mut() {
                            if let Object::String(bytes, _fmt) = item {
                                apply_edits_to_operand(
                                    bytes,
                                    &font_map,
                                    current_font.as_deref(),
                                    edits,
                                    &mut satisfied,
                                    &mut edits_applied,
                                    &mut edits_skipped,
                                    &mut page_changed,
                                );
                            }
                        }
                    }
                }
                _ => {}
            }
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
/// that passes the font-coverage check (so multiple edits can land in the same operand).
#[allow(clippy::too_many_arguments)]
fn apply_edits_to_operand(
    bytes: &mut Vec<u8>,
    font_map: &HashMap<Vec<u8>, FontCoverage>,
    current_font: Option<&[u8]>,
    edits: &[PdfTextEdit],
    satisfied: &mut [bool],
    edits_applied: &mut usize,
    edits_skipped: &mut Vec<PdfGlyphCoverageIssue>,
    page_changed: &mut bool,
) {
    for (i, edit) in edits.iter().enumerate() {
        if satisfied[i] {
            continue;
        }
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
        } else {
            satisfied[i] = true;
            edits_skipped.push(PdfGlyphCoverageIssue {
                target: edit.target.clone(),
                replacement: edit.replacement.clone(),
                font_name: coverage.map(|fc| fc.base_font.clone()).unwrap_or_default(),
                missing_chars: missing,
            });
        }
    }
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
                PdfTextEdit { target: "World".into(), replacement: "Ferris".into() },
                PdfTextEdit { target: "Second".into(), replacement: "Third".into() },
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
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1);
        assert!(result.edits_skipped.is_empty());
    }

    /// An embedded subset font whose declared range/widths don't cover the replacement's
    /// characters must be DETECTED and reported, not silently applied to produce a blank glyph.
    #[test]
    fn embedded_subset_font_detects_missing_glyph_and_skips_edit() {
        // Subset built from "Hello World" only covers that character set; 'Q', 'Z', 'X' etc. are
        // outside [FirstChar, LastChar] or fall on the deliberately zero-width unused slot.
        let mut doc = write_test_pdf_with_font("Hello World", true);
        let result = apply_text_edits(
            &mut doc,
            &[PdfTextEdit {
                target: "World".into(),
                replacement: "Quixotic".into(),
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 0, "edit must not apply when glyphs are missing");
        assert_eq!(result.edits_skipped.len(), 1);
        let issue = &result.edits_skipped[0];
        assert_eq!(issue.target, "World");
        assert!(!issue.missing_chars.is_empty(), "should flag at least one missing char");
        assert_eq!(issue.font_name, "ABCDEF+Helvetica");

        // The original text must be untouched since the edit was skipped, not partially applied.
        let content_text = page_content_text(&mut doc);
        assert!(content_text.contains("World"));
        assert!(!content_text.contains("Quixotic"));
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
            }],
        )
        .unwrap();
        assert_eq!(result.edits_applied, 1, "{:?}", result.edits_skipped);
        assert!(result.edits_skipped.is_empty());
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
// 3. Repair path for a genuinely missing glyph (not built here): either (a) parse+patch the
//    embedded font binary to add the missing outline (glyph-table editing — a font-tooling
//    subproject), or (b) fall back to a different, non-subset font for just the edited run and
//    accept a visible font-family mismatch. This module's `PdfGlyphCoverageIssue` gives the caller
//    everything needed to surface either choice to the user; neither repair is implemented.
//
// 4. Width/positioning: `/Widths` in a simple font is a flat per-code advance-width table used by
//    the renderer regardless of what we swap in, so a same-length, same-character-set replacement
//    (e.g. "World"→"Hello") looks clean. A replacement with a different rendered width will not
//    reflow surrounding text — content streams are absolute-positioned per Tj/TJ run, not a live
//    layout engine — and will visually overlap or leave a gap unless a caller also recomputes a
//    trailing `Td`/kerning adjustment. Not attempted here.
//
// 5. Click-coordinate → operator mapping (design sketch, not built): walk each page's content
//    stream tracking the text matrix (Tm/Td/TD/T*/cm) to compute each Tj/TJ run's on-page bounding
//    box (position + accumulated `/Widths`-based glyph advances, honoring font size/Tz/Tc/Tw);
//    hit-test a click against those boxes to pick the owning operator — the same walk
//    `apply_text_edits` already does, but selecting by geometry instead of substring match; decode
//    the operand via the font's `/Encoding`/`ToUnicode` CMap to show real Unicode in the UI (this
//    module's `try_replace_bytes` deliberately skips that, staying ASCII/byte-level); re-encode
//    Unicode back to glyph codes on save (only valid for codes already in the subset — see finding
//    2). Effort: the hit-testing/text-matrix subsystem is multi-day; the encode/decode-via-font
//    layer is another day or two for simple fonts (CID/Type0 fonts meaningfully harder); the
//    font-subset glyph gap (finding 2) has no clean bounded estimate for a full fix — "detect and
//    warn/refuse" (what this module does) is the realistic scope without a much larger investment.
