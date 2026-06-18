import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { EditorView } from "@codemirror/view";
import { formatFromPath, type SearchProvider, type ViewMode } from "../types";
import {
  buildInteractivePreviewHtml,
  extractInlineStyleCss,
} from "./htmlInteractive";
import {
  INTERACTIVE_HTML_SCROLL,
  isInteractiveFindOpen,
  isInteractiveFindResult,
  isInteractiveHtmlLinkMessage,
  isInteractiveInspectMenu,
  isInteractiveInspectTarget,
  isInteractiveContextTarget,
  isInteractiveZoomMessage,
  postLiveCss,
  postInteractiveScrollTop,
  postInteractiveSelectAll,
  postScrollToInspect,
} from "./htmlInteractiveProtocol";
import { HtmlViewer } from "./HtmlViewer";
import { BackToTopButton } from "../BackToTopButton";
import { TextEditor, type SourceEditorViewState } from "../txt/TxtEditor";
import { scrollPosIntoView } from "../txt/cmScroll";
import { appColorScheme, previewBootHtml } from "./htmlInline";
import { logEvent } from "../../state/diagnostics";
import { onContextOpenLinkExternal, onContextOpenLinkTab, onContextViewSource, openDevtools, openExternal } from "../../state/bridge";
import { errorMessage } from "../../state/errors";
import { useSettings } from "../../settings/settings";
import type { HtmlPageBuffer } from "./sessionTypes";
import { BlockedLinkPrompt } from "./HtmlDocumentChrome";
import { PreviewChrome } from "../PreviewChrome";
import { type Viewport, viewportForPreviewWidth, viewportWidthPx } from "../previewViewport";
import { PreviewMessage } from "../PreviewMessage";
import { useHtmlNavigation } from "./useHtmlNavigation";
import { useHtmlPreviewFind } from "./useHtmlPreviewFind";
import { findSourceRange, parseAndMapSource, type HtmlInspectTarget, type SourceRange } from "./sourceMap";

// Compare two HTML strings ignoring inline <style> contents: a CSS-only edit yields equal results,
// so the live preview can hot-apply that CSS instead of doing a (script-restarting) full rebuild.
function structuralPart(html: string): string {
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "<style></style>");
}

function initialSourceDrawerOpen(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("source") === "1";
}

type ViewportMode = "auto" | Viewport;

function FullscreenIcon({ restore }: { restore: boolean }) {
  return restore ? (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
      <path d="M6.5 2.5v4h-4M9.5 13.5v-4h4M2.5 6.5 6.5 2.5M13.5 9.5l-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
      <path d="M6.5 2.5h-4v4M9.5 13.5h4v-4M2.5 2.5l4 4M13.5 13.5l-4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface Props {
  /** The originally-opened file. Its folder is the trusted site root; never changes as you navigate. */
  entryPath: string;
  /** Shared ViewMode; for HTML only interactive (default) / preview (Safe) apply now — Code is gone,
   *  replaced by the in-place source drawer below. A stale persisted "source" falls back to interactive.
   *  Flipped between interactive (scripts ON) and preview/Safe (scripts OFF) by the scripts switch in
   *  the action bar above — HtmlDocument only READS it (drives `mode`); it doesn't own the toggle. */
  view: ViewMode;
  /** Live, editable source of the ENTRY doc (owned by App via the shared edits buffer). */
  text: string;
  onChange: (text: string) => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  findBar?: ReactNode;
  onRequestFind?: () => void;
  /** Open a linked doc as its own ViewRight tab. `background` (new-tab gesture) adds it without
   *  switching away from the current document. */
  onOpenPath?: (path: string, opts?: { background?: boolean }) => void;
  /** Inactive keep-alive panes stay mounted but must not own global shortcut events. */
  active?: boolean;

  // ── HTML site session (sub-page buffers live at App level; see useDocumentTabs) ──
  /** Editable buffers for navigated (non-entry) pages in this session, keyed by absolute path. */
  pageBuffers: Record<string, HtmlPageBuffer>;
  /** Bumped by App on save/apply/discard — the signal to rebuild the preview from the current buffer. */
  applyNonce: number;
  /** Absolute paths of every dirty page in this session (entry + subs) — drives the page dirty marker. */
  dirtyPagePaths: string[];
  /** Seed a sub-page buffer from disk on first visit (no-op for the entry / already-loaded page). */
  onEnsurePage: (entryPath: string, pagePath: string) => void;
  /** Edit a page's buffer (entry routes to onChange; subs to App's per-page buffer). */
  onPageChange: (entryPath: string, pagePath: string, text: string) => void;
  /** Report the in-site page currently shown (App needs it for Ctrl+S targeting). */
  onSetActivePage: (entryPath: string, pagePath: string) => void;
  /** Save one page to disk (entry or sub). */
  onSavePage: (entryPath: string, pagePath: string) => void;
  /** Revert one page's buffer to its on-disk content. */
  onDiscardPage: (entryPath: string, pagePath: string) => void;
  /** Re-read a page from disk (refresh, browser-style). Prompts if the page has unsaved edits. */
  onReloadFromDisk: (path: string) => void;
  /** Durable preview scroll (Phase 1): seeded on mount so scroll survives a tab-switch unmount. */
  initialPreviewScrollY?: number;
  /** Report the live preview scroll up to App's per-tab store (so it's restored on return). */
  onPreviewScroll?: (y: number) => void;
}

/**
 * One tab = one local-site session. The tab is identified by `entryPath`; `activePath` is the page
 * currently shown and may roam to sub-pages as the user navigates (always under the entry folder —
 * Rust enforces containment). Switching modes/opening the source drawer keeps this component mounted,
 * so the nav stack and every page's edit buffer survive.
 *
 * Editing model (browser "Overrides"-style): the source drawer edits each page's buffer; the preview
 * reloads only on Save/Apply/navigation (not per keystroke), so a running scripted page keeps its
 * state. CSS edits hot-apply live via a postMessage bridge (Interactive only) — matching DevTools.
 *
 * Navigation/history lives in useHtmlNavigation; preview find lives in useHtmlPreviewFind. What stays
 * here is the preview-build lifecycle (applied snapshot → srcDoc), the source drawer, and the layout.
 */
export function HtmlDocument({
  entryPath,
  view,
  text,
  onChange,
  registerSearchProvider,
  findBar,
  onRequestFind,
  onOpenPath,
  active = true,
  pageBuffers,
  applyNonce,
  dirtyPagePaths,
  onEnsurePage,
  onPageChange,
  onSetActivePage,
  onSavePage,
  onDiscardPage,
  onReloadFromDisk,
  initialPreviewScrollY,
  onPreviewScroll,
}: Props) {
  const { settings } = useSettings();
  // Changes when the palette changes; rebuilds the iframe so its baked scrollbar colors follow the
  // active theme (a separate document can't read the app's live CSS vars).
  const themeKey = `${settings.themeId}:${settings.customPrimary ?? ""}`;
  const sessionId = useMemo(
    () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`),
    [],
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // The element under the last right-click in the interactive iframe (recorded by the bridge without
  // suppressing the native menu). Used when the user picks the grafted native "View source" item.
  const lastContextTargetRef = useRef<HtmlInspectTarget | null>(null);
  // True briefly after a Reload so that when the disk re-read lands (changing the buffer), we snapshot
  // the fresh content into `applied`. Bounded by a timeout so a later keystroke isn't mistaken for it.
  const reloadPendingRef = useRef(false);
  const [srcDoc, setSrcDoc] = useState(() => previewBootHtml());
  const [nonce, setNonce] = useState(0); // bumped by Reload to force a rebuild
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(initialSourceDrawerOpen);
  // The content the preview currently renders. Updated only on navigation, save/apply (applyNonce),
  // a sub-page's disk load completing, and Reload — NOT on every keystroke, so the running page keeps
  // its state while you edit. Live CSS still hot-applies between these via the bridge (Interactive).
  const [applied, setApplied] = useState("");
  const [drawerWidth, setDrawerWidth] = useState(460); // px; user-draggable via the splitter
  const [sourceFullscreen, setSourceFullscreen] = useState(false);
  const [viewportMode, setViewportMode] = useState<ViewportMode>("auto");
  // Mask the Interactive<->Safe swap with an opaque ink layer (effect below, once `mode` is in scope).
  const [swapping, setSwapping] = useState(false);
  const swapFirstRun = useRef(true);
  const [autoViewport, setAutoViewport] = useState<Viewport>("desktop");
  const [previewZoomHud, setPreviewZoomHud] = useState<string | null>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const previewZoomTimer = useRef<number | null>(null);
  // Seed from App's durable store so the scroll survives a tab-switch unmount (Phase 1); also restored
  // across live rebuilds within a session.
  const scrollYRef = useRef(initialPreviewScrollY ?? 0);
  // Ref so the bridge message effect can persist scroll without resubscribing on every render.
  const onPreviewScrollRef = useRef(onPreviewScroll);
  onPreviewScrollRef.current = onPreviewScroll;

  // Keep-alive diagnostic: this fires ONCE per real mount. If it fires again for the same tab after a
  // tab switch, the component is being remounted (keep-alive broken) — visible in Settings → Diagnostics.
  useEffect(() => {
    logEvent("html:mount", entryPath);
  }, [entryPath]);
  const sourceViewStateRef = useRef<Record<string, SourceEditorViewState>>({});
  const sourceEditorRef = useRef<EditorView | null>(null);
  const pendingInspectRangeRef = useRef<SourceRange | null>(null);
  const [inspectMenu, setInspectMenu] = useState<{ target: HtmlInspectTarget; x: number; y: number } | null>(null);

  // In-tab navigation/history, local-link resolution, and the blocked-link prompt.
  const { activePath, pendingFragment, blocked, setBlocked, navigate, handleHref, goHistory, locateBlocked, copyBlocked, canGoBack, canGoForward } =
    useHtmlNavigation({ entryPath, onOpenPath, scrollYRef });

  const revealSourceRange = useCallback((range: SourceRange): boolean => {
    const view = sourceEditorRef.current;
    if (!view) return false;
    const start = Math.max(0, Math.min(view.state.doc.length, range.start));
    const end = Math.max(start, Math.min(view.state.doc.length, range.end));
    view.dispatch({ selection: { anchor: start, head: end } });
    view.focus();
    scrollPosIntoView(view, start); // CM's own scrollIntoView doesn't move the editor here — see cmScroll
    return true;
  }, []);

  useEffect(() => {
    const container = splitRef.current;
    if (!container) return;
    // IMPORTANT (keep-alive): if an inactive/transitioning pane ever reports width 0, do NOT reset the
    // auto-viewport from that zero width. It would pick a narrow/mobile frame, and on tab-switch-back
    // (real width → desktop → no frame) the device-frame wrapper toggles, RE-PARENTING the iframe, which
    // makes Chromium RELOAD the srcdoc (scripts re-run, scroll lost). Ignoring width 0 keeps the viewport
    // stable across hide/show, so the iframe never moves and never reloads.
    const update = () => {
      const w = container.getBoundingClientRect().width;
      if (w <= 0) return;
      setAutoViewport(viewportForPreviewWidth(w));
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Drag the splitter to resize the source drawer (its width is measured from the row's right edge).
  const startResize = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = splitRef.current;
    if (!container) return;
    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      setDrawerWidth(Math.max(280, Math.min(rect.width - 360, rect.right - ev.clientX)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  const mode: "interactive" | "preview" = view === "preview" ? "preview" : "interactive";

  // WebView2 paints a freshly-mounted iframe's compositor surface WHITE before its document commits
  // (ignoring the element's CSS background/color-scheme), so swapping the two preview subtrees flashes
  // white. Cover the handoff with a short timed ink overlay — not iframe onLoad (srcdoc's first load is
  // unreliable here); both modes boot to an ink document, so the overlay just hides the swap gap.
  useEffect(() => {
    if (swapFirstRun.current) {
      swapFirstRun.current = false;
      return; // first paint already loads under the boot doc; only MASK subsequent mode switches
    }
    setSwapping(true);
    const t = window.setTimeout(() => setSwapping(false), 220);
    return () => window.clearTimeout(t);
  }, [mode]);

  // Find in the rendered interactive preview (drawer closed): registers an html-preview provider that
  // drives the in-frame find engine; resolveFindResult settles each async postMessage round-trip.
  const { resolveFindResult } = useHtmlPreviewFind({ iframeRef, sessionId, mode, drawerOpen, error, registerSearchProvider });

  useEffect(
    () => () => {
      if (previewZoomTimer.current != null) window.clearTimeout(previewZoomTimer.current);
    },
    [],
  );

  const selectInteractivePreview = useCallback((): boolean => {
    if (mode !== "interactive" || drawerOpen || error) return false;
    postInteractiveSelectAll(iframeRef.current, sessionId);
    window.getSelection()?.removeAllRanges();
    return true;
  }, [drawerOpen, error, mode, sessionId]);

  const scrollInteractivePreviewToTop = useCallback(() => {
    postInteractiveScrollTop(iframeRef.current, sessionId);
    scrollYRef.current = 0;
  }, [sessionId]);

  const onEntry = activePath === entryPath;
  // Live, editable source for the active page: the entry's shared text, else its sub-page buffer.
  const activeBuffer = onEntry ? text : pageBuffers[activePath]?.edited ?? "";
  const activeDirty = dirtyPagePaths.includes(activePath);
  const subLoaded = onEntry || !!pageBuffers[activePath];
  // Key that flips when the preview SHOULD reload: navigation, a sub-page finishing its disk load,
  // and any save/apply/discard (applyNonce). Edits to the buffer do not change it.
  const appliedKey = `${activePath}|${onEntry ? "entry" : subLoaded ? "loaded" : "loading"}|${applyNonce}`;
  const inspectSourceRanges = useMemo(() => parseAndMapSource(activeBuffer), [activeBuffer]);

  const handleInspectTarget = useCallback(
    (target: HtmlInspectTarget) => {
      const range = findSourceRange(inspectSourceRanges, target);
      // Editor already mounted (drawer open) → reveal now. Drawer CLOSED → the editor is (re)mounting,
      // so we ONLY stash the range and let onEditorReady reveal it AFTER the editor measures. Firing our
      // own reveal here would race the mount: it can run on a not-yet-measured editor (scroll no-ops)
      // AND clear `pending`, preempting the robust post-mount reveal — that race was the intermittent
      // "View source works once, then not until you reopen the drawer" bug.
      const editorReady = !!sourceEditorRef.current;
      setDrawerOpen(true);
      // Opening the drawer narrows the preview, which can reflow the page (a CSS @media breakpoint) and
      // scroll the clicked element out of view. Ask the frame to scroll it back — twice, so we catch the
      // layout AFTER the iframe has finished resizing/reflowing (timing varies). Interactive only (the
      // bridge lives in that iframe; iframeRef is null in Safe mode so this is a harmless no-op there).
      if (mode === "interactive") {
        window.setTimeout(() => postScrollToInspect(iframeRef.current, sessionId), 80);
        window.setTimeout(() => postScrollToInspect(iframeRef.current, sessionId), 260);
      }
      if (!range) return;
      pendingInspectRangeRef.current = range;
      if (editorReady) {
        window.requestAnimationFrame(() => {
          const pending = pendingInspectRangeRef.current;
          if (pending && revealSourceRange(pending)) pendingInspectRangeRef.current = null;
        });
      }
    },
    [inspectSourceRanges, revealSourceRange, mode, sessionId],
  );

  const openInspectMenu = useCallback((target: HtmlInspectTarget, point: { x: number; y: number }) => {
    setInspectMenu({
      target,
      x: Math.max(8, Math.min(window.innerWidth - 140, point.x)),
      y: Math.max(8, Math.min(window.innerHeight - 64, point.y)),
    });
  }, []);

  const inspectFromMenu = useCallback(() => {
    const target = inspectMenu?.target;
    setInspectMenu(null);
    if (target) handleInspectTarget(target);
  }, [handleInspectTarget, inspectMenu]);

  const copyMenuValue = useCallback((value: string) => {
    void navigator.clipboard?.writeText(value).catch(() => {});
    setInspectMenu(null);
  }, []);

  // Seed the sub-page buffer on navigation, and report the active page up to App.
  useEffect(() => {
    if (!onEntry) onEnsurePage(entryPath, activePath);
    onSetActivePage(entryPath, activePath);
  }, [activePath, onEntry, entryPath, onEnsurePage, onSetActivePage]);

  // Snapshot the active page's current buffer into `applied` when (and only when) the preview should
  // reload. Reading the latest buffer here is intentional — between key changes the buffer can move
  // freely without disturbing the rendered preview.
  useEffect(() => {
    setApplied(onEntry ? text : pageBuffers[activePath]?.edited ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedKey]);

  // Build the sandboxed interactive srcDoc from the APPLIED snapshot (not the live buffer).
  useEffect(() => {
    if (mode !== "interactive") return;
    let cancelled = false;
    // Diagnostic: an iframe (re)build = scripts re-run + scroll reset (the "reload"). Logged so a tab
    // switch that triggers one is visible in Settings → Diagnostics (it should NOT fire on switch).
    logEvent("html:build", `${activePath} nonce=${nonce}`);
    setError(null);
    void buildInteractivePreviewHtml(applied, activePath, sessionId, entryPath, pendingFragment ?? undefined, scrollYRef.current)
      .then((built) => {
        if (cancelled) return;
        setSrcDoc(built);
      })
      .catch((e) => {
        if (!cancelled) setError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [mode, applied, activePath, sessionId, entryPath, nonce, themeKey, pendingFragment]);

  // Live CSS hot-apply (Interactive only): debounce the live buffer, extract its inline <style> CSS,
  // and push it into the running iframe via postMessage — no reload, so scripts/state survive. HTML
  // structure and JS changes still wait for Save (the rebuild above). Mirrors DevTools' live CSS.
  useEffect(() => {
    if (mode !== "interactive" || !drawerOpen) return;
    const id = window.setTimeout(() => {
      const css = extractInlineStyleCss(activeBuffer);
      postLiveCss(iframeRef.current, sessionId, css);
    }, 200);
    return () => window.clearTimeout(id);
  }, [activeBuffer, drawerOpen, mode, sessionId]);

  // Live preview: rebuild from the live buffer shortly after typing stops, so HTML/structure edits
  // appear WITHOUT pressing Save (Save still persists to disk). In Interactive a CSS-only edit is
  // skipped here — the bridge hot-applies it with no reload. Scroll is preserved via scrollYRef.
  useEffect(() => {
    if (!drawerOpen || activeBuffer === applied) return;
    if (mode === "interactive" && structuralPart(activeBuffer) === structuralPart(applied)) return;
    const id = window.setTimeout(() => setApplied(activeBuffer), 250);
    return () => window.clearTimeout(id);
  }, [activeBuffer, applied, drawerOpen, mode]);

  // Bridge: trust only messages from THIS iframe (event.source) carrying THIS session id. Handles
  // link clicks (open/navigate) and scroll reports (to restore scroll across a live rebuild).
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = iframeRef.current?.contentWindow;
      if (!frame || event.source !== frame) return;
      const data = event.data as { type?: unknown; sessionId?: unknown; y?: unknown };
      if (data && data.type === INTERACTIVE_HTML_SCROLL && data.sessionId === sessionId && typeof data.y === "number") {
        scrollYRef.current = data.y;
        onPreviewScrollRef.current?.(data.y); // persist to App's durable per-tab store (Phase 1)
        return;
      }
      if (isInteractiveZoomMessage(event.data, sessionId)) {
        setPreviewZoomHud(`${event.data.percent}%`);
        if (previewZoomTimer.current != null) window.clearTimeout(previewZoomTimer.current);
        previewZoomTimer.current = window.setTimeout(() => setPreviewZoomHud(null), 900);
        return;
      }
      // The sandboxed frame's Ctrl+F asks the app to open its FindBar (the frame can't reach it directly).
      if (isInteractiveFindOpen(event.data, sessionId)) {
        onRequestFind?.();
        return;
      }
      // A find result from the frame — hand it to the preview-find hook to settle its pending promise.
      if (isInteractiveFindResult(event.data, sessionId)) {
        resolveFindResult(event.data.requestId, { count: event.data.count, activeIndex: event.data.activeIndex });
        return;
      }
      if (isInteractiveInspectMenu(event.data, sessionId)) {
        const rect = iframeRef.current?.getBoundingClientRect();
        openInspectMenu(event.data, { x: (rect?.left ?? 0) + event.data.x, y: (rect?.top ?? 0) + event.data.y });
        return;
      }
      if (isInteractiveInspectTarget(event.data, sessionId)) {
        handleInspectTarget(event.data);
        return;
      }
      if (isInteractiveContextTarget(event.data, sessionId)) {
        // Native menu is open; just remember the target so "View source" (grafted) can reveal it.
        lastContextTargetRef.current = event.data;
        return;
      }
      if (!isInteractiveHtmlLinkMessage(event.data, sessionId)) return;
      void handleHref(event.data.href, event.data.newTab);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleHref, sessionId, onRequestFind, resolveFindResult, handleInspectTarget, openInspectMenu]);

  // The grafted native "View source" item (context_menu.rs) emits this Tauri event — reveal the element
  // the bridge recorded on the right-click that opened the menu.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void onContextViewSource(() => {
      const target = lastContextTargetRef.current;
      if (target) handleInspectTarget(target);
    }).then((un) => {
      if (cancelled) un();
      else unlisten = un;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [handleInspectTarget]);

  // The grafted native "Open link in new tab" item (context_menu.rs, srcdoc preview) emits this — open
  // the link the bridge recorded on the right-click as a new tab (local doc or VR web tab).
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void onContextOpenLinkTab(() => {
      const href = lastContextTargetRef.current?.href;
      if (href) void handleHref(href, true);
    }).then((un) => {
      if (cancelled) un();
      else unlisten = un;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [handleHref]);

  // Explicit escape hatch: keep normal link following in ViewRight, but let right-click send a captured
  // link to the OS browser/email handler when the user asks for it.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void onContextOpenLinkExternal(() => {
      const href = lastContextTargetRef.current?.href;
      if (href) void openExternal(href);
    }).then((un) => {
      if (cancelled) un();
      else unlisten = un;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!inspectMenu) return;
    const close = () => setInspectMenu(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", close);
    };
  }, [inspectMenu]);

  useEffect(() => {
    if (!drawerOpen) setSourceFullscreen(false);
  }, [drawerOpen]);

  useEffect(() => {
    if (!active) return;
    const onSelectAll = (event: Event) => {
      if (!selectInteractivePreview()) return;
      event.preventDefault();
    };
    window.addEventListener("viewright:html-select-all", onSelectAll);
    return () => window.removeEventListener("viewright:html-select-all", onSelectAll);
  }, [active, selectInteractivePreview]);

  // F12 toggles the integrated source view for HTML (dispatched from the global shortcut handler), the
  // same drawer the "source" button opens — instead of the detached WebView2 devtools window.
  useEffect(() => {
    if (!active) return;
    const onToggleSource = () => setDrawerOpen((o) => !o);
    window.addEventListener("viewright:html-toggle-source", onToggleSource);
    return () => window.removeEventListener("viewright:html-toggle-source", onToggleSource);
  }, [active]);

  // Browser-style refresh: re-read the CURRENT page from disk (prompts if it has unsaved edits) AND
  // force a preview rebuild so scripts re-run even when the bytes are unchanged. Used by the Reload
  // button and by Ctrl+R / F5 (dispatched from the global shortcut handler as "viewright:html-reload").
  const doReload = useCallback(() => {
    reloadPendingRef.current = true;
    onReloadFromDisk(activePath); // re-read disk (async; prompts if the page has unsaved edits)
    setNonce((n) => n + 1); // immediate re-run of the CURRENT content (covers the unchanged-bytes case)
    // Clear the flag if the disk read didn't change anything, so a later edit isn't treated as a reload.
    window.setTimeout(() => {
      reloadPendingRef.current = false;
    }, 1500);
  }, [onReloadFromDisk, activePath]);

  useEffect(() => {
    if (!active) return;
    window.addEventListener("viewright:html-reload", doReload);
    return () => window.removeEventListener("viewright:html-reload", doReload);
  }, [active, doReload]);

  // When a reload's disk re-read lands (the active buffer changes to the new on-disk content), snapshot
  // it into `applied` and bump `nonce` so the keyed iframe remounts with the fresh data. Guarded by
  // reloadPendingRef so ordinary keystrokes (which also change the buffer) never rebuild the preview.
  useEffect(() => {
    if (!reloadPendingRef.current) return;
    reloadPendingRef.current = false;
    setApplied(activeBuffer);
    setNonce((n) => n + 1);
  }, [activeBuffer]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "a") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      if (!selectInteractivePreview()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [selectInteractivePreview]);

  // Source-drawer edit/save/discard for the active page (entry vs sub routed by App).
  const onActiveSourceChange = useCallback(
    (next: string) => {
      if (onEntry) onChange(next);
      else onPageChange(entryPath, activePath, next);
    },
    [onEntry, onChange, onPageChange, entryPath, activePath],
  );
  // Save the active page through App's session save (handles entry vs sub) so the preview reloads
  // via applyNonce — consistent for the entry, sub-pages, and Ctrl+S.
  const onActiveSave = useCallback(() => {
    onSavePage(entryPath, activePath);
  }, [onSavePage, entryPath, activePath]);

  const activeName = activePath.split(/[\\/]/).pop() ?? activePath;
  const effectiveViewport = viewportMode === "auto" ? autoViewport : viewportMode;

  const viewportWidth = viewportWidthPx(effectiveViewport);

  const previewBody =
    mode === "interactive" ? (
      <iframe
        // Keyed by `nonce` so Reload (which bumps it) REMOUNTS the iframe — guarantees a real re-run
        // even when the rebuilt srcDoc bytes are identical (setting the same srcDoc wouldn't reload).
        key={`interactive:${nonce}`}
        ref={iframeRef}
        title="Interactive HTML preview"
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        className="h-full w-full border-0"
        // colorScheme + ink background kill the white flash when this iframe mounts on a mode switch:
        // a fresh iframe's empty document canvas is white under the default light scheme.
        style={{ colorScheme: appColorScheme(), background: "var(--ink)" }}
      />
    ) : (
      <HtmlViewer
        key={`${activePath}:${nonce}`}
        content={applied}
        docPath={activePath}
        rootPath={entryPath}
        themeKey={themeKey}
        registerSearchProvider={drawerOpen ? undefined : registerSearchProvider}
        showBackToTop={!drawerOpen}
        onInspectTarget={handleInspectTarget}
        onInspectMenu={openInspectMenu}
        onRequestFind={onRequestFind}
        onOpenPath={(p, opts) => (formatFromPath(p) === "html" && !opts?.background ? navigate(p) : onOpenPath?.(p, opts))}
      />
    );

  const preview =
    error ? (
      <PreviewMessage title="Preview failed" body={error} />
    ) : viewportWidth ? (
      // Browser-style device frame: constrain the preview width, centered on a backdrop.
      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-ink/50 p-4">
        <div className="h-full overflow-hidden rounded-md border border-line bg-ink shadow-2xl" style={{ width: viewportWidth, maxWidth: "100%" }}>
          {previewBody}
        </div>
      </div>
    ) : (
      previewBody
    );

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-ink">
      <PreviewChrome
        address={activePath}
        dirty={activeDirty}
        viewport={effectiveViewport}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onBack={() => goHistory(-1)}
        onForward={() => goHistory(1)}
        onViewport={(next) => setViewportMode(next === "desktop" ? "auto" : next)}
        onReload={doReload}
        trailing={{ label: "source", ariaLabel: "Toggle source", active: drawerOpen, onClick: () => setDrawerOpen((o) => !o) }}
      />

      <div ref={splitRef} data-html-preview-split className="flex min-h-0 flex-1">
        {!sourceFullscreen && (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {previewZoomHud && (
            <div className="pointer-events-none absolute right-4 top-4 z-30 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-xs text-muted shadow-xl">
              {previewZoomHud}
            </div>
          )}
          {preview}
          {swapping && <div className="pointer-events-none absolute inset-0 z-20 bg-ink" aria-hidden />}
          {mode === "interactive" && !drawerOpen && !error && <BackToTopButton onClick={scrollInteractivePreviewToTop} />}
        </div>
        )}

        {drawerOpen && !sourceFullscreen && (
          <div
            onPointerDown={startResize}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize source drawer"
            className="w-1.5 shrink-0 cursor-col-resize bg-line transition-colors hover:bg-copper/60"
          />
        )}
        {drawerOpen && (
          <div className={`flex min-w-0 flex-col bg-panel ${sourceFullscreen ? "flex-1" : "shrink-0"}`} style={sourceFullscreen ? undefined : { width: drawerWidth }}>
            <div className="min-h-0 flex-1">
              {subLoaded ? (
                <TextEditor
                  key={activePath}
                  mono
                  language="html"
                  text={activeBuffer}
                  onChange={onActiveSourceChange}
                  onSave={onActiveSave}
                  registerSearchProvider={registerSearchProvider}
                  findBar={findBar}
                  sourceToolbarActions={
                    <>
                      <button
                        type="button"
                        onClick={() => setSourceFullscreen((value) => !value)}
                        className="vr-press vr-focus flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-paper"
                        aria-label={sourceFullscreen ? "Restore HTML split" : "Expand HTML source"}
                        title={sourceFullscreen ? "Restore split" : "Expand source"}
                      >
                        <FullscreenIcon restore={sourceFullscreen} />
                      </button>
                      <button
                        type="button"
                        onClick={onActiveSave}
                        title={`Save ${activeName}`}
                        className={`vr-press vr-focus rounded px-2 py-1 ${activeDirty ? "text-copper-hi" : "text-muted hover:bg-panel-2 hover:text-paper"}`}
                      >
                        save
                      </button>
                      <button
                        type="button"
                        onClick={() => onDiscardPage(entryPath, activePath)}
                        disabled={!activeDirty}
                        title={`Discard ${activeName}`}
                        className="vr-press vr-focus rounded px-2 py-1 text-muted hover:bg-panel-2 hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        discard
                      </button>
                    </>
                  }
                  initialViewState={sourceViewStateRef.current[activePath] ?? null}
                  onViewStateChange={(state) => {
                    sourceViewStateRef.current[activePath] = state;
                  }}
                  onEditorReady={(view) => {
                    sourceEditorRef.current = view;
                    if (!view) return;
                    const pending = pendingInspectRangeRef.current;
                    if (!pending) return;
                    // The editor restores its saved scroll in a rAF right after this fires (see
                    // TextEditor mount). Reveal on a LATER frame so our scroll-to-match isn't undone —
                    // otherwise inspecting from a freshly-opened drawer selects the range off-screen.
                    window.requestAnimationFrame(() =>
                      window.requestAnimationFrame(() => {
                        const range = pendingInspectRangeRef.current;
                        if (range && revealSourceRange(range)) pendingInspectRangeRef.current = null;
                      }),
                    );
                  }}
                />
              ) : (
                <div className="flex h-full items-center justify-center font-mono text-xs text-muted-2">Loading source…</div>
              )}
            </div>
          </div>
        )}
      </div>

      {inspectMenu && (
        <>
          <button
            type="button"
            aria-label="Close HTML context menu"
            className="no-print fixed inset-0 z-[79] cursor-default bg-transparent"
            onClick={() => setInspectMenu(null)}
          />
          <div
            className="no-print fixed z-[80] min-w-40 rounded-md border border-line bg-panel p-1 font-mono text-xs shadow-2xl"
            style={{ left: inspectMenu.x, top: inspectMenu.y }}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
              onClick={() => copyMenuValue(inspectMenu.target.selectedText || inspectMenu.target.text)}
            >
              Copy
            </button>
            {inspectMenu.target.href && (
              <>
                <button
                  type="button"
                  className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
                  onClick={() => {
                    const href = inspectMenu.target.href;
                    setInspectMenu(null);
                    if (href) void handleHref(href, true);
                  }}
                >
                  Open link in new tab
                </button>
                <button
                  type="button"
                  className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
                  onClick={() => copyMenuValue(inspectMenu.target.href!)}
                >
                  Copy link address
                </button>
              </>
            )}
            {inspectMenu.target.src && (
              <button
                type="button"
                className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
                onClick={() => copyMenuValue(inspectMenu.target.src!)}
              >
                Copy image address
              </button>
            )}
            {/* Safe-mode menu (scriptless render). "View source" = jump to this element in ViewRight's
                editable, save-to-file source drawer. "Open DevTools" opens the Chromium inspector.
                (Interactive mode uses WebView2's native menu instead — native Inspect + a grafted
                "View source" item; see context_menu.rs.) */}
            <button type="button" className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper" onClick={inspectFromMenu}>
              View source
            </button>
            <button
              type="button"
              className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
              onClick={() => {
                setInspectMenu(null);
                void openDevtools();
              }}
            >
              Open DevTools
            </button>
          </div>
        </>
      )}

      {blocked && (
        <BlockedLinkPrompt href={blocked.href} reason={blocked.reason} onLocate={() => void locateBlocked()} onCopy={() => void copyBlocked()} onDismiss={() => setBlocked(null)} />
      )}
    </div>
  );
}
