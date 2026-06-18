import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DEFAULT_DARK, DEFAULT_LIGHT, shade, themeById, type ThemePreset } from "./themes";
import { fontStackFor } from "./fonts";

export interface Settings {
  /** A preset id, or "auto" to follow the system. */
  themeId: string;
  customPrimary: string | null;
  customSecondary: string | null;
  /** Bundled font id or a raw system family name. */
  fontFamily: string;
  fontSizePx: number;
  sourceFontSizePx: number;
  lineHeight: number;
  contrast: "normal" | "high";
  /** Soft-wrap long lines in the text editor (Notepad's Word Wrap). */
  wordWrap: boolean;
  /** Use the platform spellchecker on document-body editing surfaces. */
  spellcheck: boolean;
  /** Reformat md/mdx/html source on save (opt-in — off by default to avoid surprise diffs). */
  formatOnSave: boolean;
  /** Restore file-backed tabs from the last desktop session. Untitled scratch buffers are always
   *  locally draft-backed so Notepad-style notes survive relaunch. */
  restoreSession: boolean;
  /** Persist the local diagnostic log (loads/errors) to localStorage. Never leaves the device; this
   *  toggle only controls whether it's written at all. Read by diagnostics.ts at event time. */
  diagnostics: boolean;
  /** Check for updates automatically while the app is running. Installs still require user action. */
  autoCheckUpdates: boolean;
  /** Hidden migration marker: older builds briefly defaulted to the copper theme. */
  brandDefaultMigrated: boolean;
  /** Hidden migration marker: app chrome moved from brand/display typography to mono UI. */
  appFontDefaultMigrated: boolean;
}

const DEFAULTS: Settings = {
  themeId: DEFAULT_LIGHT,
  customPrimary: null,
  customSecondary: null,
  fontFamily: "spline-sans-mono",
  fontSizePx: 16,
  sourceFontSizePx: 12,
  lineHeight: 1.7,
  contrast: "normal",
  wordWrap: true,
  spellcheck: true,
  formatOnSave: false,
  restoreSession: true,
  diagnostics: true,
  autoCheckUpdates: false,
  brandDefaultMigrated: true,
  appFontDefaultMigrated: true,
};

const STORE_KEY = "vr.settings.v1";

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>;
      if (
        parsed.themeId === "ink-copper" &&
        parsed.brandDefaultMigrated !== true &&
        parsed.customPrimary == null &&
        parsed.customSecondary == null
      ) {
        parsed.themeId = DEFAULT_LIGHT;
        parsed.brandDefaultMigrated = true;
      }
      // Migrate old default font to the locked brand spec.
      if (
        parsed.brandDefaultMigrated !== true ||
        !parsed.fontFamily ||
        parsed.fontFamily === "source-serif"
      ) {
        parsed.fontFamily = "sentient";
        parsed.brandDefaultMigrated = true;
      }
      // The website keeps the brand/display type. App chrome uses the mono UI font by default; document
      // reading typography is still controlled separately through --doc-font below.
      if (parsed.appFontDefaultMigrated !== true && parsed.fontFamily === "sentient") {
        parsed.fontFamily = "spline-sans-mono";
        parsed.appFontDefaultMigrated = true;
      }
      return { ...DEFAULTS, ...parsed };
    }
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

function prefersDark(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches
  );
}

export function resolveTheme(settings: Settings): ThemePreset {
  if (settings.themeId === "auto") return themeById(prefersDark() ? DEFAULT_DARK : DEFAULT_LIGHT);
  return themeById(settings.themeId);
}

function rgbChannels(color: string): string {
  const hex = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const n = Number.parseInt(hex[1], 16);
    return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
  }

  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*[0-9.]+)?\)$/i.exec(color.trim());
  if (rgb) return `${Number(rgb[1])} ${Number(rgb[2])} ${Number(rgb[3])}`;

  return "0 0 0";
}

function applySettings(settings: Settings) {
  const theme = resolveTheme(settings);
  const t = theme.tokens;
  const root = document.documentElement;

  const primary = settings.customPrimary ?? t.primary;
  const primaryHi = settings.customPrimary
    ? shade(settings.customPrimary, theme.mode === "dark" ? 0.1 : -0.1)
    : t.primaryHi;
  const secondary = settings.customSecondary ?? t.secondary;

  const vars: Record<string, string> = {
    "--ink": t.ink,
    "--ink-rgb": rgbChannels(t.ink),
    "--reader-surface": t.ink,
    "--reader-surface-rgb": rgbChannels(t.ink),
    "--reader-text": t.paper,
    "--reader-text-rgb": rgbChannels(t.paper),
    "--reader-line": t.line,
    "--panel": t.panel,
    "--panel-rgb": rgbChannels(t.panel),
    "--panel-2": t.panel2,
    "--panel-2-rgb": rgbChannels(t.panel2),
    "--paper": t.paper,
    "--paper-rgb": rgbChannels(t.paper),
    "--muted": t.muted,
    "--muted-rgb": rgbChannels(t.muted),
    "--muted-2": t.muted2,
    "--muted-2-rgb": rgbChannels(t.muted2),
    "--line": t.line,
    "--copper": primary,
    "--copper-rgb": rgbChannels(primary),
    "--copper-hi": primaryHi,
    "--copper-hi-rgb": rgbChannels(primaryHi),
    "--accent-2": secondary,
    "--accent-2-rgb": rgbChannels(secondary),
    "--danger": t.danger,
    "--danger-rgb": rgbChannels(t.danger),
    "--danger-hi": t.dangerHi,
    "--danger-hi-rgb": rgbChannels(t.dangerHi),
    "--chrome": t.chrome,
    "--chrome-rgb": rgbChannels(t.chrome),
    "--chrome-2": t.chrome2,
    "--chrome-2-rgb": rgbChannels(t.chrome2),
    "--chrome-paper": t.chromePaper,
    "--chrome-paper-rgb": rgbChannels(t.chromePaper),
    "--chrome-muted": t.chromeMuted,
    "--chrome-muted-rgb": rgbChannels(t.chromeMuted),
    "--chrome-muted-2": t.chromeMuted2,
    "--chrome-muted-2-rgb": rgbChannels(t.chromeMuted2),
    "--chrome-line": t.chromeLine,
    "--chrome-hover": t.chromeHover,
    "--chrome-hover-rgb": rgbChannels(t.chromeHover),
    "--app-font": fontStackFor(settings.fontFamily),
    "--doc-font": `"Sentient", Georgia, serif`,
    "--doc-size": `${settings.fontSizePx}px`,
    "--source-size": `${settings.sourceFontSizePx}px`,
    "--doc-leading": String(settings.lineHeight),
    "--doc-fg":
      settings.contrast === "high" ? t.paper : `color-mix(in srgb, ${t.paper} 90%, transparent)`,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.setAttribute("data-theme", theme.mode);
  // Remember the ink color so index.html can paint it before the bundle loads (no white flash).
  try {
    localStorage.setItem("vr.lastInk", t.ink);
  } catch {
    /* ignore */
  }
}

interface Ctx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load);

  useEffect(() => {
    applySettings(settings);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  }, [settings]);

  // Re-apply when the OS theme flips and we're on "auto".
  useEffect(() => {
    if (settings.themeId !== "auto" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applySettings(settings);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings]);

  const update = useCallback(
    (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })),
    [],
  );
  const reset = useCallback(() => setSettings(DEFAULTS), []);

  const value = useMemo<Ctx>(() => ({ settings, update, reset }), [settings, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): Ctx {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}
