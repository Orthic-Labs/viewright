import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const workerPath = fileURLToPath(
  new URL("../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url),
);
const workerSource = readFileSync(workerPath, "utf8");

describe("PDF.js mask memory patch", () => {
  it("uses packed mask data only on macOS while leaving image-stamp encoding enabled", () => {
    expect(workerSource).toContain(
      "isOffscreenCanvasSupported:f&&!this.parsingType3Font && !FeatureTest.platform.isMac",
    );
    expect(workerSource).toContain(
      'generateImages(e,t,n){if(!n){warn("generateImages: OffscreenCanvas is not supported, cannot save or print some annotations with images.");return null}',
    );
  });
});
