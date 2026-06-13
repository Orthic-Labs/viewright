import { useEffect, useMemo, useState } from "react";
import { listSystemFonts } from "../../state/bridge";
import { cssFontFamilyForImageText, DEFAULT_IMAGE_FONT_ID, isViewRightImageFontId, VIEWRIGHT_IMAGE_FONTS } from "./imageFonts";
import type { ExportResize, ImageAdjustments, TextLayer } from "./nativeImageEdit";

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
      <PanelButton onClick={onApply} title="Apply crop">apply</PanelButton>
      <PanelButton onClick={onCancel} title="Cancel crop">cancel</PanelButton>
      <PanelButton onClick={onClear} title="Clear crop">clear</PanelButton>
    </div>
  );
}

export function AdjustPanel({ adjustments, onChange }: { adjustments: ImageAdjustments; onChange: (key: keyof ImageAdjustments, value: number) => void }) {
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

export function ResizePanel({ resize, onChange }: { resize: ExportResize; onChange: (resize: ExportResize) => void }) {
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
      <PanelButton onClick={onAdd} title="Add text">add</PanelButton>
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
      <label className="flex h-7 items-center gap-1 rounded border border-line bg-ink px-1.5 text-muted-2 hover:border-copper/60" title="Text color">
        <span className="font-serif text-sm leading-none" aria-hidden="true">
          A
        </span>
        <span className="relative h-4 w-5 overflow-hidden rounded-sm border border-paper/40 bg-[conic-gradient(#fff,#ddd,#fff)]">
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
        className="h-7 w-16 border border-line bg-ink px-2 text-paper outline-none focus:border-copper disabled:opacity-40"
        title="Text size"
      />
      <PanelButton active={!!selected?.bold} disabled={!selected} onClick={() => onPatch({ bold: !selected?.bold })} title="Bold">B</PanelButton>
      <PanelButton disabled={!selected} onClick={onDelete} title="Delete text">delete</PanelButton>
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

function PanelButton({ active, disabled, onClick, title, children }: { active?: boolean; disabled?: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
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
