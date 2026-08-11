import { memo, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import { DocumentRouter } from "../documents/DocumentRouter";
import { canReplace } from "../documents/capabilities";
import { isUntitled } from "../documents/types";
import type { LoadedDocument, SearchProvider, ViewMeta, ViewMode } from "../documents/types";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import type { ImageSaveFunction } from "../documents/image/imageSave";
import type { MarkdownExportApi } from "../documents/markdown/export/markdownExportTypes";
import { scheduleAfterPaint } from "./deferredMount";

// Inactive DOCX/PDF panes must not publish toolbar or view-state updates, but their callbacks also
// must not change identity on every App render (their effects depend on these props).
const inactiveDocxToolbar = (_api: DocxMenuApi | null) => {};
const inactivePdfViewState = (_view: ViewMeta) => {};
const inactivePdfPrint = (_fn: (() => Promise<boolean>) | null) => {};
const inactiveMarkdownExport = (_api: MarkdownExportApi | null) => {};

type LiveDocumentRouterProps = Omit<ComponentProps<typeof DocumentRouter>, "text"> & {
  getEditSnapshot: (path: string) => string | undefined;
};

// Keystrokes live inside CodeMirror + editsRef and should not re-render the whole viewer tree.
// External writes still bump App once, so this snapshot re-syncs reload/save/restore paths without
// subscribing the active editor shell to every keypress.
function LiveDocumentRouter({ doc, getEditSnapshot, ...props }: LiveDocumentRouterProps) {
  return <DocumentRouter {...props} doc={doc} text={getEditSnapshot(doc.path) ?? doc.content} />;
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
  renderedPaths,
  views,
  contentScrollRef,
  onContentScroll,
  onDocumentWheel,
  subscribeEdits,
  getEditSnapshot,
  onTxtChange,
  onSave,
  onDocxSaveAs,
  onDocxSave,
  onDocxChange,
  docxSaver,
  imageSaver,
  docxSaversRef,
  imageSaversRef,
  setDocxMenu,
  setPdfPrint,
  setMarkdownExport,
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
  subscribeEdits: (path: string, cb: () => void) => () => void;
  getEditSnapshot: (path: string) => string | undefined;
  onTxtChange: (path: string, prevContent: string, text: string) => void;
  onSave: (doc: LoadedDocument) => void;
  onDocxSaveAs: (doc: LoadedDocument, buf: ArrayBuffer) => void;
  onDocxSave: (path: string, buf: ArrayBuffer) => void;
  onDocxChange: (path: string) => void;
  docxSaver: RefObject<(() => Promise<ArrayBuffer | null>) | null>;
  imageSaver: RefObject<ImageSaveFunction | null>;
  docxSaversRef: RefObject<Map<string, () => Promise<ArrayBuffer | null>>>;
  imageSaversRef: RefObject<Map<string, ImageSaveFunction>>;
  setDocxMenu: (api: DocxMenuApi | null) => void;
  setPdfPrint: (fn: (() => Promise<boolean>) | null) => void;
  setMarkdownExport: (api: MarkdownExportApi | null) => void;
  onImageChange: (path: string) => void;
  openImageSibling: (currentPath: string, targetPath: string) => void;
  registerSearchProviderFor: (path: string) => (provider: SearchProvider | null) => void;
  onPdfViewState: (m: ViewMeta) => void;
  findBarEl: React.ReactNode;
  onChangeView: (view: ViewMode) => void;
  openFind: (fromShortcut: boolean) => void;
  onOpenPath: (path: string, opts?: { background?: boolean }) => void;
  trackMdxGrant: (entryPath: string, grantedPath: string) => void;
  htmlPropsFor: (entryPath: string) => ComponentProps<typeof DocumentRouter>["html"] | undefined;
}) {
  const activePathRef = useRef(activePath);
  const [previousActivePath, setPreviousActivePath] = useState<string | null>(null);
  const [prewarmedPaths, setPrewarmedPaths] = useState<Set<string>>(() => new Set());
  const [resizeActive, setResizeActive] = useState(false);

  useLayoutEffect(() => {
    if (activePathRef.current === activePath) return;
    setPreviousActivePath(activePathRef.current);
    activePathRef.current = activePath;
  }, [activePath]);

  useEffect(() => {
    let timer: number | undefined;
    let frame: number | undefined;
    const onResize = (): void => {
      setResizeActive(true);
      if (timer) window.clearTimeout(timer);
      if (frame) window.cancelAnimationFrame(frame);
      timer = window.setTimeout(() => {
        frame = window.requestAnimationFrame(() => setResizeActive(false));
      }, 120);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (timer) window.clearTimeout(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const nextPrewarmPath = renderedPaths.has(activePath ?? "")
    ? mountedDocs.find(
        (doc) =>
          doc.path !== activePath &&
          doc.format === "md" &&
          !renderedPaths.has(doc.path) &&
          !prewarmedPaths.has(doc.path),
      )?.path
    : undefined;
  useEffect(() => {
    if (!nextPrewarmPath) return;
    let timer: number | undefined;
    const cancelFrames = scheduleAfterPaint(() => {
      timer = window.setTimeout(() => {
        setPrewarmedPaths((current) =>
          current.has(nextPrewarmPath) ? current : new Set(current).add(nextPrewarmPath),
        );
      }, 120);
    });
    return () => {
      cancelFrames();
      if (timer) window.clearTimeout(timer);
    };
  }, [nextPrewarmPath]);

  return (
    <>
      {mountedDocs.map((doc) => {
        const isActive = doc.path === activePath;
        const dView = views[doc.path] ?? "preview";
        const dTextLike = canReplace(doc.format);
        // Render the viewer once the tab has been activated at least once; until then the pane is an
        // empty (hidden) keep-alive slot. Avoids parsing every restored tab on launch.
        // `isActive` is intentionally NOT in this gate: a cold activation paints the pane
        // placeholder first (App.tsx's deferred-mount rAF×2 effect), then the viewer mounts on the
        // following frame. Keeps the tab-selection render from blocking on EditorView construction.
        const hasRendered = renderedPaths.has(doc.path) || prewarmedPaths.has(doc.path);
        // Keep every rendered Markdown/HTML pane paint-warm. Hiding older panes with
        // content-visibility forced a full layout/paint when users returned to a third-or-older tab,
        // which looked exactly like a document refresh even though React kept the editor mounted.
        const isPaintWarm =
          !resizeActive &&
          (doc.path === previousActivePath ||
            (hasRendered && (doc.format === "md" || doc.format === "mdx" || doc.format === "html")));
        return (
          <div
            key={doc.tabKey ?? doc.path}
            // Hide inactive panes with VISIBILITY, never `display:none`: WebView2/Chromium reloads a
            // srcdoc iframe when its subtree goes display:none→visible (the React component stays
            // mounted, but the iframe content is discarded and re-run — the "reload on switch" bug).
            // visibility:hidden keeps the iframe alive; the active pane sits on top (z-index) and is
            // the only one that takes pointer/scroll/focus.
            aria-hidden={isActive ? undefined : true}
            inert={isActive ? undefined : true}
            data-vr-document-path={doc.path}
            data-vr-pane-state={isActive ? "active" : isPaintWarm ? "warm" : "cold"}
            id={isActive ? "vr-main-content" : undefined}
            tabIndex={isActive ? -1 : undefined}
            ref={isActive ? contentScrollRef : undefined}
            onScroll={isActive ? onContentScroll : undefined}
            onWheelCapture={isActive ? onDocumentWheel : undefined}
            {...(isActive ? { "data-document-scroll": "" } : {})}
            style={
              isActive
                ? { contentVisibility: "visible", visibility: "visible", opacity: 1, willChange: "opacity", zIndex: 1 }
                : isPaintWarm
                  ? { contentVisibility: "visible", visibility: "visible", opacity: 0, willChange: "opacity", zIndex: 0, pointerEvents: "none" }
                  : { contentVisibility: "hidden", visibility: "hidden", zIndex: 0, pointerEvents: "none" }
            }
            className="absolute inset-0 overflow-auto outline-none"
          >
            {!hasRendered ? null : (
              <>
                {dTextLike && doc.lossy ? (
                  <div className="mx-4 mt-4 rounded border border-copper/40 bg-copper/5 p-3 font-sans text-xs text-muted">
                    This file couldn’t be decoded cleanly even after detecting its encoding (
                    {doc.encoding}); some bytes were shown as replacement characters. Keep a backup
                    if the exact bytes matter.
                  </div>
                ) : (
                  dTextLike &&
                  doc.encoding &&
                  doc.encoding !== "UTF-8" && (
                    <div className="mx-4 mt-4 rounded border border-line bg-panel/40 p-3 font-sans text-xs text-muted">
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
                  subscribeEdits={subscribeEdits}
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
                  registerDocxSave={(fn) => {
                    if (fn) docxSaversRef.current?.set(doc.path, fn);
                    else docxSaversRef.current?.delete(doc.path);
                    // Compare by path instead of closure-captured isActive so the active-pointer
                    // update works regardless of when the viewer mounts (deferred by App.tsx).
                    if (doc.path === activePath) docxSaver.current = fn;
                  }}
                  registerImageSave={(fn) => {
                    if (fn) imageSaversRef.current?.set(doc.path, fn);
                    else imageSaversRef.current?.delete(doc.path);
                    if (doc.path === activePath) imageSaver.current = fn;
                  }}
                  onDocxToolbar={isActive ? setDocxMenu : inactiveDocxToolbar}
                  registerPdfPrint={isActive ? setPdfPrint : inactivePdfPrint}
                  registerMarkdownExport={isActive ? setMarkdownExport : inactiveMarkdownExport}
                  onImageChange={() => onImageChange(doc.path)}
                  onOpenImageSibling={openImageSibling}
                  registerSearchProvider={registerSearchProviderFor(doc.path)}
                  pdfInitialView={doc.viewMeta}
                  onPdfViewState={isActive ? onPdfViewState : inactivePdfViewState}
                  findBar={isActive ? findBarEl : undefined}
                  onChangeView={onChangeView}
                  onRequestFind={() => openFind(false)}
                  onOpenPath={(p, opts) => void onOpenPath(p, opts)}
                  onMdxImportGranted={trackMdxGrant}
                  html={doc.format === "html" ? htmlPropsFor(doc.path) : undefined}
                />
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

export const DocumentRouterTable = memo(DocumentRouterTableImpl);
