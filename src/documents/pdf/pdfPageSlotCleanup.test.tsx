// @vitest-environment happy-dom
//
// Focused regression test for the crash fixed in PdfViewer.tsx's `renderPage` cleanup: cleanup
// previously called `slot.replaceChildren()` then re-appended the OCR layer node by hand, mutating
// a React-owned child's parent behind React's back. React's next reconciliation of that child then
// threw `NotFoundError` from `removeChild` (`removeChildFromContainer` /
// `commitDeletionEffectsOnFiber`), crashing to ErrorBoundary — reproduced live on scanned PDFs
// (which render a `<PdfOcrLayer>` inside the page slot).
//
// This test does not boot pdf.js — the bug and its fix are pure DOM/React-reconciliation behavior,
// not PDF-specific — so it mirrors PdfViewerBody.tsx's actual slot shape (`<div data-page>` with a
// React-rendered `<PdfOcrLayer>` child) and PdfViewer.tsx's actual cleanup contract: every
// imperative (non-React) node renderPage appends lives inside one wrapper `div` appended to the
// slot, and cleanup removes only that wrapper (`layerRoot.remove()`) — never `slot.replaceChildren()`
// / `innerHTML`, and never touching the OCR layer node directly.

import { cleanup as rtlCleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PdfOcrLayer } from "./PdfOcrLayer";
import type { OcrLine } from "./pdfOcr";

const LINES: OcrLine[] = [
  { text: "Recognized text", rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.05 }, confidence: 0.9 },
];

/** Mirrors PdfViewerBody.tsx's `<div data-page>` slot: a React-owned `<PdfOcrLayer>` child, plus
 *  whatever imperative pdf.js content PdfViewer.tsx's renderPage appends alongside it. */
function PageSlot({ lines }: { lines: OcrLine[] }) {
  return (
    <div data-page={1} data-testid="slot" className="relative">
      <PdfOcrLayer lines={lines} />
    </div>
  );
}

afterEach(() => {
  rtlCleanup();
});

describe("PdfViewer page-slot cleanup (imperative wrapper, not slot.replaceChildren)", () => {
  it("removing the imperative wrapper leaves the React-owned OCR node intact and unmountable", () => {
    const { getByTestId, unmount } = render(<PageSlot lines={LINES} />);
    const slot = getByTestId("slot");

    const ocrNodeBefore = slot.querySelector(".pdfOcrLayer");
    expect(ocrNodeBefore).not.toBeNull();
    expect(slot.contains(ocrNodeBefore)).toBe(true);

    // Mirrors renderPage: one imperative wrapper holds every pdf.js-owned node (canvas, text/
    // annotation/editor layers), appended alongside — never inside — the OCR layer. The
    // "canvasWrapper" class is what makes pdf.js's Ink/Highlight `DrawLayer` strokes visible at all
    // (pdf_viewer.css only styles `<svg class="draw">`/`<svg class="highlight">` as
    // `.canvasWrapper svg{...}`) — see PdfViewer.test.tsx's dedicated test for the real renderPage.
    const layerRoot = document.createElement("div");
    layerRoot.className = "canvasWrapper";
    slot.appendChild(layerRoot);
    expect(layerRoot.className).toBe("canvasWrapper");
    const canvas = document.createElement("canvas");
    layerRoot.appendChild(canvas);
    const textDiv = document.createElement("div");
    textDiv.className = "textLayer";
    layerRoot.appendChild(textDiv);

    // Cleanup: remove only the wrapper, exactly like renderPage's `cleanup` now does.
    layerRoot.remove();

    const ocrNodeAfter = slot.querySelector(".pdfOcrLayer");
    // Same DOM node — never detached/replaced — so React's fiber tree still matches reality.
    expect(ocrNodeAfter).toBe(ocrNodeBefore);
    expect(slot.contains(ocrNodeAfter)).toBe(true);
    expect(slot.contains(layerRoot)).toBe(false);

    // React must be able to reconcile/unmount the OCR node normally afterward — this is exactly
    // what threw `NotFoundError` under the old `slot.replaceChildren()` cleanup.
    expect(() => unmount()).not.toThrow();
  });

  it("cleanup running before any imperative content exists is a no-op for the OCR node", () => {
    // A page can be scrolled out before its render ever appends anything (cleanup fires with only
    // the up-front-appended, still-empty `layerRoot` present) — must not disturb the OCR node either.
    const { getByTestId, unmount } = render(<PageSlot lines={LINES} />);
    const slot = getByTestId("slot");
    const ocrNodeBefore = slot.querySelector(".pdfOcrLayer");

    const layerRoot = document.createElement("div");
    slot.appendChild(layerRoot);
    layerRoot.remove();

    expect(slot.querySelector(".pdfOcrLayer")).toBe(ocrNodeBefore);
    expect(() => unmount()).not.toThrow();
  });
});
