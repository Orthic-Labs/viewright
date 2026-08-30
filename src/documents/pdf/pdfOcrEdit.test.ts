import { describe, expect, it } from "vitest";
import type { OcrLine } from "./pdfOcr";
import {
  applyOcrCorrections,
  detectNearUniformBackground,
  findOcrLineAt,
  ocrLineCorrectionGeometry,
  ocrLineId,
} from "./pdfOcrEdit";

const line: OcrLine = {
  text: "Wrong total",
  rect: { x: 0.1, y: 0.2, width: 0.4, height: 0.05 },
  confidence: 0.9,
};

describe("PDF OCR correction", () => {
  it("hit-tests recognized line geometry", () => {
    expect(findOcrLineAt([line], 0.2, 0.22)).toEqual({ index: 0, line });
    expect(findOcrLineAt([line], 0.8, 0.22)).toBeNull();
  });

  it("converts normalized OCR bounds into PDF-space edit geometry", () => {
    const viewport = {
      width: 200,
      height: 400,
      convertToPdfPoint: (x: number, y: number) => [x / 2, 200 - y / 2],
    } as never;
    const geometry = ocrLineCorrectionGeometry(2, 0, line, viewport);
    expect(geometry.rect).toEqual({ x: 10, y: 150, width: 40, height: 10 });
    expect(geometry.anchor.x).toBe(10);
    expect(geometry.appearance.sizePt).toBeCloseTo(7.2);
    expect(geometry.appearance).toMatchObject({
      fontId: "source-serif-4",
      family: "Source Serif 4",
    });
    expect(geometry.lineId).toBe(ocrLineId(2, 0, line));
  });

  it("accepts a dominant uniform background while ignoring glyph pixels", () => {
    const data = new Uint8ClampedArray(100 * 4);
    for (let pixel = 0; pixel < 100; pixel += 1) {
      const value = pixel < 80 ? 248 : 10;
      data.set([value, value, value, 255], pixel * 4);
    }
    expect(detectNearUniformBackground(data)).toMatchObject({ alpha: 1 });
    expect(detectNearUniformBackground(data)?.r).toBeCloseTo(248 / 255);
  });

  it("rejects a non-uniform background", () => {
    const data = new Uint8ClampedArray(64 * 4);
    for (let pixel = 0; pixel < 64; pixel += 1) {
      data.set([pixel * 4, 255 - pixel * 4, (pixel * 11) % 255, 255], pixel * 4);
    }
    expect(detectNearUniformBackground(data)).toBeNull();
  });

  it("applies only latest visible correction text to OCR layer", () => {
    const id = ocrLineId(1, 0, line);
    const corrected = applyOcrCorrections(new Map([[1, [line]]]), [
      { kind: "correctOcrText", page: 1, lineId: id, text: "First" },
      { kind: "correctOcrText", page: 1, lineId: id, text: "Final" },
    ]);
    expect(corrected.get(1)?.[0].text).toBe("Final");
  });
});
