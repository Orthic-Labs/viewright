import { readRelativeScript } from "../../state/bridge";
import { buildPreviewHtml, isLocalRelative, joinRel } from "./htmlInline";
import { bridgeScript } from "./htmlBridgeScript";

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

/** http(s) or protocol-relative URL — a remote script the browser can load like a normal tab. The
 *  opaque-origin sandbox (allow-scripts, never allow-same-origin) keeps even remote code unable to
 *  reach the app or the OS, so Interactive mode may load it the way a browser does. */
function isExternalHttp(url: string | null | undefined): boolean {
  if (!url) return false;
  const u = url.trim();
  return /^https?:\/\//i.test(u) || u.startsWith("//");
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

function ensureResponsiveViewport(doc: Document): void {
  const head = ensureHead(doc);
  if (head.querySelector('meta[name="viewport" i]')) return;
  const viewport = doc.createElement("meta");
  viewport.setAttribute("name", "viewport");
  viewport.setAttribute("content", "width=device-width, initial-scale=1");
  head.insertBefore(viewport, head.firstChild);
}

/**
 * Build a trusted-but-confined interactive local HTML document. Unlike HtmlViewer's safe mode this
 * preserves inline scripts/event handlers, inlines same-folder classic script files, and lets remote
 * http(s) scripts/styles/fonts load like a browser tab — so CDN-driven pages (GSAP, three.js, etc.)
 * render fully. Confinement is the opaque-origin iframe (`sandbox="allow-scripts"`, never
 * `allow-same-origin`): even remote code cannot reach the app (no IPC/parent) or the OS (no file
 * access). The CSP still pins `default-src 'none'` and blocks `base-uri`/`form-action`.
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

  for (const meta of Array.from(doc.querySelectorAll("meta[http-equiv]"))) {
    if ((meta.getAttribute("http-equiv") || "").trim().toLowerCase() === "refresh") meta.remove();
  }

  for (const script of Array.from(doc.querySelectorAll("script[src]"))) {
    const src = script.getAttribute("src") || "";
    // Same-folder classic scripts are INLINED (about:srcdoc has no base URL, so a relative src can't
    // resolve — we read it off disk via Rust and inline it; works with no network).
    if (isLocalRelative(src) && isClassicScript(script.getAttribute("type"))) {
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
      continue;
    }
    // Remote http(s) scripts (CDN libraries like GSAP/three.js) are LEFT IN PLACE — the relaxed CSP
    // lets the browser load them, and the opaque-origin sandbox still blocks any reach into the app.
    if (isExternalHttp(src)) continue;
    // Anything else (file:, exotic schemes, local non-classic/module we can't safely inline) → blocked.
    script.replaceWith(blockedScriptPlaceholder(doc, "blocked source"));
  }

  const head = ensureHead(doc);
  ensureResponsiveViewport(doc);
  const csp = doc.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute(
    "content",
    "default-src 'none'; script-src 'unsafe-inline' blob: http: https:; style-src 'unsafe-inline' http: https:; img-src data: blob: http: https:; font-src data: http: https:; media-src data: blob: http: https:; connect-src http: https:; base-uri 'none'; form-action 'none'",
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
    // Restore the scroll position across a rebuild / fresh mount (tab switch). A single rAF lands at the
    // top on content-heavy / async pages whose height grows after first paint, so STABILIZE-then-restore:
    // each frame re-applies scrollTo (clamped to the reachable max) and keeps going until the document
    // height is stable AND the target was reached, or a ~120-frame (~2s) cap. Never overshoots or throws.
    const scroll = doc.createElement("script");
    scroll.setAttribute("data-vr-scroll-y", "");
    scroll.textContent = `(function(){var t=${Math.round(scrollY)},n=0,p=-1;function s(){var de=document.documentElement,h=de.scrollHeight,m=Math.max(0,h-de.clientHeight),y=Math.min(t,m);try{window.scrollTo(0,y);}catch(e){}if(n++<120&&(h!==p||y<t)){p=h;requestAnimationFrame(s);}}requestAnimationFrame(s);})();`;
    doc.body.appendChild(scroll);
  }

  return `<!doctype html>${doc.documentElement.outerHTML}`;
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
