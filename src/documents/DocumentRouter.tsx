import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { TextEditor } from "./txt/TxtEditor";
import type { LoadedDocument, ViewMode, ViewMeta, SearchProvider } from "./types";
import type { DocxMenuApi } from "./docx/menuApi";

// Heavy viewers — load only when their format is actually opened (keeps cold launch fast).
// MarkdownView pulls the unified/remark engine; HtmlViewer pulls DOMPurify — both lazy so a
// cold launch or opening a plain TXT never pays for them. Source views use the bare TextEditor.
const MarkdownView = lazy(() => import("./markdown/MarkdownView").then((m) => ({ default: m.MarkdownView })));
const HtmlViewer = lazy(() => import("./html/HtmlViewer").then((m) => ({ default: m.HtmlViewer })));
const DocxPane = lazy(() => import("./docx/DocxPane").then((m) => ({ default: m.DocxPane })));
const PdfViewer = lazy(() => import("./pdf/PdfViewer").then((m) => ({ default: m.PdfViewer })));
// WYSIWYG txt editor — pulls marked + turndown, so lazy-load it (keeps cold launch fast).
const RrTextEditor = lazy(() => import("./txt/RrTextEditor").then((m) => ({ default: m.RrTextEditor })));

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
  /** Lift the DOCX command surface for the app's File/Format/Insert/Help menus. */
  onDocxToolbar: (api: DocxMenuApi | null) => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  /** Restored PDF view state (page/zoom/fit) and a callback to persist changes. */
  pdfInitialView?: ViewMeta;
  onPdfViewState?: (m: ViewMeta) => void;
  /** Shared FindBar element, placed by the PDF viewer inside its page area (below its toolbar). */
  findBar?: ReactNode;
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
  onDocxToolbar,
  registerSearchProvider,
  pdfInitialView,
  onPdfViewState,
  findBar,
}: Props) {
  // Clear the active search provider when leaving a doc/view. Cleanup-only on purpose: a
  // *synchronous* null here races the child viewer's own registration — when the viewer's lazy
  // chunk is already cached it mounts synchronously and its register effect runs before this
  // parent effect, so a synchronous null would clobber the just-registered provider. The cleanup
  // runs before the next child registers, so stale providers are still cleared on switch.
  useEffect(() => {
    return () => registerSearchProvider(null);
  }, [doc.path, view, registerSearchProvider]);

  switch (doc.format) {
    case "pdf":
      return (
        <Suspense fallback={<Loading />}>
          <PdfViewer url={doc.assetUrl} initialView={pdfInitialView} onViewState={onPdfViewState} registerSearchProvider={registerSearchProvider} findBar={findBar} />
        </Suspense>
      );
    case "docx":
      return (
        <Suspense fallback={<Loading />}>
          <DocxPane
            url={doc.assetUrl}
            onSave={onDocxSave}
            onChange={onDocxChange}
            registerSave={registerDocxSave}
            registerMenu={onDocxToolbar}
          />
        </Suspense>
      );
    case "txt":
      return (
        <Suspense fallback={<Loading />}>
          <RrTextEditor text={text} onChange={onChange} onSave={onSave} registerSearchProvider={registerSearchProvider} findBar={findBar} />
        </Suspense>
      );
    case "html":
      return view === "source" ? (
        <TextEditor mono text={text} onChange={onChange} onSave={onSave} registerSearchProvider={registerSearchProvider} findBar={findBar} />
      ) : (
        <Suspense fallback={<Loading />}>
          <HtmlViewer content={text} />
        </Suspense>
      );
    default:
      // md / mdx
      return view === "source" ? (
        <TextEditor mono markdownToolbar text={text} onChange={onChange} onSave={onSave} registerSearchProvider={registerSearchProvider} findBar={findBar} />
      ) : (
        <Suspense fallback={<Loading />}>
          {/* Markdown preview scrolls in the app container (no internal scroll), so its find can't
              be a non-scrolling in-viewer overlay — App renders it at the content-region top. */}
          <MarkdownView source={text} devMode={devMode} registerSearchProvider={registerSearchProvider} />
        </Suspense>
      );
  }
}
