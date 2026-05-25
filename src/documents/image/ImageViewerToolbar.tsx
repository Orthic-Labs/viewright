import { useEffect, useMemo, useState } from "react";
import { listSystemFonts } from "../../state/bridge";
import { cssFontFamilyForImageText, DEFAULT_IMAGE_FONT_ID, isViewRightImageFontId, VIEWRIGHT_IMAGE_FONTS } from "./imageFonts";
import type { ImageAdjustments, ExportResize, TextLayer } from "./nativeImageEdit";

export type ImageTool = "view" | "crop" | "adjust" | "text" | "resize";
type FontLoadState = "idle" | "loading" | "ready" | "failed";

let cachedSystemFonts: string[] | null = null;

async function loadCachedSystemFonts(): Promise<string[]> {
  if (cachedSystemFonts) return cachedSystemFonts;
  cachedSystemFonts = await listSystemFonts();
  return cachedSystemFonts;
}

export function ImageViewerToolbar({
  tool,
  zoomLabel,
  fitActive,
  actualActive,
  disabled,
  edited,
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
  onRotateLeft,
  onRotateRight,
  onFlipX,
  onFlipY,
  onReset,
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
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onFlipX: () => void;
  onFlipY: () => void;
  onReset: () => void;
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
          <span className="w-14 text-center text-muted-2" aria-live="polite">{zoomLabel}</span>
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

function CropPanel({
  ratio,
  onRatio,
  onApply,
  onCancel,
  onClear,
}: {
  ratio: number | null;
  onRatio: (ratio: number | null) => void;
  onApply: () => void;
  onCancel: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex items-center justify-center gap-2 border-t border-line px-3 py-2">
      <span className="text-muted-2">aspect</span>
      <select
        value={ratio ?? "free"}
        onChange={(e) => onRatio(e.target.value === "free" ? null : Number(e.target.value))}
        className="h-7 border border-line bg-ink px-2 text-paper outline-none focus:border-copper"
      >
        <option value="free">free</option>
        <option value={1}>1:1</option>
        <option value={4 / 3}>4:3</option>
        <option value={3 / 2}>3:2</option>
        <option value={16 / 9}>16:9</option>
        <option value={9 / 16}>9:16</option>
      </select>
      <ToolButton onClick={onApply} title="Apply crop">apply</ToolButton>
      <ToolButton onClick={onCancel} title="Cancel crop">cancel</ToolButton>
      <ToolButton onClick={onClear} title="Clear crop">clear</ToolButton>
    </div>
  );
}

function AdjustPanel({ adjustments, onChange }: { adjustments: ImageAdjustments; onChange: (key: keyof ImageAdjustments, value: number) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line px-3 py-2">
      <Slider label="brightness" value={adjustments.brightness} min={0} max={200} onChange={(v) => onChange("brightness", v)} />
      <Slider label="contrast" value={adjustments.contrast} min={0} max={200} onChange={(v) => onChange("contrast", v)} />
      <Slider label="saturation" value={adjustments.saturation} min={0} max={200} onChange={(v) => onChange("saturation", v)} />
      <Slider label="hue" value={adjustments.hue} min={-180} max={180} onChange={(v) => onChange("hue", v)} />
      <Slider label="gray" value={adjustments.grayscale} min={0} max={100} onChange={(v) => onChange("grayscale", v)} />
      <Slider label="sepia" value={adjustments.sepia} min={0} max={100} onChange={(v) => onChange("sepia", v)} />
      <Slider label="blur" value={adjustments.blur} min={0} max={8} step={0.25} onChange={(v) => onChange("blur", v)} />
    </div>
  );
}

function ResizePanel({ resize, onChange }: { resize: ExportResize; onChange: (resize: ExportResize) => void }) {
  const value = resize.mode === "original" ? "" : String(resize.value);
  return (
    <div className="flex items-center justify-center gap-2 border-t border-line px-3 py-2">
      <select
        value={resize.mode}
        onChange={(e) => {
          const mode = e.target.value as ExportResize["mode"];
          onChange(mode === "original" ? { mode } : { mode, value: mode === "percent" ? 100 : 1200 });
        }}
        className="h-7 border border-line bg-ink px-2 text-paper outline-none focus:border-copper"
      >
        <option value="original">original</option>
        <option value="percent">percent</option>
        <option value="width">width</option>
        <option value="height">height</option>
      </select>
      {resize.mode !== "original" && (
        <input
          type="number"
          min={resize.mode === "percent" ? 1 : 16}
          max={resize.mode === "percent" ? 800 : 32000}
          value={value}
          onChange={(e) => onChange({ mode: resize.mode, value: Number(e.target.value) || 1 })}
          className="h-7 w-24 border border-line bg-ink px-2 text-paper outline-none focus:border-copper"
        />
      )}
      <span className="text-muted-2">applied on Save / Save As</span>
    </div>
  );
}

function TextPanel({
  selected,
  onAdd,
  onPatch,
  onDelete,
}: {
  selected: TextLayer | null;
  onAdd: () => void;
  onPatch: (patch: Partial<TextLayer>) => void;
  onDelete: () => void;
}) {
  const [systemFonts, setSystemFonts] = useState<string[]>(cachedSystemFonts ?? []);
  const [fontState, setFontState] = useState<FontLoadState>(cachedSystemFonts ? "ready" : "idle");
  const selectedFont = selected?.fontFamily ?? DEFAULT_IMAGE_FONT_ID;
  const viewRightFontValue = isViewRightImageFontId(selectedFont) ? selectedFont : "";
  const systemFontValue = selected && !isViewRightImageFontId(selectedFont) ? selectedFont : "";
  const systemFontOptions = useMemo(() => {
    if (systemFontValue && !systemFonts.some((font) => font.toLocaleLowerCase() === systemFontValue.toLocaleLowerCase())) {
      return [systemFontValue, ...systemFonts];
    }
    return systemFonts;
  }, [systemFontValue, systemFonts]);

  useEffect(() => {
    let alive = true;
    if (cachedSystemFonts) return;
    setFontState("loading");
    void loadCachedSystemFonts()
      .then((fonts) => {
        if (!alive) return;
        setSystemFonts(fonts);
        setFontState("ready");
      })
      .catch(() => {
        if (alive) setFontState("failed");
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 border-t border-line px-3 py-2">
      <ToolButton onClick={onAdd} title="Add text">add</ToolButton>
      <input
        value={selected?.text ?? ""}
        disabled={!selected}
        onChange={(e) => onPatch({ text: e.target.value })}
        className="h-7 w-56 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
        placeholder="select text"
      />
      <label className="flex items-center gap-1">
        <span className="text-muted-2">font</span>
        <select
          value={viewRightFontValue}
          disabled={!selected}
          onChange={(e) => e.target.value && onPatch({ fontFamily: e.target.value })}
          className="h-7 w-36 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
          title="ViewRight fonts"
        >
          <option value="">ViewRight</option>
          {VIEWRIGHT_IMAGE_FONTS.map((font) => (
            <option key={font.id} value={font.id} style={{ fontFamily: font.stack }}>
              {font.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1">
        <span className="text-muted-2">system</span>
        <select
          value={systemFontValue}
          disabled={!selected || fontState === "loading" || fontState === "failed"}
          onChange={(e) => e.target.value && onPatch({ fontFamily: e.target.value })}
          className="h-7 w-40 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
          title="Installed system fonts"
        >
          <option value="">{systemFontLabel(fontState, systemFontOptions.length)}</option>
          {systemFontOptions.map((font) => (
            <option key={font} value={font} style={{ fontFamily: cssFontFamilyForImageText(font) }}>
              {font}
            </option>
          ))}
        </select>
      </label>
      <input
        type="color"
        value={selected?.color ?? "#ffffff"}
        disabled={!selected}
        onChange={(e) => onPatch({ color: e.target.value })}
        className="h-7 w-9 bg-transparent disabled:opacity-40"
        title="Text color"
      />
      <input
        type="number"
        min={8}
        max={240}
        value={selected?.size ?? 56}
        disabled={!selected}
        onChange={(e) => onPatch({ size: Number(e.target.value) || 56 })}
        className="h-7 w-16 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
        title="Text size"
      />
      <ToolButton active={!!selected?.bold} disabled={!selected} onClick={() => onPatch({ bold: !selected?.bold })} title="Bold">B</ToolButton>
      <ToolButton disabled={!selected} onClick={onDelete} title="Delete text">delete</ToolButton>
    </div>
  );
}

function systemFontLabel(state: FontLoadState, count: number): string {
  if (state === "loading") return "loading...";
  if (state === "failed") return "unavailable";
  return count > 0 ? "System fonts" : "System";
}

function Slider({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-20 text-right text-muted-2">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-28 accent-copper" />
      <span className="w-9 text-right text-muted-2">{Math.round(value)}</span>
    </label>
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
