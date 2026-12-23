import { Fragment, memo, type ComponentProps } from "react";
import { PaneActiveContext, PaneVisibleContext } from "@rightkit/document-core/app/shell/docBar";
import { hostAppName } from "@rightkit/document-core/host";
import {
  DocumentRouter,
  effectiveReadEdit,
  inactiveDocxToolbar,
  inactiveMarkdownExport,
  inactivePdfPrint,
  inactivePdfViewState,
  registerDocxSaver,
  registerImageSaver,
  registerPaneSaver,
  saveDocxBuffer,
  useDocumentRouterTableModel,
  useFrozenRouterText,
  type DocumentRouterTableProps,
} from "@rightkit/document-workspace";
import "./split/split.css";

type LiveDocumentRouterProps = Omit<ComponentProps<typeof DocumentRouter>, "text"> & {
  getEditSnapshot: (path: string) => string | undefined;
};

// Keystrokes live inside CodeMirror + editsRef and should not re-render the whole viewer tree.
// External writes still bump App once, so this snapshot re-syncs reload/save/restore paths without
// subscribing the active editor shell to every keypress.
function LiveDocumentRouter({ doc, getEditSnapshot, ...props }: LiveDocumentRouterProps) {
  const routerText = useFrozenRouterText(doc, getEditSnapshot);
  return <DocumentRouter {...props} doc={doc} text={routerText} />;
}

// T2-3: memoized so an App re-render unrelated to the open-tab set (zoomHud toggle, sidebar collapse,
// settings dialog, etc.) doesn't re-run this component's `.map()` over every mounted doc. The bigger win
// is downstream — each DocumentRouter instance below already bails via its own memo comparator
// (documentRouterPropsEqual) — but that only helps if THIS component doesn't rebuild every child element
// from scratch first. Most handler props here are already useCallback-stable from their owning hooks
// (useDocuments/useDocumentTabs/useViewState); App.tsx now also stabilizes onDocumentWheel and
// onOpenPath, which used to be rebuilt (or an inline arrow) on every render.
function DocumentRouterTableImpl({
  mountedDocs,
  activePath,
  livePaths,
  renderedPaths,
  views,
  editing,
  contentScrollRef,
  onContentScroll,
  onDocumentWheel,
  subscribeEdits,
  getEditSnapshot,
  getExternalSeq,
  sourceViewStateRef,
  onTxtChange,
  onSave,
  onDocxSaveAs,
  onDocxSave,
  onDocxChange,
  docxSaver,
  imageSaver,
  docxSaversRef,
  pdfSaversRef,
  pdfSavePlansRef,
  imageSaversRef,
  setDocxMenu,
  setPdfPrint,
  setMarkdownExport,
  onImageChange,
  onPdfDirtyChange,
  openImageSibling,
  registerSearchProviderFor,
  onPdfViewState,
  findBarEl,
  findMode,
  canReplaceSearch,
  onChangeView,
  toggleFind,
  closeFind,
  onOpenPath,
  trackMdxGrant,
  htmlPropsFor,
  split,
  onActivatePath,
}: DocumentRouterTableProps) {
  const panes = useDocumentRouterTableModel({
    mountedDocs,
    activePath,
    livePaths,
    renderedPaths,
    views,
    split,
  });

  return (
    <>
      {panes.map(
        ({
          key,
          doc,
          isActive,
          view,
          markdownOwnsScroll,
          textLike,
          sideIndex,
          visible,
          sideGeometry,
          hasRendered,
          isLive,
          isPaintWarm,
        }) => (
          <Fragment key={key}>
          <div
            // Hide inactive panes with VISIBILITY, never `display:none`: WebView2/Chromium reloads a
            // srcdoc iframe when its subtree goes display:none→visible (the React component stays
            // mounted, but the iframe content is discarded and re-run — the "reload on switch" bug).
            // visibility:hidden keeps the iframe alive; the active pane sits on top (z-index) and is
            // the only one that takes pointer/scroll/focus.
            aria-hidden={isActive ? undefined : true}
            inert={isActive ? undefined : true}
            data-vr-document-path={doc.path}
            data-vr-pane-state={isActive ? "active" : isPaintWarm ? "warm" : "cold"}
            data-vr-router-state={isLive ? "live" : hasRendered ? "shell" : "deferred"}
            id={isActive ? "vr-main-content" : undefined}
            tabIndex={isActive ? -1 : undefined}
            ref={isActive && !markdownOwnsScroll ? contentScrollRef : undefined}
            onScroll={isActive && !markdownOwnsScroll ? onContentScroll : undefined}
            onWheelCapture={isActive ? onDocumentWheel : undefined}
            {...(isActive && !markdownOwnsScroll ? { "data-document-scroll": "" } : {})}
            style={
              visible
                ? {
                    ...sideGeometry,
                    contentVisibility: "visible",
                    visibility: "visible",
                    opacity: 1,
                    willChange: "opacity",
                    zIndex: 1,
                  }
                : isPaintWarm
                  ? {
                      contentVisibility: "visible",
                      visibility: "visible",
                      opacity: 0,
                      willChange: "opacity",
                      zIndex: 0,
                      pointerEvents: "none",
                    }
                  : {
                      contentVisibility: "hidden",
                      visibility: "hidden",
                      zIndex: 0,
                      pointerEvents: "none",
                    }
            }
            className={`absolute inset-0 outline-none ${markdownOwnsScroll ? "overflow-hidden" : "overflow-auto"}`}
          >
            {isLive ? (
              <PaneActiveContext.Provider value={isActive}>
              <PaneVisibleContext.Provider value={visible}>
                {textLike && doc.lossy ? (
                  <div className="mx-4 mt-4 rounded border border-copper/40 bg-copper/5 p-3 font-sans text-xs text-muted">
                    This file couldn’t be decoded cleanly even after detecting its encoding (
                    {doc.encoding}); some bytes were shown as replacement characters. Keep a backup
                    if the exact bytes matter.
                  </div>
                ) : (
                  textLike &&
                  doc.encoding &&
                  doc.encoding !== "UTF-8" && (
                    <div className="mx-4 mt-4 rounded border border-line bg-panel/40 p-3 font-sans text-xs text-muted">
                      Detected <span className="text-copper-hi">{doc.encoding}</span> encoding.
                      {hostAppName()} preserves it when you save (it switches to UTF-8 only if you add
                      characters that encoding can’t represent).
                    </div>
                  )
                )}
                <LiveDocumentRouter
                  doc={doc}
                  active={isActive}
                  view={view}
                  readEdit={effectiveReadEdit(doc, editing)}
                  subscribeEdits={subscribeEdits}
                  getEditSnapshot={getEditSnapshot}
                  getExternalSeq={getExternalSeq}
                  sourceViewStateRef={sourceViewStateRef}
                  onChange={(text) => onTxtChange(doc.path, doc.content, text)}
                  onSave={() => onSave(doc)}
                  onDocxSave={(buf) => saveDocxBuffer(doc, buf, onDocxSaveAs, onDocxSave)}
                  onDocxChange={() => onDocxChange(doc.path)}
                  registerDocxSave={(fn) =>
                    registerDocxSaver(docxSaversRef, docxSaver, doc.path, activePath, fn)
                  }
                  registerImageSave={(fn) =>
                    registerImageSaver(imageSaversRef, imageSaver, doc.path, activePath, fn)
                  }
                  onDocxToolbar={isActive ? setDocxMenu : inactiveDocxToolbar}
                  registerPdfPrint={isActive ? setPdfPrint : inactivePdfPrint}
                  registerPdfSave={(fn) => registerPaneSaver(pdfSaversRef, doc.path, fn)}
                  registerPdfSavePlan={(fn) => registerPaneSaver(pdfSavePlansRef, doc.path, fn)}
                  onPdfDirtyChange={(dirty) => onPdfDirtyChange(doc.path, dirty)}
                  registerMarkdownExport={isActive ? setMarkdownExport : inactiveMarkdownExport}
                  markdownScrollRef={isActive && markdownOwnsScroll ? contentScrollRef : undefined}
                  onMarkdownScroll={isActive && markdownOwnsScroll ? onContentScroll : undefined}
                  onImageChange={() => onImageChange(doc.path)}
                  onOpenImageSibling={openImageSibling}
                  registerSearchProvider={registerSearchProviderFor(doc.path)}
                  pdfInitialView={doc.viewMeta}
                  onPdfViewState={isActive ? onPdfViewState : inactivePdfViewState}
                  findBar={isActive ? findBarEl : undefined}
                  findMode={isActive ? findMode : undefined}
                  onChangeView={onChangeView}
                  onCloseFind={closeFind}
                  onRequestFind={() => toggleFind(false)}
                  onRequestReplace={
                    isActive && canReplaceSearch ? () => toggleFind(true) : undefined
                  }
                  onOpenPath={(p, opts) => void onOpenPath(p, opts)}
                  onMdxImportGranted={trackMdxGrant}
                  html={doc.format === "html" ? htmlPropsFor(doc.path) : undefined}
                />
              </PaneVisibleContext.Provider>
              </PaneActiveContext.Provider>
            ) : null}
          </div>
          {sideIndex >= 0 && !isActive && (
            // The veil is a sibling of the inert pane, so it still takes the first click: a press on the
            // visible inactive side makes that side active before anything else happens.
            <div
              aria-hidden="true"
              className="vr-split-veil"
              data-vr-split-veil=""
              style={sideGeometry}
              onPointerDown={() => onActivatePath(doc.path)}
            />
          )}
          </Fragment>
        ),
      )}
    </>
  );
}

export const DocumentRouterTable = memo(DocumentRouterTableImpl);
