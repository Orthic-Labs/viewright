import type { SearchOptions } from "../types";

// The postMessage wire protocol between the app (parent) and the sandboxed interactive HTML preview
// (an opaque-origin iframe). The parent can't read the frame's DOM, so link clicks, scroll position,
// Ctrl+F, and find run INSIDE the frame and only these tagged messages cross the boundary. The frame
// side of this protocol is the injected bridge script (see htmlBridgeScript.ts).

export const INTERACTIVE_HTML_LINK_MESSAGE = "viewright:interactive-html-link";
export const INTERACTIVE_HTML_APPLY_CSS = "viewright:interactive-html-apply-css";
export const INTERACTIVE_HTML_SCROLL = "viewright:interactive-html-scroll";
export const INTERACTIVE_HTML_SCROLL_TOP = "viewright:interactive-html-scroll-top";
export const INTERACTIVE_HTML_ZOOM = "viewright:interactive-html-zoom";
// Find bridge: the sandboxed (opaque-origin) preview runs the actual search + highlighting itself —
// the parent can't read its DOM — and only the query/step commands and the {count, activeIndex}
// results travel across postMessage. FIND_OPEN is the in-frame Ctrl+F asking the app to show its FindBar.
export const INTERACTIVE_HTML_FIND_OPEN = "viewright:interactive-html-find-open";
export const INTERACTIVE_HTML_FIND = "viewright:interactive-html-find";
export const INTERACTIVE_HTML_FIND_STEP = "viewright:interactive-html-find-step";
export const INTERACTIVE_HTML_FIND_CLEAR = "viewright:interactive-html-find-clear";
export const INTERACTIVE_HTML_FIND_RESULT = "viewright:interactive-html-find-result";
export const INTERACTIVE_HTML_SELECT_ALL = "viewright:interactive-html-select-all";
export const INTERACTIVE_HTML_INSPECT_MODE = "viewright:interactive-html-inspect-mode";
export const INTERACTIVE_HTML_INSPECT_TARGET = "viewright:interactive-html-inspect-target";
export const INTERACTIVE_HTML_INSPECT_MENU = "viewright:interactive-html-inspect-menu";
// On right-click, the in-iframe bridge records the element under the cursor (WITHOUT preventing the
// native WebView2 menu) so that when the user picks the grafted native "View source" item, the app
// can reveal that element's source. Distinct from INSPECT_TARGET, which opens the drawer immediately.
export const INTERACTIVE_HTML_CONTEXT_TARGET = "viewright:interactive-html-context-target";
// After "View source" opens the drawer, the preview narrows and can reflow (e.g. a page @media
// breakpoint), scrolling the clicked element out of view — so ask the frame to scroll the LAST
// right-clicked element back into view, keeping rendered + source aligned.
export const INTERACTIVE_HTML_SCROLL_TO_INSPECT = "viewright:interactive-html-scroll-to-inspect";

// ── Senders (parent → iframe) ─────────────────────────────────────────────────────────────────

/** Push edited inline CSS into the running interactive iframe; the in-frame bridge swaps a live
 *  `<style>` with no reload. No-op if the iframe isn't mounted/loaded yet. */
export function postLiveCss(iframe: HTMLIFrameElement | null, sessionId: string, css: string): void {
  iframe?.contentWindow?.postMessage({ type: INTERACTIVE_HTML_APPLY_CSS, sessionId, css }, "*");
}

/** Run a find in the sandboxed preview. The in-frame engine highlights matches and replies with a
 *  `*_FIND_RESULT` carrying the same `requestId` so the caller can correlate the async response. */
export function postInteractiveFindQuery(
  iframe: HTMLIFrameElement | null,
  sessionId: string,
  requestId: number,
  query: string,
  options: SearchOptions,
): void {
  iframe?.contentWindow?.postMessage(
    { type: INTERACTIVE_HTML_FIND, sessionId, requestId, query, matchCase: options.matchCase, wholeWord: options.wholeWord },
    "*",
  );
}

/** Move the active match in the sandboxed preview (delta +1 next / -1 prev), wrapping. */
export function postInteractiveFindStep(iframe: HTMLIFrameElement | null, sessionId: string, requestId: number, delta: number): void {
  iframe?.contentWindow?.postMessage({ type: INTERACTIVE_HTML_FIND_STEP, sessionId, requestId, delta }, "*");
}

/** Clear all find highlights in the sandboxed preview (fire-and-forget). */
export function postInteractiveFindClear(iframe: HTMLIFrameElement | null, sessionId: string): void {
  iframe?.contentWindow?.postMessage({ type: INTERACTIVE_HTML_FIND_CLEAR, sessionId }, "*");
}

/** Select only the sandboxed preview document, not ViewRight's surrounding chrome. */
export function postInteractiveSelectAll(iframe: HTMLIFrameElement | null, sessionId: string): void {
  iframe?.contentWindow?.postMessage({ type: INTERACTIVE_HTML_SELECT_ALL, sessionId }, "*");
}

/** Scroll the sandboxed preview document back to the top. */
export function postInteractiveScrollTop(iframe: HTMLIFrameElement | null, sessionId: string): void {
  iframe?.contentWindow?.postMessage({ type: INTERACTIVE_HTML_SCROLL_TOP, sessionId }, "*");
}

/** Ask the frame to scroll the most-recently right-clicked element back into view (after View source). */
export function postScrollToInspect(iframe: HTMLIFrameElement | null, sessionId: string): void {
  iframe?.contentWindow?.postMessage({ type: INTERACTIVE_HTML_SCROLL_TO_INSPECT, sessionId }, "*");
}

// ── Guards (validate iframe → parent messages) ──────────────────────────────────────────────────

export function isInteractiveHtmlLinkMessage(data: unknown, sessionId: string): data is { type: typeof INTERACTIVE_HTML_LINK_MESSAGE; sessionId: string; href: string; newTab?: boolean } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; href?: unknown };
  return msg.type === INTERACTIVE_HTML_LINK_MESSAGE && msg.sessionId === sessionId && typeof msg.href === "string";
}

/** The in-frame Ctrl+F asking the app to open its FindBar for this session. */
export function isInteractiveFindOpen(data: unknown, sessionId: string): boolean {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown };
  return msg.type === INTERACTIVE_HTML_FIND_OPEN && msg.sessionId === sessionId;
}

/** The sandboxed preview applied its own Ctrl/Cmd+wheel zoom and reports the current percent. */
export function isInteractiveZoomMessage(
  data: unknown,
  sessionId: string,
): data is { type: typeof INTERACTIVE_HTML_ZOOM; sessionId: string; percent: number } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; percent?: unknown };
  return msg.type === INTERACTIVE_HTML_ZOOM && msg.sessionId === sessionId && typeof msg.percent === "number";
}

/** A find result from the sandboxed preview, correlated to a request by `requestId`. */
export function isInteractiveFindResult(
  data: unknown,
  sessionId: string,
): data is { type: typeof INTERACTIVE_HTML_FIND_RESULT; sessionId: string; requestId: number; count: number; activeIndex: number } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; requestId?: unknown; count?: unknown; activeIndex?: unknown };
  return (
    msg.type === INTERACTIVE_HTML_FIND_RESULT &&
    msg.sessionId === sessionId &&
    typeof msg.requestId === "number" &&
    typeof msg.count === "number" &&
    typeof msg.activeIndex === "number"
  );
}

export function isInteractiveInspectTarget(
  data: unknown,
  sessionId: string,
): data is { type: typeof INTERACTIVE_HTML_INSPECT_TARGET; sessionId: string; text: string; selectedText?: string; tagName?: string; id?: string; classNames?: string[]; href?: string; src?: string } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; text?: unknown; selectedText?: unknown; tagName?: unknown; id?: unknown; classNames?: unknown; href?: unknown; src?: unknown };
  return (
    msg.type === INTERACTIVE_HTML_INSPECT_TARGET &&
    msg.sessionId === sessionId &&
    typeof msg.text === "string" &&
    (msg.selectedText === undefined || typeof msg.selectedText === "string") &&
    (msg.tagName === undefined || typeof msg.tagName === "string") &&
    (msg.id === undefined || typeof msg.id === "string") &&
    (msg.classNames === undefined || (Array.isArray(msg.classNames) && msg.classNames.every((value) => typeof value === "string"))) &&
    (msg.href === undefined || typeof msg.href === "string") &&
    (msg.src === undefined || typeof msg.src === "string")
  );
}

/** The bridge's record of the element under the last right-click (native menu was NOT suppressed). */
export function isInteractiveContextTarget(
  data: unknown,
  sessionId: string,
): data is { type: typeof INTERACTIVE_HTML_CONTEXT_TARGET; sessionId: string; text: string; selectedText?: string; tagName?: string; id?: string; classNames?: string[]; href?: string; src?: string } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; text?: unknown };
  return msg.type === INTERACTIVE_HTML_CONTEXT_TARGET && msg.sessionId === sessionId && typeof msg.text === "string";
}

export function isInteractiveInspectMenu(
  data: unknown,
  sessionId: string,
): data is { type: typeof INTERACTIVE_HTML_INSPECT_MENU; sessionId: string; text: string; selectedText?: string; tagName?: string; id?: string; classNames?: string[]; href?: string; src?: string; x: number; y: number } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; text?: unknown; selectedText?: unknown; tagName?: unknown; id?: unknown; classNames?: unknown; href?: unknown; src?: unknown; x?: unknown; y?: unknown };
  return (
    msg.type === INTERACTIVE_HTML_INSPECT_MENU &&
    msg.sessionId === sessionId &&
    typeof msg.text === "string" &&
    (msg.selectedText === undefined || typeof msg.selectedText === "string") &&
    typeof msg.x === "number" &&
    typeof msg.y === "number" &&
    (msg.tagName === undefined || typeof msg.tagName === "string") &&
    (msg.id === undefined || typeof msg.id === "string") &&
    (msg.classNames === undefined || (Array.isArray(msg.classNames) && msg.classNames.every((value) => typeof value === "string"))) &&
    (msg.href === undefined || typeof msg.href === "string") &&
    (msg.src === undefined || typeof msg.src === "string")
  );
}
