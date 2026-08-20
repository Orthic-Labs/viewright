// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { isPdfTypingTarget } from "./usePdfViewControls";

describe("isPdfTypingTarget", () => {
  it("accepts window-targeted keyboard events without treating them as editor input", () => {
    expect(isPdfTypingTarget(window)).toBe(false);
  });

  it("recognizes native inputs and contenteditable descendants", () => {
    const input = document.createElement("input");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const child = document.createElement("span");
    editable.append(child);

    expect(isPdfTypingTarget(input)).toBe(true);
    expect(isPdfTypingTarget(child)).toBe(true);
  });
});
