import { describe, expect, it } from "vitest";
import { viewrightAppearance } from "./appearance";

describe("theme and brand contracts", () => {
  it("keeps Source Serif 4 selectable and valid default light/dark themes (PRODUCT.md invariant)", () => {
    expect(viewrightAppearance.fonts.some((font) => font.name === "Source Serif 4")).toBe(true);
    const ids = new Set(viewrightAppearance.themes.map((theme) => theme.id));
    expect(ids.has(viewrightAppearance.defaultLight)).toBe(true);
    expect(ids.has(viewrightAppearance.defaultDark)).toBe(true);
    for (const theme of viewrightAppearance.themes) {
      for (const [token, value] of Object.entries(theme.tokens)) {
        expect(value, `${theme.id}.${token}`).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    }
  });
});
