import { expect, it } from "vitest";
import { viewrightAppearance } from "./appearance";
import { fontToSave, replacementFontId } from "./retiredFonts";

const stored = (fontFamily?: string) => async () => ({
  values: fontFamily === undefined ? {} : { fontFamily },
});

it("moves a saved retired font to a bundled replacement and leaves other choices alone", async () => {
  const bundled = viewrightAppearance.fonts.map((font) => font.id);
  for (const name of ["sentient", "Sentient", "switzer", "Switzer"]) {
    expect(bundled).toContain(replacementFontId(name));
  }
  expect(replacementFontId("geist")).toBeNull();
  expect(replacementFontId("constructor")).toBeNull();

  expect(await fontToSave("sentient", stored())).toBe("newsreader");
  expect(await fontToSave("switzer", stored("switzer"))).toBe("inter");
  // The default is shown before the stored document is read: a real stored choice stays.
  expect(await fontToSave("sentient", stored("geist"))).toBeNull();
});
