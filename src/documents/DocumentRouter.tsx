import { lazy, Suspense } from "react";
import { TextEditor } from "./txt/TxtEditor";
import type { LoadedDocument, ViewMode } from "./types";

// Heavy viewers — load only when their format is actually opened (keeps cold launch fast).
// MarkdownView pulls the unified/remark engine; HtmlViewer pulls DOMPurify — both lazy so a
// cold launch or opening a plain TXT never pays for them. Source views use the bare TextEditor.
const MarkdownView = lazy(() => import("./markdown/MarkdownView").then((m) => ({ default: m.MarkdownView })));
const HtmlViewer = lazy(() => import("./html/HtmlViewer").then((m) => ({ default: m.HtmlViewer })));
const DocxPane = lazy(() => import("./docx/DocxPane").then((m) => ({ default: m.DocxPane })));
const PdfViewer = lazy(() => import("./pdf/PdfViewer").then((m) => ({ default: m.PdfViewer })));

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
}

export function DocumentRouter({ doc, view, devMode, text, onChange, onSave, onDocxSave, onDocxChange, registerDocxSave }: Props) {
  switch (doc.format) {
    case "pdf":
      return (
        <Suspense fallback={<Loading />}>
          <PdfViewer url={doc.assetUrl} />
        </Suspense>
      );
    case "docx":
      return (
        <Suspense fallback={<Loading />}>
          <DocxPane url={doc.assetUrl} onSave={onDocxSave} onChange={onDocxChange} registerSave={registerDocxSave} />
        </Suspense>
      );
    case "txt":
      return <TextEditor text={text} onChange={onChange} onSave={onSave} />;
    case "html":
      return view === "source" ? (
        <TextEditor mono text={text} onChange={onChange} onSave={onSave} />
      ) : (
        <Suspense fallback={<Loading />}>
          <HtmlViewer content={text} />
        </Suspense>
      );
    default:
      // md / mdx
      return view === "source" ? (
        <TextEditor mono markdownToolbar text={text} onChange={onChange} onSave={onSave} />
      ) : (
        <Suspense fallback={<Loading />}>
          <MarkdownView source={text} devMode={devMode} />
        </Suspense>
      );
  }
}
