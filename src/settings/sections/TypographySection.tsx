import { SegmentedControl } from "@rightkit/react-shell/react";
import { SettingRow, SettingsGroup } from "@rightkit/settings-ui";
import { fontSizes } from "@rightkit/document-core/settings/appearance";
import { READING_LINE_HEIGHT } from "@rightkit/document-core/settings/readingLimits";
import { useSettings } from "@rightkit/document-core/settings/settings";
import {
  effectiveMarkdownReading,
  MARKDOWN_READING_LIMITS,
} from "@rightkit/document-core/settings/markdownReading";

/** One Markdown reading slider. A null value follows the global Typography setting (`shown` is
 *  what is in effect, null for "full width"); "Follow" clears the override. */
function MarkdownSlider({
  label,
  text,
  unit,
  digits = 0,
  limits,
  value,
  shown,
  onChange,
}: {
  label: string;
  text: string;
  unit: string;
  digits?: number;
  limits: { min: number; max: number; step: number };
  value: number | null;
  shown: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <SettingRow
      label={text}
      description={
        <span className="flex min-h-6 items-center justify-between gap-3">
          <span>
            {shown === null ? "full" : `${shown.toFixed(digits)}${unit}`}
            {value === null ? " (follows the settings above)" : ""}
          </span>
          {value !== null && (
            <button
              type="button"
              aria-label={`${label}: follow Typography`}
              onClick={() => onChange(null)}
              className="vr-press vr-focus rounded px-1.5 py-0.5 hover:bg-panel-2 hover:text-paper"
            >
              Follow Typography
            </button>
          )}
        </span>
      }
      stacked
    >
      <input
        type="range"
        aria-label={label}
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={shown ?? limits.max}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--copper)]"
      />
    </SettingRow>
  );
}

export function TypographySection() {
  const { settings, update, reset } = useSettings();
  const markdown = effectiveMarkdownReading(settings);

  return (
    <>
      <SettingsGroup title="All documents">
        <SettingRow label="Size">
          <SegmentedControl
            label="Size"
            options={fontSizes().map((s) => ({
              value: String(s.px),
              label: s.label,
              title: `${s.label} reading size (${s.px}px)`,
            }))}
            value={String(settings.fontSizePx)}
            onChange={(v) => update({ fontSizePx: Number(v) })}
          />
        </SettingRow>
        <SettingRow label="Line height" description={settings.lineHeight.toFixed(2)} stacked>
          <input
            type="range"
            aria-label="Reading line height"
            {...READING_LINE_HEIGHT}
            value={settings.lineHeight}
            // A drag fires onChange on every pixel of movement; the settings store applies each change
            // optimistically, serialises the native commits, and applyTokens skips unchanged variables.
            onChange={(e) => update({ lineHeight: Number(e.target.value) })}
            className="w-full accent-[var(--copper)]"
          />
        </SettingRow>
        <SettingRow label="Contrast">
          <SegmentedControl
            label="Contrast"
            options={[
              { value: "normal", label: "normal", title: "Normal reading contrast" },
              { value: "high", label: "high", title: "High reading contrast" },
            ]}
            value={settings.contrast}
            onChange={(v) => update({ contrast: v })}
          />
        </SettingRow>
      </SettingsGroup>

      <SettingsGroup
        title="Markdown reading"
        description="Width, size and spacing for Markdown only. Saved files do not change."
      >
        <MarkdownSlider
          label="Markdown reading width"
          text="Width"
          unit="px"
          limits={MARKDOWN_READING_LIMITS.widthPx}
          value={settings.markdownReadingWidthPx}
          shown={markdown.markdownReadingWidthPx}
          onChange={(v) => update({ markdownReadingWidthPx: v })}
        />
        <MarkdownSlider
          label="Markdown font size"
          text="Size"
          unit="px"
          limits={MARKDOWN_READING_LIMITS.fontSizePx}
          value={settings.markdownFontSizePx}
          shown={markdown.markdownFontSizePx}
          onChange={(v) => update({ markdownFontSizePx: v })}
        />
        <MarkdownSlider
          label="Markdown line spacing"
          text="Spacing"
          unit=""
          digits={2}
          limits={MARKDOWN_READING_LIMITS.lineHeight}
          value={settings.markdownLineHeight}
          shown={markdown.markdownLineHeight}
          onChange={(v) => update({ markdownLineHeight: v })}
        />
      </SettingsGroup>

      <button
        type="button"
        onClick={reset}
        className="vr-press vr-focus rounded px-2 py-1.5 font-sans text-xs text-muted-2 hover:bg-panel-2 hover:text-paper"
      >
        Reset to defaults
      </button>
    </>
  );
}
