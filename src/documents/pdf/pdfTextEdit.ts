// Existing-PDF-text editing — pure helpers shared between the interaction hook and its tests.
// Kept dependency-free of pdfjs-dist/tauriBridge so this module is trivial to unit test.
//
// The backend (see src-tauri/src/commands/pdf_text_edit.rs) can target the EXACT clicked run via
// `PdfEditLocation { page, occurrence_index }` instead of "first still-unsatisfied match anywhere
// in the document". `computeOccurrenceIndex` below computes that 0-based index from the clicked
// span's position among same-text spans in the page's text layer — DOM order matches pdf.js's
// content-stream render order, so this lines up with the backend's own operator-scan order.
// `AMBIGUOUS_MATCH_NOTE` is now only relevant when an occurrence index could NOT be computed (e.g.
// the click didn't resolve inside a `[data-page]` text layer) and the edit would fall back to
// first-match-anywhere semantics.
import type { PdfGlyphCoverageIssue } from "../../state/tauriBridge";

/** One text-layer span the user clicked while in "Edit text" mode. */
export interface PdfTextEditSelection {
  page: number;
  /** Exact source string from the clicked span — this is what gets sent as the edit `target`. */
  original: string;
  /** 0-based index of this span among same-text spans on `page`, in DOM/content-stream order —
   *  see `computeOccurrenceIndex`. Undefined only when it couldn't be computed (no `[data-page]`
   *  ancestor / text layer found), in which case the edit falls back to first-match-anywhere. */
  occurrenceIndex?: number;
}

/** 0-based count of how many earlier `.textLayer span` elements within `pageSlot` (in DOM order)
 *  have the exact same `textContent` as `clickedSpan` — i.e. the `occurrence_index` the backend
 *  needs to target this exact run instead of the first match anywhere with that text. Returns 0 if
 *  `clickedSpan` isn't found among `pageSlot`'s text-layer spans (shouldn't happen in practice; the
 *  caller always passes the span it just found the click on). */
export function computeOccurrenceIndex(
  pageSlot: Element,
  clickedSpan: Element,
  text: string,
): number {
  const spans = pageSlot.querySelectorAll(".textLayer span");
  let index = 0;
  for (const span of spans) {
    if (span === clickedSpan) break;
    if (span.textContent === text) index += 1;
  }
  return index;
}

/** Note shown alongside an inline edit affordance only when the clicked span's occurrence index
 *  couldn't be computed: the backend then matches by string alone, so if the same text appears
 *  more than once in the document, the edit lands on the first occurrence found scanning pages in
 *  order — not necessarily the exact span the user clicked. */
export const AMBIGUOUS_MATCH_NOTE =
  "Replaces the first matching occurrence of this text in the document — if it repeats, only the first instance changes.";

/** True when a clicked span's text is a plausible edit target (non-empty after trimming). Empty
 *  or whitespace-only spans (layout artifacts pdf.js sometimes emits) are not editable. */
export function isEditableSpanText(text: string): boolean {
  return text.trim().length > 0;
}

/** Human-readable reason a requested edit could not be applied because of missing glyph coverage
 *  in the page's embedded font. */
export function formatSkipReason(issue: PdfGlyphCoverageIssue): string {
  const chars = issue.missingChars.join(" ");
  const plural = issue.missingChars.length === 1 ? "character" : "characters";
  return (
    `Couldn't apply this edit: the PDF's embedded font ("${issue.fontName}") doesn't include the ` +
    `${plural} ${chars} needed for "${issue.replacement}". Nothing was changed for this text.`
  );
}

/** Human-readable reason an edit's target text was never found (e.g. the page re-rendered with
 *  different text between selecting and applying). */
export function formatNotFoundReason(target: string): string {
  return `Couldn't find "${target}" in the document anymore — no change was made.`;
}
