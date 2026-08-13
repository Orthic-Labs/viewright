import { useEffect, useMemo, useState } from "react";
import { listSystemFonts } from "../../state/tauriBridge";
import {
  cssFontFamilyForImageText,
  DEFAULT_IMAGE_FONT_ID,
  isViewRightImageFontId,
  VIEWRIGHT_IMAGE_FONTS,
} from "./imageFonts";
import type { ExportResize, ImageAdjustments, TextLayer } from "./nativeImageEdit";
import { TBtn } from "../toolbarPrimitives";

type FontLoadState = "idle" | "loading" | "ready" | "failed";

let cachedSystemFonts: string[] | null = null;

async function loadCachedSystemFonts(): Promise<string[]> {
  if (cachedSystemFonts) return cachedSystemFonts;
  cachedSystemFonts = await listSystemFonts();
  return cachedSystemFonts;
}

export function CropPanel({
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
    <div className="flex items-center justify-center gap-2 border-t border-line bg-panel px-3 py-2">
      <span className="text-muted-2">aspect</span>
      <select
        value={ratio ?? "free"}
        onChange={(e) => onRatio(e.target.value === "free" ? null : Number(e.target.value))}
        className="vr-focus h-7 border border-line bg-ink px-2 text-paper outline-none focus:border-copper"
      >
        <option value="free">free</option>
        <option value={1}>1:1</option>
        <option value={4 / 3}>4:3</option>
        <option value={3 / 2}>3:2</option>
        <option value={16 / 9}>16:9</option>
        <option value={9 / 16}>9:16</option>
      </select>
      <TBtn onRun={onApply} title="Apply crop" label="apply" width={48} />
      <TBtn onRun={onCancel} title="Cancel crop" label="cancel" width={54} />
      <TBtn onRun={onClear} title="Clear crop" label="clear" width={48} />
    </div>
  );
}

export function AdjustPanel({
  adjustments,
  onChange,
}: {
  adjustments: ImageAdjustments;
  onChange: (key: keyof ImageAdjustments, value: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line bg-panel px-3 py-2">
      <Slider
        label="brightness"
        value={adjustments.brightness}
        min={0}
        max={200}
        onChange={(v) => onChange("brightness", v)}
      />
      <Slider
        label="contrast"
        value={adjustments.contrast}
        min={0}
        max={200}
        onChange={(v) => onChange("contrast", v)}
      />
      <Slider
        label="saturation"
        value={adjustments.saturation}
        min={0}
        max={200}
        onChange={(v) => onChange("saturation", v)}
      />
      <Slider
        label="hue"
        value={adjustments.hue}
        min={-180}
        max={180}
        onChange={(v) => onChange("hue", v)}
      />
      <Slider
        label="gray"
        value={adjustments.grayscale}
        min={0}
        max={100}
        onChange={(v) => onChange("grayscale", v)}
      />
      <Slider
        label="sepia"
        value={adjustments.sepia}
        min={0}
        max={100}
        onChange={(v) => onChange("sepia", v)}
      />
      <Slider
        label="blur"
        value={adjustments.blur}
        min={0}
        max={8}
        step={0.25}
        onChange={(v) => onChange("blur", v)}
      />
    </div>
  );
}

export function ResizePanel({
  resize,
  onChange,
}: {
  resize: ExportResize;
  onChange: (resize: ExportResize) => void;
}) {
  const value = resize.mode === "original" ? "" : String(resize.value);
  return (
    <div className="flex items-center justify-center gap-2 border-t border-line bg-panel px-3 py-2">
      <select
        value={resize.mode}
        onChange={(e) => {
          const mode = e.target.value as ExportResize["mode"];
          onChange(
            mode === "original" ? { mode } : { mode, value: mode === "percent" ? 100 : 1200 },
          );
        }}
        className="vr-focus h-7 border border-line bg-ink px-2 text-paper outline-none focus:border-copper"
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
          className="vr-focus h-7 w-24 border border-line bg-ink px-2 text-paper outline-none focus:border-copper"
        />
      )}
      <span className="text-muted-2">applied on Save / Save As</span>
    </div>
  );
}

export function TextPanel({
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
    if (
      systemFontValue &&
      !systemFonts.some((font) => font.toLocaleLowerCase() === systemFontValue.toLocaleLowerCase())
    ) {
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
    <div className="flex flex-wrap items-center justify-center gap-2 border-t border-line bg-panel px-3 py-2">
      <TBtn onRun={onAdd} title="Add text" label="add" width={38} />
      <input
        value={selected?.text ?? ""}
        disabled={!selected}
        onChange={(e) => onPatch({ text: e.target.value })}
        className="vr-focus h-7 w-56 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
        placeholder="select text"
      />
      <label className="flex items-center gap-1">
        <span className="text-muted-2">font</span>
        <select
          value={viewRightFontValue}
          disabled={!selected}
          onChange={(e) => e.target.value && onPatch({ fontFamily: e.target.value })}
          className="vr-focus h-7 w-36 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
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
          className="vr-focus h-7 w-40 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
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
      <label
        className="vr-focus flex h-7 items-center gap-2 border border-line bg-ink px-2 text-muted hover:border-copper/60 hover:text-paper"
        title="Text color"
      >
        <span className="text-[11px] leading-none" aria-hidden="true">
          color
        </span>
        <span
          className="relative h-4 w-6 overflow-hidden border border-line shadow-[inset_0_0_0_1px_rgba(0,0,0,0.24)]"
          style={{ backgroundColor: selected?.color ?? "#ffffff" }}
          aria-hidden="true"
        >
          <span className="absolute inset-0 bg-[linear-gradient(135deg,transparent_0_48%,rgba(0,0,0,.35)_48%_52%,transparent_52%)] opacity-60" />
          <input
            type="color"
            value={selected?.color ?? "#ffffff"}
            disabled={!selected}
            onChange={(e) => onPatch({ color: e.target.value })}
            className="absolute -left-1 -top-1 h-7 w-8 cursor-pointer border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Text color"
          />
        </span>
      </label>
      <input
        type="number"
        min={8}
        max={240}
        value={selected?.size ?? 56}
        disabled={!selected}
        onChange={(e) => onPatch({ size: Number(e.target.value) || 56 })}
        className="vr-focus h-7 w-16 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
        title="Text size"
      />
      <TBtn
        active={!!selected?.bold}
        disabled={!selected}
        onRun={() => onPatch({ bold: !selected?.bold })}
        title="Bold"
        label="B"
        bold
      />
      <TBtn disabled={!selected} onRun={onDelete} title="Delete text" label="delete" width={54} />
    </div>
  );
}

function systemFontLabel(state: FontLoadState, count: number): string {
  if (state === "loading") return "loading...";
  if (state === "failed") return "unavailable";
  return count > 0 ? "System fonts" : "System";
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-20 text-right text-muted-2">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-28 accent-copper"
      />
      <span className="w-9 text-right text-muted-2">{Math.round(value)}</span>
    </label>
  );
}
