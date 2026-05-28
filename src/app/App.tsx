import { useEffect, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { DocActionBar } from "./DocActionBar";
import { CommandPalette } from "./CommandPalette";
import { QuitConfirm, CloseConfirm, HtmlCloseConfirm, ConflictReload, StatusBar, EmptyState, OpenUrlDialog } from "./chrome";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useSettings } from "../settings/settings";
import { DocumentRouter } from "../documents/DocumentRouter";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { SettingsPanel } from "../settings/SettingsPanel";
import { baseName, isUntitled } from "../documents/types";
import { capabilitiesFor } from "../documents/capabilities";
import { useLibrary } from "./useLibrary";
import { useViewState } from "./useViewState";
import { useDocumentTabs } from "./useDocumentTabs";
import { useDocuments } from "./useDocuments";
import { useSearchController } from "./useSearchController";
import { useCommandPalette } from "./useCommandPalette";
import { useReadyShow } from "./useReadyShow";
import { watchFiles } from "../state/bridge";

export function App() {
  // Document state + lifecycle, composed from focused hooks. useDocumentTabs owns the shared tab /
  // edit state; useViewState + useLibrary take it; useDocuments owns open/save/dirty/close + the
  // watcher/session/launch wiring. App is just the shell: compose, derive, render.
  useReadyShow(); // show the launch-hidden window after first paint (not a fixed timer)
  const tabs = useDocumentTabs();
  const { openDocs, activePath, edits } = tabs;
  const viewState = useViewState(activePath, openDocs);
  const { views, contentScrollRef, onChangeView, onContentScroll, onPdfViewState } = viewState;
  const library = useLibrary(openDocs);
  const { recents, pinnedPaths, onTogglePin } = library;
  const docs = useDocuments({ tabs, viewState, library });
  const {
    activate,
    open,
    openLiveUrl,
    openRecent,
    onOpenDialog,
    newDocument,
    requestClose,
    onTxtChange,
    onSave,
    onSaveAs,
    onPrint,
    onDocxSave,
    onDocxChange,
    docxSaver,
    onImageChange,
    imageSaver,
    onEditImageExternal,
    isDirty,
    titleFor,
    error,
    confirmClose,
    setConfirmClose,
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
  const [openUrlDialog, setOpenUrlDialog] = useState(false);
  const { settings, update } = useSettings();
  const [docxMenu, setDocxMenu] = useState<DocxMenuApi | null>(null);

  const active = openDocs.find((d) => d.path === activePath) ?? null;
  const view = active ? views[active.path] ?? "preview" : "preview";
  const { searchProvider, setSearchProvider, openFind, findBarEl, viewerPlacesFind, canOpenFind } = useSearchController(activePath, active, view);
  // Title bar carries the extension (e.g. "notes.md"); sidebar tabs stay stripped (the badge shows type).
  const titleBarTitle = active ? (active.format === "web" || isUntitled(active.path) ? titleFor(active) : baseName(active.path)) : "ViewRight";
  const activeText = active ? edits[active.path] ?? active.content : "";
  const activeEditable = active ? capabilitiesFor(active.format).canEdit : false;
  const activeDirty = active ? isDirty(active) : false;
  const activeTextLike = active ? active.format === "txt" || active.format === "md" || active.format === "mdx" || active.format === "html" : false;

  // HTML site-session props for the router. Sub-page buffers + apply counter come from tabs; the
  // dirty-page list is derived (reads the synchronous mirror); the handlers are stable from useDocuments.
  const htmlEntry = active?.format === "html" ? active.path : null;
  const htmlProps = {
    pageBuffers: (htmlEntry && tabs.htmlPages[htmlEntry]) || {},
    applyNonce: htmlEntry ? tabs.htmlApplyNonce[htmlEntry] ?? 0 : 0,
    dirtyPagePaths: htmlEntry ? docs.htmlDirtyPages(htmlEntry).map((d) => d.path) : [],
    onEnsurePage: docs.ensureHtmlPage,
    onPageChange: docs.setHtmlPageEdited,
    onSetActivePage: docs.setHtmlActive,
    onSavePage: docs.saveHtmlPage,
    onDiscardPage: docs.discardHtmlPage,
  };
  // Watch the whole HTML session (entry + visited sub-pages) so an external edit to any of them
  // prompts. Keyed on the set of paths, not the buffers, so it re-arms only when a new page is
  // visited — not on every keystroke. Non-HTML tabs keep the single-file watch from activate().
  const htmlWatchKey = htmlEntry ? [htmlEntry, ...Object.keys(tabs.htmlPages[htmlEntry] ?? {})].sort().join("|") : "";
  useEffect(() => {
    if (!htmlEntry) return;
    void watchFiles([htmlEntry, ...Object.keys(tabs.htmlPages[htmlEntry] ?? {})]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [htmlWatchKey]);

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
    onPrint,
    onChangeView,
    settings,
    update,
    openSettings: () => setSettingsOpen(true),
  });

  useGlobalShortcuts({
    active,
    activeEditable,
    searchProvider,
    canOpenFind,
    docxMenu,
    newDocument,
    onOpenDialog,
    onPrint,
    onSave,
    onSaveAs,
    requestClose,
    togglePalette: () => setPaletteOpen((o) => !o),
    openFind,
    onHtmlSaveShortcut: docs.onHtmlSaveShortcut,
  });

  return (
    <div className="flex h-full w-full bg-ink text-paper">
      <Sidebar
        openDocs={openDocs}
        activePath={activePath}
        pinnedPaths={pinnedPaths}
        recents={recents}
        onActivate={activate}
        onOpenRecent={openRecent}
        onClose={requestClose}
        onTogglePin={onTogglePin}
        onOpenDialog={onOpenDialog}
        onOpenUrl={() => setOpenUrlDialog(true)}
        onNew={newDocument}
        onOpenSettings={() => setSettingsOpen(true)}
        titleFor={titleFor}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <Toolbar doc={active} title={titleBarTitle} view={view} onChangeView={onChangeView} />
        {active && (
          <DocActionBar
            doc={active}
            dirty={activeDirty}
            view={view}
            onSave={() => (active.format === "html" ? docs.onHtmlSaveShortcut(active.path) : onSave(active))}
            onSaveAs={() => onSaveAs(active)}
            onPrint={() => onPrint(active)}
            onClose={() => requestClose(active.path)}
            onChangeView={onChangeView}
            onEditImageExternal={() => onEditImageExternal(active)}
            docxMenu={active.format === "docx" ? docxMenu : null}
          />
        )}
        {/* Content region. Scroll-owning viewers (PDF, rich-TXT, source editor) place the FindBar
            inside their own page area via the `findBar` prop. Markdown preview has no internal
            scroll, so its find renders here at the content-region top-right (stays put on scroll). */}
        <div className="relative min-h-0 flex-1">
          {!viewerPlacesFind && findBarEl && <div className="absolute right-3 top-3 z-40">{findBarEl}</div>}
          <div ref={contentScrollRef} onScroll={onContentScroll} className="absolute inset-0 overflow-auto">
            {error && <div className="m-4 rounded border border-copper/40 p-3 font-mono text-sm text-copper-hi">{error}</div>}
            {activeTextLike && active?.lossy ? (
              <div className="mx-4 mt-4 rounded border border-copper/40 bg-copper/5 p-3 font-mono text-xs text-muted">
                This file couldn’t be decoded cleanly even after detecting its encoding ({active.encoding}); some bytes were shown as replacement characters. Keep a backup if the exact bytes matter.
              </div>
            ) : (
              activeTextLike && active && active.encoding && active.encoding !== "UTF-8" && (
                <div className="mx-4 mt-4 rounded border border-line bg-panel/40 p-3 font-mono text-xs text-muted">
                  Detected <span className="text-copper-hi">{active.encoding}</span> encoding. ViewRight preserves it when you save (it switches to UTF-8 only if you add characters that encoding can’t represent).
                </div>
              )
            )}
            {!active && !error && <EmptyState onNew={newDocument} onOpenDialog={onOpenDialog} onOpenUrl={() => setOpenUrlDialog(true)} />}
            {active && (
              <DocumentRouter
                doc={active}
                view={view}
                text={activeText}
                onChange={(text) => onTxtChange(active.path, active.content, text)}
                onSave={() => onSave(active)}
                onDocxSave={(buf) => onDocxSave(active.path, buf)}
                onDocxChange={() => onDocxChange(active.path)}
                registerDocxSave={(fn) => (docxSaver.current = fn)}
                registerImageSave={(fn) => (imageSaver.current = fn)}
                onDocxToolbar={setDocxMenu}
                onImageChange={() => onImageChange(active.path)}
                registerSearchProvider={setSearchProvider}
                pdfInitialView={active.viewMeta}
                onPdfViewState={onPdfViewState}
                findBar={findBarEl}
                onRequestFind={() => openFind(false)}
                onOpenPath={(p) => void open(p)}
                html={htmlProps}
              />
            )}
          </div>
        </div>
        {active && <StatusBar doc={active} text={activeText} />}
      </main>
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      {paletteOpen && <CommandPalette items={paletteItems} onClose={() => setPaletteOpen(false)} />}
      {openUrlDialog && (
        <OpenUrlDialog
          onOpen={(input) => {
            setOpenUrlDialog(false);
            void openLiveUrl(input);
          }}
          onCancel={() => setOpenUrlDialog(false)}
        />
      )}
      {confirmClose && (
        <CloseConfirm
          title={titleFor(openDocs.find((d) => d.path === confirmClose) ?? { path: confirmClose, displayName: "", format: "txt", content: "" })}
          onSave={confirmSave}
          onDontSave={confirmDontSave}
          onCancel={() => setConfirmClose(null)}
        />
      )}
      {confirmQuit && <QuitConfirm onQuit={quitNow} onCancel={() => setConfirmQuit(false)} />}
      {conflict && (
        <ConflictReload
          name={baseName(conflict)}
          onReload={() => {
            applyReload(conflict);
            setConflict(null);
          }}
          onKeep={() => setConflict(null)}
        />
      )}
      {docs.htmlConfirm && (
        <HtmlCloseConfirm
          title={baseName(docs.htmlConfirm.entryPath)}
          mode={docs.htmlConfirm.mode}
          activeName={baseName(tabs.htmlActivePage[docs.htmlConfirm.entryPath] ?? docs.htmlConfirm.entryPath)}
          dirtyNames={docs.htmlDirtyPages(docs.htmlConfirm.entryPath).map((d) => d.name)}
          onSaveCurrent={docs.htmlSaveCurrent}
          onSaveAll={docs.htmlSaveAll}
          onDiscardAll={docs.htmlDiscardAll}
          onCancel={docs.htmlConfirmCancel}
        />
      )}
      {docs.htmlConflict && (
        <ConflictReload
          name={baseName(docs.htmlConflict.pagePath)}
          onReload={docs.htmlConflictReload}
          onKeep={docs.htmlConflictKeep}
        />
      )}
    </div>
  );
}
