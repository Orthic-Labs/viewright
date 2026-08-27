// @vitest-environment happy-dom

import { describe, expect, it, vi } from "vitest";
import { AnnotationEditorLayer } from "pdfjs-dist";
import { createPdfEditorTextLayerAdapter } from "./pdfEditor";

describe("createPdfEditorTextLayerAdapter", () => {
  it("provides the .div contract AnnotationEditorLayer uses when disabling editing", () => {
    const div = document.createElement("div");
    const addEventListener = vi.spyOn(div, "addEventListener");

    const textLayer = createPdfEditorTextLayerAdapter(div);
    const uiManager = {
      viewParameters: { realScale: 1, rotation: 0 },
      registerEditorTypes: vi.fn(),
      addLayer: vi.fn(),
      combinedSignal: vi.fn(() => new AbortController().signal),
      getEditors: vi.fn(() => []),
    };
    const layer = new AnnotationEditorLayer({
      uiManager,
      pageIndex: 0,
      div: document.createElement("div"),
      structTreeLayer: null,
      accessibilityManager: undefined,
      annotationLayer: undefined,
      drawLayer: {},
      textLayer,
      viewport: {},
      l10n: {},
    } as unknown as ConstructorParameters<typeof AnnotationEditorLayer>[0]);

    expect(textLayer).not.toBe(div);
    expect(textLayer.div).toBe(div);
    expect(() => layer.disable()).not.toThrow();
    expect(addEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
      expect.objectContaining({ capture: true, signal: expect.any(AbortSignal) }),
    );
  });
});
