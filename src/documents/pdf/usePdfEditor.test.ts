// @vitest-environment happy-dom

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { usePdfEditor } from "./usePdfEditor";

type FakeManager = {
  updateMode: ReturnType<typeof vi.fn>;
  updateParams: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  removeEditListeners: ReturnType<typeof vi.fn>;
  addCommands: ReturnType<typeof vi.fn>;
  undo: ReturnType<typeof vi.fn>;
  redo: ReturnType<typeof vi.fn>;
  currentLayer: { pasteEditor: ReturnType<typeof vi.fn> } | null;
  l10n: unknown;
};

const managerState = vi.hoisted(() => {
  const instances: FakeManager[] = [];
  class FakeManagerImpl {
    readonly updateMode = vi.fn(async () => {});
    readonly updateParams = vi.fn();
    readonly destroy = vi.fn();
    readonly removeEditListeners = vi.fn();
    readonly addCommands = vi.fn();
    readonly undo = vi.fn();
    readonly redo = vi.fn();
    currentLayer: { pasteEditor: ReturnType<typeof vi.fn> } | null = null;
    l10n: unknown = null;

    constructor(..._args: unknown[]) {
      instances.push(this);
    }
  }
  return { instances, FakeManager: FakeManagerImpl };
});

vi.mock("pdfjs-dist", async (importOriginal) => {
  const actual = await importOriginal<typeof import("pdfjs-dist")>();
  return { ...actual, AnnotationEditorUIManager: managerState.FakeManager };
});

function makePdfDoc(saveDocument = vi.fn(async () => new Uint8Array([1, 2, 3]))) {
  return {
    annotationStorage: { onSetModified: null, onResetModified: null },
    saveDocument,
  } as unknown as PDFDocumentProxy;
}

function makeContainerRef() {
  return { current: document.createElement("div") };
}

afterEach(() => {
  managerState.instances.length = 0;
  vi.clearAllMocks();
});

describe("usePdfEditor", () => {
  it("does not construct a UI manager while a PDF is only being viewed", () => {
    const pdfDoc = makePdfDoc();
    const { result } = renderHook(() => usePdfEditor({ pdfDoc, containerRef: makeContainerRef() }));

    expect(managerState.instances).toHaveLength(0);
    expect(result.current.ready).toBe(false);
    expect(result.current.mode).toBe("none");
  });

  it("initializes on the first editing mode, then keeps one manager and its history across none", () => {
    const pdfDoc = makePdfDoc();
    const containerRef = makeContainerRef();
    const { result } = renderHook(() => usePdfEditor({ pdfDoc, containerRef }));

    act(() => result.current.setMode("freeText"));
    const manager = managerState.instances[0];
    expect(result.current.ready).toBe(true);
    expect(manager).toBeDefined();
    expect(manager.updateMode).toHaveBeenCalledOnce();

    act(() => result.current.setMode("none"));
    act(() => result.current.setMode("ink"));

    expect(managerState.instances).toHaveLength(1);
    expect(manager.destroy).not.toHaveBeenCalled();
    expect(manager.updateMode).toHaveBeenCalledTimes(3);
  });

  it("destroys the old manager on document change while save still uses current document", async () => {
    const firstSave = vi.fn(async () => new Uint8Array([1]));
    const secondSave = vi.fn(async () => new Uint8Array([2]));
    const first = makePdfDoc(firstSave);
    const second = makePdfDoc(secondSave);
    const containerRef = makeContainerRef();
    const { result, rerender } = renderHook(
      ({ pdfDoc }) => usePdfEditor({ pdfDoc, containerRef }),
      { initialProps: { pdfDoc: first } },
    );

    act(() => result.current.ensureReady());
    const manager = managerState.instances[0];
    expect(manager).toBeDefined();

    rerender({ pdfDoc: second });
    expect(manager.destroy).toHaveBeenCalledOnce();
    expect(result.current.ready).toBe(false);
    expect(result.current.mode).toBe("none");

    const bytes = await result.current.saveBytes();
    expect(Array.from(bytes ?? [])).toEqual([2]);
    expect(firstSave).not.toHaveBeenCalled();
    expect(secondSave).toHaveBeenCalledOnce();
  });

  it("detaches pdf.js history listeners before destroying a document manager", () => {
    const pdfDoc = makePdfDoc();
    const { result, unmount } = renderHook(() =>
      usePdfEditor({ pdfDoc, containerRef: makeContainerRef() }),
    );
    act(() => result.current.ensureReady());
    const manager = managerState.instances[0];
    expect(manager).toBeDefined();
    unmount();
    expect(manager.removeEditListeners).toHaveBeenCalledOnce();
    expect(manager.destroy).toHaveBeenCalledOnce();
  });

  it("waits briefly for the first visible page layer before adding an image stamp", async () => {
    const pdfDoc = makePdfDoc();
    const { result } = renderHook(() => usePdfEditor({ pdfDoc, containerRef: makeContainerRef() }));
    act(() => result.current.ensureReady());
    const manager = managerState.instances[0];
    const pasteEditor = vi.fn(async () => {});
    const file = new File(["image"], "stamp.png", { type: "image/png" });

    const adding = result.current.addImageStamp(file);
    await new Promise<void>((resolve) =>
      setTimeout(() => {
        manager.currentLayer = { pasteEditor };
        resolve();
      }, 0),
    );

    await expect(adding).resolves.toBe(true);
    expect(pasteEditor).toHaveBeenCalledWith(expect.objectContaining({ mode: expect.anything() }), {
      bitmapFile: file,
    });
    await waitFor(() => expect(result.current.mode).toBe("stamp"));
  });
});

it("checkpoints serialized annotations after commit", async () => {
  const resetModified = vi.fn();
  const storage = {
    onSetModified: null as (() => void) | null,
    onResetModified: null as (() => void) | null,
    resetModified,
    serializable: { hash: "saved" },
  };
  const pdfDoc = {
    annotationStorage: storage,
    saveDocument: vi.fn(async () => new Uint8Array([1])),
  } as unknown as PDFDocumentProxy;
  const { result } = renderHook(() => usePdfEditor({ pdfDoc, containerRef: makeContainerRef() }));
  act(() => result.current.ensureReady());
  act(() => storage.onSetModified?.());
  await result.current.saveBytes();
  let checkpointed = false;
  act(() => {
    checkpointed = result.current.checkpointAnnotationSave();
  });
  expect(checkpointed).toBe(true);
  expect(resetModified).toHaveBeenCalledOnce();
  expect(result.current.dirty).toBe(false);
});

it("captures pdf.js serialization normalization without accepting later edits", async () => {
  let hash = "before";
  const resetModified = vi.fn();
  const storage = {
    onSetModified: null as (() => void) | null,
    onResetModified: null as (() => void) | null,
    resetModified,
    get serializable() {
      return { hash };
    },
  };
  const pdfDoc = {
    annotationStorage: storage,
    saveDocument: vi.fn(async () => {
      hash = "normalized";
      return new Uint8Array([1]);
    }),
  } as unknown as PDFDocumentProxy;
  const { result } = renderHook(() => usePdfEditor({ pdfDoc, containerRef: makeContainerRef() }));
  act(() => result.current.ensureReady());
  act(() => storage.onSetModified?.());

  await result.current.saveBytes();

  expect(result.current.serializedAnnotationStateToken()).toBe("1:normalized");
  expect(result.current.checkpointAnnotationSave()).toBe(true);
  expect(resetModified).toHaveBeenCalledOnce();
});

it("keeps newer annotation changes made while save is in flight", async () => {
  const resetModified = vi.fn();
  let hash = "saved";
  const storage = {
    onSetModified: null as (() => void) | null,
    onResetModified: null as (() => void) | null,
    resetModified,
    get serializable() {
      return { hash };
    },
  };
  const pdfDoc = {
    annotationStorage: storage,
    saveDocument: vi.fn(async () => {
      hash = "newer";
      storage.onSetModified?.();
      return new Uint8Array([1]);
    }),
  } as unknown as PDFDocumentProxy;
  const { result } = renderHook(() => usePdfEditor({ pdfDoc, containerRef: makeContainerRef() }));
  act(() => result.current.ensureReady());
  act(() => storage.onSetModified?.());
  await result.current.saveBytes();
  expect(result.current.serializedAnnotationStateToken()).toBeNull();
  let checkpointed = true;
  act(() => {
    checkpointed = result.current.checkpointAnnotationSave();
  });
  expect(checkpointed).toBe(false);
  expect(resetModified).not.toHaveBeenCalled();
  expect(result.current.dirty).toBe(true);
});
