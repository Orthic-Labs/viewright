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
  chrome: string; // window chrome: titlebar / sidebar / document bars
  chrome2: string; // elevated chrome: popovers / hover panels
  chromePaper: string; // primary text on chrome
  chromeMuted: string; // secondary text on chrome
  chromeMuted2: string; // disabled / metadata on chrome
  chromeLine: string; // chrome borders
  chromeHover: string; // chrome row hover / active wash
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
      ink: "#1A1E23", panel: "#22272D", panel2: "#262C33", paper: "#E8E3D8",
      muted: "#A39D92", muted2: "#736E66", line: "#333B43",
      primary: "#6D93C0", primaryHi: "#86ACD8", secondary: "#9DB889",
      chrome: "#0E1115", chrome2: "#151A20", chromePaper: "#F2EDE2",
      chromeMuted: "#B2ACA0", chromeMuted2: "#777065", chromeLine: "#252B32", chromeHover: "#1C232B",
    },
  },
  {
    id: "ink-copper",
    name: "Ink & Copper",
    mode: "dark",
    tokens: {
      ink: "#1B1814", panel: "#241F19", panel2: "#2C261F", paper: "#FAF8F4",
      muted: "#9A9184", muted2: "#6D655B", line: "#3A372F",
      primary: "#C46A3D", primaryHi: "#D9803F", secondary: "#9DB4A0",
      chrome: "#0F0F0E", chrome2: "#191714", chromePaper: "#FAF8F4",
      chromeMuted: "#A79F91", chromeMuted2: "#6E675E", chromeLine: "#2E2A23", chromeHover: "#241E18",
    },
  },
  {
    id: "slate-amber",
    name: "Slate & Amber",
    mode: "dark",
    tokens: {
      ink: "#1E232A", panel: "#272D35", panel2: "#303742", paper: "#E8EAED",
      muted: "#9AA2AE", muted2: "#6A7280", line: "#39414D",
      primary: "#E0A458", primaryHi: "#ECB874", secondary: "#6FA8DC",
      chrome: "#10141A", chrome2: "#181D25", chromePaper: "#F0F2F5",
      chromeMuted: "#AEB5C0", chromeMuted2: "#707987", chromeLine: "#2B333E", chromeHover: "#222936",
    },
  },
  {
    id: "obsidian-iris",
    name: "Obsidian & Iris",
    mode: "dark",
    tokens: {
      ink: "#1D1924", panel: "#28222F", panel2: "#312A3A", paper: "#ECE8F0",
      muted: "#9F97AD", muted2: "#6D6678", line: "#3B3447",
      primary: "#A78BFA", primaryHi: "#BBA4FB", secondary: "#5EC8C8",
      chrome: "#111016", chrome2: "#1A1720", chromePaper: "#F3EFF7",
      chromeMuted: "#B3ABBF", chromeMuted2: "#756D82", chromeLine: "#2D2736", chromeHover: "#241F2D",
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
      chrome: "#142337", chrome2: "#1D314A", chromePaper: "#F7F4EE",
      chromeMuted: "#C8D2DA", chromeMuted2: "#8FA1B0", chromeLine: "rgba(247, 244, 238, 0.16)", chromeHover: "#223955",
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
      chrome: "#201A15", chrome2: "#2B241D", chromePaper: "#FAF8F4",
      chromeMuted: "#C9BCAE", chromeMuted2: "#8F8275", chromeLine: "rgba(250, 248, 244, 0.14)", chromeHover: "#382B22",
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
      chrome: "#182231", chrome2: "#222F43", chromePaper: "#F5F8FC",
      chromeMuted: "#C2CCD8", chromeMuted2: "#8794A4", chromeLine: "rgba(245, 248, 252, 0.16)", chromeHover: "#2B3B55",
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
      chrome: "#251A12", chrome2: "#33251A", chromePaper: "#F8F1E4",
      chromeMuted: "#CEBEA7", chromeMuted2: "#97856E", chromeLine: "rgba(248, 241, 228, 0.16)", chromeHover: "#432F20",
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
