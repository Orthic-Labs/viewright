import type { ReactNode } from "react";
import { resolveAccentColors, resolveShellTheme, resolveTheme, useSettings } from "../settings";
import {
  ACCENT_PRESETS,
  BASE_THEME_IDS,
  DEFAULT_DARK,
  SURFACE_THEME_IDS,
  themeById,
  type AccentPreset,
} from "../themes";
import { Segmented } from "../SettingsPanelControls";
import { isMacOS } from "../../platform/macos";

const MIXED_PRESET = "black-parchment";

export function ThemeSection() {
  const { settings, update, reset } = useSettings();
  const bodyTheme = resolveTheme(settings);
  const shellTheme = resolveShellTheme(settings);
  const accents = resolveAccentColors(settings);
  const presetValue = activePreset(settings);
  const primaryId = activeAccentId(settings.primaryAccentId, accents.primary, bodyTheme.mode);
  const secondaryId = activeAccentId(settings.secondaryAccentId, accents.secondary, bodyTheme.mode);

  const selectStartingPoint = (mode: string) => {
    update({ themeId: mode === "dark" ? DEFAULT_DARK : "parchment-sienna" });
  };

  const selectPreset = (value: string) => {
    if (value === "custom") return;
    if (value === MIXED_PRESET) {
      update({
        themeId: "parchment-sienna",
        shellThemeId: "black-grey",
        bodyThemeId: "parchment-sienna",
        primaryAccentId: "blue",
        secondaryAccentId: "sage",
      });
      return;
    }
    update({ themeId: value });
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 rounded-lg border border-line bg-panel/45 p-3 sm:grid-cols-[auto_1fr]">
        <div>
          <ThemeLabel>Starting point</ThemeLabel>
          <Segmented
            options={[
              { id: "dark", label: "Dark", ariaLabel: "Dark starting point" },
              { id: "light", label: "Light", ariaLabel: "Light starting point" },
            ]}
            value={settings.themeId === "auto" ? bodyTheme.mode : themeById(settings.themeId).mode}
            onChange={selectStartingPoint}
          />
        </div>
        <div className="min-w-0">
          <ThemeLabel>Preset</ThemeLabel>
          <div className="flex items-center gap-2">
            <select
              aria-label="Theme preset"
              value={presetValue}
              onChange={(event) => selectPreset(event.target.value)}
              className="vr-focus min-w-0 flex-1 rounded-md border border-line bg-ink px-2.5 py-1.5 font-mono text-xs text-paper"
            >
              <option value="custom">Custom combination</option>
              {BASE_THEME_IDS.map((id) => (
                <option key={id} value={id}>
                  {themeById(id).name}
                </option>
              ))}
              <option value={MIXED_PRESET}>Black shell + Parchment body</option>
            </select>
            <button
              type="button"
              onClick={reset}
              className="vr-press vr-focus rounded-md border border-line px-2.5 py-1.5 font-mono text-xs text-muted hover:bg-panel hover:text-paper"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <SurfaceChoices
        title="Shell"
        hint="Sidebar and app chrome"
        selectedId={shellTheme.id}
        surface="shell"
        onSelect={(shellThemeId) => update({ shellThemeId })}
      />
      {isMacOS() && (
        <ThemeGroup title="Window material" hint="macOS shell only">
          <Segmented
            options={[
              { id: "translucent", label: "Translucent", ariaLabel: "Mac shell translucent" },
              { id: "solid", label: "Solid", ariaLabel: "Mac shell solid" },
            ]}
            value={settings.shellMaterial}
            onChange={(shellMaterial) =>
              update({ shellMaterial: shellMaterial as "solid" | "translucent" })
            }
          />
        </ThemeGroup>
      )}
      <SurfaceChoices
        title="Body"
        hint="Workspace and documents"
        selectedId={bodyTheme.id}
        surface="body"
        onSelect={(bodyThemeId) => update({ bodyThemeId })}
      />
      <AccentChoices
        title="Interface accent"
        hint="Tools, links, focus, and selection"
        selectedId={primaryId}
        mode={bodyTheme.mode}
        onSelect={(primaryAccentId) => update({ primaryAccentId, customPrimary: null })}
      />
      <AccentChoices
        title="Code accent"
        hint="Syntax and secondary status"
        selectedId={secondaryId}
        mode={bodyTheme.mode}
        onSelect={(secondaryAccentId) => update({ secondaryAccentId, customSecondary: null })}
      />
    </div>
  );
}

function SurfaceChoices({
  title,
  hint,
  selectedId,
  surface,
  onSelect,
}: {
  title: string;
  hint: string;
  selectedId: string;
  surface: "shell" | "body";
  onSelect: (id: string) => void;
}) {
  return (
    <ThemeGroup title={title} hint={hint}>
      <div className="grid grid-cols-6 gap-1.5">
        {SURFACE_THEME_IDS.map((id) => {
          const theme = themeById(id);
          const t = theme.tokens;
          const colors =
            surface === "shell" ? [t.chrome, t.chrome2, t.chromePaper] : [t.ink, t.panel2, t.paper];
          const selected = selectedId === id;
          return (
            <button
              type="button"
              key={id}
              aria-label={`${title}: ${theme.name}`}
              aria-pressed={selected}
              onClick={() => onSelect(id)}
              className={`vr-press vr-focus min-w-0 rounded-md border p-1.5 text-left transition-colors ${
                selected
                  ? "border-copper ring-1 ring-copper/35"
                  : "border-line hover:border-muted-2"
              }`}
            >
              <span className="mb-1 flex h-4 overflow-hidden rounded-sm border border-white/10">
                {colors.map((color) => (
                  <span key={color} className="flex-1" style={{ background: color }} />
                ))}
              </span>
              <span
                className={`block truncate font-mono text-[10px] ${selected ? "text-paper" : "text-muted"}`}
              >
                {surfaceName(id)}
              </span>
            </button>
          );
        })}
      </div>
    </ThemeGroup>
  );
}

function AccentChoices({
  title,
  hint,
  selectedId,
  mode,
  onSelect,
}: {
  title: string;
  hint: string;
  selectedId: string | null;
  mode: "dark" | "light";
  onSelect: (id: string) => void;
}) {
  return (
    <ThemeGroup title={title} hint={hint}>
      <div className="flex flex-wrap gap-2">
        {ACCENT_PRESETS.map((accent) => {
          const selected = selectedId === accent.id;
          return (
            <button
              type="button"
              key={accent.id}
              title={accent.name}
              aria-label={`${title}: ${accent.name}`}
              aria-pressed={selected}
              onClick={() => onSelect(accent.id)}
              className={`vr-press vr-focus h-8 w-8 rounded-md border p-1 ${
                selected ? "border-paper ring-2 ring-paper/20" : "border-line hover:border-muted-2"
              }`}
            >
              <span className="block h-full w-full rounded" style={{ background: accent[mode] }} />
            </button>
          );
        })}
      </div>
    </ThemeGroup>
  );
}

function ThemeLabel({ children }: { children: string }) {
  return (
    <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-muted-2">
      {children}
    </div>
  );
}

function ThemeGroup({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section
      data-theme-row={title}
      className="grid grid-cols-[8.75rem_minmax(0,1fr)] items-center gap-3 rounded-lg border border-line bg-panel/35 p-2.5"
    >
      <div className="min-w-0">
        <ThemeLabel>{title}</ThemeLabel>
        <span className="block text-[10px] leading-tight text-muted-2">{hint}</span>
      </div>
      {children}
    </section>
  );
}

function activePreset(settings: ReturnType<typeof useSettings>["settings"]): string {
  if (
    settings.themeId === "parchment-sienna" &&
    settings.shellThemeId === "black-grey" &&
    settings.bodyThemeId === "parchment-sienna" &&
    settings.primaryAccentId === "blue" &&
    settings.secondaryAccentId === "sage"
  ) {
    return MIXED_PRESET;
  }
  const customized =
    settings.shellThemeId != null ||
    settings.bodyThemeId != null ||
    settings.primaryAccentId != null ||
    settings.secondaryAccentId != null ||
    settings.customPrimary != null ||
    settings.customSecondary != null;
  return !customized && BASE_THEME_IDS.some((id) => id === settings.themeId)
    ? settings.themeId
    : "custom";
}

function activeAccentId(
  selectedId: string | null,
  color: string,
  mode: "dark" | "light",
): string | null {
  if (selectedId) return selectedId;
  return ACCENT_PRESETS.find((accent: AccentPreset) => accent[mode] === color)?.id ?? null;
}

function surfaceName(id: string): string {
  const names: Record<string, string> = {
    "black-grey": "Black",
    "viewright-night": "Night",
    "ink-copper": "Ink",
    "obsidian-iris": "Obsidian",
    "viewright-paper": "Paper",
    "parchment-sienna": "Parchment",
  };
  return names[id] ?? themeById(id).name;
}
