export type ThemeMode = "light" | "dark";

export interface ThemeTokens {
  ink: string; // app background (canvas)
  panel: string; // sidebar / bars
  panel2: string; // elevated surfaces (menu, modal)
  paper: string; // primary text
  muted: string; // secondary text
  muted2: string; // metadata / disabled
  line: string; // borders
  primary: string; // main accent — ribbon, buttons, active states
  primaryHi: string; // accent hover
  secondary: string; // sparing accent — inline code, links, wordmark dot
}

export interface ThemePreset {
  id: string;
  name: string;
  mode: ThemeMode;
  tokens: ThemeTokens;
}

export const THEMES: ThemePreset[] = [
  {
    id: "viewright-night",
    name: "ViewRight Night",
    mode: "dark",
    tokens: {
      ink: "#121417", panel: "#171A1E", panel2: "#1E2328", paper: "#E8E3D8",
      muted: "#A39D92", muted2: "#736E66", line: "#30373E",
      primary: "#6D93C0", primaryHi: "#86ACD8", secondary: "#9DB889",
    },
  },
  {
    id: "ink-copper",
    name: "Ink & Copper",
    mode: "dark",
    tokens: {
      ink: "#0F0F0E", panel: "#161513", panel2: "#1F1D1A", paper: "#FAF8F4",
      muted: "#7E776C", muted2: "#5B554C", line: "#3A372F",
      primary: "#C46A3D", primaryHi: "#D9803F", secondary: "#9DB4A0",
    },
  },
  {
    id: "slate-amber",
    name: "Slate & Amber",
    mode: "dark",
    tokens: {
      ink: "#14171C", panel: "#1C2027", panel2: "#252A33", paper: "#E8EAED",
      muted: "#8A909A", muted2: "#5C636E", line: "#2B313A",
      primary: "#E0A458", primaryHi: "#ECB874", secondary: "#6FA8DC",
    },
  },
  {
    id: "obsidian-iris",
    name: "Obsidian & Iris",
    mode: "dark",
    tokens: {
      ink: "#121016", panel: "#1A1720", panel2: "#231F2C", paper: "#ECE8F0",
      muted: "#8B8496", muted2: "#5F596B", line: "#2E2937",
      primary: "#A78BFA", primaryHi: "#BBA4FB", secondary: "#5EC8C8",
    },
  },
  {
    id: "viewright-paper",
    name: "ViewRight Paper",
    mode: "light",
    tokens: {
      ink: "#F7F4EE", panel: "#FBFAF7", panel2: "#EDE8DE", paper: "#222222",
      muted: "#49443F", muted2: "#6D665E", line: "rgba(34, 34, 34, 0.14)",
      primary: "#244A73", primaryHi: "#183858", secondary: "#5D8C63",
    },
  },
  {
    id: "paper-ink",
    name: "Paper & Copper",
    mode: "light",
    tokens: {
      ink: "#FAF8F4", panel: "#FFFFFF", panel2: "#F3EFE8", paper: "#1A1814",
      muted: "#6B655B", muted2: "#938C7E", line: "#E5E0D6",
      primary: "#B0653B", primaryHi: "#9D5530", secondary: "#7C8A6E",
    },
  },
  {
    id: "daylight-slate",
    name: "Daylight & Slate",
    mode: "light",
    tokens: {
      ink: "#FCFCFD", panel: "#FFFFFF", panel2: "#F2F4F7", paper: "#1B1F26",
      muted: "#5C6470", muted2: "#8B93A0", line: "#E3E6EB",
      primary: "#2F6FEB", primaryHi: "#245BD0", secondary: "#C2603E",
    },
  },
  {
    id: "parchment-sienna",
    name: "Parchment & Sienna",
    mode: "light",
    tokens: {
      ink: "#F3EDE1", panel: "#FBF7EF", panel2: "#ECE4D5", paper: "#2A2017",
      muted: "#7A6E5C", muted2: "#A99A82", line: "#DDD3C0",
      primary: "#A5552B", primaryHi: "#8E4622", secondary: "#4F6B5B",
    },
  },
];

export const DEFAULT_DARK = "viewright-night";
export const DEFAULT_LIGHT = "viewright-paper";

export function themeById(id: string): ThemePreset {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/** Shift a hex color's lightness. amount > 0 lightens, < 0 darkens. */
export function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) + 255 * amount);
  const g = clamp(((n >> 8) & 255) + 255 * amount);
  const b = clamp((n & 255) + 255 * amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}
