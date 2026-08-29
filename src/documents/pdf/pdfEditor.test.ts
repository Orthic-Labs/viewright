// @vitest-environment happy-dom

import { describe, expect, it, vi } from "vitest";
import { AnnotationEditorLayer, AnnotationEditorUIManager } from "pdfjs-dist";
import {
  createPdfEditorTextLayerAdapter,
  pushSourceCommand,
  SOURCE_TEXT_COMMAND,
  type PdfCommandManagerCommand,
  type PdfCommandManagerHost,
} from "./pdfEditor";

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

// §6.2 — pin the pdf.js command-manager runtime surface pushSourceCommand relies on. If a
// pdfjs-dist upgrade removes or renames AnnotationEditorUIManager.addCommands/undo/redo, this
// test fails before packaging rather than at first source-text edit.
//
// AnnotationEditorUIManager's constructor requires a live EventBus, GenericL10n, and
// PDFDocumentProxy (see usePdfEditor.ts) — heavier than this contract needs and orthogonal to
// what pushSourceCommand actually calls. Asserting directly on the class's own prototype pins the
// exact runtime surface without that construction cost or fragility.
describe("AnnotationEditorUIManager command-manager contract (installed pdfjs-dist)", () => {
  it("exposes addCommands, undo, and redo as callable methods", () => {
    expect(typeof AnnotationEditorUIManager.prototype.addCommands).toBe("function");
    expect(typeof AnnotationEditorUIManager.prototype.undo).toBe("function");
    expect(typeof AnnotationEditorUIManager.prototype.redo).toBe("function");
  });
});

describe("pushSourceCommand", () => {
  function fakeUiManager() {
    const calls: PdfCommandManagerCommand[] = [];
    const host: PdfCommandManagerHost = {
      addCommands: vi.fn((params: PdfCommandManagerCommand) => calls.push(params)),
      undo: vi.fn(),
      redo: vi.fn(),
    };
    return { host, calls };
  }

  it("calls addCommands with pdf.js's documented shape (§6.2), tagged with SOURCE_TEXT_COMMAND", () => {
    const { host, calls } = fakeUiManager();
    const session = {
      apply: vi.fn(),
      revert: vi.fn(),
      publish: vi.fn(),
    };

    pushSourceCommand(host, session, "the-command");

    expect(host.addCommands).toHaveBeenCalledTimes(1);
    const params = calls[0];
    expect(params.mustExec).toBe(true);
    expect(params.type).toBe(SOURCE_TEXT_COMMAND);
    expect(params.overwriteIfSameType).toBe(false);
    expect(params.keepUndo).toBe(false);
    expect(typeof params.cmd).toBe("function");
    expect(typeof params.undo).toBe("function");
    expect(typeof params.post).toBe("function");
  });

  it("routes cmd/undo/post to session.apply/revert/publish with the pushed command", () => {
    const { host, calls } = fakeUiManager();
    const session = {
      apply: vi.fn(),
      revert: vi.fn(),
      publish: vi.fn(),
    };

    pushSourceCommand(host, session, { islandId: "abc" });
    const params = calls[0];

    expect(session.apply).not.toHaveBeenCalled();
    params.cmd();
    expect(session.apply).toHaveBeenCalledWith({ islandId: "abc" });

    expect(session.revert).not.toHaveBeenCalled();
    params.undo();
    expect(session.revert).toHaveBeenCalledWith({ islandId: "abc" });

    expect(session.publish).not.toHaveBeenCalled();
    params.post?.();
    expect(session.publish).toHaveBeenCalledTimes(1);
  });
});
