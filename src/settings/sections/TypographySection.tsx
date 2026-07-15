import { useState } from "react";
import { BUNDLED_FONTS, FONT_SIZES } from "../fonts";
import { useSettings } from "../settings";
import { Chip, Section, Segmented } from "../SettingsPanelControls";

export function TypographySection() {
  const { settings, update, reset } = useSettings();
  const isSystemFont = !BUNDLED_FONTS.some((f) => f.id === settings.fontFamily);
  const [systemDraft, setSystemDraft] = useState(isSystemFont ? settings.fontFamily : "");

  return (
    <>
      <Section title="App font">
        <p className="mb-3 max-w-prose text-sm text-muted">
          Applies to ViewRight's interface. Rendered documents keep their own typography.
        </p>
        <div className="flex flex-wrap gap-2">
          {BUNDLED_FONTS.map((f) => (
            <Chip
              key={f.id}
              active={settings.fontFamily === f.id}
              onClick={() => update({ fontFamily: f.id })}
            >
              <span style={{ fontFamily: f.stack }}>{f.name}</span>
            </Chip>
          ))}
          <Chip
            active={isSystemFont}
            onClick={() => systemDraft && update({ fontFamily: systemDraft })}
          >
            System…
          </Chip>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            value={systemDraft}
            onChange={(e) => setSystemDraft(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && systemDraft && update({ fontFamily: systemDraft })
            }
            aria-label="System font family"
            placeholder="Type any installed font (e.g. Cascadia Code, Georgia)…"
            className="flex-1 rounded border border-line bg-ink px-2 py-1 font-mono text-xs text-paper outline-none focus:border-copper"
          />
          <button
            type="button"
            onClick={() => systemDraft && update({ fontFamily: systemDraft })}
            className="vr-press vr-focus rounded border border-line px-2 py-1 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
          >
            Apply
          </button>
        </div>
      </Section>

      <Section title="Size">
        <Segmented
          options={FONT_SIZES.map((s) => ({
            id: String(s.px),
            label: s.label,
            ariaLabel: `${s.label} reading size (${s.px}px)`,
          }))}
          value={String(settings.fontSizePx)}
          onChange={(v) => update({ fontSizePx: Number(v) })}
        />
      </Section>

      <Section title="Line height">
        <input
          type="range"
          aria-label="Reading line height"
          min={1.3}
          max={2.1}
          step={0.05}
          value={settings.lineHeight}
          // T2-2: a drag fires onChange on every pixel of movement, straight into settings' update() —
          // no local throttle needed here. applySettings now diffs unchanged CSS vars before writing
          // them, and the settings-persist effect debounces only the cross-process SQLite mirror write
          // (~400ms) while localStorage stays synchronous, so a fast drag doesn't thrash IPC or style
          // writes. Verified: this input has no other write path that could bypass that debounce.
          onChange={(e) => update({ lineHeight: Number(e.target.value) })}
          className="w-full accent-[var(--copper)]"
        />
        <div className="mt-1 font-mono text-xs text-muted-2">{settings.lineHeight.toFixed(2)}</div>
      </Section>

      <Section title="Contrast">
        <Segmented
          options={[
            { id: "normal", label: "normal", ariaLabel: "Normal reading contrast" },
            { id: "high", label: "high", ariaLabel: "High reading contrast" },
          ]}
          value={settings.contrast}
          onChange={(v) => update({ contrast: v as "normal" | "high" })}
        />
      </Section>

      <button
        type="button"
        onClick={reset}
        className="vr-press vr-focus rounded px-2 py-1.5 font-mono text-xs text-muted-2 hover:bg-panel-2 hover:text-paper"
      >
        Reset to defaults
      </button>
    </>
  );
}
