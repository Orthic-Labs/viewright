import { describe, expect, it } from "vitest";
import { bridgeScript } from "./htmlBridgeScript";

describe("bridgeScript", () => {
  it("keeps transparent-background detection intact in emitted iframe code", () => {
    const script = bridgeScript("session");

    expect(script).toContain(
      String.raw`normalized.match(/^(?:rgba|hsla)\([^)]*,\s*([\d.]+)\s*\)$/)`,
    );
    expect(script).toContain("backgroundElement = backgroundElement.parentElement");
  });

  it("carries Interactive double-click selection offsets into Safe editing", () => {
    const script = bridgeScript("session");

    expect(script).toContain("function editTextSelection(element, event)");
    expect(script).toContain("textSelection: editTextSelection(hit, event)");
    expect(script).toContain("document.caretRangeFromPoint");
  });

  it("forwards F12 and the inspect chord from the opaque Interactive frame", () => {
    const script = bridgeScript("session");

    expect(script).toContain('e.key === "F12"');
    expect(script).toContain('e.code === "KeyI"');
    expect(script).toContain("viewright:interactive-html-open-devtools");
  });

  it("keeps plain right-click native for exact-node Inspect Element", () => {
    const script = bridgeScript("session");

    expect(script).toContain("if (event.shiftKey && target)");
    expect(script).not.toContain("const isMac");
  });
});

describe("bridgeScript zoom reset", () => {
  it("resets its own zoom on request and reports the new percent back", () => {
    // The frame is opaque-origin, so the parent cannot restyle it — reset has to be a message, and
    // the frame must answer with a fresh percent or the parent's HUD would keep offering a reset
    // that already happened.
    const script = bridgeScript("session");

    expect(script).toContain("viewright:interactive-html-zoom-reset");
    expect(script).toContain("data.type === zoomResetType");
    expect(script).toContain("function setPageZoom(next)");
    expect(script).toContain("type: zoomType, sessionId, percent: Math.round(pageZoom * 100)");
  });

  it("handles Ctrl/Cmd+0 inside the frame, where the app shortcut never arrives", () => {
    const script = bridgeScript("session");

    expect(script).toContain('k === "0"');
  });

  it("scopes the reset to its own session id", () => {
    // A preview must ignore messages addressed to a different tab's session.
    expect(bridgeScript("session-a")).toContain('"session-a"');
    expect(bridgeScript("session-a")).not.toContain('"session-b"');
  });
});
