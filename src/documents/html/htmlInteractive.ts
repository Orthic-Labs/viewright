import { readRelativeScript } from "../../state/bridge";
import { buildPreviewHtml, isLocalRelative, joinRel } from "./htmlInline";

export const INTERACTIVE_HTML_LINK_MESSAGE = "viewright:interactive-html-link";
export const INTERACTIVE_HTML_APPLY_CSS = "viewright:interactive-html-apply-css";
export const INTERACTIVE_HTML_SCROLL = "viewright:interactive-html-scroll";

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
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!anchor) return;
    const href = anchor.getAttribute("href") || "";
    if (!href || href.startsWith("#")) return;
    event.preventDefault();
    parent.postMessage({ type: linkType, sessionId, href }, "*");
  }, true);
  // Live CSS hot-apply: only the parent (matching this session) may push edited inline CSS into this
  // running document without a reload. We ONLY ever set the text of one injected <style> — the parent
  // already authors the entire document, so this grants it no capability it didn't already have.
  window.addEventListener("message", (event) => {
    if (event.source !== parent) return;
    const data = event.data;
    if (!data || data.type !== cssType || data.sessionId !== sessionId || typeof data.css !== "string") return;
    let el = document.getElementById("__vr_live_css__");
    if (!el) {
      el = document.createElement("style");
      el.id = "__vr_live_css__";
      el.setAttribute("data-vr-live-css", "");
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = data.css;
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
