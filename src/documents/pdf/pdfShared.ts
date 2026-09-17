// Shared PDF viewer primitives: small types, zoom bounds, find-highlight colors, the text-layer
// highlighter, and the thumbnail width. Kept in one place so the viewer, its hooks, and its
// sub-components don't re-declare them.
import { findLiteralMatches } from "../searchUtils";

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 5;

// Both highlight backgrounds are translucent so the canvas-rendered glyph shows through — the
// text layer is only an invisible selection overlay, so we never repaint its (transparent) text.
export const MARK_BG = "rgba(196,106,61,.40)"; // copper @ 40% — non-active matches
export const MARK_ACTIVE_BG = "rgba(240,160,96,.65)"; // brighter copper @ 65% — active match

export const THUMB_W = 130; // CSS px width of a thumbnail canvas
export const MAX_PDF_CANVAS_PIXELS = 16_000_000;

export interface Size {
  w: number;
  h: number;
}

export function boundedCanvasDpr(
  viewport: { width: number; height: number },
  desiredDpr: number,
): number {
  const dpr = Number.isFinite(desiredDpr) && desiredDpr > 0 ? desiredDpr : 1;
  const cssPixels = Math.max(1, viewport.width * viewport.height);
  const maxDpr = Math.sqrt(MAX_PDF_CANVAS_PIXELS / cssPixels);
  return Math.min(Math.max(0.1, dpr), maxDpr);
}

export function viewportRotation(pageRotation: number | undefined, userRotation: number): number {
  const page = Number.isFinite(pageRotation) ? (pageRotation ?? 0) : 0;
  const user = Number.isFinite(userRotation) ? userRotation : 0;
  return (((page + user) % 360) + 360) % 360;
}

/** Race `promise` against a hard timeout so a silently-stuck pdf.js call surfaces as a rejected
 *  promise with `message` instead of hanging forever. */
export async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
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

/** Wrap every occurrence of `q` (honoring match-case / whole-word) inside a rendered text-layer
 *  span with <mark>. Reads the span's (clean) textContent each call, so re-running it with a new
 *  query/options is safe and idempotent. When the span has no match, any stale <mark>s from a
 *  previous query are flattened back to plain text. */
export function highlightSpan(
  span: HTMLElement,
  q: string,
  options?: { matchCase?: boolean; wholeWord?: boolean },
) {
  const text = span.textContent ?? "";
  const matches = findLiteralMatches(text, q, options);
  if (matches.length === 0) {
    // No match for the current query — drop any leftover <mark>s from a previous one.
    if (span.childElementCount > 0) span.replaceChildren(document.createTextNode(text));
    return;
  }
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const m of matches) {
    if (m.start > pos) frag.appendChild(document.createTextNode(text.slice(pos, m.start)));
    const mark = document.createElement("mark");
    mark.style.cssText = `background:${MARK_BG};color:inherit;border-radius:2px`;
    mark.textContent = text.slice(m.start, m.end);
    frag.appendChild(mark);
    pos = m.end;
  }
  if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
  span.replaceChildren(frag);
}
