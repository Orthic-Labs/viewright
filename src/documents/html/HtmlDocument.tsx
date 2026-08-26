import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { EditorView } from "@codemirror/view";
import type { SearchProvider, ViewMode } from "../types";
import { buildInteractivePreviewHtml, extractInlineStyleCss } from "./htmlInteractive";
import {
  postInteractivePrint,
  postLiveCss,
  postInteractiveThemeCss,
  postInteractiveScrollTop,
  postInteractiveSelectAll,
  postInteractiveZoomReset,
  postScrollToInspect,
} from "./htmlInteractiveProtocol";
import type { SourceEditorViewState } from "../txt/TxtEditor";
import { scrollPosIntoView } from "../txt/cmScroll";
import type { SiteRootGrant } from "./htmlInline";
import { previewBootHtml } from "./htmlInline";
import { grantSiteRoot, revokeSiteRoot } from "../../state/tauriBridge";
import { logEvent, logError } from "../../state/diagnostics";
import { toast } from "../../state/toastBus";
import { printIsolatedHtmlMarkup } from "../../app/documentPrinting";
import { errorMessage } from "../../state/errors";
import { useSettings } from "../../settings/settings";
import type { HtmlPageBuffer } from "./sessionTypes";
import { BlockedLinkPrompt } from "./HtmlDocumentChrome";
import { PreviewChrome } from "../PreviewChrome";
import { type Viewport, viewportForPreviewWidth, viewportWidthPx } from "../previewViewport";
import { useHtmlNavigation } from "./useHtmlNavigation";
import { useHtmlPreviewFind } from "./useHtmlPreviewFind";
import {
  findSourceRange,
  parseAndMapSource,
  decodeHtmlEntities,
  type HtmlInspectTarget,
  type SourceRange,
} from "./sourceMap";
import { rightDrawerWidth } from "../splitResizeMath";
import { htmlThemeStyleCss } from "./htmlTheme";
import { useHtmlDocumentBridge } from "./HtmlDocumentBridge";
import { HtmlDocumentView } from "./HtmlDocumentView";
import { HtmlDocumentSource } from "./HtmlDocumentSource";
import { HtmlDocumentEdit } from "./HtmlDocumentEdit";
import { scheduleAfterPaint } from "../../app/deferredMount";
import { useCloseFindOnSurfaceChange } from "../../app/useCloseFindOnSurfaceChange";
import {
  HtmlSafeBlockEditor,
  type HtmlEditorToolbarState,
  type HtmlSafeBlockEditorHandle,
} from "./HtmlSafeBlockEditor";
import { HtmlRichEditToolbar } from "./HtmlRichEditToolbar";
import { resolveSafeBlockTarget, sourceChecksum, type HtmlSafeBlockTarget } from "./sourceMap";
import {
  htmlColdStateCache,
  htmlSrcDocCache,
  trackCancelledHtmlBuild,
  trackHtmlDocumentMount,
  trackHtmlObserver,
  trackHtmlUnmount,
} from "./htmlResourceLifecycle";
import { useOptionalBlockDrafts } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import {
  incHistoryEntries,
  incIframeLoads,
  incPreviewGenerations,
  incSourceWrites,
} from "../perfEventCounters";
import {
  HtmlMutationError,
  commitHtmlMutation,
  type HtmlMutationPlan,
  type HtmlSourcePatch,
} from "./htmlMutationEngine";
import {
  HtmlOperationError,
  deleteNodePlan,
  insertSiblingPlan,
  moveSiblingPlan,
  imageInsertPlan,
  imageReplacePlan,
  planInlineTextReplace,
  planStructuralOp,
  removeLinkPlan,
  renameBlockPlan,
  resolveInlineAnchor,
  setAttributePlan,
  removeAttributePlan,
  locateElement,
  setLinkPlan,
  unwrapPlan,
  wrapPlan,
  type RichBlockOp,
  type StructuralAction,
  type StructuralSurface,
} from "./htmlOperationPlanner";

/** Page-scoped history entry: the exact committed plan plus its exact inverse. */
interface HtmlBlockHistoryEntry {
  pagePath: string;
  /** Forward plan, valid at its committed revision (redo). */
  plan: HtmlMutationPlan;
  /** Exact inverse plan, valid at the committed revision (undo). */
  inversePlan: HtmlMutationPlan;
}

function planTextStillAtRange(source: string, plan: HtmlMutationPlan): boolean {
  // Live-typing heuristic: a committed plan's replacement text is still present at its
  // recorded ranges, so the buffer change is a continuation, not an external replacement.
  return plan.patches.every((patch) => {
    const start = patch.range.start;
    return source.slice(start, start + patch.text.length) === patch.text;
  });
}

// Compare two HTML strings ignoring inline <style> contents: a CSS-only edit yields equal results,
// so the live preview can hot-apply that CSS instead of doing a (script-restarting) full rebuild.
function structuralPart(html: string): string {
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "<style></style>");
}

// How long typing must pause before the preview rebuilds. A full structural rebuild reparses the
// document and re-inlines scripts, so this cannot fire per keystroke — but 250ms sat far enough past
// the ~100ms threshold where a change still feels caused by your typing that it read as lag. CSS-only
// edits never reach here; the bridge hot-applies those with no rebuild at all.
const LIVE_PREVIEW_DEBOUNCE_MS = 120;

function initialSourceDrawerOpen(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("source") === "1";
}

type ViewportMode = "auto" | Viewport;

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
  findMode?: "find" | "replace";
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
  /** Close the shared find bar. The drawer and the preview search DIFFERENT surfaces, so an open
   *  find must not silently survive the switch between them. */
  onCloseFind?: () => void;
  /** Open a linked doc as its own ViewRight tab. `background` (new-tab gesture) adds it without
   *  switching away from the current document. */
  onOpenPath?: (path: string, opts?: { background?: boolean }) => void;
  /** Switch Interactive edit requests into Safe before creating a rich-edit draft. */
  onChangeView?: (view: ViewMode) => void;
  /** Inactive keep-alive panes stay mounted but must not own global shortcut events. */
  active?: boolean;

  // ── HTML site session (sub-page buffers live at App level; see useDocumentTabs) ──
  /** Editable buffers for navigated (non-entry) pages in this session, keyed by absolute path. */
  pageBuffers: Record<string, HtmlPageBuffer>;
  /** @deprecated — preview now reloads solely on renderedRevision (sourceChecksum) changes. Kept for backward compat; ignored. */
  applyNonce?: number;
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
  onReloadFromDisk: (path: string, options?: { force?: boolean }) => void;
  /** Durable preview scroll (Phase 1): seeded on mount so scroll survives a tab-switch unmount. */
  initialPreviewScrollY?: number;
  /** Report the live preview scroll up to App's per-tab store (so it's restored on return). */
  onPreviewScroll?: (y: number) => void;
  /** App-owned source selection/scroll, retained if this dirty session is shelled. */
  sourceViewStateRef?: RefObject<Record<string, SourceEditorViewState>>;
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
 * Navigation/history lives in useHtmlNavigation; preview find lives in useHtmlPreviewFind; the
 * postMessage/context-menu bridge lives in useHtmlDocumentBridge. This file owns the preview-build
 * lifecycle (applied snapshot → srcDoc), the source drawer state, and layout — rendering is delegated
 * to HtmlDocumentView (preview surface), HtmlDocumentSource (source drawer), and HtmlDocumentEdit
 * (inspect context menu).
 */
export function HtmlDocument({
  entryPath,
  view,
  text,
  onChange,
  registerSearchProvider,
  findBar,
  findMode,
  onRequestFind,
  onRequestReplace,
  onCloseFind,
  onOpenPath,
  onChangeView,
  active = true,
  pageBuffers,
  applyNonce = 0,
  dirtyPagePaths,
  onEnsurePage,
  onPageChange,
  onSetActivePage,
  onSavePage,
  onDiscardPage,
  onReloadFromDisk,
  initialPreviewScrollY,
  onPreviewScroll,
  sourceViewStateRef: externalSourceViewStateRef,
}: Props) {
  const optionalDrafts = useOptionalBlockDrafts();
  const fallbackDrafts = useRef(createBlockDraftRegistry()).current;
  const blockDrafts = optionalDrafts ?? fallbackDrafts;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    trackHtmlDocumentMount(entryPath);
    return () => {
      mountedRef.current = false;
      trackHtmlUnmount();
    };
  }, [entryPath]);
  const { settings } = useSettings();
  // Changes when the palette changes; theme CSS is hot-applied into the iframe without rebuilding it.
  const themeKey = `${settings.themeId}:${settings.bodyThemeId ?? ""}:${settings.primaryAccentId ?? ""}:${settings.customPrimary ?? ""}`;
  const sessionId = useMemo(
    () =>
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    [],
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const safeIframeRef = useRef<HTMLIFrameElement>(null);
  // The element under the last right-click in the interactive iframe (recorded by the bridge without
  // suppressing the native menu). Used when the user picks the grafted native "View source" item.
  const lastContextTargetRef = useRef<HtmlInspectTarget | null>(null);
  // True briefly after a Reload so that when the disk re-read lands (changing the buffer), we snapshot
  // the fresh content into `applied`. Bounded by a timeout so a later keystroke isn't mistaken for it.
  const reloadPendingRef = useRef(false);
  const [srcDoc, setSrcDoc] = useState(() => previewBootHtml());
  // One site-root grant per tab, inferred in Rust from `entryPath` (nearest enclosing project
  // directory). It is what lets the preview load assets that live above the document's own folder —
  // the way a browser does — and it is revoked when the tab unmounts so the grant never outlives it.
  // undefined = grant still resolving; null = resolved fallback without protocol grant. Never build
  // user HTML against tauri:// while resolution is pending or root-relative assets leak into app CSP.
  const [siteRoot, setSiteRoot] = useState<SiteRootGrant | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    let granted: string | null = null;
    void grantSiteRoot(entryPath).then((grant) => {
      if (cancelled) {
        // Unmounted while the grant was in flight — release it rather than leak it.
        if (grant) void revokeSiteRoot(grant.token);
        return;
      }
      granted = grant?.token ?? null;
      setSiteRoot(grant);
    });
    return () => {
      cancelled = true;
      if (granted) void revokeSiteRoot(granted);
    };
  }, [entryPath]);
  const [nonce, setNonce] = useState(0); // bumped by Reload to force a rebuild
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(initialSourceDrawerOpen);
  // Done used to lift the inline editor the instant it committed, but rebuilding the preview is
  // async — it reparses the document and re-inlines scripts before the new srcDoc commits. So the
  // overlay disappeared over the STILL-OLD rendering, the pre-edit text flashed back, and only then
  // did the edit appear. Hold the overlay until the rebuilt srcDoc lands, with a timeout so a failed
  // or superseded build can never strand it on screen.
  const srcDocRef = useRef("");
  const pendingEditorCloseRef = useRef<{ srcDocAtCommit: string; timer: number } | null>(null);

  useCloseFindOnSurfaceChange(drawerOpen, !!findMode, onCloseFind);
  // The content the preview currently renders. Updated only on navigation,
  // a sub-page's disk load completing, and Reload — NOT on every keystroke, so the running page keeps
  // its state while you edit. Ownership is renderedRevision (sourceChecksum): preview reloads only when
  // checksum !== renderedRevisionRef, not on save/apply nonce bumps. Live CSS hot-applies via bridge.
  const [applied, setApplied] = useState("");
  // Identity of the revision the preview currently renders. Sole owner of reload decisions.
  const renderedRevisionRef = useRef<string | null>(null);
  // Page-scoped inverse history for block Done (one entry per committed plan). Cleared/rebased on
  // external full-source replacement or explicit full-source save. Also drives Ctrl/Cmd+Z undo.
  const blockHistoryRef = useRef<HtmlBlockHistoryEntry[]>([]);
  const redoHistoryRef = useRef<HtmlBlockHistoryEntry[]>([]);
  // The canonical source the draft-commit path last committed. The buffer state update is async
  // (setCommittedSource / onPageChange re-render later), so runBlockStructuralOp must read the
  // FRESH committed bytes here or its plan resolves against the pre-edit source and silently
  // drops the text edit the draft just committed.
  const lastBlockCommitSourceRef = useRef<string | null>(null);
  // The first snapshot is committed in an effect. Keep the builder dormant until that effect has run:
  // otherwise React runs the builder once with the empty boot value and again with the real document.
  const [initialAppliedReady, setInitialAppliedReady] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(460); // px; user-draggable via the splitter
  const [sourceFullscreen, setSourceFullscreen] = useState(false);
  const [viewportMode, setViewportMode] = useState<ViewportMode>("auto");
  // Mask the Interactive<->Safe swap with an opaque ink layer (effect below, once `mode` is in scope).
  const [swapping, setSwapping] = useState(false);
  const swapFirstRun = useRef(true);
  const [autoViewport, setAutoViewport] = useState<Viewport>("desktop");
  const [previewZoomHud, setPreviewZoomHud] = useState<string | null>(null);
  // Browser-style status strip: the URL of the link currently under the pointer in the preview.
  const [hoveredLink, setHoveredLink] = useState<string | null>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const previewZoomTimer = useRef<number | null>(null);
  const inspectScrollCancelRef = useRef<(() => void) | null>(null);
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
  const localSourceViewStateRef = useRef<Record<string, SourceEditorViewState>>({});
  const sourceViewStateRef = externalSourceViewStateRef ?? localSourceViewStateRef;
  const sourceEditorRef = useRef<EditorView | null>(null);
  const pendingInspectRangeRef = useRef<SourceRange | null>(null);
  const [inspectMenu, setInspectMenu] = useState<{
    target: HtmlInspectTarget;
    x: number;
    y: number;
  } | null>(null);

  // In-tab navigation/history, local-link resolution, and the blocked-link prompt.
  const {
    activePath,
    pendingFragment,
    blocked,
    setBlocked,
    navigate,
    handleHref,
    goHistory,
    locateBlocked,
    copyBlocked,
    canGoBack,
    canGoForward,
  } = useHtmlNavigation({ entryPath, onOpenPath, scrollYRef });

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
    trackHtmlObserver(1);
    observer.observe(container);
    return () => {
      observer.disconnect();
      trackHtmlObserver(-1);
    };
  }, []);

  // Drag the splitter to resize the source drawer (its width is measured from the row's right edge).
  const startResize = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = splitRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    let frame = 0;
    let pointerX = e.clientX;
    const onMove = (ev: PointerEvent) => {
      pointerX = ev.clientX;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setDrawerWidth(rightDrawerWidth(bounds, pointerX));
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (frame) cancelAnimationFrame(frame);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  // Legacy persisted visual values degrade to Interactive; both rendered modes use scoped editing.
  const [fallbackView, setFallbackView] = useState<ViewMode | null>(null);
  const effectiveView = onChangeView ? view : (fallbackView ?? view);
  const mode = (effectiveView === "preview" ? "preview" : "interactive") as
    | "interactive"
    | "preview";
  const [safeTarget, setSafeTarget] = useState<HtmlSafeBlockTarget | null>(null);
  const pendingSafeTargetRef = useRef<HtmlSafeBlockTarget | null>(null);
  const restoreInteractiveAfterEditRef = useRef(false);
  const [richFormatting, setRichFormatting] = useState<HtmlEditorToolbarState>();
  // Narrow controls for the active rich-edit session; the top toolbar dereferences this at event
  // time (the editor mounts in the same render pass that first shows the toolbar).
  const richEditRef = useRef<HtmlSafeBlockEditorHandle | null>(null);

  const restoreInteractiveAfterTransientEdit = useCallback(() => {
    if (!restoreInteractiveAfterEditRef.current) return;
    restoreInteractiveAfterEditRef.current = false;
    pendingSafeTargetRef.current = null;
    if (onChangeView) onChangeView("interactive");
    else setFallbackView("interactive");
  }, [onChangeView]);
  const clearPendingEditorClose = useCallback(() => {
    const pending = pendingEditorCloseRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingEditorCloseRef.current = null;
    setSafeTarget(null);
    restoreInteractiveAfterTransientEdit();
  }, [restoreInteractiveAfterTransientEdit]);
  const closeInlineEditor = useCallback(() => {
    if (pendingEditorCloseRef.current) return;
    pendingEditorCloseRef.current = {
      srcDocAtCommit: srcDocRef.current,
      timer: window.setTimeout(clearPendingEditorClose, 1_200),
    };
  }, [clearPendingEditorClose]);

  useEffect(() => {
    if (!active || mode !== "interactive" || drawerOpen || error) return;
    const onPrint = (event: Event) => {
      event.preventDefault();
      if (mode === "interactive") {
        // Ask the frame for its rendered markup rather than printing it directly: the iframe is
        // pinned to the on-screen content-pane box, so contentWindow.print() would paginate against
        // that fixed viewport, not the full document (HtmlDocumentBridge.tsx handles the reply).
        postInteractivePrint(iframeRef.current, sessionId);
        return;
      }
      // Safe mode's iframe uses sandbox="allow-same-origin" (no allow-scripts), so the parent can
      // read its DOM directly — same clipping risk applies (fixed h-full/w-full box), same fix.
      const markup = iframeRef.current?.contentDocument?.documentElement?.outerHTML;
      if (!markup) return;
      void printIsolatedHtmlMarkup(markup).then((printed) => {
        if (printed) return;
        logError("print:failed");
        toast("Couldn't open print dialog", "error");
      });
    };
    window.addEventListener("viewright:print", onPrint);
    return () => window.removeEventListener("viewright:print", onPrint);
  }, [active, drawerOpen, error, mode, sessionId]);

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
  }, []);

  // Find in the rendered interactive preview (drawer closed): registers an html-preview provider that
  // drives the in-frame find engine; resolveFindResult settles each async postMessage round-trip.
  const { resolveFindResult } = useHtmlPreviewFind({
    iframeRef,
    sessionId,
    mode,
    drawerOpen,
    error,
    registerSearchProvider,
  });

  useEffect(
    () => () => {
      if (previewZoomTimer.current != null) window.clearTimeout(previewZoomTimer.current);
      inspectScrollCancelRef.current?.();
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

  // The frame owns its zoom (opaque origin — the parent cannot restyle it), so reset is a request.
  // The frame answers with a fresh percent, which is what clears the HUD.
  const resetInteractivePreviewZoom = useCallback(() => {
    postInteractiveZoomReset(iframeRef.current, sessionId);
  }, [sessionId]);

  const onEntry = activePath === entryPath;
  // Live, editable source for the active page: the entry's shared text, else its sub-page buffer.
  // A rendered-pane (double-click) commit writes through `onChange` into the app's edit store, which
  // deliberately mutates a ref WITHOUT re-rendering App — keystrokes must not repaint heavy viewers.
  // The upshot is that the `text` prop this pane receives stays frozen at the pre-edit bytes, so the
  // snapshot effect below would read those stale bytes, find a checksum that disagrees with the
  // revision it just rendered, and overwrite the edit with the original. Hold our own committed
  // source as the entry buffer until the prop catches up.
  //
  // Sub-pages never needed this: `onPageChange` updates app STATE, so `pageBuffers` re-renders with
  // the edit already in it.
  const [committedSource, setCommittedSource] = useState<string | null>(null);
  // Any real change to `text` — disk reload, the watcher, a discard, or simply the store catching up
  // — is authority and supersedes the local commit. Adjusted during render rather than in an effect
  // so the override is gone in the SAME pass that delivers the new prop; an effect would leave one
  // commit where the new bytes and the stale override are both live.
  const [seenText, setSeenText] = useState(text);
  if (text !== seenText) {
    setSeenText(text);
    if (committedSource !== null) setCommittedSource(null);
  }
  const activeBuffer = onEntry
    ? (committedSource ?? text)
    : (pageBuffers[activePath]?.edited ?? "");
  /**
   * Route one page-source commit (rendered-pane Done, undo, redo) to whoever owns that page's
   * buffer. The entry additionally parks the bytes locally — see `committedSource` above — so the
   * edit survives until the frozen `text` prop catches up.
   */
  const commitSource = useCallback(
    (nextSource: string) => {
      if (onEntry) {
        setCommittedSource(nextSource);
        onChange(nextSource);
      } else onPageChange(entryPath, activePath, nextSource);
    },
    [activePath, entryPath, onChange, onEntry, onPageChange],
  );
  const activeBufferRef = useRef(activeBuffer);
  activeBufferRef.current = activeBuffer;
  // Sub-page buffers own a monotonic revision token. Entry pages still use their shared source
  // checksum because App's entry edit store is the canonical owner. Keep a local counter in sync
  // so a sequence of visual commits cannot reuse one token before debounced page props publish.
  const pageRevision = onEntry ? undefined : (pageBuffers[activePath]?.revision ?? 0);
  const pageRevisionRef = useRef({ path: activePath, value: pageRevision ?? 0 });
  if (pageRevisionRef.current.path !== activePath) {
    pageRevisionRef.current = { path: activePath, value: pageRevision ?? 0 };
  } else if (pageRevision !== undefined && pageRevision > pageRevisionRef.current.value) {
    pageRevisionRef.current.value = pageRevision;
  }
  const revisionForSource = useCallback(
    (source: string) =>
      onEntry
        ? sourceChecksum(source)
        : source === activeBufferRef.current
          ? pageRevisionRef.current.value
          : pageRevisionRef.current.value + 1,
    [onEntry],
  );
  const commitPageMutation = useCallback(
    (source: string, plan: HtmlMutationPlan) => {
      const committed = commitHtmlMutation(source, plan, { revisionOf: revisionForSource });
      if (!onEntry) pageRevisionRef.current.value += 1;
      return committed;
    },
    [onEntry, revisionForSource],
  );
  // Cold tabs destroy their iframe/editor work. Preserve only coherent rendered bytes + revision so
  // remount can avoid a boot blank; source/page/scroll/drafts remain owned by existing app stores.
  const coldRestoredRef = useRef(false);
  const coldStateRef = useRef({ activePath, applied });
  coldStateRef.current = { activePath, applied };
  useEffect(() => {
    if (coldRestoredRef.current) return;
    coldRestoredRef.current = true;
    const cached = htmlColdStateCache.get(`${entryPath}\u0000${activePath}`);
    if (!cached || cached.renderedRevision !== sourceChecksum(activeBuffer)) return;
    renderedRevisionRef.current = cached.renderedRevision;
    setApplied(cached.applied);
    setInitialAppliedReady(true);
  }, [activeBuffer, activePath, entryPath]);
  useEffect(
    () => () => {
      const { activePath: currentPath, applied: currentApplied } = coldStateRef.current;
      const revision = renderedRevisionRef.current;
      if (revision && currentApplied)
        htmlColdStateCache.set(`${entryPath}\u0000${currentPath}`, {
          applied: currentApplied,
          renderedRevision: revision,
        });
    },
    [entryPath],
  );
  const openSafeBlockTarget = useCallback(
    async (target: HtmlSafeBlockTarget): Promise<boolean> => {
      if (drawerOpen) {
        toast("Close Source before entering HTML rich edit.", "error");
        sourceEditorRef.current?.focus();
        return false;
      }
      if (target.pagePath !== activePath) return false;
      const identity = { documentPath: entryPath, pagePath: activePath };
      const existingDraft = blockDrafts.get(identity);
      if (existingDraft) {
        const existingMatch = resolveSafeBlockTarget(activeBufferRef.current, target);
        const existingRange = existingDraft.sourceRange;
        const sameTarget =
          !!existingMatch &&
          !!existingRange &&
          existingRange.start === existingMatch.range.start &&
          existingRange.end === existingMatch.range.end;
        if (sameTarget) {
          setSafeTarget(target);
          return true;
        }
        // Persistent selection surface (HTML-EDITING-ARCHITECTURE.md §10 step 5): the page
        // stays mounted and clicking a DIFFERENT block auto-resolves the open session through
        // the same commit path Done uses, instead of forcing an explicit Cancel/Done first.
        // Still one boundary at a time through commitHtmlMutation — never two open drafts, and
        // an unresolvable (stale/rejected) draft still blocks the switch rather than losing it.
        lastBlockCommitSourceRef.current = null;
        if (blockDrafts.hasModifiedDraft(identity)) {
          const result = await blockDrafts.resolve(identity, "manual-save", "done");
          if (result.outcome !== "done") {
            toast("Could not save the current block; fix or cancel it before switching.", "error");
            richEditRef.current?.focus();
            return false;
          }
        } else {
          blockDrafts.discard(identity);
        }
        closeInlineEditor();
      }
      // The just-committed switch-away parks fresh bytes here (same mechanism the structural-op
      // paths use); read them so the new target resolves against current, not stale, source.
      const current = lastBlockCommitSourceRef.current ?? activeBufferRef.current;
      lastBlockCommitSourceRef.current = null;
      const match = resolveSafeBlockTarget(current, target);
      if (!match) {
        toast("This content can only be edited in Source", "error");
        return false;
      }
      const started = blockDrafts.begin({
        identity,
        blockKind: `html:${match.tagName}`,
        originalRevision: revisionForSource(current),
        sourceRange: match.range,
        sourceChecksum: match.checksum,
        originalText: current.slice(match.innerRange.start, match.innerRange.end),
        selectionBookmark: target.textSelection
          ? { kind: "html-text", ...target.textSelection }
          : undefined,
        discard: () => {},
        commit: (snapshot) => {
          if (!mountedRef.current)
            return { ok: false, kind: "stale", reason: "Document closed before block commit." };
          const current = activeBufferRef.current;
          const range = snapshot.sourceRange;
          if (!range)
            return { ok: false, kind: "error", reason: "Block has no source range to commit." };
          const currentMatch = resolveSafeBlockTarget(current, target);
          if (!currentMatch || currentMatch.checksum !== snapshot.sourceChecksum)
            return {
              ok: false,
              kind: "stale",
              reason: "Block no longer maps uniquely to Safe preview.",
            };
          // The Bold/Italic Done path is the first user of the transaction engine: express the
          // whole inner-range replacement (and optional block rename) as one atomic plan and let
          // commitHtmlMutation own every invariant (revision, exact slices, containment, parse,
          // structure, shell, inverse).
          const innerRange = currentMatch.innerRange;
          // Narrow surgery reconciles text + markup-only descendant changes through source-location
          // correspondence, preserving authored wrappers + siblings instead of reserializing them.
          // `null` means correspondence is unsafe or the edit is structural — escalate to
          // whole-range fragment regeneration there.
          const narrowPatches = planInlineTextReplace(current, innerRange, snapshot.currentText);
          const innerPatches: HtmlSourcePatch[] = narrowPatches ?? [
            {
              range: { ...innerRange },
              expectedText: current.slice(innerRange.start, innerRange.end),
              text: snapshot.currentText,
            },
          ];
          const targetTag = snapshot.targetTag
            ?.replace(/^html:/, "")
            .trim()
            .toLowerCase();
          const renamed = targetTag && targetTag !== currentMatch.tagName;
          const renamePlan = renamed
            ? renameBlockPlan(current, currentMatch.range, targetTag, snapshot.originalRevision)
            : null;
          const plan: HtmlMutationPlan = {
            operation: renamed ? "renameBlock" : "replaceText",
            expectedRevision: snapshot.originalRevision,
            // A rename owns the whole element; a plain text edit owns the inner range.
            mutationBoundary: { ...(renamed ? currentMatch.range : innerRange) },
            impactBoundary: { ...currentMatch.range },
            patches:
              renamePlan || innerPatches.length > 0
                ? [...(renamePlan?.patches ?? []), ...innerPatches]
                : // Nothing changed at all: a single zero-width no-op keeps the plan valid
                  // (commitHtmlMutation requires at least one patch) without touching bytes.
                  [
                    {
                      range: { start: innerRange.start, end: innerRange.start },
                      expectedText: "",
                      text: "",
                    },
                  ],
          };
          let committed: { source: string; inversePlan: HtmlMutationPlan };
          try {
            committed = commitPageMutation(current, plan);
          } catch (error) {
            // A revision or exact-slice mismatch means the source moved under the draft — stale.
            if (
              error instanceof HtmlMutationError &&
              (error.code === "stale-revision" || error.code === "expected-text-mismatch")
            )
              return {
                ok: false,
                kind: "stale",
                reason: "Source changed while this block was open.",
              };
            return {
              ok: false,
              kind: "error",
              reason: error instanceof Error ? error.message : String(error),
            };
          }
          // Publish the fresh bytes for any chained operation (structural action) that must plan
          // against the post-commit source before the buffer state update re-renders.
          lastBlockCommitSourceRef.current = committed.source;
          blockHistoryRef.current.push({
            pagePath: activePath,
            plan,
            inversePlan: committed.inversePlan,
          });
          // Keep only last 50 per page to bound memory.
          if (blockHistoryRef.current.length > 50) blockHistoryRef.current.shift();
          // New committed edit invalidates redo stack
          redoHistoryRef.current = redoHistoryRef.current.filter((e) => e.pagePath !== activePath);
          commitSource(committed.source);
          // Mark the committed revision as already-rendered BEFORE setApplied so a later save of the
          // same bytes is a no-op instead of a reload (renderedRevision is sole owner).
          renderedRevisionRef.current = sourceChecksum(committed.source);
          setApplied(committed.source);
          incSourceWrites(1);
          incHistoryEntries(1);
          incPreviewGenerations(1);
          incIframeLoads(1);
          return { ok: true };
        },
      });
      if (started.ok) setSafeTarget(target);
      return started.ok;
    },
    [
      activePath,
      blockDrafts,
      closeInlineEditor,
      commitPageMutation,
      commitSource,
      drawerOpen,
      entryPath,
      revisionForSource,
    ],
  );

  // Interactive content is scripted & immutable. A double-click is an edit request only: switch
  // to Safe first, then create the draft against Safe's in-frame DOM. This keeps no editor, draft,
  // or parent overlay alive over a running page.
  const handleSafeBlockTarget = useCallback(
    (target: HtmlSafeBlockTarget) => {
      if (mode === "interactive") {
        restoreInteractiveAfterEditRef.current = true;
        pendingSafeTargetRef.current = target;
        if (onChangeView) onChangeView("preview");
        else setFallbackView("preview");
        return;
      }
      void openSafeBlockTarget(target);
    },
    [mode, onChangeView, openSafeBlockTarget],
  );
  useEffect(() => {
    const target = pendingSafeTargetRef.current;
    if (mode !== "preview" || !target) return;
    pendingSafeTargetRef.current = null;
    void (async () => {
      const ok = await openSafeBlockTarget(target);
      if (!ok) restoreInteractiveAfterTransientEdit();
    })();
  }, [mode, openSafeBlockTarget, restoreInteractiveAfterTransientEdit]);

  // Contextual structural operations from the block editor's properties surface (Stage 6). One
  // transaction per logical operation: the open draft text commits first if it was modified (the
  // registry commit already routes through the transaction engine), then the structural plan is
  // resolved against the committed source and applied as its own atomic transaction + history
  // entry. The rendered locator is re-resolved with its text fingerprint relaxed — the user may
  // have just edited that text — leaving the child path + tag + class identity as the locator.
  const runBlockStructuralOp = useCallback(
    async (surface: StructuralSurface, action: StructuralAction) => {
      if (!mountedRef.current) return;
      const identity = { documentPath: entryPath, pagePath: activePath };
      if (!blockDrafts.get(identity) || !safeTarget) return;
      // Only a commit issued BY THIS invocation may supply fresh bytes; a value left over from an
      // earlier operation must never leak into a later one.
      lastBlockCommitSourceRef.current = null;
      if (blockDrafts.hasModifiedDraft(identity)) {
        const result = await blockDrafts.resolve(identity, "manual-save", "done");
        if (result.outcome !== "done") return; // commit rejected — source untouched, editor stays
      } else {
        blockDrafts.discard(identity);
      }
      closeInlineEditor();
      // The draft-commit path parks the committed source in lastBlockCommitSourceRef because the
      // buffer state update is async; planning the structural op against the pre-edit buffer here
      // would overwrite the just-committed text edit.
      const current = lastBlockCommitSourceRef.current ?? activeBufferRef.current;
      lastBlockCommitSourceRef.current = null;
      const locator: HtmlSafeBlockTarget = {
        ...safeTarget,
        // tag|id|class prefix only — the text segment changes with the edit.
        fingerprint: [
          safeTarget.tagName ?? "",
          safeTarget.id ?? "",
          (safeTarget.classNames ?? []).join(" "),
        ].join("|"),
      };
      const reResolved = resolveSafeBlockTarget(current, locator);
      if (!reResolved) {
        toast("The block changed shape; click it again to edit.", "error");
        return;
      }
      let plan: HtmlMutationPlan;
      try {
        plan = planStructuralOp(
          current,
          surface,
          action,
          reResolved.range,
          revisionForSource(current),
        );
      } catch (error) {
        toast(errorMessage(error), "error");
        return;
      }
      let committed: { source: string; inversePlan: HtmlMutationPlan };
      try {
        committed = commitPageMutation(current, plan);
      } catch (error) {
        toast(errorMessage(error), "error");
        return;
      }
      blockHistoryRef.current.push({
        pagePath: activePath,
        plan,
        inversePlan: committed.inversePlan,
      });
      if (blockHistoryRef.current.length > 50) blockHistoryRef.current.shift();
      redoHistoryRef.current = redoHistoryRef.current.filter((e) => e.pagePath !== activePath);
      commitSource(committed.source);
      renderedRevisionRef.current = sourceChecksum(committed.source);
      setApplied(committed.source);
      incSourceWrites(1);
      incHistoryEntries(1);
      incPreviewGenerations(1);
      incIframeLoads(1);
    },
    [
      activePath,
      blockDrafts,
      closeInlineEditor,
      commitPageMutation,
      commitSource,
      entryPath,
      revisionForSource,
      safeTarget,
    ],
  );

  // Structural + attribute operations on the selected block (or its inline anchor). One atomic
  // transaction each, resolved against the committed source and applied through the SAME
  // commitHtmlMutation authority as every other visual edit — no second commit path.
  const runBlockRichOp = useCallback(
    async (op: RichBlockOp) => {
      if (!mountedRef.current) return;
      const identity = { documentPath: entryPath, pagePath: activePath };
      if (!blockDrafts.get(identity) || !safeTarget) return;
      lastBlockCommitSourceRef.current = null;
      if (blockDrafts.hasModifiedDraft(identity)) {
        const result = await blockDrafts.resolve(identity, "manual-save", "done");
        if (result.outcome !== "done") return; // commit rejected — source untouched, editor stays
      } else {
        blockDrafts.discard(identity);
      }
      closeInlineEditor();
      const current = lastBlockCommitSourceRef.current ?? activeBufferRef.current;
      lastBlockCommitSourceRef.current = null;
      const locator: HtmlSafeBlockTarget = {
        ...safeTarget,
        fingerprint: [
          safeTarget.tagName ?? "",
          safeTarget.id ?? "",
          (safeTarget.classNames ?? []).join(" "),
        ].join("|"),
      };
      const reResolved = resolveSafeBlockTarget(current, locator);
      if (!reResolved) {
        toast("The block changed shape; click it again to edit.", "error");
        return;
      }
      let plan: HtmlMutationPlan;
      try {
        const revision = revisionForSource(current);
        switch (op.kind) {
          case "wrap":
            plan = wrapPlan(current, reResolved.range, "div", revision);
            break;
          case "unwrap":
            plan = unwrapPlan(current, reResolved.range, revision);
            break;
          case "deleteNode":
            plan = deleteNodePlan(current, reResolved.range, revision);
            break;
          case "moveUp":
            plan = moveSiblingPlan(current, reResolved.range, "up", revision);
            break;
          case "moveDown":
            plan = moveSiblingPlan(current, reResolved.range, "down", revision);
            break;
          case "insertSibling":
            plan = insertSiblingPlan(current, reResolved.range, op.tag, op.position, revision);
            break;
          case "setAttribute":
            // An image click opens its containing safe block for transient editing, but Properties
            // belongs to authored `<img>` itself. Resolve its reported source identity against
            // canonical bytes before planning so container attributes remain untouched.
            if (safeTarget.src !== undefined) {
              const image = resolveInlineAnchor(current, reResolved.range, { src: safeTarget.src });
              if (!image || image.kind !== "image")
                throw new HtmlOperationError(
                  "target-unresolved",
                  "The image no longer resolves uniquely in source.",
                );
              plan = setAttributePlan(current, image.element.range, op.name, op.value, revision);
            } else plan = setAttributePlan(current, reResolved.range, op.name, op.value, revision);
            break;
          case "removeAttribute":
            if (safeTarget.src !== undefined) {
              const image = resolveInlineAnchor(current, reResolved.range, { src: safeTarget.src });
              if (!image || image.kind !== "image")
                throw new HtmlOperationError(
                  "target-unresolved",
                  "The image no longer resolves uniquely in source.",
                );
              plan = removeAttributePlan(current, image.element.range, op.name, revision);
            } else plan = removeAttributePlan(current, reResolved.range, op.name, revision);
            break;
          case "setLink": {
            const anchor = resolveInlineAnchor(current, reResolved.range, {
              href: safeTarget.href,
            });
            if (!anchor || anchor.kind !== "link")
              throw new HtmlOperationError(
                "target-unresolved",
                "The link no longer resolves uniquely in source.",
              );
            plan = setLinkPlan(current, anchor.element.range, op.href, revision);
            break;
          }
          case "removeLink": {
            const anchor = resolveInlineAnchor(current, reResolved.range, {
              href: safeTarget.href,
            });
            if (!anchor || anchor.kind !== "link")
              throw new HtmlOperationError(
                "target-unresolved",
                "The link no longer resolves uniquely in source.",
              );
            plan = removeLinkPlan(current, anchor.element.range, revision);
            break;
          }
          case "imageReplace": {
            const anchor = resolveInlineAnchor(current, reResolved.range, { src: safeTarget.src });
            if (!anchor || anchor.kind !== "image")
              throw new HtmlOperationError(
                "target-unresolved",
                "The image no longer resolves uniquely in source.",
              );
            plan = imageReplacePlan(current, anchor.element.range, op.src, revision);
            break;
          }
          case "imageInsert":
            plan = imageInsertPlan(current, reResolved.range, op.src, op.position, revision);
            break;
        }
      } catch (error) {
        toast(errorMessage(error), "error");
        return;
      }
      let committed: { source: string; inversePlan: HtmlMutationPlan };
      try {
        committed = commitPageMutation(current, plan);
      } catch (error) {
        toast(errorMessage(error), "error");
        return;
      }
      blockHistoryRef.current.push({
        pagePath: activePath,
        plan,
        inversePlan: committed.inversePlan,
      });
      if (blockHistoryRef.current.length > 50) blockHistoryRef.current.shift();
      redoHistoryRef.current = redoHistoryRef.current.filter((e) => e.pagePath !== activePath);
      commitSource(committed.source);
      renderedRevisionRef.current = sourceChecksum(committed.source);
      setApplied(committed.source);
      incSourceWrites(1);
      incHistoryEntries(1);
      incPreviewGenerations(1);
      incIframeLoads(1);
    },
    [
      activePath,
      blockDrafts,
      closeInlineEditor,
      commitPageMutation,
      commitSource,
      entryPath,
      revisionForSource,
      safeTarget,
    ],
  );

  useEffect(() => {
    // A navigation changes iframe generation. Resolve any draft belonging to the page being left
    // before its target can be mistaken for a target in the new page. External source replacement
    // is likewise terminal for this transient session: its source range/history no longer names
    // the bytes the editor opened, so discard it instead of leaving a stale EditorView mounted.
    const previousPath = draftPageRef.current;
    draftPageRef.current = activePath;
    if (previousPath !== activePath) {
      const previousIdentity = { documentPath: entryPath, pagePath: previousPath };
      void blockDrafts.resolve(previousIdentity, "view-change", "discard");
      if (safeTarget?.pagePath === previousPath) {
        setSafeTarget(null);
        restoreInteractiveAfterTransientEdit();
      }
      return;
    }
    if (!safeTarget) return;
    const identity = { documentPath: entryPath, pagePath: activePath };
    const draft = blockDrafts.get(identity);
    if (
      draft &&
      draft.status !== "committing" &&
      draft.originalRevision !== revisionForSource(activeBuffer)
    ) {
      void blockDrafts.resolve(identity, "external-change", "discard");
      // Source changed while block editor was open — prior inverse patches are no longer valid.
      blockHistoryRef.current = blockHistoryRef.current.filter((e) => e.pagePath !== activePath);
      redoHistoryRef.current = redoHistoryRef.current.filter((e) => e.pagePath !== activePath);
      setSafeTarget(null);
      restoreInteractiveAfterTransientEdit();
    }
  }, [
    activeBuffer,
    activePath,
    blockDrafts,
    entryPath,
    restoreInteractiveAfterTransientEdit,
    revisionForSource,
    safeTarget,
  ]);

  // History/undo handler for block Done — applies the exact inverse plan through the transaction
  // engine (same revision/exact-slice/containment machinery as forward edits). A stale inverse
  // fails closed and drops the entry instead of guessing.
  const undoLastBlock = useCallback((): boolean => {
    const history = blockHistoryRef.current;
    let idx = -1;
    for (let i = history.length - 1; i >= 0; i--)
      if (history[i].pagePath === activePath) {
        idx = i;
        break;
      }
    if (idx === -1) return false;
    const entry = history[idx];
    const current = activeBufferRef.current;
    let undone: { source: string; inversePlan: HtmlMutationPlan };
    try {
      undone = commitPageMutation(current, entry.inversePlan);
    } catch {
      // Stale — the inverse no longer applies to current source.
      blockHistoryRef.current = history.filter((_, i) => i !== idx);
      return false;
    }
    const nextHistory = [...history];
    nextHistory.splice(idx, 1);
    blockHistoryRef.current = nextHistory;
    redoHistoryRef.current.push({
      pagePath: activePath,
      plan: undone.inversePlan, // inverse-of-inverse = the forward plan
      inversePlan: entry.inversePlan,
    });
    if (redoHistoryRef.current.length > 50) redoHistoryRef.current.shift();
    commitSource(undone.source);
    renderedRevisionRef.current = sourceChecksum(undone.source);
    setApplied(undone.source);
    incSourceWrites(1);
    incPreviewGenerations(1);
    incIframeLoads(1);
    setSafeTarget(null);
    return true;
  }, [activePath, commitPageMutation, commitSource]);

  const redoLastBlock = useCallback((): boolean => {
    const history = redoHistoryRef.current;
    let idx = -1;
    for (let i = history.length - 1; i >= 0; i--)
      if (history[i].pagePath === activePath) {
        idx = i;
        break;
      }
    if (idx === -1) return false;
    const entry = history[idx];
    const current = activeBufferRef.current;
    let redone: { source: string; inversePlan: HtmlMutationPlan };
    try {
      redone = commitPageMutation(current, entry.plan);
    } catch {
      redoHistoryRef.current = history.filter((_, i) => i !== idx);
      return false;
    }
    const nextRedo = [...history];
    nextRedo.splice(idx, 1);
    redoHistoryRef.current = nextRedo;
    blockHistoryRef.current.push({
      pagePath: activePath,
      plan: entry.plan,
      inversePlan: redone.inversePlan,
    });
    if (blockHistoryRef.current.length > 50) blockHistoryRef.current.shift();
    commitSource(redone.source);
    renderedRevisionRef.current = sourceChecksum(redone.source);
    setApplied(redone.source);
    incSourceWrites(1);
    incPreviewGenerations(1);
    incIframeLoads(1);
    // Mirror undo: a redo must not leave a stale block target selected either.
    setSafeTarget(null);
    return true;
  }, [activePath, commitPageMutation, commitSource]);

  // Wire undo/redo to global viewright:undo/redo events and Ctrl/Cmd+Z/Y when this doc is active
  useEffect(() => {
    if (!active) return;
    const onUndoEvent = (e: Event) => {
      // If a block draft is open, let its local ProseMirror history handle Mod+z
      if (blockDrafts.get({ documentPath: entryPath, pagePath: activePath })) return;
      if (undoLastBlock()) {
        // Mark as handled so other listeners don't double-handle
        (e as Event & { defaultPrevented?: boolean }).preventDefault?.();
      }
    };
    const onRedoEvent = (e: Event) => {
      if (blockDrafts.get({ documentPath: entryPath, pagePath: activePath })) return;
      if (redoLastBlock()) {
        (e as Event & { defaultPrevented?: boolean }).preventDefault?.();
      }
    };
    window.addEventListener("viewright:undo", onUndoEvent);
    window.addEventListener("viewright:redo", onRedoEvent);
    return () => {
      window.removeEventListener("viewright:undo", onUndoEvent);
      window.removeEventListener("viewright:redo", onRedoEvent);
    };
  }, [active, blockDrafts, entryPath, activePath, undoLastBlock, redoLastBlock]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return;
      const isMod = event.ctrlKey || event.metaKey;
      if (!isMod) return;
      const key = event.key.toLowerCase();
      // Ctrl/Cmd+Z — undo, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y — redo
      if (key === "z" && !event.shiftKey) {
        // If a block draft is open, its ProseMirror history owns undo
        if (blockDrafts.get({ documentPath: entryPath, pagePath: activePath })) return;
        // Don't hijack when focus is inside an input/textarea/contenteditable that's not our preview
        const target = event.target as HTMLElement | null;
        if (target?.closest?.("input, textarea, [contenteditable='true']")) {
          // Still allow undo when target is inside our Safe block editor? That's handled above (draft exists)
          // For other editors (source drawer), let CodeMirror handle
          return;
        }
        if (undoLastBlock()) {
          event.preventDefault();
          event.stopPropagation();
        }
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        if (blockDrafts.get({ documentPath: entryPath, pagePath: activePath })) return;
        const target = event.target as HTMLElement | null;
        if (target?.closest?.("input, textarea, [contenteditable='true']")) return;
        if (redoLastBlock()) {
          event.preventDefault();
          event.stopPropagation();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [active, blockDrafts, entryPath, activePath, undoLastBlock, redoLastBlock]);

  const pageBuffersRef = useRef(pageBuffers);
  pageBuffersRef.current = pageBuffers;
  const activeDirty = dirtyPagePaths.includes(activePath);
  const subLoaded = onEntry || !!pageBuffers[activePath];
  // Key that flips when the preview SHOULD reload: navigation, a sub-page finishing its disk load,
  // and any save/apply/discard (applyNonce). Edits to the buffer do not change it.
  const handleInspectTarget = useCallback(
    (target: HtmlInspectTarget) => {
      const range = findSourceRange(parseAndMapSource(activeBuffer), target);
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
        inspectScrollCancelRef.current?.();
        let cancelSecond: (() => void) | null = null;
        const cancelFirst = scheduleAfterPaint(() => {
          postScrollToInspect(iframeRef.current, sessionId);
          cancelSecond = scheduleAfterPaint(() =>
            postScrollToInspect(iframeRef.current, sessionId),
          );
        });
        inspectScrollCancelRef.current = () => {
          cancelFirst();
          cancelSecond?.();
        };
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
    [activeBuffer, revealSourceRange, mode, sessionId],
  );

  const openInspectMenu = useCallback(
    (target: HtmlInspectTarget, point: { x: number; y: number }) => {
      setInspectMenu({
        target,
        x: Math.max(8, Math.min(window.innerWidth - 140, point.x)),
        y: Math.max(8, Math.min(window.innerHeight - 64, point.y)),
      });
    },
    [],
  );

  const inspectFromMenu = useCallback(() => {
    const target = inspectMenu?.target;
    setInspectMenu(null);
    if (target) handleInspectTarget(target);
  }, [handleInspectTarget, inspectMenu]);

  const copyMenuValue = useCallback((value: string) => {
    void navigator.clipboard?.writeText(value).catch(() => {
      // Context-menu copying is best-effort; do not dismiss a useful menu on permission failure.
    });
    setInspectMenu(null);
  }, []);

  // Seed the sub-page buffer on navigation, and report the active page up to App.
  useEffect(() => {
    if (!onEntry) onEnsurePage(entryPath, activePath);
    onSetActivePage(entryPath, activePath);
  }, [activePath, onEntry, entryPath, onEnsurePage, onSetActivePage]);

  // Snapshot the active page's current buffer into `applied` when (and only when) the preview should
  // reload. Ownership is renderedRevision (sourceChecksum): preview reloads only when checksum
  // differs from renderedRevisionRef. applyNonce is deprecated and ignored. Navigation, sub-page
  // load, external replacement, and explicit full-source changes are detected via activePath/
  // subLoaded/activeBuffer changes. Live typing while drawerOpen is handled by the debounced
  // live-preview effect; this effect is gated to avoid double counting.
  // biome-ignore lint/correctness/useExhaustiveDependencies: applyNonce deprecated, intentionally not depended on
  useEffect(() => {
    const next = activeBufferRef.current;
    const checksum = sourceChecksum(next);
    // External full-source replacement invalidates prior inverse patches — clear even while
    // drawer is open (stale draft handling also clears, but this covers the no-draft case).
    // Do not clear on every live keystroke: only when the new checksum diverges from the
    // last rendered revision AND the buffer change is not just debounced live typing.
    // Live typing while drawerOpen is handled by the debounced effect; we gate preview
    // update below but still clear history if this is a genuine external replacement.
    // Heuristic: if drawerOpen and checksum differs, treat as external only if history exists
    // and the new source does not contain the last committed text at its recorded range.
    if (checksum !== renderedRevisionRef.current) {
      const hasHistory = blockHistoryRef.current.some((e) => e.pagePath === activePath);
      const hasRedo = redoHistoryRef.current.some((e) => e.pagePath === activePath);
      if (hasHistory || hasRedo) {
        // If drawer is open, only clear if the change looks external (not live typing that
        // still contains the last edits). Check if last history entry's text is still present.
        let shouldClear = true;
        if (drawerOpen && hasHistory) {
          const last = [...blockHistoryRef.current]
            .reverse()
            .find((e) => e.pagePath === activePath);
          if (last && planTextStillAtRange(next, last.plan)) {
            // If current buffer still contains the last committed replacement text at its recorded
            // ranges, this is likely just live typing after a Done, not an external replacement.
            shouldClear = false;
          }
        }
        if (shouldClear) {
          if (hasHistory) {
            blockHistoryRef.current = blockHistoryRef.current.filter(
              (e) => e.pagePath !== activePath,
            );
          }
          if (hasRedo) {
            redoHistoryRef.current = redoHistoryRef.current.filter(
              (e) => e.pagePath !== activePath,
            );
          }
        }
      }
    }
    // Live editing while drawer is open is handled by the debounced live-preview effect;
    // do not snapshot here while drawer is open.
    if (drawerOpen) return;
    if (checksum === renderedRevisionRef.current) return;
    renderedRevisionRef.current = checksum;
    setApplied(next);
    // Only count a preview generation when the applied snapshot actually
    // advances to a new rendered revision (not on initial mount where
    // the boot html is still empty). The block-commit path already
    // counted its generation explicitly via incPreviewGenerations above,
    // so skip double-counting when that path just set the same checksum.
    if (next !== "") {
      // This path is for navigation / external / discard. Block commit already bumped for its
      // revision and set renderedRevisionRef synchronously, so this effect's early-return above
      // prevents double counting. Any checksum advance reaching here is a legitimate generation.
      incPreviewGenerations(1);
      incIframeLoads(1);
    }
    setInitialAppliedReady(true);
    // Keep applyNonce referenced to avoid unused-variable lint while deprecated
    void applyNonce;
  }, [activePath, onEntry, subLoaded, activeBuffer, drawerOpen]);

  // Build the sandboxed interactive srcDoc from the APPLIED snapshot (not the live buffer).
  const prevActivePathRef = useRef<string | null>(null);
  useEffect(() => {
    if (!active || mode !== "interactive" || !initialAppliedReady || siteRoot === undefined) return;
    const prevActivePath = prevActivePathRef.current;
    prevActivePathRef.current = activePath;
    // Tab switches change activePath without changing what the iframe should display. Skip those
    // so the iframe's keep-alive visibility:hidden actually keeps the iframe alive. Without this
    // guard, every click on a different tab fires buildInteractivePreviewHtml (DOMParser, script
    // inlining with per-script Rust IPC, DOM construction) and then setSrcDoc — reloading scripts
    // and resetting scroll on every switch. Within-doc navigation (prev and new both in this
    // entry or its sub-pages) is a real rebuild and still fires.
    // "In this doc" = activePath is the entry, OR a known sub-page (in pageBuffers).
    const inThisDoc = (p: string | null) =>
      p !== null && (p === entryPath || p in pageBuffersRef.current);
    const wasInThisDoc = inThisDoc(prevActivePath);
    const isNowInThisDoc = inThisDoc(activePath);
    if (prevActivePath !== null && wasInThisDoc !== isNowInThisDoc) return;
    let cancelled = false;
    const appliedAtBuild = applied;
    // Interactive srcDoc embeds this instance's session id, so never reuse its bytes across mounts.
    const cacheKey = `${entryPath}\u0000${activePath}\u0000${sessionId}\u0000${nonce}\u0000${siteRoot?.token ?? ""}\u0000${sourceChecksum(applied)}`;
    const cached = htmlSrcDocCache.get(cacheKey);
    if (cached) {
      setSrcDoc(cached);
      return;
    }
    // Diagnostic: an iframe (re)build = scripts re-run + scroll reset (the "reload"). Logged so a tab
    // switch that triggers one is visible in Settings → Diagnostics (it should NOT fire on switch).
    logEvent("html:build", `${activePath} nonce=${nonce}`);
    setError(null);
    void buildInteractivePreviewHtml(
      applied,
      activePath,
      sessionId,
      entryPath,
      pendingFragment ?? undefined,
      scrollYRef.current,
      siteRoot,
    )
      .then((built) => {
        if (cancelled || !mountedRef.current) {
          trackCancelledHtmlBuild();
          return;
        }
        // Stale async renders cannot replace newer revision: if applied changed while this
        // async build was in flight, discard the result.
        if (appliedAtBuild !== applied) return;
        htmlSrcDocCache.set(cacheKey, built);
        setSrcDoc(built);
      })
      .catch((e) => {
        if (!cancelled && mountedRef.current && appliedAtBuild === applied)
          setError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [
    mode,
    active,
    initialAppliedReady,
    applied,
    activePath,
    sessionId,
    entryPath,
    siteRoot,
    nonce,
    pendingFragment,
  ]);

  useEffect(() => {
    if (mode !== "interactive") return;
    postInteractiveThemeCss(iframeRef.current, sessionId, htmlThemeStyleCss());
  }, [mode, sessionId]);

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
    const id = window.setTimeout(() => setApplied(activeBuffer), LIVE_PREVIEW_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [activeBuffer, applied, drawerOpen, mode]);

  useEffect(() => {
    srcDocRef.current = srcDoc;
    const pending = pendingEditorCloseRef.current;
    // Only a DIFFERENT srcDoc proves the rebuild carrying the commit is on screen.
    if (pending && srcDoc !== pending.srcDocAtCommit) clearPendingEditorClose();
  }, [srcDoc, clearPendingEditorClose]);
  useEffect(
    () => () => {
      const pending = pendingEditorCloseRef.current;
      if (pending) window.clearTimeout(pending.timer);
    },
    [],
  );

  // Interactive-preview postMessage bridge + native context-menu Tauri event listeners (View source /
  // Open link in new tab / Open link externally). See HtmlDocumentBridge.tsx.
  useHtmlDocumentBridge({
    iframeRef,
    sessionId,
    lastContextTargetRef,
    handleHref,
    onRequestFind,
    resolveFindResult,
    handleInspectTarget,
    openInspectMenu,
    onPreviewScrollRef,
    scrollYRef,
    setPreviewZoomHud,
    previewZoomTimer,
    onEnterVisual: handleSafeBlockTarget,
    onLinkHover: setHoveredLink,
  });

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

  const toggleSourceDrawer = useCallback(() => {
    const identity = { documentPath: entryPath, pagePath: activePath };
    if (blockDrafts.get(identity)) {
      toast("Finish the current HTML edit before opening Source.", "error");
      richEditRef.current?.focus();
      return;
    }
    setDrawerOpen((open) => !open);
  }, [activePath, blockDrafts, entryPath]);

  // Source drawer remains an explicit HTML control; F12 and inspect chords open HTML DevTools.
  useEffect(() => {
    if (!active) return;
    const onToggleSource = toggleSourceDrawer;
    window.addEventListener("viewright:html-toggle-source", onToggleSource);
    return () => window.removeEventListener("viewright:html-toggle-source", onToggleSource);
  }, [active, toggleSourceDrawer]);

  // Browser-style refresh: re-read the CURRENT page from disk (prompts if it has unsaved edits) AND
  // force a preview rebuild so scripts re-run even when the bytes are unchanged. Used by the Reload
  // button and by Ctrl+R / F5 (dispatched from the global shortcut handler as "viewright:html-reload").
  const doReload = useCallback(() => {
    reloadPendingRef.current = true;
    // The watcher may already have loaded newer disk bytes into the active buffer without rebuilding
    // this long-lived preview. Snapshot those bytes now, then force a fresh disk read as the authority.
    renderedRevisionRef.current = sourceChecksum(activeBufferRef.current);
    setApplied(activeBufferRef.current);
    incPreviewGenerations(1);
    incIframeLoads(1);
    onReloadFromDisk(activePath, { force: true }); // re-read disk (async; prompts if the page has unsaved edits)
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
    renderedRevisionRef.current = sourceChecksum(activeBuffer);
    setApplied(activeBuffer);
    incPreviewGenerations(1);
    incIframeLoads(1);
    setNonce((n) => n + 1);
  }, [activeBuffer]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "a"
      )
        return;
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
  // Same ownership problem as a rendered-pane commit: typing here writes through a ref that does not
  // re-render App, so this pane's `text` prop lags. Route it through the identical path so the drawer
  // and the rendered pane can never disagree about which bytes are current.
  const onActiveSourceChange = commitSource;
  // Save the active page through App's session save (handles entry vs sub) so the preview reloads
  // via applyNonce — consistent for the entry, sub-pages, and Ctrl+S.
  const onActiveSave = useCallback(() => {
    onSavePage(entryPath, activePath);
  }, [onSavePage, entryPath, activePath]);

  const activeName = activePath.split(/[\\/]/).pop() ?? activePath;
  const effectiveViewport = viewportMode === "auto" ? autoViewport : viewportMode;

  const viewportWidth = viewportWidthPx(effectiveViewport);

  // Rich-edit session state for the top toolbar (mirrors the overlay mount condition below).
  const blockIdentity = useMemo(
    () => ({ documentPath: entryPath, pagePath: activePath }),
    [activePath, entryPath],
  );
  const draftPageRef = useRef(activePath);
  // Draft edits are intentionally kept outside canonical source, so registry updates must still
  // repaint this surface. In particular targetTag changes need to reach both the authoring row and
  // the transient ProseMirror DOM before Done, while the iframe/source buffer remains untouched.
  const [blockDraftTick, setBlockDraftTick] = useState(0);
  useEffect(
    () => blockDrafts.subscribe(() => setBlockDraftTick((tick) => tick + 1)),
    [blockDrafts],
  );
  void blockDraftTick;
  const blockSnapshot = safeTarget ? blockDrafts.get(blockIdentity) : undefined;
  useEffect(() => {
    if (!safeTarget || blockSnapshot) return;
    const pending = pendingEditorCloseRef.current;
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingEditorCloseRef.current = null;
    }
    setSafeTarget(null);
    restoreInteractiveAfterTransientEdit();
  }, [blockSnapshot, restoreInteractiveAfterTransientEdit, safeTarget]);
  // Resolve the live iframeTarget element for in-frame mounting (safe mode). The element is
  // looked up from safeTarget.childPath inside safeIframeRef's contentDocument. Growth pushes
  // following sibling in normal flow — no geometry translation.
  const [inframeTarget, setInframeTarget] = useState<HTMLElement | null>(null);
  const safeDocumentRef = useRef<Document | null>(null);
  const [safeDocumentGeneration, setSafeDocumentGeneration] = useState(0);
  const iframeGeneration = useMemo(
    () => `${activePath}:${sourceChecksum(applied)}:${safeDocumentGeneration}`,
    [activePath, applied, safeDocumentGeneration],
  );
  // iframeGeneration/applied intentionally re-resolve target after Safe iframe DOM replacement.
  // biome-ignore lint/correctness/useExhaustiveDependencies: iframe lifecycle keys trigger DOM re-resolution
  useEffect(() => {
    if (!safeTarget || mode !== "preview" || !blockSnapshot) {
      setInframeTarget(null);
      return;
    }
    const resolve = () => {
      const doc = safeIframeRef.current?.contentDocument;
      if (!doc) return null;
      if (safeDocumentRef.current !== doc) {
        safeDocumentRef.current = doc;
        setSafeDocumentGeneration((generation) => generation + 1);
      }
      let cur: Element | null = doc.body;
      const path = safeTarget.childPath;
      for (let i = 0; i < path.length; i++) {
        if (!cur) return null;
        const els: Element[] = Array.from(cur.children).filter((el: Element) => !!el.tagName);
        cur = els[path[i]] ?? null;
      }
      if (cur) return cur as HTMLElement;
      // Sanitization can remove nodes that existed in Interactive (scripts/comments are common),
      // shifting child paths. Re-identify by stable authored tag/id/classes before giving up.
      const tag = safeTarget.tagName?.toLowerCase();
      const candidates = Array.from(doc.body.querySelectorAll<HTMLElement>(tag ? tag : "*"));
      return (
        candidates.find((candidate) => {
          if (safeTarget.id && candidate.id !== safeTarget.id) return false;
          if (
            safeTarget.classNames?.length &&
            !safeTarget.classNames.every((name) => candidate.classList.contains(name))
          )
            return false;
          const text = (candidate.textContent ?? "").replace(/\s+/g, " ").trim();
          return !safeTarget.text || text.includes(safeTarget.text.slice(0, 80));
        }) ?? null
      );
    };
    // Initial attempt (doc may already be loaded). The ref is populated by HtmlViewer after this
    // effect's first render, so poll briefly across the srcdoc commit/load race.
    let attempts = 0;
    let resolveRaf = 0;
    const resolveWhenReady = () => {
      const next = resolve();
      setInframeTarget(next);
      if (!next && attempts++ < 120) resolveRaf = window.requestAnimationFrame(resolveWhenReady);
    };
    resolveWhenReady();
    const iframe = safeIframeRef.current;
    const onLoad = () => setInframeTarget(resolve());
    // Re-resolve when iframe reloads (generation change) or after next paint.
    iframe?.addEventListener("load", onLoad);
    return () => {
      iframe?.removeEventListener("load", onLoad);
      if (resolveRaf) window.cancelAnimationFrame(resolveRaf);
    };
  }, [safeTarget, mode, blockSnapshot, iframeGeneration, applied]);
  // When generation changes, stale EditorView is destroyed via iframeGeneration prop; clear target
  // if the document no longer contains it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: iframe generation invalidates target DOM
  useEffect(() => {
    if (!inframeTarget) return;
    const currentDocument = safeIframeRef.current?.contentDocument;
    const isInCurrentDocument = currentDocument
      ? Boolean(currentDocument.documentElement?.contains(inframeTarget))
      : true;
    if (
      !isInCurrentDocument ||
      (currentDocument && inframeTarget.ownerDocument !== currentDocument)
    ) {
      // Clear stale detached targets immediately; EditorView must never dispatch into old iframe.
      setInframeTarget(null);
    }
  }, [iframeGeneration, inframeTarget]);
  const editRichSource = useCallback(async () => {
    const current = activeBufferRef.current;
    const exactRange = safeTarget
      ? (resolveSafeBlockTarget(current, safeTarget)?.range ?? null)
      : null;
    const result = await blockDrafts.resolve(
      { documentPath: entryPath, pagePath: activePath },
      "view-change",
      "discard",
    );
    if (result.outcome === "discarded" || result.outcome === "missing") {
      setSafeTarget(null);
      restoreInteractiveAfterTransientEdit();
      if (exactRange) pendingInspectRangeRef.current = exactRange;
      setDrawerOpen(true);
      if (exactRange && sourceEditorRef.current) {
        window.requestAnimationFrame(() => {
          const pending = pendingInspectRangeRef.current;
          if (pending && revealSourceRange(pending)) pendingInspectRangeRef.current = null;
        });
      }
    }
  }, [
    activePath,
    blockDrafts,
    entryPath,
    restoreInteractiveAfterTransientEdit,
    revealSourceRange,
    safeTarget,
  ]);
  // Keep applicability beside source resolution, not in toolbar React. A command is enabled only
  // when its existing pure planner can make an atomic proposal against this exact canonical target.
  const canRunRichOp = useCallback(
    (op: RichBlockOp): boolean => {
      if (!safeTarget) return false;
      const current = activeBufferRef.current;
      const match = resolveSafeBlockTarget(current, safeTarget);
      if (!match) return false;
      const revision = revisionForSource(current);
      try {
        switch (op.kind) {
          case "wrap":
            wrapPlan(current, match.range, "div", revision);
            return true;
          case "unwrap":
            unwrapPlan(current, match.range, revision);
            return true;
          case "deleteNode":
            deleteNodePlan(current, match.range, revision);
            return true;
          case "moveUp":
            moveSiblingPlan(current, match.range, "up", revision);
            return true;
          case "moveDown":
            moveSiblingPlan(current, match.range, "down", revision);
            return true;
          case "insertSibling":
            insertSiblingPlan(current, match.range, op.tag, op.position, revision);
            return true;
          case "removeLink": {
            const anchor = resolveInlineAnchor(current, match.range, { href: safeTarget.href });
            if (!anchor || anchor.kind !== "link") return false;
            removeLinkPlan(current, anchor.element.range, revision);
            return true;
          }
          case "setLink": {
            const anchor = resolveInlineAnchor(current, match.range, { href: safeTarget.href });
            if (!anchor || anchor.kind !== "link") return false;
            setLinkPlan(current, anchor.element.range, op.href, revision);
            return true;
          }
          case "imageReplace": {
            const anchor = resolveInlineAnchor(current, match.range, { src: safeTarget.src });
            if (!anchor || anchor.kind !== "image") return false;
            imageReplacePlan(current, anchor.element.range, op.src, revision);
            return true;
          }
          case "imageInsert":
            imageInsertPlan(current, match.range, op.src, op.position, revision);
            return true;
          // Properties validates its arbitrary name/value only at Apply time; no fabricated
          // placeholder attribute may stand in for a user command.
          case "setAttribute":
            return true;
          case "removeAttribute": {
            const targetRange =
              safeTarget.src !== undefined
                ? resolveInlineAnchor(current, match.range, { src: safeTarget.src })?.element.range
                : match.range;
            if (!targetRange) return false;
            removeAttributePlan(current, targetRange, op.name, revision);
            return true;
          }
        }
      } catch {
        return false;
      }
    },
    [revisionForSource, safeTarget],
  );

  const propertyAttributes = useMemo(() => {
    if (!safeTarget) return [];
    const current = activeBuffer;
    const match = resolveSafeBlockTarget(current, safeTarget);
    if (!match) return [];
    const location =
      safeTarget.src !== undefined
        ? resolveInlineAnchor(current, match.range, { src: safeTarget.src })?.element
        : locateElement(current, match.range);
    if (!location) return [];
    return location.attrs.map((attribute) => ({
      name: attribute.name,
      value: location.attrValues[attribute.name]
        ? decodeHtmlEntities(
            current.slice(
              location.attrValues[attribute.name].start,
              location.attrValues[attribute.name].end,
            ),
          )
        : "",
    }));
  }, [activeBuffer, safeTarget]);
  const canRunStructuralOp = useCallback(
    (surface: StructuralSurface, action: StructuralAction): boolean => {
      if (!safeTarget) return false;
      const current = activeBufferRef.current;
      const match = resolveSafeBlockTarget(current, safeTarget);
      if (!match) return false;
      try {
        planStructuralOp(current, surface, action, match.range, revisionForSource(current));
        return true;
      } catch {
        return false;
      }
    },
    [revisionForSource, safeTarget],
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
        findBar={drawerOpen ? undefined : findBar}
        findMode={drawerOpen ? undefined : findMode}
        onRequestFind={onRequestFind}
        onRequestReplace={drawerOpen ? undefined : onRequestReplace}
        trailing={{
          label: "source",
          ariaLabel: "Toggle source",
          active: drawerOpen,
          onClick: toggleSourceDrawer,
        }}
      />

      {safeTarget && blockSnapshot && (
        <div
          className="no-print vr-chrome vr-document-toolbar vr-document-toolbar-search-layout vr-html-authoring-row shrink-0 border-b border-line bg-panel-2 px-5 py-1.5 text-xs"
          data-testid="html-rich-edit-row"
        >
          <div className="vr-document-toolbar-main flex min-w-0 overflow-x-auto rounded-xl border border-line bg-panel-2 p-1 shadow-lg">
            <HtmlRichEditToolbar
              handleRef={richEditRef}
              snapshot={blockSnapshot}
              anchorHref={safeTarget.href}
              anchorSrc={safeTarget.src}
              onRichOp={(op) => void runBlockRichOp(op)}
              onStructuralOp={(surface, action) => void runBlockStructuralOp(surface, action)}
              canRichOp={canRunRichOp}
              canStructuralOp={canRunStructuralOp}
              formatting={richFormatting}
              onEditSource={editRichSource}
            />
          </div>
        </div>
      )}

      <div ref={splitRef} data-html-preview-split className="relative flex min-h-0 flex-1">
        {hoveredLink && (
          <div
            data-vr-link-status
            className="no-print pointer-events-none absolute bottom-0 left-0 z-50 max-w-[70%] truncate rounded-tr border-r border-t border-line bg-panel-2 px-2 py-0.5 text-[11px] text-muted shadow-lg"
          >
            {hoveredLink}
          </div>
        )}
        {!sourceFullscreen && (
          <HtmlDocumentView
            mode={mode as "interactive" | "preview"}
            error={error}
            nonce={nonce}
            srcDoc={srcDoc}
            iframeRef={iframeRef}
            safeIframeRef={safeIframeRef}
            activePath={activePath}
            entryPath={entryPath}
            siteRoot={siteRoot ?? null}
            resourcesReady={siteRoot !== undefined}
            applied={applied}
            themeKey={themeKey}
            drawerOpen={drawerOpen}
            registerSearchProvider={registerSearchProvider}
            onInspectTarget={handleInspectTarget}
            onInspectMenu={openInspectMenu}
            onRequestFind={onRequestFind}
            navigate={navigate}
            onOpenPath={onOpenPath}
            viewportWidth={viewportWidth}
            previewZoomHud={previewZoomHud}
            swapping={swapping}
            onBackToTop={scrollInteractivePreviewToTop}
            onResetPreviewZoom={resetInteractivePreviewZoom}
            onSafeBlockTarget={handleSafeBlockTarget}
            onLinkHover={setHoveredLink}
            overlay={
              safeTarget && blockSnapshot && (inframeTarget || !onChangeView) ? (
                <HtmlSafeBlockEditor
                  ref={richEditRef}
                  identity={blockIdentity}
                  snapshot={blockSnapshot}
                  visualStyle={safeTarget.style}
                  onClose={closeInlineEditor}
                  onRichOp={(op) => void runBlockRichOp(op)}
                  onToolbarStateChange={setRichFormatting}
                  propertyTargetTag={safeTarget.src !== undefined ? "img" : undefined}
                  propertyAttributes={propertyAttributes}
                  onEditSource={editRichSource}
                  iframeTarget={inframeTarget}
                  mountMode={inframeTarget ? "inframe" : undefined}
                  iframeGeneration={iframeGeneration}
                  onIframeTargetChange={setInframeTarget}
                />
              ) : null
            }
            active={active}
          />
        )}

        {drawerOpen && (
          <HtmlDocumentSource
            subLoaded={subLoaded}
            activePath={activePath}
            activeBuffer={activeBuffer}
            activeName={activeName}
            activeDirty={activeDirty}
            drawerWidth={drawerWidth}
            sourceFullscreen={sourceFullscreen}
            onToggleFullscreen={() => setSourceFullscreen((value) => !value)}
            onStartResize={startResize}
            onActiveSourceChange={onActiveSourceChange}
            onActiveSave={onActiveSave}
            onDiscardPage={() => onDiscardPage(entryPath, activePath)}
            registerSearchProvider={registerSearchProvider}
            findBar={findBar}
            findMode={findMode}
            onRequestFind={onRequestFind}
            onRequestReplace={onRequestReplace}
            sourceViewStateRef={sourceViewStateRef}
            sourceEditorRef={sourceEditorRef}
            pendingInspectRangeRef={pendingInspectRangeRef}
            revealSourceRange={revealSourceRange}
          />
        )}
      </div>

      {inspectMenu && (
        <HtmlDocumentEdit
          inspectMenu={inspectMenu}
          onClose={() => setInspectMenu(null)}
          onCopyValue={copyMenuValue}
          onOpenLinkNewTab={(href) => {
            setInspectMenu(null);
            void handleHref(href, true);
          }}
          onViewSource={inspectFromMenu}
        />
      )}

      {blocked && (
        <BlockedLinkPrompt
          href={blocked.href}
          reason={blocked.reason}
          onLocate={() => void locateBlocked()}
          onCopy={() => void copyBlocked()}
          onDismiss={() => setBlocked(null)}
        />
      )}
    </div>
  );
}
