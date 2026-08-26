// Existing-PDF-text editing — pure helpers shared between the interaction hook and its tests.
// Kept dependency-free of pdfjs-dist/tauriBridge so this module is trivial to unit test.
//
// String-target matching (see src-tauri/src/commands/pdf_text_edit.rs) means a duplicate string
// elsewhere on the page is ambiguous: the backend always replaces the FIRST still-unsatisfied
// match it finds scanning pages in order. This module's `AMBIGUOUS_MATCH_NOTE` is surfaced to the
// user up front so a first-match edit landing on the "wrong" occurrence is never a silent surprise.
import type { PdfGlyphCoverageIssue } from "../../state/tauriBridge";

/** One text-layer span the user clicked while in "Edit text" mode. */
export interface PdfTextEditSelection {
  page: number;
  /** Exact source string from the clicked span — this is what gets sent as the edit `target`. */
  original: string;
}

/** Note shown alongside every inline edit affordance: the backend matches by string, so if the
 *  same text appears more than once on the page, the edit lands on the first occurrence found
 *  scanning pages/operators in order — not necessarily the exact span the user clicked. */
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
