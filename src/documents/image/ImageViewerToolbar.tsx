import type { ImageAdjustments, ExportResize, TextLayer } from "./nativeImageEdit";
import { AdjustPanel, CropPanel, ResizePanel, TextPanel } from "./ImageViewerToolbarPanels";

export type ImageTool = "view" | "crop" | "adjust" | "text" | "resize";

export function ImageViewerToolbar({
  tool,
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
}: {
  tool: ImageTool;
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
}) {
  return (
    <div className="no-print flex flex-shrink-0 flex-col border-b border-line bg-panel font-mono text-xs text-muted">
      <div className="flex h-10 items-center justify-center px-3">
        <div className="flex items-center gap-1">
          <ToolButton active={fitActive} disabled={disabled} onClick={onFit} title="Fit to window">fit</ToolButton>
          <ToolButton active={actualActive} disabled={disabled} onClick={onActual} title="Actual size">100%</ToolButton>
          <Sep />
          <ToolButton disabled={disabled} onClick={onZoomOut} title="Zoom out">−</ToolButton>
          <ZoomSelect disabled={disabled} zoomLabel={zoomLabel} onZoomPreset={onZoomPreset} />
          <ToolButton disabled={disabled} onClick={onZoomIn} title="Zoom in">+</ToolButton>
          <Sep />
          <ToolButton active={tool === "crop"} disabled={disabled} onClick={() => onTool(tool === "crop" ? "view" : "crop")} title="Crop">crop</ToolButton>
          <ToolButton active={tool === "adjust"} disabled={disabled} onClick={() => onTool(tool === "adjust" ? "view" : "adjust")} title="Adjust">adjust</ToolButton>
          <ToolButton active={tool === "text"} disabled={disabled} onClick={() => onTool(tool === "text" ? "view" : "text")} title="Add text">text</ToolButton>
          <ToolButton active={tool === "resize"} disabled={disabled} onClick={() => onTool(tool === "resize" ? "view" : "resize")} title="Export size">size</ToolButton>
          <Sep />
          <ToolButton disabled={disabled} onClick={onRotateLeft} title="Rotate left">↺</ToolButton>
          <ToolButton disabled={disabled} onClick={onRotateRight} title="Rotate right">↻</ToolButton>
          <ToolButton active={flippedX} disabled={disabled} onClick={onFlipX} title="Flip horizontal">H↔</ToolButton>
          <ToolButton active={flippedY} disabled={disabled} onClick={onFlipY} title="Flip vertical">V↕</ToolButton>
          <Sep />
          <ToolButton disabled={disabled || !canUndo} onClick={onUndo} title="Undo last edit">undo</ToolButton>
          <ToolButton disabled={disabled || !canRedo} onClick={onRedo} title="Redo edit">redo</ToolButton>
          <ToolButton active={edited} disabled={disabled} onClick={onReset} title="Reset edits and view">reset</ToolButton>
        </div>
      </div>
      {tool === "crop" && <CropPanel ratio={cropRatio} onRatio={onCropRatio} onApply={onCropApply} onCancel={onCropCancel} onClear={onCropClear} />}
      {tool === "adjust" && <AdjustPanel adjustments={adjustments} onChange={onAdjustment} />}
      {tool === "text" && <TextPanel selected={selectedText} onAdd={onAddText} onPatch={onTextPatch} onDelete={onTextDelete} />}
      {tool === "resize" && <ResizePanel resize={resize} onChange={onResize} />}
    </div>
  );
}

function zoomPresetValue(label: string): string {
  const numeric = Number(label.replace("%", ""));
  if (!Number.isFinite(numeric)) return "100";
  return String(Math.max(1, Math.round(numeric)));
}

const ZOOM_PRESETS = ["25", "50", "75", "100", "125", "150", "200", "400"];

function ZoomSelect({ disabled, zoomLabel, onZoomPreset }: { disabled: boolean; zoomLabel: string; onZoomPreset: (zoom: number) => void }) {
  const value = zoomPresetValue(zoomLabel);
  return (
    <select
      aria-label="Zoom percent"
      title={`Zoom ${zoomLabel}`}
      disabled={disabled}
      value={value}
      onChange={(event) => onZoomPreset(Number(event.target.value))}
      className="vr-focus h-7 w-[4.75rem] rounded border border-line bg-ink px-1 text-center font-mono text-xs text-muted-2 disabled:cursor-not-allowed disabled:opacity-35"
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

function Sep() {
  return <span className="mx-1 h-5 w-px bg-line" />;
}

function ToolButton({ active, disabled, onClick, title, children }: { active?: boolean; disabled?: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-label={title}
      onClick={onClick}
      className={[
        "grid h-7 min-w-7 place-items-center rounded px-2 leading-none transition-colors",
        active ? "bg-copper/15 text-copper-hi" : "hover:bg-ink/60 hover:text-paper",
        disabled ? "cursor-not-allowed opacity-35 hover:bg-transparent hover:text-muted" : "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}
