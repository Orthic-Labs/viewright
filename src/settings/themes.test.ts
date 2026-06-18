import { describe, expect, it } from "vitest";
import { THEMES, type ThemeTokens } from "./themes";

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseColor(value: string, background?: Rgb): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (hex) {
    const n = Number.parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([0-9.]+)\)$/i.exec(value.trim());
  if (rgba && background) {
    const alpha = Number(rgba[4]);
    return {
      r: Number(rgba[1]) * alpha + background.r * (1 - alpha),
      g: Number(rgba[2]) * alpha + background.g * (1 - alpha),
      b: Number(rgba[3]) * alpha + background.b * (1 - alpha),
    };
  }

  throw new Error(`Unsupported theme color: ${value}`);
}

function luminance({ r, g, b }: Rgb): number {
  const linear = [r, g, b].map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground: Rgb, background: Rgb): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

describe("theme color accessibility", () => {
  it("keeps readable text tokens at WCAG AA contrast", () => {
    const tokenPairs: Array<[keyof ThemeTokens, keyof ThemeTokens]> = [
      ["paper", "ink"],
      ["paper", "panel"],
      ["paper", "panel2"],
      ["muted", "ink"],
      ["muted", "panel"],
      ["muted", "panel2"],
      ["muted2", "ink"],
      ["muted2", "panel"],
      ["muted2", "panel2"],
      ["chromePaper", "chrome"],
      ["chromePaper", "chrome2"],
      ["chromeMuted", "chrome"],
      ["chromeMuted", "chrome2"],
      ["chromeMuted2", "chrome"],
      ["chromeMuted2", "chrome2"],
      ["chromePaper", "chromeHover"],
    ];

    const failures: string[] = [];
    for (const theme of THEMES) {
      for (const [foregroundToken, backgroundToken] of tokenPairs) {
        const background = parseColor(theme.tokens[backgroundToken]);
        const foreground = parseColor(theme.tokens[foregroundToken], background);
        const ratio = contrastRatio(foreground, background);
        if (ratio < 4.5) {
          failures.push(
            `${theme.id}: ${foregroundToken} on ${backgroundToken} = ${ratio.toFixed(2)}:1`,
          );
        }
      }
    }

    expect(failures).toEqual([]);
  });
});
