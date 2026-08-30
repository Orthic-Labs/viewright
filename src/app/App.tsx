import {
  useCallback,
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { DocumentBottomBar, DocumentMenus, DocumentModeControls } from "./DocActionBar";
import { DocumentContextMenu, useDocumentContextMenu } from "./DocumentContextMenu";
import { ToastViewport } from "./ToastViewport";
import { toast } from "../state/toastBus";
import { BlockDraftViewConfirm, EmptyState } from "./chrome";
import { AppDialogs } from "./AppDialogs";
import { resolveDocumentDrafts } from "./draftResolution";
import { DocumentRouterTable } from "./DocumentRouterTable";
import { useAppLifecycle } from "./AppLifecycle";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useSettings } from "../settings/settings";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { baseName, formatFromPath, isUntitled } from "../documents/types";
import type { LoadedDocument, SearchProvider } from "../documents/types";
import { normalizeLivePreviewUrl } from "../documents/web/webUrl";
import { addRecentUrl } from "../state/recentUrls";
import { logEvent, logError } from "../state/diagnostics";
import { canReplace, capabilitiesFor } from "../documents/capabilities";
import { documentHasPinnedState } from "./resourceCensus";
import { useLibrary } from "./useLibrary";
import { useViewState } from "./useViewState";
import { useDocumentTabs } from "./useDocumentTabs";
import { useDocuments } from "./useDocuments";
import { useSearchController } from "./useSearchController";
import { useCommandPalette } from "./useCommandPalette";
import { scheduleAfterPaint, scheduleAfterPaintOrDelay } from "./deferredMount";
import { syncActiveFormatSavers } from "./activeFormatSavers";
import {
  saveFileDialog,
  writeDocument,
  readClipboardContent,
  openLinkedDocument,
} from "../state/tauriBridge";
import { errorMessage } from "../state/errors";
import type { DocumentRouter } from "../documents/DocumentRouter";
import type { HtmlSessionPages } from "../documents/html/sessionTypes";
import type { MarkdownExportApi } from "../documents/markdown/export/markdownExportTypes";
import { formatShortcut } from "../platform";
import { printHtmlMarkup } from "./documentPrinting";
import { BlockDraftProvider } from "./BlockDraftContext";
import { createBlockDraftRegistry } from "./blockDrafts";
import { dirtyPaneMayShell, liveDocumentPaths } from "./tabMountPolicy";
import type { DocumentFormat } from "./resourceCensus";
import { clearImageEditSnapshot } from "../documents/image/imageEditStore";
import type { SourceEditorViewState } from "../documents/txt/TxtEditor";
import { loadTabWarmOrder, restoredTabWarmOrder, saveTabWarmOrder } from "./tabWarmOrder";
import { nativeAutomationOwnsSession } from "./useDocumentRuntimeEffects";

// Shared stable "no sub-pages yet" reference for htmlPropsFor's per-path cache below — a fresh `{}`
// literal on every miss would defeat the cache's identity check for a session with no sub-pages.
const EMPTY_HTML_SESSION_PAGE: HtmlSessionPages[string] = {};

function localPathFromClipboardText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\r|\n/.test(trimmed)) return null;
  const unquoted = trimmed.replace(/^(['"`])(.+)\1$/, "$2").trim();
  const path = fileUrlToLocalPath(unquoted) ?? unquoted;
  const isWindowsDrive = /^[a-z]:[\\/].+/i.test(path);
  const isUnc = /^\\\\[^\\\/]+[\\\/][^\\\/]+[\\\/].+/.test(path);
  const isPosixAbsolute = /^\/[^/].+/.test(path);
  if (!isWindowsDrive && !isUnc && !isPosixAbsolute) return null;
  return formatFromPath(path) === "unknown" ? null : path;
}

function fileUrlToLocalPath(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== "file:") return null;
  const decoded = decodeURIComponent(url.pathname);
  if (/^\/[a-z]:\//i.test(decoded)) return decoded.slice(1).replace(/\//g, "\\");
  if (url.hostname) return `\\\\${url.hostname}${decoded.replace(/\//g, "\\")}`;
  return decoded;
}

function initialSidebarCollapsed() {
  if (typeof window === "undefined") return false;
  const pinned = localStorage.getItem("vr.sidebar.pinned");
  const compact =
    typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches;
  return pinned === "0" || compact;
}

export function App() {
  // Document state + lifecycle, composed from focused hooks. useDocumentTabs owns the shared tab /
  // edit state; useViewState + useLibrary take it; useDocuments owns open/save/dirty/close + the
  // watcher/session/launch wiring. App is just the shell: compose, derive, render.
  const [blockDrafts] = useState(() => createBlockDraftRegistry());
  const tabs = useDocumentTabs();
  const { openDocs, activePath, editsRef, subscribeEdits, getEditSnapshot } = tabs;
  const viewState = useViewState(activePath, openDocs, blockDrafts);
  const {
    views,
    contentScrollRef,
    onChangeView,
    confirmViewChange,
    pendingViewChange,
    onContentScroll,
    onPdfViewState,
  } = viewState;
  const library = useLibrary(openDocs);
  const { recents, pinnedPaths, onTogglePin, onClearRecents } = library;
  const docs = useDocuments({ tabs, viewState, library, blockDrafts });
  const {
    activate,
    open,
    openLiveUrl,
    openRecent,
    onOpenDialog,
    newDocument,
    requestClose,
    closeAll,
    openImageSibling,
    onTxtChange,
    onSave,
    onSaveAs,
    onDocxSaveAs,
    onPrint,
    onDocxSave,
    onDocxChange,
    docxSaver,
    docxSaversRef,
    pdfSaversRef,
    pdfSavePlansRef,
    onImageChange,
    onPdfDirtyChange,
    imageSaver,
    imageSaversRef,
    onEditImageExternal,
    isDirty,
    pendingSavePaths,
    titleFor,
    error,
    openingPath,
    restoringSession,
    setError,
    confirmClose,
    setConfirmClose,
    confirmCloseAll,
    confirmCloseAllSaveAll,
    confirmCloseAllDontSave,
    confirmCloseAllCancel,
    confirmQuit,
    setConfirmQuit,
    conflict,
    setConflict,
    confirmSave,
    confirmDontSave,
    applyReload,
    quitNow,
  } = docs;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [distractionFree, setDistractionFree] = useState(false);
  const [pendingFullscreenDraft, setPendingFullscreenDraft] = useState<null | {
    drafts: ReturnType<typeof blockDrafts.snapshotModified>;
  }>(null);
  const [openUrlDialog, setOpenUrlDialog] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialSidebarCollapsed);
  const dragCounter = useRef(0);
  const { settings, update } = useSettings();
  const [docxMenu, setDocxMenu] = useState<DocxMenuApi | null>(null);
  // The active PDF pane's own print function, using the PDFDocumentProxy it already has loaded/
  // rendering on screen — NOT a fresh fetch of the same viewright-stream:// URL, which hung
  // indefinitely with no error (see documentPrinting.ts printPdf's fallback for the no-registration
  // case). Mirrors the docxMenu single-active-slot pattern above.
  const [pdfPrint, setPdfPrint] = useState<(() => Promise<boolean>) | null>(null);
  const [markdownExport, setMarkdownExport] = useState<MarkdownExportApi | null>(null);
  // MUST wrap in an extra arrow: React useState setters treat a bare function argument as an updater
  // `(prev) => next`, so `setPdfPrint(fn)` would INVOKE the print function at registration time and
  // store its Promise instead of the function. That made every later `pdfPrint()` call throw
  // synchronously — no dialog, no toast, no timeout, which is exactly how PDF print "did nothing".
  const registerPdfPrint = useCallback(
    (fn: (() => Promise<boolean>) | null) => setPdfPrint(() => fn),
    [],
  );
  const registerMarkdownExport = useCallback(
    (api: MarkdownExportApi | null) => setMarkdownExport(api),
    [],
  );
  // Route PDF print through the active pane's registered function when available; every other
  // format keeps using useDocuments' onPrint unchanged.
  const handlePrint = useCallback(
    (doc: LoadedDocument | null) => {
      if (doc?.format === "pdf" && pdfPrint) {
        void pdfPrint()
          .then((printed) => {
            if (printed) return;
            logError("print:failed", "pdf");
            toast("Couldn't open print dialog", "error");
          })
          .catch((e) => {
            logError("print:failed", `pdf: ${e instanceof Error ? e.message : String(e)}`);
            toast("Couldn't open print dialog", "error");
          });
        return;
      }
      if (doc?.format === "md" && markdownExport?.documentPath === doc.path) {
        void markdownExport
          .createSnapshot()
          .then(async (snapshot) => {
            const printed = await printHtmlMarkup(snapshot.htmlFragment);
            if (!printed) throw new Error("Print dialog did not open");
            if (snapshot.warnings.length) {
              toast(
                `Printed with ${snapshot.warnings.length} warning${snapshot.warnings.length === 1 ? "" : "s"}`,
                "info",
              );
            }
          })
          .catch((error) => {
            logError(
              "print:failed",
              `md: ${error instanceof Error ? error.message : String(error)}`,
            );
            toast("Couldn't open print dialog", "error");
          });
        return;
      }
      if (doc?.format === "md") {
        toast("Markdown renderer is still loading", "info");
        return;
      }
      onPrint(doc);
    },
    [markdownExport, pdfPrint, onPrint],
  );
  const { menu: docContextMenu, close: closeDocContextMenu } = useDocumentContextMenu();
  const [zoomHud, setZoomHud] = useState<string | null>(null);
  const zoomHudTimer = useRef<number | null>(null);
  const autoUpdateCheckRan = useRef(false);
  // Durable interactive-HTML preview scroll, keyed by the html tab's entry path. Lives here (not in
  // HtmlDocument) so it survives the unmount on tab switch and is restored when you return. (Phase 1.)
  const previewScrollStore = useRef<Map<string, number>>(new Map());
  // Source selection + scroll are view state, but must survive an eligible dirty-router eviction just
  // like the source itself. One path-keyed owner covers TXT, Markdown's source drawer, and HTML pages.
  const sourceViewStateRef = useRef<Record<string, SourceEditorViewState>>({});

  const active = openDocs.find((d) => d.path === activePath) ?? null;
  const previousActiveRef = useRef(activePath);
  const [previousActivePath, setPreviousActivePath] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (previousActiveRef.current === activePath) return;
    setPreviousActivePath(previousActiveRef.current);
    previousActiveRef.current = activePath;
  }, [activePath]);
  const quitDirtyDocs = openDocs.filter((doc) => isDirty(doc));
  const view = active ? (views[active.path] ?? "preview") : "preview";
  const {
    searchProvider,
    registerSearchProvider,
    openFind,
    toggleFind,
    closeFind,
    openFindAll,
    findBarEl,
    canOpenFind,
    findOpen,
    findMode,
  } = useSearchController(activePath, active, openDocs, activate);
  // Per-path, STABLE binding of the controller's `registerSearchProvider`. Each doc pane is rendered
  // inside a `.map` below, so an inline `(p) => registerSearchProvider(doc.path, p)` would be a fresh
  // function every render — and viewers (MarkdownView/MarkdownSplitPane, HTML, PDF) list their register
  // callback in effect deps, so an unstable identity re-fires those effects every render, each minting a
  // new provider object → setSearchProvider → re-render → infinite "Maximum update depth" loop. Caching
  // one bound fn per path keeps the identity stable (the controller's registerSearchProvider already is).
  const boundRegisterRef = useRef<Map<string, (provider: SearchProvider | null) => void>>(
    new Map(),
  );
  const registerSearchProviderFor = useCallback(
    (path: string) => {
      const cache = boundRegisterRef.current;
      let fn = cache.get(path);
      if (!fn) {
        fn = (provider) => registerSearchProvider(path, provider);
        cache.set(path, fn);
      }
      return fn;
    },
    [registerSearchProvider],
  );
  // Auto-evict when tabs close: compare previous openDocs to current and evict removed paths.
  const prevOpenDocsRef = useRef(openDocs);
  useEffect(() => {
    const prev = prevOpenDocsRef.current;
    if (prev !== openDocs) {
      const current = new Set(openDocs.map((d) => d.path));
      const closedPaths: string[] = [];
      for (const doc of prev) {
        if (!current.has(doc.path)) {
          boundRegisterRef.current.delete(doc.path);
          htmlPropsCacheRef.current.delete(doc.path);
          clearImageEditSnapshot(doc.path);
          delete sourceViewStateRef.current[doc.path];
          closedPaths.push(doc.path);
        }
      }
      // T5-2: drop closed tabs' keep-alive "has rendered once" marker too — otherwise renderedPaths
      // grows for the life of the app instead of tracking only the currently-open tabs.
      if (closedPaths.length) {
        setRenderedPaths((prevRendered) => {
          if (!closedPaths.some((p) => prevRendered.has(p))) return prevRendered;
          const next = new Set(prevRendered);
          for (const p of closedPaths) next.delete(p);
          return next;
        });
        setLivePaths((prevLive) => {
          if (!closedPaths.some((p) => prevLive.has(p))) return prevLive;
          const next = new Set(prevLive);
          for (const p of closedPaths) next.delete(p);
          return next;
        });
        // Same reasoning as renderedPaths above: without this the MRU window fills with closed
        // paths, which both starves live slots from the tabs actually open and lets a reopened
        // path inherit stale recency it did not earn.
        setRecentPaths((prevRecent) => {
          if (!closedPaths.some((p) => prevRecent.includes(p))) return prevRecent;
          return prevRecent.filter((p) => !closedPaths.includes(p));
        });
      }
      prevOpenDocsRef.current = openDocs;
    }
  }, [openDocs]);
  // Title bar carries the extension (e.g. "notes.md"); sidebar tabs stay stripped (the badge shows extension).
  // As a function so the Toolbar's LiveTitle can recompute it live while typing an untitled doc.
  const titleBarTitleFor = useCallback(
    (d: LoadedDocument) =>
      d.format === "web" || isUntitled(d.path) ? titleFor(d) : baseName(d.path),
    [titleFor],
  );
  const titleBarTitle = active ? titleBarTitleFor(active) : "ViewRight";
  // Read the live editsRef (not the debounced `edits` state) so the controlled editor + command-palette
  // text actions see the latest keystroke without App re-rendering on every keystroke.
  const activeText = active ? (editsRef.current[active.path] ?? active.content) : "";
  const activeEditable = active ? capabilitiesFor(active.format).canEdit : false;
  const activeTextLike = active ? canReplace(active.format) : false;
  // Whole-document copy — shared by the command palette, the bottom-bar button, and the document
  // context menu's "Copy contents". Null for non-text formats (pdf/image/docx binary surfaces).
  const copyContents =
    activeTextLike && active
      ? () =>
          void navigator.clipboard
            ?.writeText(activeText)
            .then(() => toast("Document contents copied", "success"))
            .catch(() => toast("Couldn't copy to clipboard", "error"))
      : null;
  // Every open tab keeps a lightweight shell. Only active + most-recent ordinary panes stay live;
  // writes or dirty state without an app-owned source/draft snapshot add a path until safe to evict.
  const mountedDocs = openDocs;
  const protectedPaths = useMemo(
    () =>
      new Set(
        openDocs
          .filter((doc) => {
            // Switching tabs is the re-render boundary for ref-backed text edits. Read the just-
            // departed active document here before after-paint reconciliation can evict its router.
            const dirty = isDirty(doc);
            if (doc.path === activePath && dirty) return true;
            // TXT/Markdown sources are synchronously authoritative in editsRef; HTML entry and
            // sub-page sources are synchronously authoritative in htmlPagesRef. Modified rich
            // blocks use the app-owned registry. Those formats may therefore shell while dirty,
            // but only through this narrow, explicit allow-list. DOCX/PDF fail closed; image
            // remains governed by its recipe census.
            const hasExternalSourceOrDraftOwner =
              doc.format === "txt" || doc.format === "md" || doc.format === "html";
            const dirtyProtection =
              doc.format === "image"
                ? documentHasPinnedState(doc.path)
                : dirty && !dirtyPaneMayShell(doc.format, hasExternalSourceOrDraftOwner);
            return dirtyProtection || pendingSavePaths.has(doc.path);
          })
          .map((doc) => doc.path),
      ),
    [activePath, isDirty, openDocs, pendingSavePaths],
  );
  // Background tabs keep lightweight shells. Active mounts synchronously in DocumentRouterTable;
  // these sets only record visited paths & reconcile active/MRU/protected ownership after paint.
  const [renderedPaths, setRenderedPaths] = useState<Set<string>>(() => new Set());
  const [livePaths, setLivePaths] = useState<Set<string>>(() => new Set());
  // Most-recently-active paths, newest first. Held as state (not a ref) because `desiredLivePaths`
  // memoizes on it: a ref would mutate without re-running the memo, so a revisited tab would never
  // re-enter the live set. Updated only when the active tab actually changes, so its identity is
  // stable across unrelated renders and the after-paint reconciliation below cannot loop.
  const automationOwnsSession = nativeAutomationOwnsSession();
  const savedWarmOrder = useRef<readonly string[]>(automationOwnsSession ? [] : loadTabWarmOrder());
  const restoreStarted = useRef(false);
  const [warmOrderReady, setWarmOrderReady] = useState(false);
  const [recentPaths, setRecentPaths] = useState<readonly string[]>(() => []);
  useEffect(() => {
    if (!activePath) return;
    setRecentPaths((prev) => {
      if (prev[0] === activePath) return prev;
      return [activePath, ...prev.filter((path) => path !== activePath)];
    });
  }, [activePath]);
  // Session restore loads file bytes & chunks in the background, but a restored router still used
  // to cold-mount on first click because its in-memory MRU vanished at quit. Rebuild that bounded
  // warm set after restore, one pane per quiet interval: prior activation order first, then tabs
  // nearest the active one. User activity cancels remaining speculative work.
  useEffect(() => {
    if (restoringSession) {
      restoreStarted.current = true;
      return;
    }
    if (!restoreStarted.current) return;
    restoreStarted.current = false;
    if (automationOwnsSession) return;
    setWarmOrderReady(true);
    const queue = restoredTabWarmOrder(
      openDocs.map((doc) => doc.path),
      activePath,
      savedWarmOrder.current,
    );
    let index = 0;
    let timer = 0;
    const warmNext = () => {
      const path = queue[index++];
      if (!path) return;
      setRecentPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
      timer = window.setTimeout(warmNext, 250);
    };
    timer = window.setTimeout(warmNext, 250);
    return () => window.clearTimeout(timer);
  }, [activePath, automationOwnsSession, openDocs, restoringSession]);
  useEffect(() => {
    if (!warmOrderReady || automationOwnsSession) return;
    saveTabWarmOrder(recentPaths);
  }, [automationOwnsSession, recentPaths, warmOrderReady]);
  useEffect(() => {
    const openPaths = new Set(openDocs.map((doc) => doc.path));
    setRecentPaths((prev) => {
      const next = prev.filter((path) => openPaths.has(path));
      return next.length === prev.length ? prev : next;
    });
  }, [openDocs]);
  // Format per open path, so a SHELLED heavyweight document's mount-policy cost doesn't decay to
  // ordinary weight merely because its census resources were released on eviction — see
  // `candidateWeight` in tabMountPolicy.ts.
  const formatByPath = useMemo(() => {
    const map = new Map<string, DocumentFormat>();
    for (const doc of openDocs) {
      if (
        doc.format === "txt" ||
        doc.format === "md" ||
        doc.format === "mdx" ||
        doc.format === "html" ||
        doc.format === "web" ||
        doc.format === "docx" ||
        doc.format === "pdf" ||
        doc.format === "image"
      )
        map.set(doc.path, doc.format);
    }
    return map;
  }, [openDocs]);
  const desiredLivePaths = useMemo(
    () =>
      liveDocumentPaths({
        activePath,
        previousActivePath,
        protectedPaths,
        recentPaths: recentPaths.filter((path) => formatByPath.has(path)),
        formatByPath,
      }),
    [activePath, previousActivePath, protectedPaths, recentPaths, formatByPath],
  );
  // Active routers bypass this deferred state below, so a tab click mounts its viewer in the same
  // commit and never paints an empty shell. Reconciliation remains deferred so eviction/cleanup
  // cannot compete with activation work on the click frame.
  useEffect(() => {
    const target = desiredLivePaths;
    return scheduleAfterPaintOrDelay(() => {
      setRenderedPaths((prev) => {
        const next = new Set(prev);
        for (const path of target) next.add(path);
        if (next.size === prev.size && [...next].every((path) => prev.has(path))) return prev;
        return next;
      });
      setLivePaths((prev) => {
        if (prev.size === target.size && [...prev].every((path) => target.has(path))) return prev;
        return new Set(target);
      });
    });
  }, [desiredLivePaths]);
  // Post-paint marker — independent of resource reconciliation above. The marker effect's
  // deps are [activePath] only so the cleanup-then-rerun pattern in the deferred-mount effect
  // (which cancels its own rAFs when renderedPaths updates) does not also cancel this log.
  // Fires for both cold & warm clicks as a "pane became active" latency marker.
  useEffect(() => {
    if (!activePath) return;
    return scheduleAfterPaint(() => {
      logEvent("pane:active:paint", `path=${activePath}`);
    });
  }, [activePath]);
  // Restore an already-mounted DOCX/image tab's registered saver before paint. Clearing both
  // refs loses warm viewers because their registration effect correctly does not remount.
  useLayoutEffect(() => {
    syncActiveFormatSavers(
      activePath,
      docxSaver,
      imageSaver,
      docxSaversRef.current,
      imageSaversRef.current,
    );
  }, [activePath, docxSaver, docxSaversRef, imageSaver, imageSaversRef]);
  const hasFileDrag = (types: DataTransfer["types"] | null | undefined) => {
    if (!types) return false;
    if (typeof types.includes === "function") return types.includes("Files");
    const domStringList = types as { contains?: (type: string) => boolean };
    return typeof domStringList.contains === "function" && domStringList.contains("Files");
  };
  const reorderTabs = useCallback(
    (fromPath: string, toPath: string, position: "before" | "after" = "before") => {
      tabs.setOpenDocs((prev) => {
        const from = prev.findIndex((doc) => doc.path === fromPath);
        const to = prev.findIndex((doc) => doc.path === toPath);
        if (from < 0 || to < 0 || from === to) return prev;
        const next = [...prev];
        const [moved] = next.splice(from, 1);
        const targetAfterRemoval = from < to ? to - 1 : to;
        const insertAt = position === "after" ? targetAfterRemoval + 1 : targetAfterRemoval;
        next.splice(insertAt, 0, moved);
        return next;
      });
    },
    [tabs],
  );

  // T2-2: Ctrl+wheel zoom used to call settings' update() on every wheel tick — a fast trackpad/mouse
  // burst fires many ticks per animation frame, each one a full settings-context re-render. Refs mirror
  // the latest active/view/settings so this handler can stay IDENTITY-STABLE (useCallback with no
  // per-render deps besides `update`/`flushZoom`) — needed so DocumentRouterTable's memo (T2-3) isn't
  // defeated by a fresh onDocumentWheel every render. Wheel events accumulate a step count; a single
  // rAF flush applies at most one settings update per frame. Zoom math/keys/HUD behavior unchanged.
  const activeRef = useRef(active);
  activeRef.current = active;
  const viewRef = useRef(view);
  viewRef.current = view;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const zoomStepsRef = useRef(0);
  const zoomCtxRef = useRef<{
    key: "fontSizePx" | "sourceFontSizePx";
    base: number;
    min: number;
    max: number;
  } | null>(null);
  const zoomRafRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (zoomHudTimer.current != null) window.clearTimeout(zoomHudTimer.current);
      if (zoomRafRef.current != null) window.cancelAnimationFrame(zoomRafRef.current);
    },
    [],
  );

  const flushZoom = useCallback(() => {
    zoomRafRef.current = null;
    const ctx = zoomCtxRef.current;
    const steps = zoomStepsRef.current;
    zoomStepsRef.current = 0;
    zoomCtxRef.current = null;
    if (!ctx || steps === 0) return;
    const { key, base, min, max } = ctx;
    const current = settingsRef.current[key];
    const next = Math.max(min, Math.min(max, current + steps));
    if (next === current) return;
    update({ [key]: next });
    setZoomHud(`${Math.round((next / base) * 100)}%`);
    if (zoomHudTimer.current != null) window.clearTimeout(zoomHudTimer.current);
    zoomHudTimer.current = window.setTimeout(() => setZoomHud(null), 900);
  }, [update]);

  // Which zoom setting the visible surface is actually using, mirroring the source-vs-reading split
  // in onDocumentWheel below. The pill must report and reset the SAME setting the wheel changes, or
  // it would offer to reset a value the user never touched.
  const zoomSurface = useMemo(() => {
    const format = active?.format;
    // Only the formats whose ON-SCREEN size this setting actually governs. PDF owns its own zoom
    // toolbar; DOCX and images are not font-scaled; and HTML previews zoom via their own iframe
    // `style.zoom` (HtmlViewer's safe-preview handler and the interactive bridge's pageZoom), which
    // this setting does not touch. Including any of them would render a pill that reports a number
    // the user is not looking at and a Reset that visibly does nothing.
    const zoomable = format === "txt" || format === "md" || format === "mdx";
    const sourceZoomable = (format === "md" || format === "mdx") && view === "source";
    return {
      zoomable,
      ...(sourceZoomable
        ? { key: "sourceFontSizePx" as const, base: 12 }
        : { key: "fontSizePx" as const, base: 16 }),
    };
  }, [active?.format, view]);
  const zoomPercent = Math.round((settings[zoomSurface.key] / zoomSurface.base) * 100);
  const zoomedAwayFromDefault =
    zoomSurface.zoomable && settings[zoomSurface.key] !== zoomSurface.base;
  const zoomPercentLabel = `${zoomPercent}%`;
  const resetDocumentZoom = useCallback(
    () => update({ [zoomSurface.key]: zoomSurface.base }),
    [update, zoomSurface],
  );

  const onDocumentWheel = useCallback(
    (e: ReactWheelEvent<HTMLDivElement>) => {
      const activeDoc = activeRef.current;
      if (!(e.ctrlKey || e.metaKey) || !activeDoc) return;
      const currentView = viewRef.current;
      const target = e.target as HTMLElement | null;
      const sourceZoomable =
        (activeDoc.format === "md" || activeDoc.format === "mdx") && currentView === "source"
          ? true
          : activeDoc.format === "html" && !!target?.closest?.(".cm-editor");
      const readingZoomable =
        activeDoc.format === "txt" ||
        ((activeDoc.format === "md" || activeDoc.format === "mdx") && currentView !== "source");
      if (!sourceZoomable && !readingZoomable) return;
      e.preventDefault();
      e.stopPropagation();
      const key: "fontSizePx" | "sourceFontSizePx" = sourceZoomable
        ? "sourceFontSizePx"
        : "fontSizePx";
      const base = sourceZoomable ? 12 : 16;
      const min = sourceZoomable ? 10 : 12;
      const max = sourceZoomable ? 24 : 28;
      zoomCtxRef.current = { key, base, min, max };
      zoomStepsRef.current += e.deltaY < 0 ? 1 : -1;
      if (zoomRafRef.current == null) {
        zoomRafRef.current = window.requestAnimationFrame(flushZoom);
      }
    },
    [flushZoom],
  );

  // HTML site-session props for the router. Sub-page buffers come from tabs; renderedRevision
  // (checksum) is sole owner of preview reload, so applyNonce is deprecated and ignored (kept for
  // compat only). Per-html-tab session props (keyed by entry path), so each warm pane is wired to
  // its OWN session. Cache a props object per entryPath and only replace it when THAT path's own
  // pageBuffers/dirty slice actually changed (writeHtmlPages only replaces touched entryPath's
  // sub-object, so unrelated tabs keep old reference — cache hits and same object returned).
  // applyNonce no longer participates in cache key to prevent save-same-revision bumps from
  // forcing re-renders/reloads.
  const htmlPropsCacheRef = useRef<
    Map<
      string,
      {
        pageBuffers: HtmlSessionPages[string];
        dirtyKey: string;
        props: NonNullable<ComponentProps<typeof DocumentRouter>["html"]>;
      }
    >
  >(new Map());
  const htmlPropsFor = useCallback(
    (entryPath: string): NonNullable<ComponentProps<typeof DocumentRouter>["html"]> => {
      const pageBuffers: HtmlSessionPages[string] =
        tabs.htmlPages[entryPath] ?? EMPTY_HTML_SESSION_PAGE;
      const dirty = docs.htmlDirtyPages(entryPath).map((d) => d.path);
      const dirtyKey = dirty.join(" ");
      const cache = htmlPropsCacheRef.current;
      const cached = cache.get(entryPath);
      if (cached && cached.pageBuffers === pageBuffers && cached.dirtyKey === dirtyKey) {
        return cached.props;
      }
      const props = {
        pageBuffers,
        applyNonce: 0,
        dirtyPagePaths: dirty,
        onEnsurePage: docs.ensureHtmlPage,
        onPageChange: docs.setHtmlPageEdited,
        onSetActivePage: docs.setHtmlActive,
        onSavePage: docs.saveHtmlPage,
        onDiscardPage: docs.discardHtmlPage,
        onReloadFromDisk: docs.reload,
        initialPreviewScrollY: previewScrollStore.current.get(entryPath) ?? 0,
        onPreviewScroll: (y: number) => previewScrollStore.current.set(entryPath, y),
      };
      // applyNonce deprecated — not in cache key; pass 0 for compat
      cache.set(entryPath, { pageBuffers, dirtyKey, props });
      return props;
    },
    [
      docs.discardHtmlPage,
      docs.ensureHtmlPage,
      docs.htmlDirtyPages,
      docs.reload,
      docs.saveHtmlPage,
      docs.setHtmlActive,
      docs.setHtmlPageEdited,
      tabs.htmlPages,
    ],
  );
  // Watch EVERY open file-backed tab plus each HTML session's visited sub-pages, in the one watcher.
  // An external edit to ANY of them (active or background) arrives via the `file-changed` event and
  // reloads that tab when it happens — so tab activation is a pure state change (no re-stat /
  // reload-on-switch) and a background tab is already fresh by the time you click it. Keyed on the
  // sorted path set so it re-arms only when a tab opens/closes/navigates, not on every keystroke.
  const watchKey = useMemo(() => {
    const files = openDocs
      .filter((d) => d.format !== "web" && !isUntitled(d.path))
      .map((d) => d.path);
    const subPages = Object.values(tabs.htmlPages).flatMap((session) => Object.keys(session));
    return [...new Set([...files, ...subPages])].sort().join("|");
  }, [openDocs, tabs.htmlPages]);

  // Ready-show, file watcher re-arm, background update check, and the "open URL as a tab" wiring —
  // self-contained lifecycle effects extracted to their own hook (AppLifecycle.ts).
  useAppLifecycle({
    watchKey,
    autoCheckUpdates: settings.autoCheckUpdates,
    autoUpdateCheckRan,
    openLiveUrl,
  });

  // Open from clipboard: copied files (CF_HDROP) open like a drag-drop; nothing → a toast.
  const openFromClipboard = useCallback(async () => {
    const clip = await readClipboardContent();
    switch (clip.kind) {
      case "files":
        for (const p of clip.paths) void open(p);
        return;
      case "image":
        void open(clip.path);
        return;
      case "text":
        if (normalizeLivePreviewUrl(clip.text)) {
          addRecentUrl(clip.text.trim());
          void openLiveUrl(clip.text);
          return;
        }
        {
          const localPath = localPathFromClipboardText(clip.text);
          if (localPath) {
            const granted = await openLinkedDocument(localPath).catch((e) => {
              setError(errorMessage(e));
              return null;
            });
            if (granted) void open(granted);
            return;
          }
        }
        docs.duplicateAsDraft(clip.text, "Pasted from clipboard");
        return;
      default:
        toast("Nothing on the clipboard to open", "info");
    }
  }, [open, openLiveUrl, docs, setError]);

  const paletteItems = useCommandPalette({
    openDocs,
    recents,
    active,
    activeEditable,
    titleFor,
    activate,
    openRecent,
    newDocument,
    onOpenDialog,
    onOpenUrl: () => setOpenUrlDialog(true),
    onSave,
    onSaveAs,
    onPrint: handlePrint,
    docxMenu,
    onChangeView,
    settings,
    update,
    openSettings: () => setSettingsOpen(true),
    reopenClosed: docs.reopenLastClosed,
    showHelp: () => setHelpOpen(true),
    copyContents,
    duplicate: activeTextLike && active ? () => docs.duplicateAsDraft(activeText) : null,
    exportMarkdown:
      active && (active.format === "md" || active.format === "mdx")
        ? (target: "html" | "txt") => {
            const stem = baseName(active.path).replace(/\.(md|mdx|markdown)$/i, "");
            if (active.format === "md") {
              if (markdownExport?.documentPath !== active.path) {
                toast("Markdown renderer is still loading", "info");
                return;
              }
              void markdownExport
                .createSnapshot()
                .then(async (snapshot) => {
                  const path = await saveFileDialog(
                    `${stem}.${target === "html" ? "html" : "txt"}`,
                    target === "html" ? "html" : "txt",
                  );
                  if (!path) return;
                  await writeDocument(
                    path,
                    target === "html" ? snapshot.htmlDocument : snapshot.plainText,
                  );
                  toast(
                    snapshot.warnings.length
                      ? `Exported ${baseName(path)} with ${snapshot.warnings.length} warning${snapshot.warnings.length === 1 ? "" : "s"}`
                      : `Exported ${baseName(path)}`,
                    snapshot.warnings.length ? "info" : "success",
                  );
                })
                .catch((error) => toast(`Export failed: ${errorMessage(error)}`, "error"));
              return;
            }
            // Lazy: exportMarkdown pulls the whole unified/remark toolchain. Only pay for it once the
            // user actually asks to export MDX, whose sandbox renderer is separate from Markdown.
            void import("../documents/markdown/exportMarkdown").then(
              ({ markdownToHtml, markdownToPlainText }) => {
                const output =
                  target === "html"
                    ? markdownToHtml(activeText, stem)
                    : markdownToPlainText(activeText);
                void saveFileDialog(
                  `${stem}.${target === "html" ? "html" : "txt"}`,
                  target === "html" ? "html" : "txt",
                ).then((path) => {
                  if (!path) return;
                  writeDocument(path, output)
                    .then(() => toast(`Exported ${baseName(path)}`, "success"))
                    .catch((e) => toast(`Export failed: ${errorMessage(e)}`, "error"));
                });
              },
            );
          }
        : null,
    copyRendered:
      active && (active.format === "md" || active.format === "mdx")
        ? () => {
            const copy = (html: string, text: string) => {
              const clip = navigator.clipboard;
              const ok = () => toast("Rendered Markdown copied", "success");
              const fail = () => toast("Couldn't copy to clipboard", "error");
              if (clip?.write && typeof ClipboardItem !== "undefined") {
                void clip
                  .write([
                    new ClipboardItem({
                      "text/html": new Blob([html], { type: "text/html" }),
                      "text/plain": new Blob([text], { type: "text/plain" }),
                    }),
                  ])
                  .then(ok)
                  .catch(() => void clip.writeText(text).then(ok).catch(fail));
              } else {
                void clip?.writeText(text).then(ok).catch(fail);
              }
            };
            if (active.format === "md") {
              if (markdownExport?.documentPath !== active.path) {
                toast("Markdown renderer is still loading", "info");
                return;
              }
              void markdownExport
                .createSnapshot()
                .then((snapshot) => copy(snapshot.htmlFragment, snapshot.plainText))
                .catch(() => toast("Couldn't copy to clipboard", "error"));
              return;
            }
            void import("../documents/markdown/exportMarkdown").then(
              ({ markdownToHtmlFragment, markdownToPlainText }) => {
                copy(markdownToHtmlFragment(activeText), markdownToPlainText(activeText));
              },
            );
          }
        : null,
  });

  // Tab navigation operates on the visible open-tab order; Ctrl+9 maps to the last tab (browser-style).
  const cycleTab = (dir: 1 | -1) => {
    if (openDocs.length < 2) return;
    const i = openDocs.findIndex((d) => d.path === activePath);
    const n = openDocs.length;
    activate(openDocs[((((i < 0 ? 0 : i) + dir) % n) + n) % n].path);
  };
  const jumpToTab = (index: number) => {
    if (!openDocs.length) return;
    const target = index === 8 ? openDocs.length - 1 : index;
    const doc = openDocs[target];
    if (doc) activate(doc.path);
  };

  useGlobalShortcuts({
    active,
    activeEditable,
    searchProvider,
    canOpenFind,
    docxMenu,
    newDocument,
    onOpenDialog,
    onPrint: handlePrint,
    onSave,
    onSaveAs,
    requestClose,
    togglePalette: () => setPaletteOpen((o) => !o),
    openFind,
    onHtmlSaveShortcut: docs.onHtmlSaveShortcut,
    reloadActiveFromDisk: (doc: LoadedDocument) => docs.reload(doc.path),
    openFromClipboard,
    cycleTab,
    jumpToTab,
    reopenClosed: docs.reopenLastClosed,
    resetZoom: () => update({ fontSizePx: 16, sourceFontSizePx: 12 }),
    toggleWordWrap: () => update({ wordWrap: !settings.wordWrap }),
    toggleSidebar: () => window.dispatchEvent(new CustomEvent("viewright:toggle-sidebar")),
    showHelp: () => setHelpOpen(true),
    findOpen,
    toggleDistractionFree: () => {
      const path = active?.path;
      if (path && blockDrafts.snapshotModified(path).length > 0) {
        setPendingFullscreenDraft({ drafts: blockDrafts.snapshotModified(path) });
        return;
      }
      // Clean draft closes silently before entering fullscreen
      if (path) {
        const clean = blockDrafts.snapshotAll(path);
        for (const d of clean) blockDrafts.discard(d.identity);
      }
      setDistractionFree((on) => {
        if (!on)
          toast(
            `Distraction-free — press ${formatShortcut("Esc")} or ${formatShortcut("Ctrl+Shift+F")} to exit`,
            "info",
          );
        return !on;
      });
    },
  });

  // Esc leaves distraction-free reading (when nothing else owns Esc).
  useEffect(() => {
    if (!distractionFree) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !settingsOpen && !paletteOpen && !helpOpen && !openUrlDialog) {
        e.preventDefault();
        setDistractionFree(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [distractionFree, settingsOpen, paletteOpen, helpOpen, openUrlDialog]);

  // Stabilized chrome props so the memoized Sidebar/Toolbar/DocumentBottomBar skip the per-keystroke
  // App re-render — a keystroke goes through writeEditsLive (editsRef + a per-path notify), so App does
  // NOT re-render at all; the bottom bar self-updates via its own subscribeEdits subscription. Slots are
  // memoized on the data they actually read.
  const handleOpenUrl = useCallback(() => setOpenUrlDialog(true), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const bottomBarSave = useCallback(() => {
    if (!active) return;
    if (active.format === "html") void docs.onHtmlSaveShortcut(active.path);
    else void onSave(active);
  }, [active, docs, onSave]);
  const bottomBarClose = useCallback(() => {
    if (active) requestClose(active.path);
  }, [active, requestClose]);
  const bottomBarEditExternal = useCallback(() => {
    if (active) onEditImageExternal(active);
  }, [active, onEditImageExternal]);
  // T2-3: stable identity (was an inline arrow at the DocumentRouterTable call site) so the now-memoized
  // DocumentRouterTable doesn't see a fresh function every render. `open` is already useCallback-stable.
  const onOpenPathForRouter = useCallback(
    (p: string, opts?: { background?: boolean }) => {
      void open(p, opts);
    },
    [open],
  );
  const menuSlot = useMemo(
    () =>
      active ? (
        <DocumentMenus
          doc={active}
          view={view}
          onSave={() =>
            active.format === "html" ? docs.onHtmlSaveShortcut(active.path) : onSave(active)
          }
          onSaveAs={() => onSaveAs(active)}
          onPrint={() => handlePrint(active)}
          onChangeView={onChangeView}
          docxMenu={active.format === "docx" ? docxMenu : null}
        />
      ) : null,
    [active, view, docxMenu, onChangeView, onSave, onSaveAs, handlePrint, docs],
  );
  const modeSlot = useMemo(
    () =>
      active ? <DocumentModeControls doc={active} view={view} onChangeView={onChangeView} /> : null,
    [active, view, onChangeView],
  );

  return (
    <div
      className="flex h-full w-full bg-[var(--chrome)] text-paper"
      onDragEnter={(e) => {
        if (hasFileDrag(e.dataTransfer?.types)) {
          e.preventDefault();
          dragCounter.current++;
          setDragOver(true);
        }
      }}
      onDragOver={(e) => {
        if (hasFileDrag(e.dataTransfer?.types)) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDragLeave={(e) => {
        if (dragOver || hasFileDrag(e.dataTransfer?.types)) {
          e.preventDefault();
          dragCounter.current--;
          if (dragCounter.current <= 0) {
            dragCounter.current = 0;
            setDragOver(false);
          }
        }
      }}
      onDrop={() => {
        dragCounter.current = 0;
        setDragOver(false);
      }}
    >
      {dragOver && (
        <div className="fixed inset-0 z-[100] pointer-events-none flex items-center justify-center bg-copper/10 border-2 border-dashed border-copper/50">
          <div className="rounded-lg bg-panel-2 px-6 py-4 shadow-2xl border border-copper/30 font-sans text-sm text-copper-hi">
            Drop to open
          </div>
        </div>
      )}
      {/* Keyboard/screen-reader users can jump straight past the sidebar + toolbars to the document. */}
      <a href="#vr-main-content" className="vr-skip-link">
        Skip to content
      </a>
      {!distractionFree && (
        <Sidebar
          openDocs={openDocs}
          activePath={activePath}
          pinnedPaths={pinnedPaths}
          recents={recents}
          onActivate={activate}
          onOpenRecent={openRecent}
          onClearRecents={onClearRecents}
          onClose={requestClose}
          onCloseAll={closeAll}
          onTogglePin={onTogglePin}
          onReorderTabs={reorderTabs}
          onOpenDialog={onOpenDialog}
          onOpenUrl={handleOpenUrl}
          onOpenClipboard={openFromClipboard}
          onNew={newDocument}
          onOpenSettings={handleOpenSettings}
          onSearchAll={openFindAll}
          onCollapsedChange={setSidebarCollapsed}
          titleFor={titleFor}
          subscribeEdits={subscribeEdits}
          getEditSnapshot={getEditSnapshot}
        />
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        {!distractionFree && (
          <Toolbar
            doc={active}
            title={titleBarTitle}
            compute={titleBarTitleFor}
            subscribeEdits={subscribeEdits}
            getEditSnapshot={getEditSnapshot}
            sidebarCollapsed={sidebarCollapsed}
            menuSlot={menuSlot}
            modeSlot={modeSlot}
          />
        )}
        {/* Search-capable viewers place one shared FindBar in their toolbar. */}
        <div
          data-vr-content-plane
          className="relative min-h-0 flex-1 overflow-hidden bg-[var(--reader-surface)]"
        >
          {/* While zoom is off 100% the pill STAYS and becomes the reset control. Cmd/Ctrl+0 has
              always reset zoom, but nothing advertised it, so a mis-scrolled document looked stuck.
              At 100% it reverts to the old transient read-out and stops taking pointer events. */}
          {zoomedAwayFromDefault ? (
            <button
              type="button"
              onClick={resetDocumentZoom}
              aria-label="Reset zoom to 100%"
              className="no-print absolute right-4 top-4 z-50 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-xs text-muted shadow-xl hover:text-fg"
            >
              {zoomPercentLabel} · Reset
            </button>
          ) : (
            zoomHud && (
              <div className="no-print pointer-events-none absolute right-4 top-4 z-50 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-xs text-muted shadow-xl">
                {zoomHud}
              </div>
            )
          )}
          {openingPath && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute inset-x-0 top-0 z-50 flex items-center gap-2 border-b border-line bg-panel/95 px-4 py-2 font-mono text-xs text-muted shadow-sm"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-copper" aria-hidden />
              Opening {openingPath.split(/[\\/]/).pop() || "document"}…
            </div>
          )}
          {/* Restore indicator: only show once the launch effect has populated tabs (openDocs
              non-empty) but no tab is active yet. Before that (initial mount, no saved session)
              the EmptyState is the right thing — the launch effect flips restoringSession true
              on entry and false in `finally`. Gating on openDocs.length > 0 keeps the existing
              "fresh launch with nothing to restore" path showing EmptyState immediately, so
              empty-state interactions (New text, Open URL, From clipboard) keep working. */}
          {!active && restoringSession && openDocs.length > 0 && (
            <div
              role="status"
              aria-live="polite"
              data-testid="restoring-session"
              className="absolute inset-0 flex items-center justify-center bg-[var(--reader-surface)] outline-none"
            >
              <div className="flex items-center gap-3 font-sans text-sm text-muted">
                <span className="h-2 w-2 animate-pulse rounded-full bg-copper" aria-hidden />
                Restoring session…
              </div>
            </div>
          )}
          {!active && (!restoringSession || openDocs.length === 0) && (
            <div className="absolute inset-0 overflow-auto bg-[var(--reader-surface)] outline-none">
              <EmptyState
                onNew={newDocument}
                onOpenDialog={onOpenDialog}
                onOpenUrl={() => setOpenUrlDialog(true)}
                onOpenClipboard={openFromClipboard}
                recents={recents}
                onOpenRecent={openRecent}
              />
            </div>
          )}
          {/* One scroll pane per MOUNTED tab. Inactive panes stay in layout with visibility:hidden —
              React keeps their state (DOM, iframe, scroll), and WebView2 doesn't discard srcdoc
              iframes the way it can on display:none transitions. Only the active pane owns the
              shared scroll ref + wheel/scroll handlers. */}
          <BlockDraftProvider registry={blockDrafts}>
            <DocumentRouterTable
              mountedDocs={mountedDocs}
              activePath={activePath}
              livePaths={livePaths}
              renderedPaths={renderedPaths}
              views={views}
              contentScrollRef={contentScrollRef}
              onContentScroll={onContentScroll}
              onDocumentWheel={onDocumentWheel}
              subscribeEdits={subscribeEdits}
              getEditSnapshot={getEditSnapshot}
              sourceViewStateRef={sourceViewStateRef}
              onTxtChange={onTxtChange}
              onSave={onSave}
              onDocxSaveAs={onDocxSaveAs}
              onDocxSave={onDocxSave}
              onDocxChange={onDocxChange}
              docxSaver={docxSaver}
              imageSaver={imageSaver}
              docxSaversRef={docxSaversRef}
              pdfSaversRef={pdfSaversRef}
              pdfSavePlansRef={pdfSavePlansRef}
              imageSaversRef={imageSaversRef}
              setDocxMenu={setDocxMenu}
              setPdfPrint={registerPdfPrint}
              setMarkdownExport={registerMarkdownExport}
              onImageChange={onImageChange}
              onPdfDirtyChange={onPdfDirtyChange}
              openImageSibling={openImageSibling}
              registerSearchProviderFor={registerSearchProviderFor}
              onPdfViewState={onPdfViewState}
              findBarEl={findBarEl}
              findMode={findMode}
              canReplaceSearch={!!searchProvider?.canReplace}
              onChangeView={onChangeView}
              toggleFind={toggleFind}
              closeFind={closeFind}
              onOpenPath={onOpenPathForRouter}
              trackMdxGrant={docs.trackMdxGrant}
              htmlPropsFor={htmlPropsFor}
            />
          </BlockDraftProvider>
        </div>
        {active && !distractionFree && (
          <DocumentBottomBar
            doc={active}
            isDirty={isDirty}
            subscribeEdits={subscribeEdits}
            getEditSnapshot={getEditSnapshot}
            // docx/image dirty isn't in editsRef; pass it as a primitive (App re-renders on those state
            // changes). Text dirty is derived live inside the bar from its subscription.
            nonTextDirty={
              active.format === "docx" || active.format === "image" ? isDirty(active) : false
            }
            onSave={bottomBarSave}
            autoSave={settings.autoSave}
            onToggleAutoSave={() => update({ autoSave: !settings.autoSave })}
            onClose={bottomBarClose}
            onEditImageExternal={bottomBarEditExternal}
            docxMenu={active.format === "docx" ? docxMenu : null}
          />
        )}
      </main>
      {docContextMenu && (
        <DocumentContextMenu
          menu={docContextMenu}
          onClose={closeDocContextMenu}
          onCopyContents={copyContents}
        />
      )}
      <ToastViewport />
      <AppDialogs
        settingsOpen={settingsOpen}
        onCloseSettings={() => setSettingsOpen(false)}
        paletteOpen={paletteOpen}
        paletteItems={paletteItems}
        onClosePalette={() => setPaletteOpen(false)}
        helpOpen={helpOpen}
        onCloseHelp={() => setHelpOpen(false)}
        openUrlDialog={openUrlDialog}
        onOpenUrlSubmit={(input) => {
          setOpenUrlDialog(false);
          const localPath = localPathFromClipboardText(input);
          if (localPath) {
            void openLinkedDocument(localPath).then((readablePath) =>
              open(readablePath ?? localPath),
            );
            return;
          }
          addRecentUrl(input);
          void openLiveUrl(input);
        }}
        onCloseOpenUrlDialog={() => setOpenUrlDialog(false)}
        error={error}
        onCloseError={() => setError(null)}
        confirmClose={confirmClose}
        openDocs={openDocs}
        titleFor={titleFor}
        confirmSave={confirmSave}
        confirmDontSave={confirmDontSave}
        onCancelConfirmClose={() => setConfirmClose(null)}
        confirmCloseAll={confirmCloseAll}
        onCloseAllSaveAll={() => void confirmCloseAllSaveAll()}
        onCloseAllDontSave={() => void confirmCloseAllDontSave()}
        onCloseAllCancel={confirmCloseAllCancel}
        confirmQuit={confirmQuit}
        quitDirtyNames={quitDirtyDocs.map((doc) =>
          isUntitled(doc.path) ? titleFor(doc) : baseName(doc.path),
        )}
        onQuitNow={quitNow}
        onQuitWithoutSaving={() => void docs.quitDiscardAll()}
        onQuitSaveAll={() => void docs.quitSaveAll()}
        onCancelConfirmQuit={() => {
          setConfirmQuit(false);
        }}
        conflict={conflict}
        onReloadConflict={(path) => {
          applyReload(path);
          setConflict(null);
        }}
        onKeepConflict={() => setConflict(null)}
        htmlConfirm={docs.htmlConfirm}
        htmlActivePage={tabs.htmlActivePage}
        htmlDirtyPages={docs.htmlDirtyPages}
        onHtmlSaveCurrent={docs.htmlSaveCurrent}
        onHtmlSaveAll={docs.htmlSaveAll}
        onHtmlDiscardAll={docs.htmlDiscardAll}
        onHtmlConfirmCancel={docs.htmlConfirmCancel}
        htmlConflict={docs.htmlConflict}
        onHtmlConflictReload={docs.htmlConflictReload}
        onHtmlConflictKeep={docs.htmlConflictKeep}
      />
      {pendingViewChange && (
        <BlockDraftViewConfirm
          onDone={() => void confirmViewChange("done")}
          onDiscard={() => void confirmViewChange("discard")}
          onStay={() => void confirmViewChange("stay")}
          error={
            pendingViewChange.drafts.find((d) => d.error)?.error ??
            pendingViewChange.drafts.find((d) => d.reason)?.reason ??
            null
          }
        />
      )}
      {pendingFullscreenDraft && (
        <BlockDraftViewConfirm
          onDone={async () => {
            const path = active?.path;
            if (!path) {
              setPendingFullscreenDraft(null);
              return;
            }
            const outcome = await resolveDocumentDrafts(blockDrafts, path, "view-change", "done");
            if (outcome !== "resolved") {
              setPendingFullscreenDraft({ drafts: blockDrafts.snapshotModified(path) });
              return;
            }
            setPendingFullscreenDraft(null);
            setDistractionFree((on) => {
              if (!on)
                toast(
                  `Distraction-free — press ${formatShortcut("Esc")} or ${formatShortcut("Ctrl+Shift+F")} to exit`,
                  "info",
                );
              return !on;
            });
          }}
          onDiscard={async () => {
            const path = active?.path;
            if (path) await resolveDocumentDrafts(blockDrafts, path, "view-change", "discard");
            setPendingFullscreenDraft(null);
            setDistractionFree((on) => {
              if (!on)
                toast(
                  `Distraction-free — press ${formatShortcut("Esc")} or ${formatShortcut("Ctrl+Shift+F")} to exit`,
                  "info",
                );
              return !on;
            });
          }}
          onStay={() => setPendingFullscreenDraft(null)}
          error={
            pendingFullscreenDraft.drafts.find((d) => d.error)?.error ??
            pendingFullscreenDraft.drafts.find((d) => d.reason)?.reason ??
            null
          }
        />
      )}
    </div>
  );
}
