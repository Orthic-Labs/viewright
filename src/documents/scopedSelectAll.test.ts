// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { isEditableSelectionTarget, selectVisualLineAtPoint } from "./scopedSelectAll";

afterEach(() => {
  document.body.replaceChildren();
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
});

describe("isEditableSelectionTarget", () => {
  it("detects bare and inherited contenteditable regions", () => {
    document.body.innerHTML = `<div contenteditable><span id="child">editable</span></div>`;

    expect(isEditableSelectionTarget(document.querySelector("div"))).toBe(true);
    expect(isEditableSelectionTarget(document.querySelector("#child"))).toBe(true);
  });

  it("does not treat contenteditable=false descendants as editable", () => {
    document.body.innerHTML = `<div contenteditable><span id="child" contenteditable="false">not editable</span></div>`;

    expect(isEditableSelectionTarget(document.querySelector("#child"))).toBe(false);
  });
});

describe("selectVisualLineAtPoint", () => {
  it("selects only the visual row returned by the browser caret hit-test", () => {
    document.body.innerHTML = `<p id="line">first visual line second visual line</p>`;
    const block = document.querySelector("#line") as HTMLElement;
    const text = block.firstChild as Text;
    Object.defineProperty(block, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 40, right: 240, top: 0, bottom: 48, width: 200, height: 48 }),
    });
    Object.defineProperty(document, "caretRangeFromPoint", {
      configurable: true,
      value: (x: number) => {
        const range = document.createRange();
        range.setStart(text, x < 140 ? 0 : 17);
        return range;
      },
    });

    expect(selectVisualLineAtPoint(block, 8)).toBe(true);
    expect(window.getSelection()?.toString()).toBe("first visual line");
  });
});
