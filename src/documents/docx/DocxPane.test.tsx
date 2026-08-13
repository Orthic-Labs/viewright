// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";
import { detectBlankDocxRender } from "./docxFallback";

describe("detectBlankDocxRender", () => {
  it("returns extracted text when rendered pages are blank", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="layout-page"></div>';

    expect(detectBlankDocxRender(root, "Visible in the DOCX package")).toBe(
      "Visible in the DOCX package",
    );
  });

  it("does not show a fallback when the renderer produced page text", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="layout-page">Rendered text</div>';

    expect(detectBlankDocxRender(root, "Rendered text")).toBeNull();
  });

  it("waits for the renderer when no page has mounted yet", () => {
    const root = document.createElement("div");

    expect(detectBlankDocxRender(root, "Parsed text")).toBeNull();
  });

  it("shows extracted text for CJK documents because the vendor renderer can paint them blank", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="layout-page">装箱单</div>';

    expect(detectBlankDocxRender(root, "装箱单（Packing List）")).toBe("装箱单（Packing List）");
  });
});
