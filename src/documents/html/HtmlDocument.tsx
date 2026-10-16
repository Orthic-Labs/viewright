import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type ReactNode,
} from "react";
import type { EditorView } from "@codemirror/view";
import type { SearchProvider, ViewMode } from "../types";
import {
  postInteractivePrint,
  postInteractiveScrollTop,
  postInteractiveSelectAll,
  postInteractiveZoomReset,
  postScrollToInspect,
} from "./htmlInteractiveProtocol";
import type { SourceEditorViewState } from "../txt/TxtEditor";
import { scrollPosIntoView } from "../txt/cmScroll";
import { previewBootHtml } from "./htmlInline";
import { useSiteRootGrant } from "./useSiteRootGrant";
import { logEvent, logError } from "../../state/diagnostics";
import { toast } from "@rightkit/platform-ui/headless";
import { printIsolatedHtmlMarkup } from "../../app/documentPrinting";
import { useSettings } from "../../settings/settings";
import type { HtmlPageBuffer } from "./sessionTypes";
import { BlockedLinkPrompt } from "./HtmlDocumentChrome";
import { type Viewport, viewportForPreviewWidth, viewportWidthPx } from "../previewViewport";
import { useHtmlNavigation } from "./useHtmlNavigation";
import { useHtmlPreviewFind } from "./useHtmlPreviewFind";
import { useHtmlSubPages } from "./useHtmlSubPages";
import { useHtmlPreviewLifecycle, type HtmlBlockHistoryEntry } from "./useHtmlPreviewLifecycle";
import { useHtmlLiveCssBridge } from "./useHtmlLiveCssBridge";
import { useHtmlColdState } from "./useHtmlColdState";
import { useHtmlBlockUndoRedo } from "./useHtmlBlockUndoRedo";
import { useHtmlReload } from "./useHtmlReload";
import { useHtmlInframeTarget } from "./useHtmlInframeTarget";
import {
  findSourceRange,
  parseAndMapSource,
  resolveSafeBlockTarget,
  type HtmlInspectTarget,
  type HtmlSafeBlockTarget,
  type SourceRange,
} from "./sourceMap";
import { useHtmlDocumentBridge } from "./HtmlDocumentBridge";
import { HtmlDocumentView } from "./HtmlDocumentView";
import { HtmlDocumentSource } from "./HtmlDocumentSource";
import { HtmlDocumentEdit } from "./HtmlDocumentEdit";
import { HtmlAddressRow, HtmlLinkStatus, HtmlRichEditRow, HtmlSiteRootNotice } from "./HtmlDocumentToolbars";
import { scheduleAfterPaint } from "../../app/deferredMount";
import { useCloseFindOnSurfaceChange } from "../../app/useCloseFindOnSurfaceChange";
import {
  HtmlSafeBlockEditor,
  type HtmlEditorToolbarState,
  type HtmlSafeBlockEditorHandle,
} from "./HtmlSafeBlockEditor";
import { trackHtmlDocumentMount, trackHtmlObserver, trackHtmlUnmount } from "./htmlResourceLifecycle";
import { useOptionalBlockDrafts } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import { useHtmlPageBuffer } from "./useHtmlPageBuffer";
import { useHtmlSafeBlockEntry } from "./useHtmlSafeBlockEntry";
import { useHtmlBlockOps, useRecordBlockCommit } from "./useHtmlBlockOps";
import { useHtmlSourceDrawerResize } from "./useHtmlSourceDrawerResize";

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
  /** Wave 2 Read mode: the source drawer, block editing, and inspect-to-source all stay closed —
   *  Interactive/Safe `view` and every viewing control are unaffected. */
  readOnly?: boolean;

  // ── HTML site session (sub-page buffers live at App level; see useDocumentTabs) ──
  /** Editable buffers for navigated (non-entry) pages in this session, keyed by absolute path. */
  pageBuffers: Record<string, HtmlPageBuffer>;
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
  /** Durable preview scroll: seeded on mount so scroll survives a tab-switch unmount. */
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
  readOnly = false,
  active = true,
  pageBuffers,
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
  const [srcDoc, setSrcDoc] = useState(() => previewBootHtml());
  // One site-root grant per tab, inferred in Rust from `entryPath` (nearest enclosing project
  // directory). It is what lets the preview load assets that live above the document's own folder —
  // the way a browser does — and it is revoked when the tab unmounts so the grant never outlives it.
  // undefined = grant still resolving; null = resolved fallback without protocol grant. Never build
  // user HTML against tauri:// while resolution is pending or root-relative assets leak into app CSP.
  const { siteRoot, pickingRoot, chooseRoot: handleChooseSiteRoot } = useSiteRootGrant(entryPath);
  const [nonce, setNonce] = useState(0); // bumped by Reload to force a rebuild
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(initialSourceDrawerOpen);
  // Read mode keeps the source drawer (the editing surface) closed even if its state says open.
  const drawer = drawerOpen && !readOnly;
  // Done used to lift the inline editor the instant it committed, but rebuilding the preview is
  // async — it reparses the document and re-inlines scripts before the new srcDoc commits. So the
  // overlay disappeared over the STILL-OLD rendering, the pre-edit text flashed back, and only then
  // did the edit appear. Hold the overlay until the rebuilt srcDoc lands, with a timeout so a failed
  // or superseded build can never strand it on screen.
  const srcDocRef = useRef("");
  const pendingEditorCloseRef = useRef<{ srcDocAtCommit: string; timer: number } | null>(null);

  useCloseFindOnSurfaceChange(drawer, !!findMode, onCloseFind);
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
  // Seed from App's durable store so the scroll survives a tab-switch unmount; also restored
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

  const { drawerWidth, startResize } = useHtmlSourceDrawerResize(splitRef);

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
    if (!active || mode !== "interactive" || drawer || error) return;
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
  }, [active, drawer, error, mode, sessionId]);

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
    drawerOpen: drawer,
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
    if (mode !== "interactive" || drawer || error) return false;
    postInteractiveSelectAll(iframeRef.current, sessionId);
    window.getSelection()?.removeAllRanges();
    return true;
  }, [drawer, error, mode, sessionId]);

  const scrollInteractivePreviewToTop = useCallback(() => {
    postInteractiveScrollTop(iframeRef.current, sessionId);
    scrollYRef.current = 0;
  }, [sessionId]);

  // The frame owns its zoom (opaque origin — the parent cannot restyle it), so reset is a request.
  // The frame answers with a fresh percent, which is what clears the HUD.
  const resetInteractivePreviewZoom = useCallback(() => {
    postInteractiveZoomReset(iframeRef.current, sessionId);
  }, [sessionId]);

  const {
    onEntry,
    activeBuffer,
    activeBufferRef,
    activeDirty,
    subLoaded,
    setCommittedSource,
    commitSource,
    revisionForSource,
    commitPageMutation,
  } = useHtmlPageBuffer({
    entryPath,
    activePath,
    text,
    pageBuffers,
    dirtyPagePaths,
    onChange,
    onPageChange,
  });
  // Cold-tab handoff: restore/park coherent rendered bytes + revision on remount/unmount.
  useHtmlColdState({
    entryPath,
    activePath,
    activeBuffer,
    applied,
    renderedRevisionRef,
    setApplied,
    setInitialAppliedReady,
  });
  const recordBlockCommit = useRecordBlockCommit({
    activePath,
    blockHistoryRef,
    redoHistoryRef,
    renderedRevisionRef,
    commitSource,
    setApplied,
  });
  const { handleSafeBlockTarget, handleEditRefused } = useHtmlSafeBlockEntry({
    readOnly,
    mode,
    drawer,
    entryPath,
    activePath,
    blockDrafts,
    mountedRef,
    activeBufferRef,
    sourceEditorRef,
    pendingInspectRangeRef,
    richEditRef,
    pendingEditorCloseRef,
    pendingSafeTargetRef,
    restoreInteractiveAfterEditRef,
    lastBlockCommitSourceRef,
    onChangeView,
    setFallbackView,
    setDrawerOpen,
    setSafeTarget,
    revealSourceRange,
    restoreInteractiveAfterTransientEdit,
    revisionForSource,
    commitPageMutation,
        recordBlockCommit,
  });
  // Contextual structural/rich operations from the block editor (one atomic transaction each).
  const { runBlockStructuralOp, runBlockRichOp, canRunRichOp, canRunStructuralOp, propertyAttributes } =
    useHtmlBlockOps({
      entryPath,
      activePath,
      activeBuffer,
      activeBufferRef,
      mountedRef,
      blockDrafts,
      safeTarget,
      lastBlockCommitSourceRef,
      closeInlineEditor,
      revisionForSource,
      commitPageMutation,
      recordBlockCommit,
    });


  useEffect(() => {
    // A navigation changes iframe generation. Resolve any draft belonging to the page being left
    // before its target can be mistaken for a target in the new page. External source replacement
    // never discards typed text: a draft with changes stays open and is marked stale, as a Markdown
    // block draft is. Its source range no longer names the bytes the editor opened, so Done is
    // refused (commit reports the revision mismatch) and the user copies the text or discards the
    // draft. An editor with nothing typed has nothing to lose and closes.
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
      const keepTypedText = blockDrafts.hasModifiedDraft(identity);
      if (keepTypedText) {
        if (draft.status !== "stale")
          blockDrafts.markStale(identity, "Source changed while this block was open.");
      } else void blockDrafts.resolve(identity, "external-change", "discard");
      // Source changed while block editor was open — prior inverse patches are no longer valid.
      blockHistoryRef.current = blockHistoryRef.current.filter((e) => e.pagePath !== activePath);
      redoHistoryRef.current = redoHistoryRef.current.filter((e) => e.pagePath !== activePath);
      if (!keepTypedText) {
        setSafeTarget(null);
        restoreInteractiveAfterTransientEdit();
      }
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

  // Page-scoped block undo/redo + its global event/shortcut wiring.
  useHtmlBlockUndoRedo({
    active,
    readOnly,
    blockDrafts,
    entryPath,
    activePath,
    blockHistoryRef,
    redoHistoryRef,
    activeBufferRef,
    commitSource,
    commitPageMutation,
    renderedRevisionRef,
    setApplied,
    setSafeTarget,
  });

  // Key that flips when the preview SHOULD reload: navigation, a sub-page finishing its disk load,
  // and any save/apply/discard (a changed source checksum). Edits to the buffer do not change it.
  const handleInspectTarget = useCallback(
    (target: HtmlInspectTarget) => {
      // Read mode: "View source" opens the editing drawer — keep it closed.
      if (readOnly) return;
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
    [activeBuffer, revealSourceRange, mode, sessionId, readOnly],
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
  useHtmlSubPages({ entryPath, activePath, onEntry, onEnsurePage, onSetActivePage });

  // Preview lifecycle: applied-snapshot gating + interactive srcDoc rebuild.
  useHtmlPreviewLifecycle({
    active,
    mode,
    entryPath,
    activePath,
    onEntry,
    subLoaded,
    drawerOpen: drawer,
    applied,
    activeBuffer,
    nonce,
    sessionId,
    siteRoot,
    initialAppliedReady,
    pendingFragment,
    pageBuffers,
    activeBufferRef,
    blockHistoryRef,
    redoHistoryRef,
    renderedRevisionRef,
    scrollYRef,
    mountedRef,
    setApplied,
    setSrcDoc,
    setError,
    setInitialAppliedReady,
  });

  // Live CSS/theme hot-apply bridge while the drawer is open.
  useHtmlLiveCssBridge({
    mode,
    sessionId,
    drawerOpen: drawer,
    activeBuffer,
    iframeRef,
  });

  // Live preview: rebuild from the live buffer shortly after typing stops, so HTML/structure edits
  // appear WITHOUT pressing Save (Save still persists to disk). In Interactive a CSS-only edit is
  // skipped here — the bridge hot-applies it with no reload. Scroll is preserved via scrollYRef.
  useEffect(() => {
    if (!drawer || activeBuffer === applied) return;
    if (mode === "interactive" && structuralPart(activeBuffer) === structuralPart(applied)) return;
    const id = window.setTimeout(() => setApplied(activeBuffer), LIVE_PREVIEW_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [activeBuffer, applied, drawer, mode]);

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
    onEditRefused: handleEditRefused,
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
    if (!drawer) setSourceFullscreen(false);
  }, [drawer]);

  // Entering Read mid-edit: the authoring row and overlay unmount, so discard the transient
  // draft, release the safe target, drop any pending interactive→safe handoff, and close the
  // drawer state so it can't spring back open on return to Edit via a stale pending range.
  useEffect(() => {
    if (!readOnly) return;
    pendingSafeTargetRef.current = null;
    if (drawerOpen) setDrawerOpen(false);
    if (safeTarget) {
      void blockDrafts.resolve(
        { documentPath: entryPath, pagePath: activePath },
        "view-change",
        "discard",
      );
      setSafeTarget(null);
      restoreInteractiveAfterTransientEdit();
    }
  }, [
    readOnly,
    drawerOpen,
    safeTarget,
    activePath,
    entryPath,
    blockDrafts,
    restoreInteractiveAfterTransientEdit,
  ]);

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
    // Read mode: the source drawer is the editing surface — the toggle is hidden in chrome and
    // any programmatic call (viewright:html-toggle-source) must also be a no-op.
    if (readOnly) return;
    const identity = { documentPath: entryPath, pagePath: activePath };
    if (blockDrafts.get(identity)) {
      toast("Finish the current HTML edit before opening Source.", "error");
      richEditRef.current?.focus();
      return;
    }
    setDrawerOpen((open) => !open);
  }, [activePath, blockDrafts, entryPath, readOnly]);

  // Source drawer remains an explicit HTML control; F12 and inspect chords open HTML DevTools.
  useEffect(() => {
    if (!active) return;
    const onToggleSource = toggleSourceDrawer;
    window.addEventListener("viewright:html-toggle-source", onToggleSource);
    return () => window.removeEventListener("viewright:html-toggle-source", onToggleSource);
  }, [active, toggleSourceDrawer]);

  // Browser-style reload (viewright:html-reload) + the reload-pending buffer snapshot.
  const { doReload } = useHtmlReload({
    active,
    activePath,
    activeBuffer,
    activeBufferRef,
    renderedRevisionRef,
    setApplied,
    setNonce,
    onReloadFromDisk,
  });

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
  // when the saved bytes differ — consistent for the entry, sub-pages, and Ctrl+S.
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
  // In-frame ProseMirror mount target: resolve safeTarget.childPath inside the Safe iframe's DOM.
  const { inframeTarget, setInframeTarget, iframeGeneration } = useHtmlInframeTarget({
    safeIframeRef,
    safeTarget,
    mode,
    blockSnapshot,
    activePath,
    applied,
  });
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
    activeBufferRef,
    activePath,
    blockDrafts,
    entryPath,
    restoreInteractiveAfterTransientEdit,
    revealSourceRange,
    safeTarget,
  ]);
  return (
    <div className="relative flex h-full min-h-0 flex-col bg-ink">
      {/* One docked row: the address capsule sits in the document bar's centre; while a block is
          being edited the editing capsule takes its place (never two stacked rows). */}
      {!(!readOnly && safeTarget && blockSnapshot) && (
        <HtmlAddressRow
          address={activePath}
          dirty={activeDirty}
          viewport={effectiveViewport}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onBack={() => goHistory(-1)}
          onForward={() => goHistory(1)}
          onViewport={(next) => setViewportMode(next === "desktop" ? "auto" : next)}
          onReload={doReload}
          findBar={drawer ? undefined : findBar}
          findMode={drawer ? undefined : findMode}
          onRequestFind={onRequestFind}
          onRequestReplace={drawer ? undefined : onRequestReplace}
          trailing={
            readOnly
              ? undefined
              : {
                  label: "source",
                  ariaLabel: "Toggle source",
                  active: drawer,
                  onClick: toggleSourceDrawer,
                }
          }
        />
      )}

      {!readOnly && safeTarget && blockSnapshot && (
        <HtmlRichEditRow
          handleRef={richEditRef}
          snapshot={blockSnapshot}
          anchorHref={safeTarget.href}
          anchorSrc={safeTarget.src}
          formatting={richFormatting}
          onRichOp={(op) => void runBlockRichOp(op)}
          onStructuralOp={(surface, action) => void runBlockStructuralOp(surface, action)}
          canRichOp={canRunRichOp}
          canStructuralOp={canRunStructuralOp}
          onEditSource={editRichSource}
        />
      )}

      <div ref={splitRef} data-html-preview-split className="relative flex min-h-0 min-w-0 flex-1">
        {hoveredLink && <HtmlLinkStatus href={hoveredLink} />}
        {!sourceFullscreen && siteRoot && siteRoot.markerFound === false && (
          <HtmlSiteRootNotice
            pickingRoot={pickingRoot}
            onChoose={() => void handleChooseSiteRoot()}
          />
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
            drawerOpen={drawer}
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
              !readOnly && safeTarget && blockSnapshot && (inframeTarget || !onChangeView) ? (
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

        {drawer && (
          <HtmlDocumentSource
            active={active}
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
            onDiscardPage={() => {
              // An entry discard reverts App's store without re-rendering this pane's `text`
              // prop, so the parked local commit must be dropped here or it stays on screen.
              if (onEntry) setCommittedSource(null);
              onDiscardPage(entryPath, activePath);
            }}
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
