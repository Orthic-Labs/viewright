import { readRelativeScript } from "../../state/bridge";
import { buildPreviewHtml, isLocalRelative, joinRel } from "./htmlInline";

export const INTERACTIVE_HTML_LINK_MESSAGE = "viewright:interactive-html-link";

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
  const messageType = ${JSON.stringify(INTERACTIVE_HTML_LINK_MESSAGE)};
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!anchor) return;
    const href = anchor.getAttribute("href") || "";
    if (!href || href.startsWith("#")) return;
    event.preventDefault();
    parent.postMessage({ type: messageType, sessionId, href }, "*");
  }, true);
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
  }

  return `<!doctype html>${doc.documentElement.outerHTML}`;
}

export function isInteractiveHtmlLinkMessage(data: unknown, sessionId: string): data is { type: typeof INTERACTIVE_HTML_LINK_MESSAGE; sessionId: string; href: string } {
  if (!data || typeof data !== "object") return false;
  const msg = data as { type?: unknown; sessionId?: unknown; href?: unknown };
  return msg.type === INTERACTIVE_HTML_LINK_MESSAGE && msg.sessionId === sessionId && typeof msg.href === "string";
}
