import { lazy, Suspense, useEffect, type ReactNode } from "react";
import type { LoadedDocument, ViewMode, ViewMeta, SearchProvider } from "./types";
import type { DocxMenuApi } from "./docx/menuApi";
import type { ImageSaveFunction } from "./image/imageSave";
import type { HtmlPageBuffer } from "../app/useDocumentTabs";
import { logEvent } from "../state/telemetry";

// Heavy viewers — load only when their format is actually opened (keeps cold launch fast).
// MarkdownView pulls the unified/remark engine; HtmlViewer pulls DOMPurify — both lazy so a
// cold launch or opening a plain TXT never pays for them. Source views use the bare TextEditor.
const MarkdownView = lazy(() => import("./markdown/MarkdownView").then((m) => ({ default: m.MarkdownView })));
const HtmlDocument = lazy(() => import("./html/HtmlDocument").then((m) => ({ default: m.HtmlDocument })));
const DocxPane = lazy(() => import("./docx/DocxPane").then((m) => ({ default: m.DocxPane })));
const PdfViewer = lazy(() => import("./pdf/PdfViewer").then((m) => ({ default: m.PdfViewer })));
const LivePreviewPane = lazy(() => import("./web/LivePreviewPane").then((m) => ({ default: m.LivePreviewPane })));
const ImageViewer = lazy(() => import("./image/ImageViewer").then((m) => ({ default: m.ImageViewer })));
// WYSIWYG txt editor — pulls marked + turndown, so lazy-load it (keeps cold launch fast).
const ViewRightTextEditor = lazy(() => import("./txt/ViewRightTextEditor").then((m) => ({ default: m.ViewRightTextEditor })));
const TextEditor = lazy(() => import("./txt/TxtEditor").then((m) => ({ default: m.TextEditor })));

const Loading = () => <div className="flex h-full items-center justify-center font-mono text-sm text-muted-2">Loading…</div>;

interface Props {
  doc: LoadedDocument;
  view: ViewMode;
  devMode?: boolean;
  /** Live editable text (edits ?? content) + handlers, owned by App. */
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  /** DOCX editor writes its bytes back to disk via its own File→Save. */
  onDocxSave: (buffer: ArrayBuffer) => void;
  /** DOCX edited (for unsaved-close warning). */
  onDocxChange: () => void;
  /** Register the DOCX editor's programmatic save (for the close dialog). */
  registerDocxSave: (fn: (() => Promise<ArrayBuffer | null>) | null) => void;
  /** Register the image editor export function for app-level Save / Save As / Ctrl+S. */
  registerImageSave: (fn: ImageSaveFunction | null) => void;
  /** Lift the DOCX command surface for the app's File/Format/Insert/Help menus. */
  onDocxToolbar: (api: DocxMenuApi | null) => void;
  onImageChange: () => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  /** Restored PDF view state (page/zoom/fit) and a callback to persist changes. */
  pdfInitialView?: ViewMeta;
  onPdfViewState?: (m: ViewMeta) => void;
  /** Shared FindBar element, placed by the PDF viewer inside its page area (below its toolbar). */
  findBar?: ReactNode;
  /** Open the shared find UI — used by the HTML preview to intercept Ctrl+F inside its iframe. */
  onRequestFind?: () => void;
  /** Open a brokered absolute path as a tab — used for HTML internal relative-link navigation. */
  onOpenPath?: (path: string) => void;
  /** HTML site-session state + handlers (consumed only by the html branch). */
  html: {
    pageBuffers: Record<string, HtmlPageBuffer>;
    applyNonce: number;
    dirtyPagePaths: string[];
    onEnsurePage: (entryPath: string, pagePath: string) => void;
    onPageChange: (entryPath: string, pagePath: string, text: string) => void;
    onSetActivePage: (entryPath: string, pagePath: string) => void;
    onSavePage: (entryPath: string, pagePath: string) => void;
    onDiscardPage: (entryPath: string, pagePath: string) => void;
  };
}

export function DocumentRouter({
  doc,
  view,
  devMode,
  text,
  onChange,
  onSave,
  onDocxSave,
  onDocxChange,
  registerDocxSave,
  registerImageSave,
  onDocxToolbar,
  onImageChange,
  registerSearchProvider,
  pdfInitialView,
  onPdfViewState,
  findBar,
  onRequestFind,
  onOpenPath,
  html,
}: Props) {
  useEffect(() => {
    logEvent("viewer:route", `${doc.format}:${view}:${doc.displayName}`);
  }, [doc.displayName, doc.format, view]);

  // Every viewer is keyed by `doc.path` so switching documents REMOUNTS it. That makes the search
  // provider register on mount and unregister on unmount through the normal lifecycle — no separate
  // reset effect (which raced the lazy child's registration), and no "re-register on doc change"
  // hacks inside the viewers. Same-format switches (html→html, pdf→pdf, txt→txt) previously reused
  // one instance whose stable-deps registration effect never re-ran, so a leaving-doc reset left the
  // provider null and Ctrl+F couldn't open. Keying fixes that whole class of bug. The key is stable
  // while editing one doc (only switches remount), so the caret/scroll within a doc is unaffected.
  switch (doc.format) {
    case "web":
      return (
        <Suspense fallback={<Loading />}>
          <LivePreviewPane key={doc.path} doc={doc} />
        </Suspense>
      );
    case "pdf":
      return (
        <Suspense fallback={<Loading />}>
          <PdfViewer key={doc.path} url={doc.assetUrl} initialView={pdfInitialView} onViewState={onPdfViewState} registerSearchProvider={registerSearchProvider} findBar={findBar} />
        </Suspense>
      );
    case "docx":
      return (
        <Suspense fallback={<Loading />}>
          <DocxPane
            key={doc.path}
            url={doc.assetUrl}
            onSave={onDocxSave}
            onChange={onDocxChange}
            registerSave={registerDocxSave}
            registerMenu={onDocxToolbar}
            registerSearchProvider={registerSearchProvider}
            findBar={findBar}
          />
        </Suspense>
      );
    case "image":
      return (
        <Suspense fallback={<Loading />}>
          <ImageViewer key={doc.path} doc={doc} onChange={onImageChange} registerSave={registerImageSave} />
        </Suspense>
      );
    case "txt":
      return (
        <Suspense fallback={<Loading />}>
          <ViewRightTextEditor key={doc.path} text={text} onChange={onChange} onSave={onSave} registerSearchProvider={registerSearchProvider} findBar={findBar} />
        </Suspense>
      );
    case "html":
      return (
        <Suspense fallback={<Loading />}>
          <HtmlDocument
            key={doc.path}
            entryPath={doc.path}
            view={view}
            text={text}
            onChange={onChange}
            registerSearchProvider={registerSearchProvider}
            onRequestFind={onRequestFind}
            onOpenPath={onOpenPath}
            pageBuffers={html.pageBuffers}
            applyNonce={html.applyNonce}
            dirtyPagePaths={html.dirtyPagePaths}
            onEnsurePage={html.onEnsurePage}
            onPageChange={html.onPageChange}
            onSetActivePage={html.onSetActivePage}
            onSavePage={html.onSavePage}
            onDiscardPage={html.onDiscardPage}
          />
        </Suspense>
      );
    default:
      // md / mdx
      return view === "source" ? (
        <Suspense fallback={<Loading />}>
          <TextEditor key={doc.path} mono markdownToolbar text={text} onChange={onChange} onSave={onSave} registerSearchProvider={registerSearchProvider} findBar={findBar} />
        </Suspense>
      ) : (
        <Suspense fallback={<Loading />}>
          {/* Markdown preview scrolls in the app container (no internal scroll), so its find can't
              be a non-scrolling in-viewer overlay — App renders it at the content-region top. */}
          <MarkdownView key={doc.path} source={text} devMode={devMode} registerSearchProvider={registerSearchProvider} />
        </Suspense>
      );
  }
}
