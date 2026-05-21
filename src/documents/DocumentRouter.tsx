import { MarkdownView } from "./markdown/MarkdownView";
import { TxtViewer } from "./txt/TxtViewer";
import { PdfViewer } from "./pdf/PdfViewer";
import type { LoadedDocument, ViewMode } from "./types";

interface Props {
  doc: LoadedDocument;
  view: ViewMode;
  devMode?: boolean;
}

export function DocumentRouter({ doc, view, devMode }: Props) {
  if (doc.format === "pdf") return <PdfViewer bytesBase64={doc.bytesBase64} />;
  if (doc.format === "txt") return <TxtViewer content={doc.content} />;

  // md / mdx — honor the Preview / Source / Split toggle.
  const preview = <MarkdownView source={doc.content} devMode={devMode} />;
  const source = (
    <pre className="h-full overflow-auto whitespace-pre-wrap px-8 py-10 font-mono text-sm leading-relaxed text-paper/80">
      {doc.content}
    </pre>
  );

  if (view === "source") return source;
  if (view === "split") {
    return (
      <div className="grid h-full grid-cols-2 divide-x divide-line">
        <div className="overflow-auto">{source}</div>
        <div className="overflow-auto">{preview}</div>
      </div>
    );
  }
  return preview;
}
