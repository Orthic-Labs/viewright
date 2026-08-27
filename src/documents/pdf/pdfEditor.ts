// Stage 1 PDF editing — pure helpers shared between the toolbar and usePdfEditor. Kept dependency-
// free of pdfjs-dist's class exports (those are only imported where the real UIManager is built) so
// this module is trivial to unit test.

/** The editor tools this app exposes. "none" means the pure viewer (no AnnotationEditorLayer
 *  active) — the default, matching the view-first invariant. Values mirror pdf.js's own
 *  AnnotationEditorType numeric enum (kept here as a stable, decoupled mapping — see
 *  ANNOTATION_EDITOR_TYPE below — so this file doesn't need the real pdfjs-dist import to be
 *  unit-tested). */
export type PdfEditorMode = "none" | "freeText" | "ink" | "highlight" | "stamp";

/** Mirrors pdfjs-dist's `AnnotationEditorType` numeric values (checked against
 *  node_modules/pdfjs-dist 6.2.108). Declared locally so pure helpers below don't need to import
 *  the real (heavy) pdfjs-dist module. usePdfEditor.ts cross-checks these against the live
 *  `pdfjs.AnnotationEditorType` export at runtime instead of trusting this duplication blindly. */
export const ANNOTATION_EDITOR_TYPE = {
  NONE: 0,
  FREETEXT: 3,
  HIGHLIGHT: 9,
  STAMP: 13,
  INK: 15,
} as const;

export function modeToAnnotationEditorType(mode: PdfEditorMode): number {
  switch (mode) {
    case "freeText":
      return ANNOTATION_EDITOR_TYPE.FREETEXT;
    case "ink":
      return ANNOTATION_EDITOR_TYPE.INK;
    case "highlight":
      return ANNOTATION_EDITOR_TYPE.HIGHLIGHT;
    case "stamp":
      return ANNOTATION_EDITOR_TYPE.STAMP;
    case "none":
    default:
      return ANNOTATION_EDITOR_TYPE.NONE;
  }
}

/**
 * pdf.js's low-level `TextLayer` renders into a caller-owned element, but
 * `AnnotationEditorLayer` expects the viewer-level shape `{ div }`. Keep that runtime contract
 * explicit so a raw `HTMLDivElement` or low-level `TextLayer` cannot be passed accidentally.
 */
export function createPdfEditorTextLayerAdapter(div: HTMLDivElement): {
  readonly div: HTMLDivElement;
} {
  return { div };
}

export interface PdfEditorToolDef {
  mode: PdfEditorMode;
  label: string;
  title: string;
}

// "Sign" here is a drawn/typed/image stamp placed on the page — NOT cryptographic PKI signing,
// which pdf.js does not implement. Keep the toolbar copy honest about that (see PdfToolbar.tsx).
export const PDF_EDITOR_TOOLS: PdfEditorToolDef[] = [
  { mode: "freeText", label: "text", title: "Add text" },
  { mode: "ink", label: "draw", title: "Draw (ink)" },
  { mode: "highlight", label: "highlight", title: "Highlight" },
  { mode: "stamp", label: "image", title: "Add image stamp" },
];
