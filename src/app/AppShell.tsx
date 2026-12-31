import { useCallback, useEffect, useMemo, useState } from "react";
import { AppFrame, Plane } from "@rightkit/react-shell/react";
import { useAppShellModel } from "@rightkit/document-workspace";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { DocumentContextMenu } from "./DocumentContextMenu";
import { ToastViewport } from "./ToastViewport";
import { AppDialogsHost } from "./AppDialogsHost";
import { DocumentPane } from "./DocumentPane";
import { TitleTools } from "./shell/TitleTools";
import { DocumentMenus, DocumentModeControls } from "./DocActionBar";
import { FindBar } from "./FindBar";
import { DropOverlay } from "./DropOverlay";
import "../styles/start.css";
import "../styles/overlays.css";

/** Layout shell: renders the sidebar, toolbar, document pane, and dialogs from the composed app state. */
export function AppShell() {
  const {
  dragOver,
  rootDragProps,
  distractionFree,
  activePath,
  openPathsSet,
  recents,
  pinnedPaths,
  pinnedEntries,
  activate,
  openRecent,
  openExplorerPath,
  onTogglePin,
  library,
  onOpenDialog,
  openUrl,
  openFromClipboard,
  newDocument,
  handleOpenSettings,
  sidebarMode,
  setSidebarOpen,
  menuProps,
  modeProps,
  active,
  activeIndex,
  activeEditable,
  activeReadEdit,
  editing,
  toggleEdit,
  canOpenFind,
  findOpen,
  titleBarTitle,
  titleBarTitleFor,
  subscribeEdits,
  getEditSnapshot,
  getExternalSeq,
  sidebarCollapsed,
  isDirty,
  dirtyPaths,
  subscribeDirty,
  tabStripProps,
  view,
  docBarSlot,
  setDocBarSlot,
  inspectorOpen,
  toggleInspector,
  closeInspector,
  findBarProps,
  zoom,
  docs,
  restoringSession,
  openDocs,
  blockDrafts,
  livePaths,
  renderedPaths,
  views,
  contentScrollRef,
  viewState,
  onSave,
  setDocxMenu,
  registerPdfPrint,
  registerMarkdownExport,
  findMode,
  searchProvider,
  toggleFind,
  closeFind,
  onChangeView,
  registerSearchProviderFor,
  onOpenPathForRouter,
  htmlPropsFor,
  sourceViewStateRef,
  docContextMenu,
  closeDocContextMenu,
  copyContents,
  paletteItems,
  settingsOpen,
  setSettingsOpen,
  paletteOpen,
  setPaletteOpen,
  helpOpen,
  setHelpOpen,
  openUrlDialog,
  setOpenUrlDialog,
  quitDirtyDocs,
  open,
  openLiveUrl,
  fullscreenConfirm,
  splitRouter,
  splitChrome,
  saveActive,
  viewConfirm,
  } = useAppShellModel();
  // The slot elements keep their identity until their data changes, so the memoized Sidebar/Toolbar
  // skip the per-keystroke re-render.
  const menuSlot = useMemo(
    () => (menuProps ? <DocumentMenus {...menuProps} /> : null),
    [menuProps],
  );
  const modeSlot = useMemo(
    () => (modeProps ? <DocumentModeControls {...modeProps} /> : null),
    [modeProps],
  );
  const onActivatePath = useCallback((path: string) => void activate(path), [activate]);
  // Search across every open document: open Find, then widen it once its bar exists.
  const [searchAll, setSearchAll] = useState(false);
  const canSearchOpen = canOpenFind && openDocs.length > 1;
  const onSearchOpenDocs = useCallback(() => {
    setSearchAll(true);
    if (!findOpen) toggleFind(false);
  }, [findOpen, toggleFind]);
  useEffect(() => {
    if (!searchAll || !findBarProps) return;
    findBarProps.onScopeChange?.("all");
    setSearchAll(false);
  }, [searchAll, findBarProps]);
  const onShowSidebar = useCallback(() => setSidebarOpen(true), [setSidebarOpen]);
  const findBarEl = findBarProps ? <FindBar {...findBarProps} /> : null;
  return (
    <AppFrame>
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
            mode={sidebarMode}
            setOpen={setSidebarOpen}
            titlebarSlot={menuSlot}
            onSearchOpenDocs={canSearchOpen ? onSearchOpenDocs : null}
          />
        )}
        <Plane className="min-w-0 flex-1 overflow-visible">
          <main className="flex min-h-0 min-w-0 flex-1 flex-col">
            {!distractionFree && (
              <Toolbar
                doc={active}
                title={titleBarTitle}
                compute={titleBarTitleFor}
                subscribeEdits={subscribeEdits}
                getEditSnapshot={getEditSnapshot}
                sidebarCollapsed={sidebarCollapsed}
                onShowSidebar={onShowSidebar}
                menuSlot={menuSlot}
                isDirty={isDirty}
                dirtyPaths={dirtyPaths}
                subscribeDirty={subscribeDirty}
                tabs={tabStripProps}
                modeSlot={
                  active && (
                    <TitleTools
                      doc={active}
                      editable={activeEditable}
                      dirtyHint={dirtyPaths.has(active.path)}
                      isDirty={isDirty}
                      subscribeDirty={subscribeDirty}
                      onSave={saveActive}
                      onCopyContents={copyContents}
                      canFind={canOpenFind}
                      findOpen={findOpen}
                      onToggleFind={() => toggleFind(false)}
                      inspectorOpen={inspectorOpen}
                      onToggleInspector={toggleInspector}
                    />
                  )
                }
              />
            )}
            {/* The Info inspector is a flex SIBLING of the content plane — the plane shrinks so the
                panel never overlaps the floating format bar or find bar inside it. */}
            <DocumentPane
              active={active}
              activeIndex={activeIndex}
              activeEditable={activeEditable}
              editing={activeReadEdit === "edit"}
              onToggleEdit={toggleEdit}
              view={view}
              distractionFree={distractionFree}
              docBarSlot={docBarSlot}
              setDocBarSlot={setDocBarSlot}
              modeSlot={modeSlot}
              inspectorOpen={inspectorOpen}
              closeInspector={closeInspector}
              findBarEl={findBarEl}
              zoom={zoom}
              openingPath={docs.openingPath}
              restoringSession={restoringSession}
              openDocs={openDocs}
              splitChrome={splitChrome}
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
                editing,
                contentScrollRef,
                onContentScroll: viewState.onContentScroll,
                onDocumentWheel: zoom.onDocumentWheel,
                subscribeEdits,
                getEditSnapshot,
                getExternalSeq,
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
                split: splitRouter,
                onActivatePath,
              }}
              subscribeEdits={subscribeEdits}
              getEditSnapshot={getEditSnapshot}
            />
          </main>
        </Plane>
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
          viewConfirm={viewConfirm}
          fullscreenConfirm={fullscreenConfirm}
        />
      </div>
    </AppFrame>
  );
}
