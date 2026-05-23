// Shared PDF viewer primitives: small types, zoom bounds, find-highlight colors, the text-layer
// highlighter, and the thumbnail width. Kept in one place so the viewer, its hooks, and its
// sub-components don't re-declare them.

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 5;

export const MARK_BG = "rgba(196,106,61,.40)"; // copper @ 40%
export const MARK_ACTIVE_BG = "#f0a060";

export const THUMB_W = 130; // CSS px width of a thumbnail canvas

export interface Size {
  w: number;
  h: number;
}

export interface Match {
  page: number;
  occ: number; // 0-based occurrence index within that page (text order)
}

/** A node in the PDF's outline (bookmarks). `dest` is a named or explicit destination; `items`
 *  are nested children. Shape mirrors what pdf.js `getOutline()` returns. */
export interface OutlineNode {
  title: string;
  bold: boolean;
  italic: boolean;
  dest: string | unknown[] | null;
  url: string | null;
  items: OutlineNode[];
}

/** Wrap every case-insensitive occurrence of `q` inside a rendered text-layer span with <mark>. */
export function highlightSpan(span: HTMLElement, q: string) {
  const text = span.textContent ?? "";
  const lower = text.toLowerCase();
  if (!lower.includes(q)) return;
  const frag = document.createDocumentFragment();
  let pos = 0;
  let idx = lower.indexOf(q);
  while (idx !== -1) {
    if (idx > pos) frag.appendChild(document.createTextNode(text.slice(pos, idx)));
    const mark = document.createElement("mark");
    mark.style.cssText = `background:${MARK_BG};color:inherit;border-radius:2px`;
    mark.textContent = text.slice(idx, idx + q.length);
    frag.appendChild(mark);
    pos = idx + q.length;
    idx = lower.indexOf(q, pos);
  }
  if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
  span.replaceChildren(frag);
}
