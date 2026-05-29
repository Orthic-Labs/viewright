import { readRelativeScript } from "../../state/bridge";
import type { SearchOptions } from "../types";
import { buildPreviewHtml, isLocalRelative, joinRel } from "./htmlInline";

export const INTERACTIVE_HTML_LINK_MESSAGE = "viewright:interactive-html-link";
export const INTERACTIVE_HTML_APPLY_CSS = "viewright:interactive-html-apply-css";
export const INTERACTIVE_HTML_SCROLL = "viewright:interactive-html-scroll";
// Find bridge: the sandboxed (opaque-origin) preview runs the actual search + highlighting itself —
// the parent can't read its DOM — and only the query/step commands and the {count, activeIndex}
// results travel across postMessage. FIND_OPEN is the in-frame Ctrl+F asking the app to show its FindBar.
export const INTERACTIVE_HTML_FIND_OPEN = "viewright:interactive-html-find-open";
export const INTERACTIVE_HTML_FIND = "viewright:interactive-html-find";
export const INTERACTIVE_HTML_FIND_STEP = "viewright:interactive-html-find-step";
export const INTERACTIVE_HTML_FIND_CLEAR = "viewright:interactive-html-find-clear";
export const INTERACTIVE_HTML_FIND_RESULT = "viewright:interactive-html-find-result";

function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Theme the sandboxed preview's own scrollbar to match the app chrome (it's a separate document).
 *  Inline `<style>` only — allowed by the interactive CSP's `style-src 'unsafe-inline'`. Mirrors the
 *  scriptless HtmlViewer so Interactive and Safe look identical. */
function scrollbarStyleHtml(): string {
  const line = cssVar("--line", "#3a372f");
  const copper = cssVar("--copper", "#c46a3d");
  const panel = cssVar("--panel", "#161513");
  // Explicit dark track (NOT transparent): transparent shows the page's white <html> canvas. `*` is
  // lowest specificity and injected first, so a page that styles its own scrollbar still overrides.
  return `<style>
    *{scrollbar-width:thin;scrollbar-color:${line} ${panel}}
    *::-webkit-scrollbar{width:10px;height:10px}
    *::-webkit-scrollbar-track{background:${panel}}
    *::-webkit-scrollbar-thumb{background:${line};border-radius:8px;border:2px solid ${panel};background-clip:content-box}
    *::-webkit-scrollbar-thumb:hover{background:${copper};background-clip:content-box}
    *::-webkit-scrollbar-corner{background:${panel}}
  </style>`;
}

/** Find-match highlight colors for the in-frame find engine (CSS Custom Highlight API). Baked from the
 *  live theme vars — the iframe is a separate document the app's ::highlight rules can't reach. Mirrors
 *  HtmlViewer's Safe-mode highlight styling so Interactive and Safe find look identical. */
function findHighlightStyleHtml(): string {
  const copper = cssVar("--copper", "#c46a3d");
  const paper = cssVar("--paper", "#faf8f4");
  return `<style>
    ::highlight(search-match){background-color:color-mix(in srgb, ${copper} 40%, transparent)}
    ::highlight(search-match-active){background-color:${copper};color:${paper}}
  </style>`;
}

function isClassicScript(type: string | null): boolean {
  const t = (type ?? "").trim().toLowerCase();
  return t === "" || t === "text/javascript" || t === "application/javascript" || t === "application/ecmascript" || t === "text/ecmascript";
}

function blockedScriptPlaceholder(doc: Document, reason: string): HTMLScriptElement {
  const script = doc.createElement("script");
  script.setAttribute("data-vr-blocked-script", reason);
  script.textContent = "";
  return script;
}

function ensureHead(doc: Document): HTMLHeadElement {
  if (doc.head) return doc.head;
  const head = doc.createElement("head");
  doc.documentElement.insertBefore(head, doc.body ?? null);
  return head;
}

function bridgeScript(sessionId: string): string {
  return `
(() => {
  const sessionId = ${JSON.stringify(sessionId)};
  const linkType = ${JSON.stringify(INTERACTIVE_HTML_LINK_MESSAGE)};
  const cssType = ${JSON.stringify(INTERACTIVE_HTML_APPLY_CSS)};
  const scrollType = ${JSON.stringify(INTERACTIVE_HTML_SCROLL)};
  const findOpenType = ${JSON.stringify(INTERACTIVE_HTML_FIND_OPEN)};
  const findType = ${JSON.stringify(INTERACTIVE_HTML_FIND)};
  const stepType = ${JSON.stringify(INTERACTIVE_HTML_FIND_STEP)};
  const clearType = ${JSON.stringify(INTERACTIVE_HTML_FIND_CLEAR)};
  const resultType = ${JSON.stringify(INTERACTIVE_HTML_FIND_RESULT)};

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!anchor) return;
    const href = anchor.getAttribute("href") || "";
    if (!href || href.startsWith("#")) return;
    event.preventDefault();
    parent.postMessage({ type: linkType, sessionId, href }, "*");
  }, true);

  // Ctrl/Cmd+F (and Ctrl+G) pressed with focus inside this sandboxed frame fire HERE, not in the
  // parent window — so the app's window-level find shortcut can't see them and WebView2's native find
  // would pop up. Intercept, suppress the native find, and ask the parent to open the app FindBar
  // (which then drives this frame's find via the messages below).
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = (e.key || "").toLowerCase();
      if (k === "f" || k === "g") {
        e.preventDefault();
        parent.postMessage({ type: findOpenType, sessionId }, "*");
      }
    }
  }, true);

  // In-frame find: the opaque-origin parent can't read this DOM, so search + highlight run here and
  // only {count, activeIndex} travel back. Highlights use the CSS Custom Highlight API (paint-only,
  // no DOM mutation), matching the scriptless Safe viewer.
  let matches = [];
  let nodeIndex = [];
  let active = -1;
  const isWordChar = (ch) => ch != null && /[\\p{L}\\p{N}_]/u.test(ch);
  const buildIndex = () => {
    const root = document.body || document.documentElement;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const tag = n.parentNode && n.parentNode.nodeName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TITLE") return NodeFilter.FILTER_REJECT;
        return n.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    nodeIndex = [];
    let text = "";
    let n;
    while ((n = walker.nextNode())) {
      const v = n.nodeValue || "";
      nodeIndex.push({ node: n, start: text.length, len: v.length });
      text += v;
    }
    return text;
  };
  const mapOffset = (off) => {
    for (let i = 0; i < nodeIndex.length; i++) {
      const e = nodeIndex[i];
      if (off <= e.start + e.len) return { node: e.node, offset: Math.max(0, off - e.start) };
    }
    const last = nodeIndex[nodeIndex.length - 1];
    return last ? { node: last.node, offset: last.len } : null;
  };
  const compute = (text, q, opts) => {
    const out = [];
    if (!q) return out;
    const hay = opts.matchCase ? text : text.toLowerCase();
    const needle = opts.matchCase ? q : q.toLowerCase();
    let i = hay.indexOf(needle);
    while (i !== -1) {
      const s = i, e = i + needle.length;
      if (!opts.wholeWord || (!isWordChar(text[s - 1]) && !isWordChar(text[e]))) out.push({ start: s, end: e });
      i = hay.indexOf(needle, i + (needle.length || 1));
    }
    return out;
  };
  const paint = () => {
    try {
      if (typeof Highlight === "undefined" || !window.CSS || !CSS.highlights) return;
      CSS.highlights.delete("search-match");
      CSS.highlights.delete("search-match-active");
      if (!matches.length) return;
      const all = new Highlight();
      let activeRange = null;
      matches.forEach((m, idx) => {
        const s = mapOffset(m.start), e = mapOffset(m.end);
        if (!s || !e) return;
        let r;
        try { r = document.createRange(); r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset); } catch (_) { return; }
        if (idx === active) activeRange = r; else all.add(r);
      });
      CSS.highlights.set("search-match", all);
      if (activeRange) {
        CSS.highlights.set("search-match-active", new Highlight(activeRange));
        try { (activeRange.startContainer.parentElement || activeRange.startContainer).scrollIntoView({ block: "center" }); } catch (_) {}
      }
    } catch (_) {}
  };
  const respond = (requestId) => parent.postMessage({ type: resultType, sessionId, requestId, count: matches.length, activeIndex: active }, "*");

  window.addEventListener("message", (event) => {
    if (event.source !== parent) return;
    const data = event.data;
    if (!data || data.sessionId !== sessionId) return;
    if (data.type === cssType && typeof data.css === "string") {
      // Live CSS hot-apply: set the text of one injected <style>. The parent already authors the whole
      // document, so this grants no capability it didn't already have.
      let el = document.getElementById("__vr_live_css__");
      if (!el) {
        el = document.createElement("style");
        el.id = "__vr_live_css__";
        el.setAttribute("data-vr-live-css", "");
        (document.head || document.documentElement).appendChild(el);
      }
      el.textContent = data.css;
    } else if (data.type === findType) {
      const text = buildIndex();
      matches = compute(text, String(data.query || ""), { matchCase: !!data.matchCase, wholeWord: !!data.wholeWord });
      active = matches.length ? 0 : -1;
      paint();
      respond(data.requestId);
    } else if (data.type === stepType) {
      if (matches.length) active = (((active + (data.delta || 0)) % matches.length) + matches.length) % matches.length;
      paint();
      respond(data.requestId);
    } else if (data.type === clearType) {
      matches = [];
      active = -1;
      try { CSS.highlights.delete("search-match"); CSS.highlights.delete("search-match-active"); } catch (_) {}
    }
  });

  // Report scroll position to the parent (rAF-throttled) so a live rebuild can restore it — the
  // opaque-origin parent can't read this frame's scrollY directly.
  let scrolling = false;
  window.addEventListener("scroll", () => {
    if (scrolling) return;
    scrolling = true;
    requestAnimationFrame(() => {
      scrolling = false;
      parent.postMessage({ type: scrollType, sessionId, y: window.scrollY || document.documentElement.scrollTop || 0 }, "*");
    });
  }, { passive: true });
})();`;
}

/**
 * Build a trusted-but-confined interactive local HTML document. Unlike HtmlViewer's safe mode this
 * preserves inline scripts/event handlers and inlines same-folder classic script files, but still
 * injects a no-network CSP and runs in an opaque-origin iframe (`sandbox="allow-scripts"`).
 */
export async function buildInteractivePreviewHtml(
  rawHtml: string,
  docPath: string,
  sessionId: string,
  rootPath = docPath,
  scrollTarget?: string,
  scrollY?: number,
): Promise<string> {
  const inlinedAssets = await buildPreviewHtml(rawHtml, docPath, rootPath);
  if (typeof DOMParser === "undefined") return inlinedAssets;
  const doc = new DOMParser().parseFromString(inlinedAssets, "text/html");

  for (const script of Array.from(doc.querySelectorAll("script[src]"))) {
    const src = script.getAttribute("src") || "";
    if (!isLocalRelative(src) || !isClassicScript(script.getAttribute("type"))) {
      script.replaceWith(blockedScriptPlaceholder(doc, "blocked source"));
      continue;
    }
    const text = await readRelativeScript(docPath, joinRel("", src), rootPath);
    if (text == null) {
      script.replaceWith(blockedScriptPlaceholder(doc, "unreadable source"));
      continue;
    }
    const inline = doc.createElement("script");
    inline.textContent = text;
    for (const attr of Array.from(script.attributes)) {
      if (attr.name.toLowerCase() !== "src") inline.setAttribute(attr.name, attr.value);
    }
    inline.setAttribute("data-vr-inlined-script", src);
    script.replaceWith(inline);
  }

  const head = ensureHead(doc);
  const csp = doc.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute(
    "content",
    "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'",
  );
  head.insertBefore(csp, head.firstChild);

  // App-themed scrollbar (after the CSP so the policy governs it). Parsed from an HTML string so the
  // <style> lands as real CSS in the srcdoc.
  const scrollbar = new DOMParser().parseFromString(scrollbarStyleHtml(), "text/html").head.firstElementChild;
  if (scrollbar) head.insertBefore(doc.importNode(scrollbar, true), csp.nextSibling);

  // Find-match highlight colors (after the CSP so the policy governs them).
  const findStyle = new DOMParser().parseFromString(findHighlightStyleHtml(), "text/html").head.firstElementChild;
  if (findStyle) head.insertBefore(doc.importNode(findStyle, true), csp.nextSibling);

  const bridge = doc.createElement("script");
  bridge.setAttribute("data-vr-link-bridge", "");
  bridge.textContent = bridgeScript(sessionId);
  doc.body.appendChild(bridge);

  // Cross-page anchor (e.g. `formats/#txt`): the parent can't scroll into an opaque-origin iframe, so
  // bake a scroll-to-fragment into the page itself, run after layout. id first, then [name=].
  if (scrollTarget) {
    const scroll = doc.createElement("script");
    scroll.setAttribute("data-vr-scroll", "");
    const id = JSON.stringify(scrollTarget);
    scroll.textContent = `requestAnimationFrame(()=>{try{var el=document.getElementById(${id})||document.querySelector('[name='+CSS.escape(${id})+']');if(el)el.scrollIntoView();}catch(e){}});`;
    doc.body.appendChild(scroll);
  } else if (scrollY && scrollY > 0) {
    // Restore the scroll position across a live rebuild (double rAF so it lands after layout).
    const scroll = doc.createElement("script");
    scroll.setAttribute("data-vr-scroll-y", "");
    scroll.textContent = `requestAnimationFrame(()=>requestAnimationFrame(()=>{try{window.scrollTo(0, ${Math.round(scrollY)});}catch(e){}}));`;
    doc.body.appendChild(scroll);
  }

  return `<!doctype html>${doc.documentElement.outerHTML}`;
}

export function isInteractiveHtmlLinkMessage(data: unknown, sessionId: string): data is { type: typeof INTERACTIVE_HTML_LINK_MESSAGE; sessionId: string; href: string } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; href?: unknown };
  return msg.type === INTERACTIVE_HTML_LINK_MESSAGE && msg.sessionId === sessionId && typeof msg.href === "string";
}

/** Concatenate the text of every inline `<style>` block in an HTML string. Used to hot-apply CSS
 *  edits to the running interactive preview without a reload. Linked `.css` files and `url()` assets
 *  are NOT resolved here — those update on Save/reload (full rebuild). "" when DOMParser is absent. */
export function extractInlineStyleCss(html: string): string {
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return Array.from(doc.querySelectorAll("style"))
    .map((s) => s.textContent ?? "")
    .join("\n");
}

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

/** The in-frame Ctrl+F asking the app to open its FindBar for this session. */
export function isInteractiveFindOpen(data: unknown, sessionId: string): boolean {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown };
  return msg.type === INTERACTIVE_HTML_FIND_OPEN && msg.sessionId === sessionId;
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
