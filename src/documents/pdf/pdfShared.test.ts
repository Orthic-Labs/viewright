import { describe, expect, it } from "vitest";
import { boundedCanvasDpr, viewportRotation } from "./pdfShared";

describe("PDF canvas safety", () => {
  it("reduces DPR when a rendered page would exceed the pixel cap", () => {
    expect(boundedCanvasDpr({ width: 2000, height: 2000 }, 2)).toBeCloseTo(2);
    expect(boundedCanvasDpr({ width: 9000, height: 9000 }, 2)).toBeLessThan(1);
    expect(boundedCanvasDpr({ width: 1_000_000, height: 1_000_000 }, 2)).toBeLessThan(0.1);
  });
});

describe("PDF viewport rotation", () => {
  it("honors intrinsic PDF page rotation before applying the user's rotation", () => {
    expect(viewportRotation(180, 0)).toBe(180);
    expect(viewportRotation(180, 90)).toBe(270);
    expect(viewportRotation(270, 180)).toBe(90);
  });

  it("normalizes missing or negative rotation values", () => {
    expect(viewportRotation(undefined, 0)).toBe(0);
    expect(viewportRotation(0, -90)).toBe(270);
  });
});
