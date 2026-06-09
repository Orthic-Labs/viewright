import { describe, expect, it } from "vitest";
import { viewportForPreviewWidth, viewportWidthPx } from "./previewViewport";

// Locks the behavior that makes HtmlDocument's "ignore width 0" guard necessary: a HIDDEN pane
// (display:none, inactive keep-alive tab) reports container width 0, which maps to the MOBILE frame
// (a non-null width → the iframe gets a device-frame wrapper). On tab-switch-back the real wide width
// maps to DESKTOP (null → no wrapper), so the wrapper toggles and the iframe RE-PARENTS — which makes
// Chromium reload the srcdoc (scripts re-run, scroll lost). HtmlDocument therefore skips width-0
// ResizeObserver callbacks. If this mapping ever changes, revisit that guard.
describe("viewportForPreviewWidth / viewportWidthPx", () => {
  it("maps container width to a viewport; width 0 (hidden pane) picks a FRAMED viewport", () => {
    expect(viewportForPreviewWidth(0)).toBe("mobile"); // ← the trap: hidden → 0 → framed
    expect(viewportForPreviewWidth(400)).toBe("mobile");
    expect(viewportForPreviewWidth(700)).toBe("tablet");
    expect(viewportForPreviewWidth(1200)).toBe("desktop");
  });

  it("mobile/tablet are framed (non-null width → iframe wrapper); desktop is full-width (null → bare)", () => {
    expect(viewportWidthPx("mobile")).toBe(390);
    expect(viewportWidthPx("tablet")).toBe(768);
    expect(viewportWidthPx("desktop")).toBeNull();
  });
});
