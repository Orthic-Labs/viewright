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

export interface AccentPreset {
  id: string;
  name: string;
  dark: string;
  light: string;
}

export const THEMES: ThemePreset[] = [
  {
    id: "viewright-night",
    name: "ViewRight Night",
    mode: "dark",
    tokens: {
      ink: "#111722",
      panel: "#1A2030",
      panel2: "#2D3037",
      paper: "#F4EFE7",
      muted: "#A39A91",
      muted2: "#9E9790",
      line: "#2D3037",
      primary: "#3FA3DE",
      primaryHi: "#67B6E5",
      secondary: "#3FA3DE",
      chrome: "#0B0F18",
      chrome2: "#111722",
      chromePaper: "#F4EFE7",
      chromeMuted: "#A39A91",
      chromeMuted2: "#9E9790",
      chromeLine: "#1E2535",
      chromeHover: "#1A2030",
      danger: "#E05050",
      dangerHi: "#F06060",
    },
  },
  {
    id: "ink-copper",
    name: "Ink & Copper",
    mode: "dark",
    tokens: {
      ink: "#1B1814",
      panel: "#241F19",
      panel2: "#2C261F",
      paper: "#FAF8F4",
      muted: "#9A9184",
      muted2: "#938D86",
      line: "#3A372F",
      primary: "#C46A3D",
      primaryHi: "#D9803F",
      secondary: "#9DB4A0",
      chrome: "#0F0F0E",
      chrome2: "#191714",
      chromePaper: "#FAF8F4",
      chromeMuted: "#A79F91",
      chromeMuted2: "#858078",
      chromeLine: "#2E2A23",
      chromeHover: "#241E18",
      danger: "#E05050",
      dangerHi: "#F06060",
    },
  },
  {
    id: "slate-amber",
    name: "Slate & Amber",
    mode: "dark",
    tokens: {
      ink: "#1E232A",
      panel: "#272D35",
      panel2: "#303742",
      paper: "#E8EAED",
      muted: "#9AA2AE",
      muted2: "#9AA0A9",
      line: "#39414D",
      primary: "#E0A458",
      primaryHi: "#ECB874",
      secondary: "#6FA8DC",
      chrome: "#10141A",
      chrome2: "#181D25",
      chromePaper: "#F0F2F5",
      chromeMuted: "#AEB5C0",
      chromeMuted2: "#7D8592",
      chromeLine: "#2B333E",
      chromeHover: "#222936",
      danger: "#E05050",
      dangerHi: "#F06060",
    },
  },
  {
    id: "obsidian-iris",
    name: "Obsidian & Iris",
    mode: "dark",
    tokens: {
      ink: "#211C29",
      panel: "#30283A",
      panel2: "#3B3246",
      paper: "#F1EDF4",
      muted: "#B0A7BC",
      muted2: "#AAA3B2",
      line: "#4B4158",
      primary: "#A78BFA",
      primaryHi: "#C0ACFC",
      secondary: "#67D0D0",
      chrome: "#131118",
      chrome2: "#211C29",
      chromePaper: "#F5F1F8",
      chromeMuted: "#BBB2C6",
      chromeMuted2: "#91899B",
      chromeLine: "#352E3E",
      chromeHover: "#2A2433",
      danger: "#E05050",
      dangerHi: "#F06060",
    },
  },
  {
    id: "black-grey",
    name: "Black & Grey",
    mode: "dark",
    tokens: {
      ink: "#08090B",
      panel: "#111318",
      panel2: "#1A1D23",
      paper: "#F2F3F5",
      muted: "#A3A7AF",
      muted2: "#858B95",
      line: "#292D35",
      primary: "#C7CBD2",
      primaryHi: "#E4E6EA",
      secondary: "#8A9099",
      chrome: "#030405",
      chrome2: "#08090B",
      chromePaper: "#F5F6F7",
      chromeMuted: "#A1A6AF",
      chromeMuted2: "#858B95",
      chromeLine: "#1B1E24",
      chromeHover: "#181B21",
      danger: "#E05050",
      dangerHi: "#F06060",
    },
  },
  {
    id: "viewright-paper",
    name: "ViewRight Paper",
    mode: "light",
    tokens: {
      ink: "#F7F3EC",
      panel: "#FFFDF8",
      panel2: "#EDE8DF",
      paper: "#211C18",
      muted: "#6E665F",
      muted2: "#5A544D",
      line: "#E2DAD1",
      primary: "#0C6AA5",
      primaryHi: "#095785",
      secondary: "#0C6AA5",
      chrome: "#1B2540",
      chrome2: "#243050",
      chromePaper: "#F7F3EC",
      chromeMuted: "#BFC9D4",
      chromeMuted2: "#A0ABB8",
      chromeLine: "rgba(247, 243, 236, 0.16)",
      chromeHover: "#253558",
      danger: "#B3402A",
      dangerHi: "#D4503A",
    },
  },
  {
    id: "paper-ink",
    name: "Paper & Copper",
    mode: "light",
    tokens: {
      ink: "#FAF8F4",
      panel: "#FFFFFF",
      panel2: "#F3EFE8",
      paper: "#1A1814",
      muted: "#6B655B",
      muted2: "#716C61",
      line: "#E5E0D6",
      primary: "#B0653B",
      primaryHi: "#9D5530",
      secondary: "#7C8A6E",
      chrome: "#201A15",
      chrome2: "#2B241D",
      chromePaper: "#FAF8F4",
      chromeMuted: "#C9BCAE",
      chromeMuted2: "#968A7E",
      chromeLine: "rgba(250, 248, 244, 0.14)",
      chromeHover: "#382B22",
      danger: "#B3402A",
      dangerHi: "#D4503A",
    },
  },
  {
    id: "daylight-slate",
    name: "Daylight & Slate",
    mode: "light",
    tokens: {
      ink: "#FCFCFD",
      panel: "#FFFFFF",
      panel2: "#F2F4F7",
      paper: "#1B1F26",
      muted: "#5C6470",
      muted2: "#6A7079",
      line: "#E3E6EB",
      primary: "#2F6FEB",
      primaryHi: "#245BD0",
      secondary: "#C2603E",
      chrome: "#182231",
      chrome2: "#222F43",
      chromePaper: "#F5F8FC",
      chromeMuted: "#C2CCD8",
      chromeMuted2: "#8B97A7",
      chromeLine: "rgba(245, 248, 252, 0.16)",
      chromeHover: "#2B3B55",
      danger: "#B3402A",
      dangerHi: "#D4503A",
    },
  },
  {
    id: "parchment-sienna",
    name: "Parchment & Sienna",
    mode: "light",
    tokens: {
      ink: "#F3EDE1",
      panel: "#FBF7EF",
      panel2: "#ECE4D5",
      paper: "#2A2017",
      muted: "#6F6454",
      muted2: "#6F6555",
      line: "#DDD3C0",
      primary: "#A5552B",
      primaryHi: "#8E4622",
      secondary: "#4F6B5B",
      chrome: "#251A12",
      chrome2: "#33251A",
      chromePaper: "#F8F1E4",
      chromeMuted: "#CEBEA7",
      chromeMuted2: "#9D8C77",
      chromeLine: "rgba(248, 241, 228, 0.16)",
      chromeHover: "#432F20",
      danger: "#B3402A",
      dangerHi: "#D4503A",
    },
  },
];

/** Curated surface choices. Legacy presets remain resolvable for existing saved settings. */
export const SURFACE_THEME_IDS = [
  "black-grey",
  "viewright-night",
  "ink-copper",
  "obsidian-iris",
  "viewright-paper",
  "parchment-sienna",
] as const;

export const BASE_THEME_IDS = [
  "viewright-night",
  "ink-copper",
  "obsidian-iris",
  "parchment-sienna",
] as const;

/** Each choice owns a dark- and light-body value so the same intent remains readable. */
export const ACCENT_PRESETS: AccentPreset[] = [
  { id: "blue", name: "ViewRight blue", dark: "#3FA3DE", light: "#0C6AA5" },
  { id: "copper", name: "Copper", dark: "#C46A3D", light: "#9D5530" },
  { id: "iris", name: "Iris", dark: "#A78BFA", light: "#6D4BC3" },
  { id: "amber", name: "Amber", dark: "#E0A458", light: "#87570E" },
  { id: "sienna", name: "Sienna", dark: "#D47A4A", light: "#A5552B" },
  { id: "grey", name: "Grey", dark: "#C7CBD2", light: "#535A65" },
  { id: "teal", name: "Teal", dark: "#5EC8C8", light: "#217A7A" },
  { id: "sage", name: "Sage", dark: "#9DB4A0", light: "#4F6B5B" },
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
