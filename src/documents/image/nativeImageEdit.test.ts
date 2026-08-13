import { describe, expect, it } from "vitest";
import {
  cssFilterForAdjustments,
  exportDimensionsFor,
  hasNativeImageEdits,
  initialNativeImageEdit,
  sameNativeImageEdit,
  outputScaleForResize,
  validateExportCanvasSize,
} from "./nativeImageEdit";
import { cssFontFamilyForImageText, fontCssForImageText } from "./imageFonts";

describe("native image edit helpers", () => {
  it("compares edit states without serializing them", () => {
    const original = initialNativeImageEdit();
    expect(
      sameNativeImageEdit(original, { ...original, adjustments: { ...original.adjustments } }),
    ).toBe(true);
    expect(
      sameNativeImageEdit(original, {
        ...original,
        text: [
          {
            id: "t",
            text: "x",
            x: 0,
            y: 0,
            width: 1,
            size: 12,
            color: "#fff",
            bold: false,
            angle: 0,
          },
        ],
      }),
    ).toBe(false);
  });

  it("detects no-op edits separately from real edits", () => {
    expect(hasNativeImageEdits(initialNativeImageEdit())).toBe(false);
    expect(
      hasNativeImageEdits({
        ...initialNativeImageEdit(),
        adjustments: { ...initialNativeImageEdit().adjustments, brightness: 112 },
      }),
    ).toBe(true);
    expect(
      hasNativeImageEdits({
        ...initialNativeImageEdit(),
        crop: { x: 10, y: 10, width: 100, height: 80 },
      }),
    ).toBe(true);
    expect(
      hasNativeImageEdits({
        ...initialNativeImageEdit(),
        text: [
          {
            id: "t1",
            text: "Sale",
            x: 0.5,
            y: 0.5,
            width: 240,
            size: 64,
            color: "#ffffff",
            bold: true,
            angle: 0,
          },
        ],
      }),
    ).toBe(true);
  });

  it("serializes browser-native adjustment filters in stable order", () => {
    const edit = initialNativeImageEdit();
    edit.adjustments = {
      brightness: 115,
      contrast: 90,
      saturation: 125,
      hue: 12,
      grayscale: 20,
      sepia: 8,
      blur: 1.5,
    };
    expect(cssFilterForAdjustments(edit.adjustments)).toBe(
      "brightness(115%) contrast(90%) saturate(125%) hue-rotate(12deg) grayscale(20%) sepia(8%) blur(1.5px)",
    );
  });

  it("keeps export resize proportional and bounded", () => {
    expect(
      outputScaleForResize({ width: 4000, height: 2000 }, { mode: "percent", value: 50 }),
    ).toBe(0.5);
    expect(
      outputScaleForResize({ width: 4000, height: 2000 }, { mode: "width", value: 1000 }),
    ).toBe(0.25);
    expect(
      outputScaleForResize({ width: 4000, height: 2000 }, { mode: "height", value: 500 }),
    ).toBe(0.25);
    expect(
      exportDimensionsFor({ width: 4000, height: 2000 }, { mode: "width", value: 1000 }),
    ).toEqual({ width: 1000, height: 500 });
  });

  it("rejects export canvases above the memory safety cap", () => {
    expect(() => validateExportCanvasSize({ width: 8000, height: 8000 })).toThrow(/too large/i);
    expect(() => validateExportCanvasSize({ width: 4000, height: 3000 })).not.toThrow();
  });

  it("keeps bundled and system image text fonts distinct for canvas export", () => {
    expect(cssFontFamilyForImageText("newsreader")).toContain("Newsreader");
    expect(cssFontFamilyForImageText("Cooper Black")).toBe('"Cooper Black", system-ui, sans-serif');
    expect(fontCssForImageText("Cooper Black", 48, true)).toBe(
      '700 48px "Cooper Black", system-ui, sans-serif',
    );
  });
});
