import { Minus } from "@phosphor-icons/react/dist/icons/Minus";
import { Plus } from "@phosphor-icons/react/dist/icons/Plus";
import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/icons/ArrowCounterClockwise";
import { ArrowClockwise } from "@phosphor-icons/react/dist/icons/ArrowClockwise";
import { useRef, type ReactNode } from "react";
import { DocumentToolbarSearch, type DocumentSearchMode } from "../DocumentToolbarFind";
import { PDF_EDITOR_TOOLS, type PdfEditorMode } from "./pdfEditor";
import type { PdfOcrDocumentState, PdfOcrStatus } from "./usePdfOcr";
import {
  IconThumbnails,
  IconOutline,
  IconFitWidth,
  IconFitPage,
  IconEditText,
  IconAnnotateText,
  IconDraw,
  IconHighlight,
  IconImage,
} from "./toolbarIcons";

// Maps each Stage 1 annotation-editor tool (defined in pdfEditor.ts, kept dependency-free of
// React) to its toolbar icon. "none" never appears in PDF_EDITOR_TOOLS so it has no icon.
const EDITOR_TOOL_ICON: Partial<Record<PdfEditorMode, ReactNode>> = {
  freeText: <IconAnnotateText />,
  ink: <IconDraw />,
  highlight: <IconHighlight />,
  stamp: <IconImage />,
};

// Presentational PDF toolbar: panel toggles (thumbnails/outline), page box, zoom, fit, rotate, and
// (Stage 1) the annotation-editor tool switcher. All state lives in PdfViewer; this is
// props-in / callbacks-out.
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
  ocrAvailable,
  currentPageScanned,
  ocrState = "idle",
  ocrErrorMessage,
  onRecognize,
  documentOcrState,
  onRecognizeDocument,
  findBar,
  findMode,
  onRequestFind,
  onRequestReplace,
  editorMode,
  editorReady,
  editorDirty,
  onSetEditorMode,
  freeTextSize,
  onFreeTextSizeChange,
  onAddImageStamp,
  textEditActive,
  onToggleTextEdit,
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
  ocrAvailable?: boolean;
  currentPageScanned?: boolean;
  ocrState?: PdfOcrStatus;
  ocrErrorMessage?: string;
  onRecognize?: () => void;
  documentOcrState?: PdfOcrDocumentState;
  onRecognizeDocument?: () => void;
  findBar?: ReactNode;
  findMode?: DocumentSearchMode;
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
  /** Stage 1 editor tool state — "none" is the pure-viewer default (view-first invariant). */
  editorMode?: PdfEditorMode;
  editorReady?: boolean;
  editorDirty?: boolean;
  onSetEditorMode?: (mode: PdfEditorMode) => void;
  freeTextSize?: number;
  onFreeTextSizeChange?: (size: number) => void;
  onAddImageStamp?: (file: File) => undefined | Promise<boolean>;
  /** Existing-text edit mode — separate from the annotation-editor tools above (it edits source
   *  text runs via the backend, not overlaid annotations). Off by default (view-first). */
  textEditActive?: boolean;
  onToggleTextEdit?: () => void;
}) {
  const stampInputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="no-print vr-chrome vr-document-toolbar vr-document-toolbar-search-layout shrink-0 border-b border-line bg-panel-2 text-xs text-muted">
      <div className="vr-document-toolbar-main flex min-w-0 items-center justify-between gap-2 overflow-x-auto py-1.5 pl-5 pr-4">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onTogglePanel("thumbs")}
            aria-pressed={panel === "thumbs"}
            aria-label="Page thumbnails"
            className={`vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 ${panel === "thumbs" ? "text-copper-hi" : "hover:text-paper"}`}
            title="Page thumbnails"
          >
            <IconThumbnails />
          </button>
          <button
            type="button"
            onClick={() => onTogglePanel("outline")}
            disabled={!hasOutline}
            aria-pressed={panel === "outline"}
            aria-label={hasOutline ? "Outline bookmarks" : "No outline in this PDF"}
            className={`vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 ${panel === "outline" ? "text-copper-hi" : "hover:text-paper"} disabled:opacity-30`}
            title={hasOutline ? "Outline (bookmarks)" : "No outline in this PDF"}
          >
            <IconOutline />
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
            aria-label="Fit to width"
            title="Fit to width"
            className={`vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 ${fitMode === "width" ? "text-copper-hi" : "hover:text-paper"}`}
          >
            <IconFitWidth />
          </button>
          <button
            type="button"
            onClick={() => onSetFit("page")}
            aria-pressed={fitMode === "page"}
            aria-label="Fit full page"
            title="Fit full page"
            className={`vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 ${fitMode === "page" ? "text-copper-hi" : "hover:text-paper"}`}
          >
            <IconFitPage />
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
          {ocrAvailable && currentPageScanned && onRecognize && (
            <>
              <span className="mx-1 text-muted-2">|</span>
              <button
                type="button"
                onClick={onRecognize}
                disabled={ocrState === "running" || ocrState === "done"}
                aria-label={ocrState === "running" ? "Recognizing text" : "Recognize text"}
                title={ocrState === "done" ? "Text recognized" : "Recognize text"}
                className="vr-press vr-focus rounded-md px-2 py-0.5 hover:text-paper disabled:cursor-default disabled:opacity-70"
              >
                {ocrState === "running"
                  ? "Recognizing…"
                  : ocrState === "done"
                    ? "Text recognized"
                    : "Recognize text"}
              </button>
            </>
          )}
          {ocrAvailable && onRecognizeDocument && (
            <>
              <span className="mx-1 text-muted-2">|</span>
              <button
                type="button"
                onClick={onRecognizeDocument}
                disabled={
                  documentOcrState?.status === "running" || documentOcrState?.status === "done"
                }
                aria-label={
                  documentOcrState?.status === "running"
                    ? "Recognizing all scanned pages"
                    : "Recognize all scanned pages"
                }
                title="Recognize all scanned pages"
                className="vr-press vr-focus rounded-md px-2 py-0.5 hover:text-paper disabled:cursor-default disabled:opacity-70"
              >
                {documentOcrState?.status === "running"
                  ? "Recognizing all…"
                  : documentOcrState?.status === "done"
                    ? "All text recognized"
                    : documentOcrState?.status === "error"
                      ? "Retry all OCR"
                      : "Recognize all scanned pages"}
              </button>
              {documentOcrState && documentOcrState.status === "running" && (
                <span
                  role="status"
                  aria-live="polite"
                  className="whitespace-nowrap font-mono text-muted-2"
                >
                  {documentOcrState.completed}/{documentOcrState.total}
                </span>
              )}
            </>
          )}
          {onToggleTextEdit && (
            <>
              <span className="mx-1 text-muted-2">|</span>
              <button
                type="button"
                onClick={onToggleTextEdit}
                aria-pressed={!!textEditActive}
                aria-label="Edit PDF text"
                title="Edit PDF text, including recognized text"
                className={`vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 ${textEditActive ? "text-copper-hi" : "hover:text-paper"}`}
              >
                <IconEditText />
              </button>
            </>
          )}
          {onSetEditorMode && (
            <>
              <span className="mx-1 text-muted-2">|</span>
              {PDF_EDITOR_TOOLS.map((tool) => (
                <button
                  key={tool.mode}
                  type="button"
                  disabled={!editorReady}
                  onClick={() => {
                    if (tool.mode === "stamp") {
                      stampInputRef.current?.click();
                      return;
                    }
                    onSetEditorMode(editorMode === tool.mode ? "none" : tool.mode);
                  }}
                  aria-pressed={editorMode === tool.mode}
                  aria-label={tool.title}
                  title={tool.title}
                  className={`vr-press vr-focus grid place-items-center rounded-md px-2 py-0.5 disabled:opacity-30 ${editorMode === tool.mode ? "text-copper-hi" : "hover:text-paper"}`}
                >
                  {EDITOR_TOOL_ICON[tool.mode]}
                </button>
              ))}
              {editorMode === "freeText" && onFreeTextSizeChange && (
                <label className="ml-1 flex items-center gap-1 text-muted-2">
                  <span>Size</span>
                  <input
                    type="number"
                    min={6}
                    max={144}
                    step={1}
                    value={freeTextSize ?? 10}
                    aria-label="Added text size"
                    onChange={(event) => onFreeTextSizeChange(Number(event.target.value))}
                    className="w-12 rounded-md border border-line bg-ink px-1 py-0.5 text-center font-mono text-paper outline-none focus:border-copper"
                  />
                </label>
              )}
              {editorDirty && (
                <span
                  role="img"
                  className="ml-1 text-copper-hi"
                  title="Unsaved annotation edits"
                  aria-label="Unsaved annotation edits"
                >
                  ●
                </span>
              )}
              <input
                ref={stampInputRef}
                type="file"
                accept="image/*"
                // Not `hidden`/`className="hidden"` (display:none): WKWebView is known to silently
                // ignore a programmatic `.click()` on a display:none (or visibility:hidden) file
                // input — the native picker just never opens, with no error. `sr-only` keeps the
                // element visually hidden but still rendered (position:absolute, real 1px box, no
                // display:none), which WKWebView accepts.
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void onAddImageStamp?.(file);
                }}
              />
            </>
          )}
        </div>
      </div>
      {ocrErrorMessage && (
        <div role="alert" className="px-5 pb-1 text-xs text-danger">
          {ocrErrorMessage}
        </div>
      )}
      <DocumentToolbarSearch
        findBar={findBar}
        activeMode={findMode}
        onRequestFind={onRequestFind}
        onRequestReplace={onRequestReplace}
      />
    </div>
  );
}
