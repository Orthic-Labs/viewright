import { describe, expect, it } from "vitest";
import { nearestVisiblePdfPage } from "./PdfViewer";

function el(top: number, height: number, counter?: { n: number }): HTMLElement {
  return {
    getBoundingClientRect: () => {
      if (counter) counter.n += 1;
      return { top, bottom: top + height, height } as DOMRect;
    },
  } as unknown as HTMLElement;
}

describe("nearestVisiblePdfPage", () => {
  it("measures only the visible set, not every slot", () => {
    const counter = { n: 0 };
    const slots = new Map<number, HTMLElement>();
    for (let i = 1; i <= 500; i++) slots.set(i, el((i - 1) * 100, 100, counter));
    const root = el(200, 300);
    const page = nearestVisiblePdfPage(root, slots, new Set([3, 4, 5, 6]), 1);
    expect(page).toBe(4);
    expect(counter.n).toBe(4);
  });
});
