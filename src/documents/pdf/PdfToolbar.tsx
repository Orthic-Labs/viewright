// Presentational PDF toolbar: panel toggles (thumbnails/outline), page box, zoom, fit, rotate.
// All state lives in PdfViewer; this is props-in / callbacks-out.
export function PdfToolbar({
  panel,
  hasOutline,
  current,
  numPages,
  pageDraft,
  scale,
  fitMode,
  onTogglePanel,
  onPageDraftChange,
  onCommitPageDraft,
  onZoom,
  onSetFit,
  onRotate,
}: {
  panel: null | "outline" | "thumbs";
  hasOutline: boolean;
  current: number;
  numPages: number;
  pageDraft: string | null;
  scale: number;
  fitMode: "width" | "page" | null;
  onTogglePanel: (p: "outline" | "thumbs") => void;
  onPageDraftChange: (v: string) => void;
  onCommitPageDraft: () => void;
  onZoom: (delta: number) => void;
  onSetFit: (mode: "width" | "page") => void;
  onRotate: (delta: number) => void;
}) {
  return (
    <div className="no-print flex items-center justify-between border-b border-line px-4 py-1.5 font-mono text-xs text-muted">
      <div className="flex items-center gap-1">
        <button
          onClick={() => onTogglePanel("thumbs")}
          className={`rounded px-2 py-0.5 ${panel === "thumbs" ? "text-copper-hi" : "hover:text-paper"}`}
          title="Page thumbnails"
        >
          pages
        </button>
        <button
          onClick={() => onTogglePanel("outline")}
          disabled={!hasOutline}
          className={`rounded px-2 py-0.5 ${panel === "outline" ? "text-copper-hi" : "hover:text-paper"} disabled:opacity-30`}
          title={hasOutline ? "Outline (bookmarks)" : "No outline in this PDF"}
        >
          outline
        </button>
        <span className="mx-1 text-muted-2">|</span>
        <input
          type="number"
          value={pageDraft ?? current}
          onChange={(e) => onPageDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onCommitPageDraft();
              (e.target as HTMLInputElement).blur();
            }
          }}
          onBlur={onCommitPageDraft}
          className="w-12 rounded border border-line bg-ink px-1 py-0.5 text-center text-paper outline-none focus:border-copper"
        />
        <span className="text-muted-2">/ {numPages || "…"}</span>
      </div>
      <div className="flex items-center gap-1">
        <button onClick={() => onZoom(-0.15)} className="rounded px-2 py-0.5 hover:text-paper">−</button>
        <span className="w-12 text-center text-muted-2">{Math.round(scale * 100)}%</span>
        <button onClick={() => onZoom(0.15)} className="rounded px-2 py-0.5 hover:text-paper">+</button>
        <span className="mx-1 text-muted-2">|</span>
        <button onClick={() => onSetFit("width")} className={`rounded px-2 py-0.5 ${fitMode === "width" ? "text-copper-hi" : "hover:text-paper"}`}>fit width</button>
        <button onClick={() => onSetFit("page")} className={`rounded px-2 py-0.5 ${fitMode === "page" ? "text-copper-hi" : "hover:text-paper"}`}>fit page</button>
        <span className="mx-1 text-muted-2">|</span>
        <button onClick={() => onRotate(-90)} className="rounded px-2 py-0.5 hover:text-paper" title="Rotate left">↺</button>
        <button onClick={() => onRotate(90)} className="rounded px-2 py-0.5 hover:text-paper" title="Rotate right">↻</button>
      </div>
    </div>
  );
}
