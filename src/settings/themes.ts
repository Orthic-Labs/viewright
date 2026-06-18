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
  danger: string; // destructive-action colour
  dangerHi: string; // destructive hover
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
      ink: "#111722", panel: "#1A2030", panel2: "#2D3037", paper: "#F4EFE7",
      muted: "#A39A91", muted2: "#9E9790", line: "#2D3037",
      primary: "#3B82F6", primaryHi: "#60A5FA", secondary: "#64B5F6",
      chrome: "#0B0F18", chrome2: "#111722", chromePaper: "#F4EFE7",
      chromeMuted: "#A39A91", chromeMuted2: "#9E9790", chromeLine: "#1E2535", chromeHover: "#1A2030",
      danger: "#E05050", dangerHi: "#F06060",
    },
  },
  {
    id: "ink-copper",
    name: "Ink & Copper",
    mode: "dark",
    tokens: {
      ink: "#1B1814", panel: "#241F19", panel2: "#2C261F", paper: "#FAF8F4",
      muted: "#9A9184", muted2: "#938D86", line: "#3A372F",
      primary: "#C46A3D", primaryHi: "#D9803F", secondary: "#9DB4A0",
      chrome: "#0F0F0E", chrome2: "#191714", chromePaper: "#FAF8F4",
      chromeMuted: "#A79F91", chromeMuted2: "#858078", chromeLine: "#2E2A23", chromeHover: "#241E18",
      danger: "#E05050", dangerHi: "#F06060",
    },
  },
  {
    id: "slate-amber",
    name: "Slate & Amber",
    mode: "dark",
    tokens: {
      ink: "#1E232A", panel: "#272D35", panel2: "#303742", paper: "#E8EAED",
      muted: "#9AA2AE", muted2: "#9AA0A9", line: "#39414D",
      primary: "#E0A458", primaryHi: "#ECB874", secondary: "#6FA8DC",
      chrome: "#10141A", chrome2: "#181D25", chromePaper: "#F0F2F5",
      chromeMuted: "#AEB5C0", chromeMuted2: "#7D8592", chromeLine: "#2B333E", chromeHover: "#222936",
      danger: "#E05050", dangerHi: "#F06060",
    },
  },
  {
    id: "obsidian-iris",
    name: "Obsidian & Iris",
    mode: "dark",
    tokens: {
      ink: "#1D1924", panel: "#28222F", panel2: "#312A3A", paper: "#ECE8F0",
      muted: "#9F97AD", muted2: "#97929F", line: "#3B3447",
      primary: "#A78BFA", primaryHi: "#BBA4FB", secondary: "#5EC8C8",
      chrome: "#111016", chrome2: "#1A1720", chromePaper: "#F3EFF7",
      chromeMuted: "#B3ABBF", chromeMuted2: "#857E91", chromeLine: "#2D2736", chromeHover: "#241F2D",
      danger: "#E05050", dangerHi: "#F06060",
    },
  },
  {
    id: "viewright-paper",
    name: "ViewRight Paper",
    mode: "light",
    tokens: {
      ink: "#F7F3EC", panel: "#FFFDF8", panel2: "#EDE8DF", paper: "#211C18",
      muted: "#6E665F", muted2: "#5A544D", line: "#E2DAD1",
      primary: "#0066F1", primaryHi: "#0052C2", secondary: "#1A6ED4",
      chrome: "#1B2540", chrome2: "#243050", chromePaper: "#F7F3EC",
      chromeMuted: "#BFC9D4", chromeMuted2: "#A0ABB8", chromeLine: "rgba(247, 243, 236, 0.16)", chromeHover: "#253558",
      danger: "#B3402A", dangerHi: "#D4503A",
    },
  },
  {
    id: "paper-ink",
    name: "Paper & Copper",
    mode: "light",
    tokens: {
      ink: "#FAF8F4", panel: "#FFFFFF", panel2: "#F3EFE8", paper: "#1A1814",
      muted: "#6B655B", muted2: "#716C61", line: "#E5E0D6",
      primary: "#B0653B", primaryHi: "#9D5530", secondary: "#7C8A6E",
      chrome: "#201A15", chrome2: "#2B241D", chromePaper: "#FAF8F4",
      chromeMuted: "#C9BCAE", chromeMuted2: "#968A7E", chromeLine: "rgba(250, 248, 244, 0.14)", chromeHover: "#382B22",
      danger: "#B3402A", dangerHi: "#D4503A",
    },
  },
  {
    id: "daylight-slate",
    name: "Daylight & Slate",
    mode: "light",
    tokens: {
      ink: "#FCFCFD", panel: "#FFFFFF", panel2: "#F2F4F7", paper: "#1B1F26",
      muted: "#5C6470", muted2: "#6A7079", line: "#E3E6EB",
      primary: "#2F6FEB", primaryHi: "#245BD0", secondary: "#C2603E",
      chrome: "#182231", chrome2: "#222F43", chromePaper: "#F5F8FC",
      chromeMuted: "#C2CCD8", chromeMuted2: "#8B97A7", chromeLine: "rgba(245, 248, 252, 0.16)", chromeHover: "#2B3B55",
      danger: "#B3402A", dangerHi: "#D4503A",
    },
  },
  {
    id: "parchment-sienna",
    name: "Parchment & Sienna",
    mode: "light",
    tokens: {
      ink: "#F3EDE1", panel: "#FBF7EF", panel2: "#ECE4D5", paper: "#2A2017",
      muted: "#6F6454", muted2: "#6F6555", line: "#DDD3C0",
      primary: "#A5552B", primaryHi: "#8E4622", secondary: "#4F6B5B",
      chrome: "#251A12", chrome2: "#33251A", chromePaper: "#F8F1E4",
      chromeMuted: "#CEBEA7", chromeMuted2: "#9D8C77", chromeLine: "rgba(248, 241, 228, 0.16)", chromeHover: "#432F20",
      danger: "#B3402A", dangerHi: "#D4503A",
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
  const n = Number.parseInt(m[1], 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) + 255 * amount);
  const g = clamp(((n >> 8) & 255) + 255 * amount);
  const b = clamp((n & 255) + 255 * amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}
