import type { SelectionBookmark } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

export { bytesToBase64 } from "../base64";

export interface VisualInsertionCapture {
  readonly revision: number;
  readonly bookmark: SelectionBookmark;
}

/** Capture insertion point before async native work starts. */
export function captureVisualInsertion(view: EditorView, revision: number): VisualInsertionCapture {
  return { revision, bookmark: view.state.selection.getBookmark() };
}

/** Resolve a captured insertion point against current document, or return null when invalid. */
export function resolveVisualInsertion(view: EditorView, capture: VisualInsertionCapture) {
  if (!view.state.doc || capture.revision < 0) return null;
  try {
    return capture.bookmark.resolve(view.state.doc);
  } catch {
    return null;
  }
}
