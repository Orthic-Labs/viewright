import { describe, expect, it } from "vitest";
import { boundedCanvasDpr } from "./pdfShared";

describe("PDF canvas safety", () => {
  it("reduces DPR when a rendered page would exceed the pixel cap", () => {
    expect(boundedCanvasDpr({ width: 2000, height: 2000 }, 2)).toBeCloseTo(2);
    expect(boundedCanvasDpr({ width: 9000, height: 9000 }, 2)).toBeLessThan(1);
    expect(boundedCanvasDpr({ width: 1_000_000, height: 1_000_000 }, 2)).toBeLessThan(0.1);
  });
});
