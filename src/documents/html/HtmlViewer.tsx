import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import { applySpanHighlights, clearSpanHighlights, findLiteralMatches, getVisibleTextNodes, type TextMatch } from "../searchUtils";
import { appColorScheme, buildPreviewHtml, isLocalRelative, previewBootHtml } from "./htmlInline";
import { normalizeLivePreviewUrl } from "../web/webUrl";
import { grantRelativeFile, openExternal } from "../../state/bridge";
import { BackToTopButton } from "../BackToTopButton";
import type { HtmlInspectTarget } from "./sourceMap";
import { scrollBehaviorForMotion } from "../../state/motion";

function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function clampPreviewZoom(value: number): number {
  return Math.max(0.5, Math.min(3, Math.round(value * 100) / 100));
}

function normalizedInspectText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}


function inspectTargetFromClick(doc: Document, win: Window | null, event: MouseEvent): HtmlInspectTarget | null {
  const selectedText = normalizedInspectText(win?.getSelection?.()?.toString()).slice(0, 180);
  let targetElement: Element | null = null;
  try {
    targetElement = doc.elementFromPoint?.(event.clientX, event.clientY) ?? null;
  } catch (_) {
    targetElement = null;
  }
  targetElement = targetElement ?? (event.target instanceof Element ? event.target : null);
  let node: Node | null = null;
  try {
    const range = (doc as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(event.clientX, event.clientY);
    node = range?.startContainer ?? null;
  } catch (_) {
    node = null;
  }
  if (node && targetElement && !targetElement.contains(node)) node = null;
  if (!node || node.nodeType !== Node.TEXT_NODE) {
    const root = targetElement ?? doc.body;
    const filter = (win as (Window & { NodeFilter?: typeof NodeFilter }) | null)?.NodeFilter ?? NodeFilter;
    const walker = doc.createTreeWalker(root, filter.SHOW_TEXT, {
      acceptNode(n) {
        return normalizedInspectText(n.nodeValue) ? filter.FILTER_ACCEPT : filter.FILTER_REJECT;
      },
    });
    node = walker.nextNode();
  }
  const text = normalizedInspectText(node?.nodeValue).slice(0, 180);
  if (!text) return null;
  const parent = node?.parentElement ?? targetElement?.closest("*") ?? null;
  const anchor = parent?.closest?.("a[href]") as HTMLAnchorElement | null | undefined;
  const image = parent?.closest?.("img[src]") as HTMLImageElement | null | undefined;
  return {
    text,
    selectedText: selectedText || undefined,
    tagName: parent?.tagName.toLowerCase(),
    id: parent?.id || undefined,
    classNames: parent ? Array.from(parent.classList).slice(0, 8) : [],
    href: anchor?.getAttribute("href") || undefined,
    src: image?.getAttribute("src") || undefined,
  };
}

/**
 * Renders opened .html in a sanitized, scriptless, **no-network** iframe.
 *
 * Security model: the markup is DOMPurify-sanitized (no scripts/forms/iframes/embeds) AND a strict
 * CSP `<meta>` is injected so the document can't fetch anything (`default-src 'none'`; only inline
 * styles + data: images/fonts). The iframe uses `sandbox="allow-same-origin"` — never
 * `allow-scripts` — so the page still can't run JS, but the app CAN read its DOM to power find. The
 * combination (no scripts + strict CSP + sanitized) is what makes `allow-same-origin` safe here.
 *
 * Find: registers an `html-preview` SearchProvider that highlights matches via the CSS Custom
 * Highlight API inside the iframe's own window (paint-only, no DOM mutation).
 */
export function HtmlViewer({
  content,
  docPath,
  rootPath,
  registerSearchProvider,
  onRequestFind,
  onOpenPath,
  themeKey,
  showBackToTop = true,
  inspectActive = false,
  onInspectTarget,
  onInspectMenu,
}: {
  content: string;
  docPath?: string;
  /** Entry-file path: widens asset containment to the original site root so a navigated subpage can
   *  inline `../assets/…` that lives in a sibling folder under the root (matches Interactive mode). */
  rootPath?: string;
  registerSearchProvider?: (provider: SearchProvider | null) => void;
  onRequestFind?: () => void;
  /** Open a brokered absolute path as a ViewRight tab (used for internal relative-link navigation). */
  onOpenPath?: (path: string, opts?: { background?: boolean }) => void;
  /** Changes when the app theme/palette changes — rebuilds the srcDoc so injected scrollbar/highlight
   *  colors follow the active theme (the iframe is a separate document and bakes colors in). */
  themeKey?: string;
  showBackToTop?: boolean;
  inspectActive?: boolean;
  onInspectTarget?: (target: HtmlInspectTarget) => void;
  onInspectMenu?: (target: HtmlInspectTarget, point: { x: number; y: number }) => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const docRef = useRef<Document | null>(null);
  const winRef = useRef<Window | null>(null);
  const matchesRef = useRef<TextMatch[]>([]);
  const activeRef = useRef(-1);
  const queryRef = useRef("");
  const optionsRef = useRef<SearchOptions>({ matchCase: false, wholeWord: false });
  // Latest callbacks/path in refs so the iframe event handlers stay referentially stable.
  const onRequestFindRef = useRef(onRequestFind);
  onRequestFindRef.current = onRequestFind;
  const onOpenPathRef = useRef(onOpenPath);
  onOpenPathRef.current = onOpenPath;
  const onInspectTargetRef = useRef(onInspectTarget);
  onInspectTargetRef.current = onInspectTarget;
  const onInspectMenuRef = useRef(onInspectMenu);
  onInspectMenuRef.current = onInspectMenu;
  const inspectActiveRef = useRef(inspectActive);
  inspectActiveRef.current = inspectActive;
  const docPathRef = useRef(docPath);
  docPathRef.current = docPath;
  const rootPathRef = useRef(rootPath);
  rootPathRef.current = rootPath;
  const safeZoomRef = useRef(1);
  const zoomHudTimerRef = useRef<number | null>(null);
  const [zoomHud, setZoomHud] = useState<string | null>(null);

  const applySafeZoom = useCallback((doc: Document | null, zoom = safeZoomRef.current) => {
    if (!doc?.documentElement) return;
    const style = doc.documentElement.style as CSSStyleDeclaration & { zoom: string };
    style.zoom = String(zoom);
    style.transformOrigin = "0 0";
  }, []);

  const showZoomHud = useCallback((zoom: number) => {
    setZoomHud(`${Math.round(zoom * 100)}%`);
    if (zoomHudTimerRef.current !== null) window.clearTimeout(zoomHudTimerRef.current);
    zoomHudTimerRef.current = window.setTimeout(() => setZoomHud(null), 900);
  }, []);

  const adjustSafeZoom = useCallback(
    (deltaY: number) => {
      const next = clampPreviewZoom(safeZoomRef.current + (deltaY < 0 ? 0.1 : -0.1));
      if (next === safeZoomRef.current) return;
      safeZoomRef.current = next;
      applySafeZoom(docRef.current, next);
      showZoomHud(next);
    },
    [applySafeZoom, showZoomHud],
  );

  const scrollSafePreviewToTop = useCallback(() => {
    const win = winRef.current;
    const doc = docRef.current;
    try {
      win?.scrollTo({ top: 0, behavior: scrollBehaviorForMotion() });
    } catch (_) {
      win?.scrollTo(0, 0);
    }
    const root = doc?.scrollingElement ?? doc?.documentElement;
    if (root) root.scrollTop = 0;
  }, []);

  useEffect(() => {
    return () => {
      if (zoomHudTimerRef.current !== null) window.clearTimeout(zoomHudTimerRef.current);
    };
  }, []);

  // The iframe srcDoc, built asynchronously: local assets (stylesheets/images/fonts) are inlined
  // from the document's folder, THEN the whole thing is DOMPurify-sanitized and a strict CSP +
  // find-highlight + scrollbar styles are injected. Async because inlining reads sibling files over
  // IPC; empty until the first build completes (a brief blank, fine).
  const [srcDoc, setSrcDoc] = useState(() => previewBootHtml());
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const inlined = await buildPreviewHtml(content, docPath, rootPath);
      if (cancelled) return;
      const line = cssVar("--line", "#3a372f");
      const copper = cssVar("--copper", "#c46a3d");
      const paper = cssVar("--paper", "#faf8f4");
      const panel = cssVar("--panel", "#161513");
      // Strict CSP: no network of any kind, inline styles + data assets only. Injected at the START
      // of <head> so it governs everything that follows.
      const viewport = `<meta name="viewport" content="width=device-width, initial-scale=1">`;
      const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob: http: https:; style-src 'unsafe-inline' http: https:; font-src data: http: https:; base-uri 'none'; form-action 'none'">`;
      // Find-highlight styling. Matches are wrapped in <span> (content-box paint, tight to the text,
      // like Chrome) rather than the ::highlight API (full line-box, overlapped neighbouring lines).
      const highlightCss = `<style>
        .vr-find-span{background-color:color-mix(in srgb, ${copper} 40%, transparent);border-radius:2px}
        .vr-find-span-active{background-color:${copper};color:${paper};border-radius:2px}
      </style>`;
      // Theme the iframe's own scrollbar to match the app (it's a separate document). The track is an
      // explicit dark app color (NOT transparent) — transparent shows the page's <html> canvas, which
      // is white on most pages even when <body> is dark. Universal selector injected first, so any
      // page that styles its OWN scrollbar overrides this default.
      const scrollbarCss = `<style>
        *{scrollbar-width:thin;scrollbar-color:${line} ${panel}}
        *::-webkit-scrollbar{width:10px;height:10px}
        *::-webkit-scrollbar-track{background:${panel}}
        *::-webkit-scrollbar-thumb{background:${line};border-radius:8px;border:2px solid ${panel};background-clip:content-box}
        *::-webkit-scrollbar-thumb:hover{background:${copper};background-clip:content-box}
        *::-webkit-scrollbar-corner{background:${panel}}
      </style>`;
      const clean = DOMPurify.sanitize(inlined, {
        WHOLE_DOCUMENT: true,
        FORBID_TAGS: ["script", "iframe", "object", "embed", "form"],
        FORBID_ATTR: ["onerror", "onload", "onclick"],
      });
      const hasViewport = /<meta\s+[^>]*name=["']viewport["'][^>]*>/i.test(clean);
      const inject = `${csp}${hasViewport ? "" : viewport}${highlightCss}${scrollbarCss}`;
      setSrcDoc(clean.includes("<head>") ? clean.replace("<head>", `<head>${inject}`) : inject + clean);
    })();
    return () => {
      cancelled = true;
    };
  }, [content, docPath, rootPath, themeKey]);

  // Build Ranges for the current matches in the iframe document and paint them; scroll the active
  // match into view. Highlights live in the iframe's own CSS.highlights registry.
  const applyMatches = useCallback(() => {
    const doc = docRef.current;
    const win = winRef.current;
    if (!doc || !win || !doc.body) return;
    applySpanHighlights(doc.body, matchesRef.current, activeRef.current, win);
  }, []);

  const runFind = useCallback(
    (q: string, options: SearchOptions): SearchResult => {
      queryRef.current = q;
      optionsRef.current = options;
      const doc = docRef.current;
      const win = winRef.current;
      if (!doc || !win || !doc.body || !q) {
        matchesRef.current = [];
        activeRef.current = -1;
        if (doc?.body) clearSpanHighlights(doc.body);
        return { count: 0, activeIndex: -1 };
      }
      clearSpanHighlights(doc.body); // merge any prior match spans back so offsets map over clean text
      const nodes = getVisibleTextNodes(doc.body, win);
      const fullText = nodes.map((n) => n.node.nodeValue || "").join("");
      matchesRef.current = findLiteralMatches(fullText, q, options);
      activeRef.current = matchesRef.current.length > 0 ? 0 : -1;
      applyMatches();
      return { count: matchesRef.current.length, activeIndex: activeRef.current };
    },
    [applyMatches],
  );

  // Register the html-preview search provider (read-only — no replace inside a preview).
  useEffect(() => {
    if (!registerSearchProvider) return;
    const step = (delta: number): SearchResult => {
      const n = matchesRef.current.length;
      if (!n) return { count: 0, activeIndex: -1 };
      activeRef.current = (activeRef.current + delta + n) % n;
      applyMatches();
      return { count: n, activeIndex: activeRef.current };
    };
    const provider: SearchProvider = {
      kind: "html-preview",
      canReplace: false,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => runFind(q, options),
      next: () => step(1),
      prev: () => step(-1),
      close: () => {
        matchesRef.current = [];
        activeRef.current = -1;
        queryRef.current = "";
        if (docRef.current?.body) clearSpanHighlights(docRef.current.body);
      },
    };
    registerSearchProvider(provider);
    return () => {
      if (docRef.current?.body) clearSpanHighlights(docRef.current.body);
      registerSearchProvider(null);
    };
  }, [registerSearchProvider, runFind, applyMatches]);

  // Capture the iframe's document/window once its srcDoc has loaded, attach an in-iframe Ctrl/Cmd+F
  // interceptor (once the iframe is same-origin + focusable, that keystroke fires in the iframe's
  // document, not the parent window — so we catch it here, open the app FindBar, and suppress
  // WebView2's native find), and re-apply any active query.
  //
  // Done via a real `load` listener + an "already loaded" check rather than React's `onLoad` prop:
  // for `srcDoc` iframes the prop reliably MISSES the first-mount load event (the doc parses before
  // React attaches the handler), which is why find only worked after a source→render round-trip.
  useLayoutEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let attachedDoc: Document | null = null;
    let attachedWin: Window | null = null;
    let raf = 0;
    let attempts = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        onRequestFindRef.current?.();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      adjustSafeZoom(e.deltaY);
    };
    // Broker link navigation: the sandboxed preview never navigates itself. Same-page #anchors work
    // natively; local relative links open as ViewRight file tabs; http(s) links open as ViewRight web
    // tabs. mailto/other supported external schemes still go through the OS allowlist.
    const routeAnchor = (e: MouseEvent): boolean => {
      const anchor = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return false;
      const href = anchor.getAttribute("href") || "";
      if (!href || href.startsWith("#")) return false; // in-page anchor → native scroll
      e.preventDefault();
      const newTab = e.button === 1 || e.metaKey || e.ctrlKey;
      if (isLocalRelative(href)) {
        const base = docPathRef.current;
        if (base) {
          void grantRelativeFile(base, href, rootPathRef.current)
            .then((p) => {
              if (!p) return;
              if (newTab) onOpenPathRef.current?.(p, { background: true });
              else onOpenPathRef.current?.(p);
            })
            .catch(() => {});
        }
      } else {
        const normalized = normalizeLivePreviewUrl(href);
        if (normalized) {
          window.dispatchEvent(
            new CustomEvent("viewright:open-url-tab", { detail: newTab ? { url: normalized, background: true } : normalized }),
          );
        } else {
          void openExternal(href);
        }
      }
      return true;
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (inspectActiveRef.current) {
        const target = docRef.current ? inspectTargetFromClick(docRef.current, winRef.current, e) : null;
        if (target) {
          e.preventDefault();
          e.stopPropagation();
          onInspectTargetRef.current?.(target);
          return;
        }
      }
      routeAnchor(e);
    };
    // Middle-click (button 1) → open in a new tab, same routing as a normal click.
    const onAuxClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 1) return;
      routeAnchor(e);
    };
    const onContextMenu = (e: MouseEvent) => {
      const target = docRef.current ? inspectTargetFromClick(docRef.current, winRef.current, e) : null;
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = iframe.getBoundingClientRect();
      onInspectMenuRef.current?.(target, { x: rect.left + e.clientX, y: rect.top + e.clientY });
    };
    const detach = () => {
      attachedDoc?.removeEventListener("keydown", onKey, true);
      attachedDoc?.removeEventListener("click", onClick, true);
      attachedDoc?.removeEventListener("auxclick", onAuxClick, true);
      attachedDoc?.removeEventListener("contextmenu", onContextMenu, true);
      attachedWin?.removeEventListener("keydown", onKey, true);
      attachedWin?.removeEventListener("wheel", onWheel, true);
      attachedDoc = null;
      attachedWin = null;
    };
    const setup = () => {
      const doc = iframe.contentDocument;
      const win = iframe.contentWindow;
      if (!doc) return;
      docRef.current = doc;
      winRef.current = win;
      if (attachedDoc !== doc || attachedWin !== win) {
        detach();
        doc.addEventListener("keydown", onKey, true);
        doc.addEventListener("click", onClick, true);
        doc.addEventListener("auxclick", onAuxClick, true);
        doc.addEventListener("contextmenu", onContextMenu, true);
        win?.addEventListener("keydown", onKey, true);
        win?.addEventListener("wheel", onWheel, { capture: true, passive: false });
        attachedDoc = doc;
        attachedWin = win;
      }
      if (doc.documentElement) doc.documentElement.style.cursor = inspectActiveRef.current ? "crosshair" : "";
      applySafeZoom(doc);
      if (queryRef.current) runFind(queryRef.current, optionsRef.current);
    };
    const watchDocumentSwap = () => {
      setup();
      attempts += 1;
      // WebView2 can swap the initial about:blank document for the real srcDoc after React has
      // already committed. Keep watching briefly so first-paint Ctrl+F binds to the final document.
      if (attempts < 120) raf = window.requestAnimationFrame(watchDocumentSwap);
    };
    iframe.addEventListener("load", setup);
    setup(); // first-mount race: srcDoc may already have loaded before any load listener exists.
    raf = window.requestAnimationFrame(watchDocumentSwap);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      iframe.removeEventListener("load", setup);
      detach();
    };
  }, [srcDoc, runFind, applySafeZoom, adjustSafeZoom]);

  useEffect(() => {
    if (docRef.current?.documentElement) docRef.current.documentElement.style.cursor = inspectActive ? "crosshair" : "";
  }, [inspectActive]);

  return (
    <div className="relative h-full w-full">
      {zoomHud ? (
        <div className="pointer-events-none absolute right-4 top-4 z-10 rounded-md border border-line bg-panel/95 px-2.5 py-1 text-xs font-semibold text-muted shadow-sm">
          {zoomHud}
        </div>
      ) : null}
      <iframe
        ref={iframeRef}
        title="HTML preview"
        sandbox="allow-same-origin"
        srcDoc={srcDoc}
        className="h-full w-full border-0"
        // See HtmlDocument: match the app scheme + ink so a mode switch doesn't flash white.
        style={{ colorScheme: appColorScheme(), background: "var(--ink)" }}
      />
      {showBackToTop && <BackToTopButton onClick={scrollSafePreviewToTop} />}
    </div>
  );
}
