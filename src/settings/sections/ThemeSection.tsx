import { useSettings } from "../settings";
import { THEMES, themeById } from "../themes";
import { ColorField, Section, ThemeSwatch } from "../SettingsPanelControls";

export function ThemeSection() {
  const { settings, update, reset } = useSettings();

  return (
    <>
      <Section title="Theme presets">
        <div className="grid grid-cols-3 gap-2">
          <ThemeSwatch
            active={settings.themeId === "auto"}
            onClick={() => update({ themeId: "auto" })}
            auto
          />
          {THEMES.map((t) => (
            <ThemeSwatch
              key={t.id}
              active={settings.themeId === t.id}
              onClick={() => update({ themeId: t.id })}
              themeId={t.id}
            />
          ))}
        </div>
      </Section>

      <Section title="Accent colors">
        <p className="mb-3 max-w-prose text-sm text-muted">
          Accent colors tune active states, highlights, and links while the theme keeps the app
          surfaces readable.
        </p>
        <div className="flex gap-6">
          <ColorField
            label="Primary accent"
            value={settings.customPrimary ?? activePrimary(settings.themeId)}
            onChange={(v) => update({ customPrimary: v })}
            onReset={settings.customPrimary ? () => update({ customPrimary: null }) : undefined}
          />
          <ColorField
            label="Secondary accent"
            value={settings.customSecondary ?? activeSecondary(settings.themeId)}
            onChange={(v) => update({ customSecondary: v })}
            onReset={settings.customSecondary ? () => update({ customSecondary: null }) : undefined}
          />
        </div>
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

function activePrimary(themeId: string): string {
  return themeId === "auto"
    ? themeById("viewright-paper").tokens.primary
    : themeById(themeId).tokens.primary;
}

function activeSecondary(themeId: string): string {
  return themeId === "auto"
    ? themeById("viewright-paper").tokens.secondary
    : themeById(themeId).tokens.secondary;
}
