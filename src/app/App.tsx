import { useCallback, useMemo, useRef, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { DocumentMenus, DocumentModeControls } from "./DocActionBar";
import { effectiveReadEdit } from "./shell/readEdit";
import { DocumentContextMenu, useDocumentContextMenu } from "./DocumentContextMenu";
import { ToastViewport } from "./ToastViewport";
import { toast } from "@rightkit/platform-ui/headless";
import { AppDialogsHost } from "./AppDialogsHost";
import { DocumentPane } from "./DocumentPane";
import { useAppLifecycle } from "./AppLifecycle";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useSettings } from "../settings/settings";
import { baseName, isUntitled } from "../documents/types";
import type { LoadedDocument, ReadEditMode, SearchProvider } from "../documents/types";
import { capabilitiesFor } from "../documents/capabilities";
import { useLibrary } from "./useLibrary";
import { useViewState } from "./useViewState";
import { useDocumentTabs } from "./useDocumentTabs";
import { useDocuments } from "./useDocuments";
import { useSearchController } from "./useSearchController";
import { useCommandPalette } from "./useCommandPalette";
import { usePaneLiveness } from "./usePaneLiveness";
import { useDocumentZoom } from "./useDocumentZoom";
import { useHtmlSessionProps } from "./useHtmlSessionProps";
import { createBlockDraftRegistry } from "./blockDrafts";
import type { SourceEditorViewState } from "../documents/txt/TxtEditor";
import { useFormatApis } from "./useFormatApis";
import { buildCopyRendered, buildExportMarkdown } from "./markdownPaletteActions";
import { useDistractionFree } from "./useDistractionFree";
import { useTabChrome } from "./useTabChrome";
import { useClosedTabEviction } from "./useClosedTabEviction";
import { useFileDragOverlay, DropOverlay } from "./useFileDragOverlay";
import { useOpenFromClipboard } from "./useOpenFromClipboard";
import { useAppEffects } from "./useAppEffects";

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
  // App's docked-bar centre slot; formats portal their tool capsule into it (shell/docBar).
  const [docBarSlot, setDocBarSlot] = useState<HTMLElement | null>(null);
  const { openDocs, activePath, editsRef, subscribeEdits, getEditSnapshot } = tabs;
  const dirtyPaths = useMemo(
    () => new Set([...tabs.docxDirty, ...tabs.pdfDirty, ...tabs.imageDirty]),
    [tabs.docxDirty, tabs.pdfDirty, tabs.imageDirty],
  );
  const subscribeDirty = useCallback(
    (path: string, listener: () => void) => {
      const unsubscribeEdits = subscribeEdits(path, listener);
      const unsubscribeDrafts = blockDrafts.subscribe(listener);
      return () => {
        unsubscribeEdits();
        unsubscribeDrafts();
      };
    },
    [blockDrafts, subscribeEdits],
  );
  const viewState = useViewState(activePath, openDocs, blockDrafts);
  const { views, contentScrollRef, requestViewChange: onChangeView } = viewState;
  const library = useLibrary(openDocs);
  const { recents, pinnedPaths, pinnedEntries, onTogglePin } = library;
  const docs = useDocuments({ tabs, viewState, library, blockDrafts });
  const { activate, open, openLiveUrl, openRecent, onOpenDialog, newDocument, requestClose } = docs;
  const { onSave, onSaveAs, isDirty, titleFor, restoringSession, setError } = docs;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [openUrlDialog, setOpenUrlDialog] = useState(false);
  // Titlebar tab-overview card grid (⌘⇧A / the strip's cards button).
  const [tabOverviewOpen, setTabOverviewOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialSidebarCollapsed);
  // Wave 3 Info inspector — one global open flag (per-document persistence is not required). The
  // toggle lives in the right toolbar capsule (DocumentTools); Escape inside the panel routes here,
  // and closeInspector returns focus to that toggle button.
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const closeInspector = useCallback(() => {
    setInspectorOpen(false);
    document.getElementById("vr-inspector-toggle")?.focus();
  }, []);
  const toggleInspector = useCallback(() => setInspectorOpen((o) => !o), []);
  const { settings, update } = useSettings();
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  useAppEffects({
    diagnosticsSetting: settings.diagnostics,
    activePath,
    docxSaver: docs.docxSaver,
    imageSaver: docs.imageSaver,
    docxSaversRef: docs.docxSaversRef,
    imageSaversRef: docs.imageSaversRef,
    openSettings: handleOpenSettings,
  });
  const { dragOver, rootDragProps } = useFileDragOverlay();
  const { docxMenu, setDocxMenu, markdownExport, registerPdfPrint, registerMarkdownExport, handlePrint } =
    useFormatApis(docs.onPrint);
  const { menu: docContextMenu, close: closeDocContextMenu } = useDocumentContextMenu();
  const autoUpdateCheckRan = useRef(false);
  // Durable interactive-HTML preview scroll, keyed by the html tab's entry path. Lives here (not in
  // HtmlDocument) so it survives the unmount on tab switch and is restored when you return.
  const previewScrollStore = useRef<Map<string, number>>(new Map());
  // Source selection + scroll are view state, but must survive an eligible dirty-router eviction just
  // like the source itself. One path-keyed owner covers TXT, Markdown's source drawer, and HTML pages.
  const sourceViewStateRef = useRef<Record<string, SourceEditorViewState>>({});

  const active = openDocs.find((d) => d.path === activePath) ?? null;
  // Tab order == openDocs order (titlebar tabs use index-keyed ids for aria-controls/labelledby).
  const activeIndex = openDocs.findIndex((d) => d.path === activePath);
  // Warm-MRU pane liveness (see usePaneLiveness); `pruneClosedPaths` drops a closed tab's markers.
  const { livePaths, renderedPaths, pruneClosedPaths } = usePaneLiveness({
    openDocs,
    activePath,
    isDirty,
    pendingSavePaths: docs.pendingSavePaths,
    restoringSession,
    blockDrafts,
  });
  const quitDirtyDocs = openDocs.filter((doc) => isDirty(doc));
  const view = active ? (views[active.path] ?? "preview") : "preview";
  const {
    searchProvider,
    registerSearchProvider,
    openFind,
    toggleFind,
    closeFind,
    findBarEl,
    canOpenFind,
    findOpen,
    findMode,
  } = useSearchController(activePath, active, openDocs, activate);
  // Per-path, STABLE binding of the controller's `registerSearchProvider`. Each doc pane is rendered
  // inside a `.map`, so an inline `(p) => registerSearchProvider(doc.path, p)` would be a fresh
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
  // HTML site-session props for the router — extracted to useHtmlSessionProps. dropHtmlProps is
  // what the shared closed-tab eviction effect below calls per closed path.
  const { htmlPropsFor, dropHtmlProps } = useHtmlSessionProps({
    htmlPages: tabs.htmlPages,
    previewScrollStore,
    ensureHtmlPage: docs.ensureHtmlPage,
    setHtmlPageEdited: docs.setHtmlPageEdited,
    setHtmlActive: docs.setHtmlActive,
    saveHtmlPage: docs.saveHtmlPage,
    discardHtmlPage: docs.discardHtmlPage,
    htmlDirtyPages: docs.htmlDirtyPages,
    reload: docs.reload,
  });
  const evictBoundRegister = useCallback((path: string) => {
    boundRegisterRef.current.delete(path);
  }, []);
  useClosedTabEviction({
    openDocs,
    onEvictPath: evictBoundRegister,
    dropHtmlProps,
    sourceViewStateRef,
    pruneClosedPaths,
  });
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
  const activeReadEdit: ReadEditMode = active ? effectiveReadEdit(active) : "read";
  const activeTextLike = active ? capabilitiesFor(active.format).canReplace : false;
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
  const { tabStripProps, openPathsSet, openExplorerPath, cycleTab, jumpToTab } = useTabChrome({
    tabs,
    docs,
    activePath,
    sidebarCollapsed,
    tabOverviewOpen,
    setTabOverviewOpen,
    pinnedPaths,
    onTogglePin,
    titleBarTitleFor,
    dirtyPaths,
    subscribeDirty,
  });

  // Ctrl/Cmd+wheel document zoom + the zoom HUD/reset pill — extracted to useDocumentZoom.
  const zoom = useDocumentZoom({ active, view, settings, update });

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

  // Ready-show, file watcher re-arm, background update check, and the "open URL as a tab" wiring.
  useAppLifecycle({
    watchKey,
    autoCheckUpdates: settings.autoCheckUpdates,
    autoUpdateCheckRan,
    openLiveUrl,
  });

  const openFromClipboard = useOpenFromClipboard({
    open,
    openLiveUrl,
    duplicateAsDraft: docs.duplicateAsDraft,
    setError,
  });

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
    exportMarkdown: buildExportMarkdown(active, markdownExport, activeText),
    copyRendered: buildCopyRendered(active, markdownExport, activeText),
  });

  const { distractionFree, toggleDistractionFree, fullscreenConfirm } = useDistractionFree({
    active,
    blockDrafts,
    overlayOpen: settingsOpen || paletteOpen || helpOpen || openUrlDialog,
  });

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
    toggleTabOverview: () => setTabOverviewOpen((o) => !o),
    showHelp: () => setHelpOpen(true),
    findOpen,
    toggleDistractionFree,
  });

  // Stabilized chrome props so the memoized Sidebar/Toolbar/DocStatsPill skip the per-keystroke
  // App re-render — slots are memoized on the data they actually read.
  const closeActive = useCallback(() => {
    if (active) requestClose(active.path);
  }, [active, requestClose]);
  const editActiveImageExternal = useCallback(() => {
    if (active) docs.onEditImageExternal(active);
  }, [active, docs]);
  // T2-3: stable identity so the memoized DocumentRouterTable doesn't see a fresh function every render.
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
          onClose={closeActive}
          onEditImageExternal={editActiveImageExternal}
          onChangeView={onChangeView}
          docxMenu={active.format === "docx" ? docxMenu : null}
          readOnly={activeReadEdit === "read"}
        />
      ) : null,
    [
      active,
      view,
      docxMenu,
      onChangeView,
      onSave,
      onSaveAs,
      handlePrint,
      docs,
      closeActive,
      editActiveImageExternal,
      activeReadEdit,
    ],
  );
  const modeSlot = useMemo(
    () =>
      active && (active.format === "md" || active.format === "mdx" || active.format === "html") ? (
        <DocumentModeControls
          doc={active}
          view={view}
          onChangeView={onChangeView}
          readOnly={activeReadEdit === "read"}
        />
      ) : null,
    [active, view, onChangeView, activeReadEdit],
  );
  const openUrl = () => setOpenUrlDialog(true);

  return (
    <div
      className="vr-app-root flex h-full w-full bg-[var(--chrome)] text-paper"
      {...rootDragProps}
    >
      {dragOver && <DropOverlay />}
      {/* Keyboard/screen-reader users can jump straight past the sidebar + toolbars to the document. */}
      <a href="#vr-doc-pane" className="vr-skip-link">
        Skip to content
      </a>
      {!distractionFree && (
        <Sidebar
          activePath={activePath}
          openPaths={openPathsSet}
          recents={recents}
          pinnedPaths={pinnedPaths}
          pinnedEntries={pinnedEntries}
          onActivate={activate}
          onOpenRecent={openRecent}
          onOpenPath={openExplorerPath}
          onTogglePin={onTogglePin}
          onTogglePinDir={library.onTogglePinDir}
          onClearRecents={library.onClearRecents}
          onOpenDialog={onOpenDialog}
          onOpenUrl={openUrl}
          onOpenClipboard={openFromClipboard}
          onNew={newDocument}
          onOpenSettings={handleOpenSettings}
          onCollapsedChange={setSidebarCollapsed}
          titlebarSlot={menuSlot}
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
            isDirty={isDirty}
            dirtyPaths={dirtyPaths}
            subscribeDirty={subscribeDirty}
            tabs={tabStripProps}
          />
        )}
        {/* The Info inspector is a flex SIBLING of the content plane — the plane shrinks so the
            panel never overlaps the floating format bar or find bar inside it. */}
        <DocumentPane
          active={active}
          activeIndex={activeIndex}
          activeEditable={activeEditable}
          view={view}
          distractionFree={distractionFree}
          docBarSlot={docBarSlot}
          setDocBarSlot={setDocBarSlot}
          modeSlot={modeSlot}
          inspectorOpen={inspectorOpen}
          toggleInspector={toggleInspector}
          closeInspector={closeInspector}
          findBarEl={findBarEl}
          zoom={zoom}
          openingPath={docs.openingPath}
          restoringSession={restoringSession}
          openDocs={openDocs}
          startPage={{
            onNew: newDocument,
            onOpenDialog,
            onOpenUrl: openUrl,
            onOpenClipboard: openFromClipboard,
            recents,
            onOpenRecent: openRecent,
          }}
          blockDrafts={blockDrafts}
          router={{
            mountedDocs: openDocs,
            activePath,
            livePaths,
            renderedPaths,
            views,
            contentScrollRef,
            onContentScroll: viewState.onContentScroll,
            onDocumentWheel: zoom.onDocumentWheel,
            subscribeEdits,
            getEditSnapshot,
            sourceViewStateRef,
            onTxtChange: docs.onTxtChange,
            onSave,
            onDocxSaveAs: docs.onDocxSaveAs,
            onDocxSave: docs.onDocxSave,
            onDocxChange: docs.onDocxChange,
            docxSaver: docs.docxSaver,
            imageSaver: docs.imageSaver,
            docxSaversRef: docs.docxSaversRef,
            pdfSaversRef: docs.pdfSaversRef,
            pdfSavePlansRef: docs.pdfSavePlansRef,
            imageSaversRef: docs.imageSaversRef,
            setDocxMenu,
            setPdfPrint: registerPdfPrint,
            setMarkdownExport: registerMarkdownExport,
            onImageChange: docs.onImageChange,
            onPdfDirtyChange: docs.onPdfDirtyChange,
            openImageSibling: docs.openImageSibling,
            registerSearchProviderFor,
            onPdfViewState: viewState.onPdfViewState,
            findBarEl: null,
            findMode,
            canReplaceSearch: !!searchProvider?.canReplace,
            onChangeView,
            toggleFind,
            closeFind,
            onOpenPath: onOpenPathForRouter,
            trackMdxGrant: docs.trackMdxGrant,
            htmlPropsFor,
          }}
          subscribeEdits={subscribeEdits}
          getEditSnapshot={getEditSnapshot}
          dirtyPaths={dirtyPaths}
          isDirty={isDirty}
          subscribeDirty={subscribeDirty}
          docxMenu={docxMenu}
          onHtmlSave={docs.onHtmlSaveShortcut}
          onSave={onSave}
          settings={settings}
          update={update}
        />
      </main>
      {docContextMenu && (
        <DocumentContextMenu
          menu={docContextMenu}
          onClose={closeDocContextMenu}
          onCopyContents={copyContents}
        />
      )}
      <ToastViewport />
      <AppDialogsHost
        docs={docs}
        htmlActivePage={tabs.htmlActivePage}
        openDocs={openDocs}
        quitDirtyDocs={quitDirtyDocs}
        paletteItems={paletteItems}
        overlays={{
          settingsOpen,
          setSettingsOpen,
          paletteOpen,
          setPaletteOpen,
          helpOpen,
          setHelpOpen,
          openUrlDialog,
          setOpenUrlDialog,
        }}
        onHistoryPurged={library.onHistoryPurged}
        open={open}
        openLiveUrl={openLiveUrl}
        viewConfirm={
          viewState.pendingViewChange
            ? {
                onDone: () => void viewState.confirmViewChange("done"),
                onDiscard: () => void viewState.confirmViewChange("discard"),
                onStay: () => void viewState.confirmViewChange("stay"),
                error:
                  viewState.pendingViewChange.drafts.find((d) => d.error)?.error ??
                  viewState.pendingViewChange.drafts.find((d) => d.reason)?.reason ??
                  null,
              }
            : null
        }
        fullscreenConfirm={fullscreenConfirm}
      />
    </div>
  );
}
