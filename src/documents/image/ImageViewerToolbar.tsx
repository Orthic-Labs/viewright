import type { ImageAdjustments, ExportResize, TextLayer } from "./nativeImageEdit";
import { AdjustPanel, CropPanel, ResizePanel, TextPanel } from "./ImageViewerToolbarPanels";
import { Sep, TBtn } from "../toolbarPrimitives";

export type ImageTool = "view" | "crop" | "adjust" | "text" | "resize";

export interface ImageViewerToolbarProps {
  tool: ImageTool;
  /** Wave 2 Read mode — hides the edit capsule and tool panels; zoom/fit stay in the hero. */
  readOnly?: boolean;
  zoomLabel: string;
  fitActive: boolean;
  actualActive: boolean;
  disabled: boolean;
  edited: boolean;
  canUndo: boolean;
  canRedo: boolean;
  flippedX: boolean;
  flippedY: boolean;
  adjustments: ImageAdjustments;
  resize: ExportResize;
  cropRatio: number | null;
  selectedText: TextLayer | null;
  onTool: (tool: ImageTool) => void;
  onFit: () => void;
  onActual: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomPreset: (zoom: number) => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onFlipX: () => void;
  onFlipY: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCropRatio: (ratio: number | null) => void;
  onCropApply: () => void;
  onCropCancel: () => void;
  onCropClear: () => void;
  onAddText: () => void;
  onTextPatch: (patch: Partial<TextLayer>) => void;
  onTextDelete: () => void;
  onAdjustment: (key: keyof ImageAdjustments, value: number) => void;
  onResize: (resize: ExportResize) => void;
}

export function ImageViewerToolbar({
  tool,
  readOnly = false,
  zoomLabel,
  fitActive,
  actualActive,
  disabled,
  edited,
  canUndo,
  canRedo,
  flippedX,
  flippedY,
  adjustments,
  resize,
  cropRatio,
  selectedText,
  onTool,
  onFit,
  onActual,
  onZoomIn,
  onZoomOut,
  onZoomPreset,
  onRotateLeft,
  onRotateRight,
  onFlipX,
  onFlipY,
  onReset,
  onUndo,
  onRedo,
  onCropRatio,
  onCropApply,
  onCropCancel,
  onCropClear,
  onAddText,
  onTextPatch,
  onTextDelete,
  onAdjustment,
  onResize,
}: ImageViewerToolbarProps) {
  return (
    <div className="no-print vr-chrome vr-document-toolbar relative flex flex-shrink-0 flex-col border-b border-line bg-panel-2 text-[11px] text-muted">
      <div className="vr-document-toolbar-main flex min-h-11 items-center overflow-x-auto py-1 pl-5 pr-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-w-0 flex-1 items-center justify-center">
          <div className="vr-capsule h-[38px] gap-0.5 px-1">
            <TBtn
              round
              active={fitActive}
              disabled={disabled}
              onRun={onFit}
              title="Fit to window"
              label="fit"
              width={36}
            />
            <TBtn
              round
              active={actualActive}
              disabled={disabled}
              onRun={onActual}
              title="Actual size"
              label="100%"
              width={44}
            />
            <Sep />
            <TBtn round disabled={disabled} onRun={onZoomOut} title="Zoom out" label="-" />
            <ZoomSelect disabled={disabled} zoomLabel={zoomLabel} onZoomPreset={onZoomPreset} />
            <TBtn round disabled={disabled} onRun={onZoomIn} title="Zoom in" label="+" />
          </div>
        </div>
      </div>
      {/* Tool panels stay in-flow under the hero row — they're contextual panels, not the
          format bar. Read mode hides them with the rest of the editing surface. */}
      {!readOnly && tool === "crop" && (
        <CropPanel
          ratio={cropRatio}
          onRatio={onCropRatio}
          onApply={onCropApply}
          onCancel={onCropCancel}
          onClear={onCropClear}
        />
      )}
      {!readOnly && tool === "adjust" && (
        <AdjustPanel adjustments={adjustments} onChange={onAdjustment} />
      )}
      {!readOnly && tool === "text" && (
        <TextPanel
          selected={selectedText}
          onAdd={onAddText}
          onPatch={onTextPatch}
          onDelete={onTextDelete}
        />
      )}
      {!readOnly && tool === "resize" && <ResizePanel resize={resize} onChange={onResize} />}

      {/* Floating Edit capsule centred under the toolbar, over the image stage. */}
      {!readOnly && (
        <div className="relative z-30 h-0">
          <div data-vr-floating-bar="">
            <div className="vr-capsule h-[42px] px-1">
              <div className="vr-capsule-scroll flex items-center gap-0.5">
                <TBtn
                  round
                  active={tool === "crop"}
                  disabled={disabled}
                  onRun={() => onTool(tool === "crop" ? "view" : "crop")}
                  title="Crop"
                  label="crop"
                  width={44}
                />
                <TBtn
                  round
                  active={tool === "adjust"}
                  disabled={disabled}
                  onRun={() => onTool(tool === "adjust" ? "view" : "adjust")}
                  title="Adjust"
                  label="adjust"
                  width={54}
                />
                <TBtn
                  round
                  active={tool === "text"}
                  disabled={disabled}
                  onRun={() => onTool(tool === "text" ? "view" : "text")}
                  title="Add text"
                  label="text"
                  width={42}
                />
                <TBtn
                  round
                  active={tool === "resize"}
                  disabled={disabled}
                  onRun={() => onTool(tool === "resize" ? "view" : "resize")}
                  title="Export size"
                  label="size"
                  width={42}
                />
                <Sep />
                <TBtn
                  round
                  disabled={disabled}
                  onRun={onRotateLeft}
                  title="Rotate left"
                  label="↺"
                />
                <TBtn
                  round
                  disabled={disabled}
                  onRun={onRotateRight}
                  title="Rotate right"
                  label="↻"
                />
                <TBtn
                  round
                  active={flippedX}
                  disabled={disabled}
                  onRun={onFlipX}
                  title="Flip horizontal"
                  label="H↔"
                  width={34}
                />
                <TBtn
                  round
                  active={flippedY}
                  disabled={disabled}
                  onRun={onFlipY}
                  title="Flip vertical"
                  label="V↕"
                  width={34}
                />
                <Sep />
                <TBtn
                  round
                  disabled={disabled || !canUndo}
                  onRun={onUndo}
                  title="Undo last edit"
                  label="undo"
                  width={46}
                />
                <TBtn
                  round
                  disabled={disabled || !canRedo}
                  onRun={onRedo}
                  title="Redo edit"
                  label="redo"
                  width={42}
                />
                <TBtn
                  round
                  active={edited}
                  disabled={disabled}
                  onRun={onReset}
                  title="Reset edits and view"
                  label="reset"
                  width={48}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function zoomPresetValue(label: string): string {
  const numeric = Number(label.replace(/%/g, ""));
  if (!Number.isFinite(numeric)) return "100";
  return String(Math.max(1, Math.round(numeric)));
}

const ZOOM_PRESETS = ["25", "50", "75", "100", "125", "150", "200", "400"];

function ZoomSelect({
  disabled,
  zoomLabel,
  onZoomPreset,
}: {
  disabled: boolean;
  zoomLabel: string;
  onZoomPreset: (zoom: number) => void;
}) {
  const value = zoomPresetValue(zoomLabel);
  return (
    <select
      aria-label="Zoom percent"
      title={`Zoom ${zoomLabel}`}
      disabled={disabled}
      value={value}
      onChange={(event) => onZoomPreset(Number(event.target.value))}
      className="vr-focus h-7 w-[4.75rem] rounded-md border border-line bg-ink px-1 text-center font-mono text-xs text-muted-2 disabled:cursor-not-allowed disabled:opacity-35"
    >
      {ZOOM_PRESETS.map((preset) => (
        <option key={preset} value={preset}>
          {preset}%
        </option>
      ))}
      {!ZOOM_PRESETS.includes(value) && <option value={value}>{zoomLabel}</option>}
    </select>
  );
}
