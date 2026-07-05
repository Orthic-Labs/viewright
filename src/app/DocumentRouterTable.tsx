import type { ComponentProps, RefObject } from "react";
import { DocumentRouter } from "../documents/DocumentRouter";
import { isTextLike } from "../documents/capabilities";
import { isUntitled } from "../documents/types";
import type { LoadedDocument, SearchProvider, ViewMeta, ViewMode } from "../documents/types";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import type { ImageSaveFunction } from "../documents/image/imageSave";

type LiveDocumentRouterProps = Omit<ComponentProps<typeof DocumentRouter>, "text"> & {
  getEditSnapshot: (path: string) => string | undefined;
};

// Keystrokes live inside CodeMirror + editsRef and should not re-render the whole viewer tree.
// External writes still bump App once, so this snapshot re-syncs reload/save/restore paths without
// subscribing the active editor shell to every keypress.
function LiveDocumentRouter({ doc, getEditSnapshot, ...props }: LiveDocumentRouterProps) {
  return <DocumentRouter {...props} doc={doc} text={getEditSnapshot(doc.path) ?? doc.content} />;
}

export function DocumentRouterTable({
  mountedDocs,
  activePath,
  renderedPaths,
  views,
  contentScrollRef,
  onContentScroll,
  onDocumentWheel,
  getEditSnapshot,
  onTxtChange,
  onSave,
  onDocxSaveAs,
  onDocxSave,
  onDocxChange,
  docxSaver,
  imageSaver,
  setDocxMenu,
  onImageChange,
  openImageSibling,
  registerSearchProviderFor,
  onPdfViewState,
  findBarEl,
  onChangeView,
  openFind,
  onOpenPath,
  trackMdxGrant,
  htmlPropsFor,
}: {
  mountedDocs: LoadedDocument[];
  activePath: string | null;
  renderedPaths: Set<string>;
  views: Record<string, ViewMode>;
  contentScrollRef: RefObject<HTMLDivElement | null>;
  onContentScroll: (e: React.UIEvent<HTMLDivElement>) => void;
  onDocumentWheel: (e: React.WheelEvent<HTMLDivElement>) => void;
  getEditSnapshot: (path: string) => string | undefined;
  onTxtChange: (path: string, prevContent: string, text: string) => void;
  onSave: (doc: LoadedDocument) => void;
  onDocxSaveAs: (doc: LoadedDocument, buf: ArrayBuffer) => void;
  onDocxSave: (path: string, buf: ArrayBuffer) => void;
  onDocxChange: (path: string) => void;
  docxSaver: RefObject<(() => Promise<ArrayBuffer | null>) | null>;
  imageSaver: RefObject<ImageSaveFunction | null>;
  setDocxMenu: (api: DocxMenuApi | null) => void;
  onImageChange: (path: string) => void;
  openImageSibling: (currentPath: string, targetPath: string) => void;
  registerSearchProviderFor: (path: string) => (provider: SearchProvider | null) => void;
  onPdfViewState: (m: ViewMeta) => void;
  findBarEl: React.ReactNode;
  onChangeView: (view: ViewMode) => void;
  openFind: (fromShortcut: boolean) => void;
  onOpenPath: (path: string, opts?: { background?: boolean }) => void;
  trackMdxGrant: (entryPath: string, grantedPath: string) => void;
  htmlPropsFor: (entryPath: string) => ComponentProps<typeof DocumentRouter>["html"];
}) {
  return (
    <>
      {mountedDocs.map((doc) => {
        const isActive = doc.path === activePath;
        const dView = views[doc.path] ?? "preview";
        const dTextLike = isTextLike(doc.format);
        // Render the viewer once the tab has been activated at least once; until then the pane is an
        // empty (hidden) keep-alive slot. Avoids parsing every restored tab on launch.
        const hasRendered = isActive || renderedPaths.has(doc.path);
        return (
          <div
            key={doc.tabKey ?? doc.path}
            // Hide inactive panes with VISIBILITY, never `display:none`: WebView2/Chromium reloads a
            // srcdoc iframe when its subtree goes display:none→visible (the React component stays
            // mounted, but the iframe content is discarded and re-run — the "reload on switch" bug).
            // visibility:hidden keeps the iframe alive; the active pane sits on top (z-index) and is
            // the only one that takes pointer/scroll/focus.
            aria-hidden={!isActive}
            id={isActive ? "vr-main-content" : undefined}
            tabIndex={isActive ? -1 : undefined}
            ref={isActive ? contentScrollRef : undefined}
            onScroll={isActive ? onContentScroll : undefined}
            onWheelCapture={isActive ? onDocumentWheel : undefined}
            {...(isActive ? { "data-document-scroll": "" } : {})}
            style={
              isActive ? { zIndex: 1 } : { visibility: "hidden", zIndex: 0, pointerEvents: "none" }
            }
            className="absolute inset-0 overflow-auto outline-none"
          >
            {!hasRendered ? null : (
              <>
                {dTextLike && doc.lossy ? (
                  <div className="mx-4 mt-4 rounded border border-copper/40 bg-copper/5 p-3 font-mono text-xs text-muted">
                    This file couldn’t be decoded cleanly even after detecting its encoding (
                    {doc.encoding}); some bytes were shown as replacement characters. Keep a backup
                    if the exact bytes matter.
                  </div>
                ) : (
                  dTextLike &&
                  doc.encoding &&
                  doc.encoding !== "UTF-8" && (
                    <div className="mx-4 mt-4 rounded border border-line bg-panel/40 p-3 font-mono text-xs text-muted">
                      Detected <span className="text-copper-hi">{doc.encoding}</span> encoding.
                      ViewRight preserves it when you save (it switches to UTF-8 only if you add
                      characters that encoding can’t represent).
                    </div>
                  )
                )}
                <LiveDocumentRouter
                  doc={doc}
                  active={isActive}
                  view={dView}
                  getEditSnapshot={getEditSnapshot}
                  onChange={(text) => onTxtChange(doc.path, doc.content, text)}
                  onSave={() => onSave(doc)}
                  onDocxSave={(buf) => {
                    if (isUntitled(doc.path)) {
                      void onDocxSaveAs(doc, buf);
                    } else {
                      void onDocxSave(doc.path, buf);
                    }
                  }}
                  onDocxChange={() => onDocxChange(doc.path)}
                  registerDocxSave={
                    isActive
                      ? (fn) => {
                          docxSaver.current = fn;
                        }
                      : () => {}
                  }
                  registerImageSave={
                    isActive
                      ? (fn) => {
                          imageSaver.current = fn;
                        }
                      : () => {}
                  }
                  onDocxToolbar={isActive ? setDocxMenu : () => {}}
                  onImageChange={() => onImageChange(doc.path)}
                  onOpenImageSibling={openImageSibling}
                  registerSearchProvider={registerSearchProviderFor(doc.path)}
                  pdfInitialView={doc.viewMeta}
                  onPdfViewState={isActive ? onPdfViewState : () => {}}
                  findBar={isActive ? findBarEl : undefined}
                  onChangeView={onChangeView}
                  onRequestFind={() => openFind(false)}
                  onOpenPath={(p, opts) => void onOpenPath(p, opts)}
                  onMdxImportGranted={trackMdxGrant}
                  html={htmlPropsFor(doc.path)}
                />
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
