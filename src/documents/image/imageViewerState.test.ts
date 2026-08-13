import { describe, expect, it } from "vitest";
import {
  clampOffset,
  displaySizeForRotation,
  fitZoom,
  initialImageTransform,
  zoomAtPoint,
} from "./imageViewerState";

const viewport = { width: 800, height: 600 };

describe("image viewer transform helpers", () => {
  it("fits images to the viewport without upscaling past actual size", () => {
    expect(fitZoom(viewport, { width: 1600, height: 1200 }, 0)).toBeCloseTo(0.5);
    expect(fitZoom(viewport, { width: 1200, height: 800 }, 90)).toBeCloseTo(0.5);
    expect(fitZoom(viewport, { width: 200, height: 100 }, 0)).toBe(1);
  });

  it("swaps display dimensions for quarter-turn rotations", () => {
    expect(displaySizeForRotation({ width: 1200, height: 800 }, 0)).toEqual({
      width: 1200,
      height: 800,
    });
    expect(displaySizeForRotation({ width: 1200, height: 800 }, 90)).toEqual({
      width: 800,
      height: 1200,
    });
    expect(displaySizeForRotation({ width: 1200, height: 800 }, -90)).toEqual({
      width: 800,
      height: 1200,
    });
  });

  it("clamps panning to visible image bounds", () => {
    const base = { ...initialImageTransform(), zoom: 1, offsetX: 999, offsetY: -999 };
    expect(clampOffset(base, viewport, { width: 1600, height: 1200 })).toMatchObject({
      offsetX: 400,
      offsetY: -300,
    });
    expect(
      clampOffset({ ...base, zoom: 0.25 }, viewport, { width: 1600, height: 1200 }),
    ).toMatchObject({ offsetX: 0, offsetY: 0 });
  });

  it("zooms around the pointer instead of drifting from the center", () => {
    const next = zoomAtPoint(initialImageTransform(), viewport, { width: 800, height: 600 }, 2, {
      x: 600,
      y: 300,
    });

    expect(next.zoom).toBe(2);
    expect(next.offsetX).toBe(-200);
    expect(next.offsetY).toBe(0);
    expect(next.mode).toBe("free");
  });
});
