import { Minus } from "@phosphor-icons/react/dist/icons/Minus";
import { Plus } from "@phosphor-icons/react/dist/icons/Plus";
import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/icons/ArrowCounterClockwise";
import { ArrowClockwise } from "@phosphor-icons/react/dist/icons/ArrowClockwise";
import type { ReactNode } from "react";
import { DocumentToolbarSearch, type DocumentSearchMode } from "../DocumentToolbarFind";

// Presentational PDF toolbar: panel toggles (thumbnails/outline), page box, zoom, fit, rotate.
// All state lives in PdfViewer; this is props-in / callbacks-out.
export function PdfToolbar({
  panel,
  hasOutline,
  current,
  numPages,
  pageDraft,
  pageShake,
  scaleDraft,
  fitMode,
  onTogglePanel,
  onPageDraftChange,
  onCommitPageDraft,
  onZoom,
  onScaleDraftChange,
  onCommitScaleDraft,
  onSetFit,
  onRotate,
  findBar,
  findMode,
  onRequestFind,
  onRequestReplace,
}: {
  panel: null | "outline" | "thumbs";
  hasOutline: boolean;
  current: number;
  numPages: number;
  pageDraft: string | null;
  pageShake: boolean;
  scaleDraft: string;
  fitMode: "width" | "page" | null;
  onTogglePanel: (p: "outline" | "thumbs") => void;
  onPageDraftChange: (v: string) => void;
  onCommitPageDraft: () => void;
  onZoom: (delta: number) => void;
  onScaleDraftChange: (v: string) => void;
  onCommitScaleDraft: () => void;
  onSetFit: (mode: "width" | "page") => void;
  onRotate: (delta: number) => void;
  findBar?: ReactNode;
  findMode?: DocumentSearchMode;
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
}) {
  return (
    <div className="no-print vr-chrome vr-document-toolbar vr-document-toolbar-search-layout shrink-0 border-b border-line bg-panel-2 text-xs text-muted">
      <div className="vr-document-toolbar-main flex min-w-0 items-center justify-between gap-2 overflow-x-auto py-1.5 pl-5 pr-4">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onTogglePanel("thumbs")}
            aria-pressed={panel === "thumbs"}
            aria-label="Page thumbnails"
            className={`vr-press vr-focus rounded-md px-2 py-0.5 ${panel === "thumbs" ? "text-copper-hi" : "hover:text-paper"}`}
            title="Page thumbnails"
          >
            pages
          </button>
          <button
            type="button"
            onClick={() => onTogglePanel("outline")}
            disabled={!hasOutline}
            aria-pressed={panel === "outline"}
            aria-label={hasOutline ? "Outline bookmarks" : "No outline in this PDF"}
            className={`vr-press vr-focus rounded-md px-2 py-0.5 ${panel === "outline" ? "text-copper-hi" : "hover:text-paper"} disabled:opacity-30`}
            title={hasOutline ? "Outline (bookmarks)" : "No outline in this PDF"}
          >
            outline
          </button>
          <span className="mx-1 text-muted-2">|</span>
          <input
            type="number"
            value={pageDraft ?? current}
            aria-label="Page number"
            onChange={(e) => onPageDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onCommitPageDraft();
                (e.target as HTMLInputElement).blur();
              }
            }}
            onBlur={onCommitPageDraft}
            className={`w-12 rounded-md border bg-ink px-1 py-0.5 text-center font-mono text-paper outline-none focus:border-copper ${pageShake ? "vr-shake border-danger" : "border-line"}`}
          />
          <span className="font-mono text-muted-2">/ {numPages || "…"}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onZoom(-0.15)}
            aria-label="Zoom out"
            title="Zoom out"
            className="vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 hover:text-paper"
          >
            <Minus size={14} weight="regular" aria-hidden />
          </button>
          <input
            type="number"
            value={scaleDraft}
            aria-label="Zoom percentage"
            onChange={(e) => onScaleDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onCommitScaleDraft();
                (e.target as HTMLInputElement).blur();
              }
            }}
            onBlur={onCommitScaleDraft}
            className="w-14 rounded-md border border-line bg-ink px-1 py-0.5 text-center font-mono text-paper outline-none focus:border-copper"
          />
          <span className="font-mono text-muted-2">%</span>
          <button
            type="button"
            onClick={() => onZoom(0.15)}
            aria-label="Zoom in"
            title="Zoom in"
            className="vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 hover:text-paper"
          >
            <Plus size={14} weight="regular" aria-hidden />
          </button>
          <span className="mx-1 text-muted-2">|</span>
          <button
            type="button"
            onClick={() => onSetFit("width")}
            aria-pressed={fitMode === "width"}
            title="Fit to width"
            className={`vr-press vr-focus rounded-md px-2 py-0.5 ${fitMode === "width" ? "text-copper-hi" : "hover:text-paper"}`}
          >
            fit width
          </button>
          <button
            type="button"
            onClick={() => onSetFit("page")}
            aria-pressed={fitMode === "page"}
            title="Fit full page"
            className={`vr-press vr-focus rounded-md px-2 py-0.5 ${fitMode === "page" ? "text-copper-hi" : "hover:text-paper"}`}
          >
            fit page
          </button>
          <span className="mx-1 text-muted-2">|</span>
          <button
            type="button"
            onClick={() => onRotate(-90)}
            aria-label="Rotate left"
            className="vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 hover:text-paper"
            title="Rotate left"
          >
            <ArrowCounterClockwise size={14} weight="regular" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onRotate(90)}
            aria-label="Rotate right"
            className="vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 hover:text-paper"
            title="Rotate right"
          >
            <ArrowClockwise size={14} weight="regular" aria-hidden />
          </button>
        </div>
      </div>
      <DocumentToolbarSearch
        findBar={findBar}
        activeMode={findMode}
        onRequestFind={onRequestFind}
        onRequestReplace={onRequestReplace}
      />
    </div>
  );
}
