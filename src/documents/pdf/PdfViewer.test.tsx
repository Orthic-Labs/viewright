// @vitest-environment happy-dom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nearestVisiblePdfPage, PdfViewer } from "./PdfViewer";
import {
  getResourceCensus,
  heavyResourcesForDocument,
  resetResourceCensusForTests,
} from "../../app/resourceCensus";

const {
  getDocument,
  undo,
  redo,
  updateMode,
  invalidatePreview,
  previewRecompose,
  savePlan,
  retryReload,
  reloadRequired,
} = vi.hoisted(() => ({
  getDocument: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  updateMode: vi.fn(async () => {}),
  invalidatePreview: vi.fn(),
  previewRecompose: vi.fn(() => ({ invalidatePreview })),
  savePlan: vi.fn(() => ({
    retryReload,
    isReloadRequired: reloadRequired,
    hasPreservedEdits: () => false,
  })),
  retryReload: vi.fn(async () => false),
  reloadRequired: vi.fn(() => false),
}));

vi.mock("./usePdfPreviewRecompose", () => ({
  usePdfPreviewRecompose: previewRecompose,
}));
vi.mock("./usePdfSavePlan", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./usePdfSavePlan")>()),
  usePdfSavePlan: savePlan,
}));

type ObserverCallback = (entries: Array<{ target: Element; isIntersecting: boolean }>) => void;

// Stage 1 editing (usePdfEditor.ts) side-effect-imports "pdfjs-dist/web/pdf_viewer.mjs" for
// EventBus/GenericL10n, and that module's own top-level code destructures ~40 names off
// `globalThis.pdfjsLib` (see pdfjsLibGlobal.ts) — so this mock must keep the real module's full
// export surface (via importOriginal) rather than hand-listing only what PdfViewer.tsx itself uses.
vi.mock("pdfjs-dist", async (importOriginal) => {
  const actual = await importOriginal<typeof import("pdfjs-dist")>();
  return {
    ...actual,
    GlobalWorkerOptions: {},
    version: "test",
    getDocument,
    PDFDataRangeTransport: class {
      onDataRange = vi.fn();
      constructor(
        public length: number,
        public initialData: Uint8Array | null,
      ) {}
    },
    TextLayer: vi.fn(() => ({
      render: vi.fn(async () => {}),
      cancel: vi.fn(),
    })),
    AnnotationEditorUIManager: class {
      l10n = {};
      addLayer() {}
      removeLayer() {}
      destroy() {}
      updateMode = updateMode;
      addCommands() {}
      undo = undo;
      redo = redo;
    },
  };
});

function makePdfDoc() {
  return {
    numPages: 1,
    getOutline: vi.fn().mockResolvedValue(null),
    getPage: vi.fn().mockResolvedValue({
      getViewport: vi.fn().mockReturnValue({ width: 612, height: 792 }),
      cleanup: vi.fn(),
    }),
  };
}

describe("PdfViewer", () => {
  beforeEach(() => {
    resetResourceCensusForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: new Headers({ "content-length": "4" }),
        arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
      })),
    );
  });

  afterEach(() => {
    cleanup();
    delete (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("restores native page before applying the requested editor tool once", async () => {
    const pdf = { ...makePdfDoc(), numPages: 2 };
    getDocument.mockReturnValue({ promise: Promise.resolve(pdf), destroy: vi.fn() });
    const initialView = { page: 2, scale: 1.75, rotation: 90 };
    const onViewState = vi.fn();
    const action = { kind: "annotation", mode: "ink" } as const;
    const { getByRole, rerender } = render(
      <PdfViewer
        documentPath="edit.pdf"
        url="edit.pdf"
        initialView={initialView}
        initialEditingAction={action}
        onViewState={onViewState}
      />,
    );
    await waitFor(() =>
      expect(getByRole("button", { name: "Draw (ink)" }).getAttribute("aria-pressed")).toBe("true"),
    );
    expect(updateMode).toHaveBeenCalledOnce();
    expect(onViewState).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }));
    rerender(
      <PdfViewer
        documentPath="edit.pdf"
        url="edit.pdf"
        initialView={initialView}
        initialEditingAction={action}
        active={false}
      />,
    );
    expect(updateMode).toHaveBeenCalledOnce();
  });

  it("loads brokered PDF ranges and provides bundled decoders for scanned-image pages", async () => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
    const canonicalPath = String.raw`D:\docs\report.pdf`;
    const task = {
      promise: Promise.resolve(makePdfDoc()),
      destroy: vi.fn(),
      onPassword: null,
    };
    getDocument.mockReturnValue(task);

    const { unmount } = render(
      <PdfViewer documentPath={canonicalPath} url="viewright-stream://localhost/pdf-token" />,
    );

    await waitFor(() => expect(getDocument).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "viewright-stream://localhost/pdf-token",
      expect.objectContaining({
        method: "HEAD",
        signal: expect.any(AbortSignal),
        cache: "no-store",
      }),
    );
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        range: expect.anything(),
        disableRange: false,
        disableStream: true,
        wasmUrl: expect.stringContaining("/"),
        useWorkerFetch: false,
        // pdf.js's save path requires OffscreenCanvas to encode Stamp (image) annotations
        // (pdfBenchTransport.ts), so this reflects whatever the test environment actually
        // provides rather than asserting a fixed value that drifts whenever jsdom/happy-dom adds
        // (or drops) OffscreenCanvas support — what this test verifies is that PdfViewer forwards
        // it through to pdf.js unchanged, not what any particular environment happens to support.
        isOffscreenCanvasSupported: typeof OffscreenCanvas !== "undefined",
        isImageDecoderSupported: false,
      }),
    );
    await waitFor(() => expect(getResourceCensus().byKind["pdf-document"]).toBe(1));
    expect(heavyResourcesForDocument(canonicalPath)).toBe(2);
    expect(heavyResourcesForDocument("viewright-stream://localhost/pdf-token")).toBe(0);
    unmount();
    expect(task.destroy).toHaveBeenCalledOnce();
    expect(heavyResourcesForDocument(canonicalPath)).toBe(0);
  });

  it("measures only observer-visible page slots when choosing the current page", () => {
    const root = {
      getBoundingClientRect: () => ({ top: 0, bottom: 100, height: 100 }),
    } as HTMLElement;
    const slots = new Map<number, HTMLElement>();
    const reads = new Map<number, ReturnType<typeof vi.fn>>();
    for (let page = 1; page <= 50; page += 1) {
      const getBoundingClientRect = vi.fn(() => ({
        top: page * 100,
        bottom: page * 100 + 90,
        height: 90,
      }));
      reads.set(page, getBoundingClientRect);
      slots.set(page, { getBoundingClientRect } as unknown as HTMLElement);
    }

    expect(nearestVisiblePdfPage(root, slots, new Set([1, 2]), 1)).toBe(1);
    expect(reads.get(1)).toHaveBeenCalledOnce();
    expect(reads.get(2)).toHaveBeenCalledOnce();
    expect(reads.get(3)).not.toHaveBeenCalled();
    expect(reads.get(50)).not.toHaveBeenCalled();
  });

  it("adds the PDF page's intrinsic rotation to ViewRight's user rotation", async () => {
    const getViewport = vi.fn().mockReturnValue({ width: 612, height: 792 });
    const renderPage = vi.fn().mockReturnValue({ promise: Promise.resolve(), cancel: vi.fn() });
    const page = {
      rotate: 180,
      getViewport,
      render: renderPage,
      cleanup: vi.fn(),
      streamTextContent: vi.fn(() => ({})),
    };
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getOutline: vi.fn().mockResolvedValue(null),
        getPage: vi.fn().mockResolvedValue(page),
      }),
      destroy: vi.fn(),
      onPassword: null,
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (this: unknown, cb: ObserverCallback) {
        return {
          observe: (target: Element) => cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );

    render(
      <PdfViewer
        documentPath="D:\\docs\\rotated.pdf"
        url="viewright-stream://localhost/rotated-pdf"
      />,
    );

    await waitFor(() =>
      expect(getViewport).toHaveBeenCalledWith(expect.objectContaining({ rotation: 180 })),
    );
    expect(renderPage).toHaveBeenCalled();
  });

  it("gives renderPage's imperative wrapper the canvasWrapper class pdf.js's ink/highlight rules need", async () => {
    // pdf_viewer.css only styles Ink/Highlight `DrawLayer` strokes (`<svg class="draw">` /
    // `<svg class="highlight">`) via `.canvasWrapper svg{...}` descendant rules — unstyled, an svg
    // defaults to `position: static` and paints nothing visible at its stroke coordinates. Without
    // this class on renderPage's imperative wrapper, ink/highlight annotations were created (editor
    // commits, document goes "unsaved") but stayed completely invisible.
    const getViewport = vi.fn().mockReturnValue({ width: 612, height: 792 });
    const renderPage = vi.fn().mockReturnValue({ promise: Promise.resolve(), cancel: vi.fn() });
    const page = {
      rotate: 0,
      getViewport,
      render: renderPage,
      cleanup: vi.fn(),
      streamTextContent: vi.fn(() => ({})),
    };
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getOutline: vi.fn().mockResolvedValue(null),
        getPage: vi.fn().mockResolvedValue(page),
      }),
      destroy: vi.fn(),
      onPassword: null,
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (this: unknown, cb: ObserverCallback) {
        return {
          observe: (target: Element) => cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );

    const { container } = render(
      <PdfViewer documentPath="D:\\docs\\ink.pdf" url="viewright-stream://localhost/ink-pdf" />,
    );

    await waitFor(() => {
      const slot = container.querySelector('[data-page="1"]');
      expect(slot?.querySelector(".canvasWrapper")).not.toBeNull();
    });
  });
  it("serializes page rasters, releases decoded images after viewing & zeroes detached canvases", async () => {
    let finishFirst!: () => void;
    const firstPaint = new Promise<void>((resolve) => {
      finishFirst = resolve;
    });
    const viewport = { width: 612, height: 792, clone: () => viewport };
    const pages = [firstPaint, Promise.resolve()].map((promise) => ({
      rotate: 0,
      getViewport: vi.fn(() => viewport),
      render: vi.fn(() => ({ promise, cancel: vi.fn() })),
      streamTextContent: vi.fn(() => ({})),
      getAnnotations: vi.fn(async () => []),
      cleanup: vi.fn(),
    }));
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getOutline: vi.fn(async () => null),
        getPage: vi.fn(async (n: number) => pages[n - 1]),
      }),
      destroy: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (_cb: ObserverCallback) {
        return {
          observe: (target: Element) => _cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );
    const { container, unmount } = render(<PdfViewer documentPath="memory.pdf" url="memory.pdf" />);
    await waitFor(() => expect(pages[0].render).toHaveBeenCalled());
    expect(pages[1].render).not.toHaveBeenCalled();
    // pdf.js defers cleanup while rendering; serialized decoding is asserted above.
    finishFirst();
    await waitFor(() => expect(pages[1].cleanup).toHaveBeenCalled());
    expect(pages[0].cleanup).toHaveBeenCalled();
    const canvases = [...container.querySelectorAll("canvas")];
    expect(canvases.length).toBe(2);
    expect(canvases.every((canvas) => canvas.width > 0)).toBe(true);
    expect(container.querySelector(".annotationEditorLayer")).toBeNull();
    unmount();
    expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true);
  });

  it("never starts queued editor rasters after deactivation", async () => {
    let finishFirst!: () => void;
    const firstPaint = new Promise<void>((resolve) => {
      finishFirst = resolve;
    });
    const viewport = { width: 612, height: 792, clone: () => viewport };
    const pages = [firstPaint, Promise.resolve()].map((promise) => ({
      rotate: 0,
      getViewport: vi.fn(() => viewport),
      render: vi.fn(() => ({ promise, cancel: vi.fn() })),
      streamTextContent: vi.fn(() => ({})),
      getAnnotations: vi.fn(async () => []),
      cleanup: vi.fn(),
    }));
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getOutline: vi.fn(async () => null),
        getPage: vi.fn(async (n: number) => pages[n - 1]),
      }),
      destroy: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (cb: ObserverCallback) {
        return {
          observe: (target: Element) => cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );
    const action = { kind: "annotation", mode: "freetext" } as const;
    const { container, rerender } = render(
      <PdfViewer documentPath="queued.pdf" url="queued.pdf" initialEditingAction={action} />,
    );
    await waitFor(() => expect(pages[0].render).toHaveBeenCalled());
    await waitFor(() => expect(updateMode).toHaveBeenCalled());
    rerender(
      <PdfViewer
        documentPath="queued.pdf"
        url="queued.pdf"
        initialEditingAction={action}
        active={false}
      />,
    );
    finishFirst();
    // Drain render/layer promises before checking the inactive allocation boundary.
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(pages[1].render).not.toHaveBeenCalled();
    expect([...container.querySelectorAll("canvas")].every((canvas) => canvas.width === 0)).toBe(
      true,
    );
    rerender(
      <PdfViewer documentPath="queued.pdf" url="queued.pdf" initialEditingAction={action} active />,
    );
    await waitFor(() => expect(pages[1].render).toHaveBeenCalled());
  });

  it("suspends inactive pure-view rasters & restores the current page on activation", async () => {
    const viewport = { width: 612, height: 792, clone: () => viewport };
    const renderPage = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
    const page = {
      rotate: 0,
      getViewport: vi.fn(() => viewport),
      render: renderPage,
      streamTextContent: vi.fn(() => ({})),
      getAnnotations: vi.fn(async () => []),
      cleanup: vi.fn(),
    };
    const task = {
      promise: Promise.resolve({
        numPages: 1,
        getOutline: vi.fn(async () => null),
        getPage: vi.fn(async () => page),
      }),
      destroy: vi.fn(),
    };
    getDocument.mockReturnValue(task);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (cb: ObserverCallback) {
        return {
          observe: (target: Element) => cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );

    const { container, rerender } = render(
      <PdfViewer documentPath="inactive.pdf" url="inactive.pdf" active={false} />,
    );
    await waitFor(() => expect(container.querySelector('[data-page="1"]')).not.toBeNull());
    expect(renderPage).not.toHaveBeenCalled();

    rerender(<PdfViewer documentPath="inactive.pdf" url="inactive.pdf" active />);
    await waitFor(() => expect(renderPage).toHaveBeenCalledOnce());
    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect(canvas?.width).toBeGreaterThan(0);

    rerender(<PdfViewer documentPath="inactive.pdf" url="inactive.pdf" active={false} />);
    await waitFor(() => expect(canvas?.width).toBe(0));
    expect(renderPage).toHaveBeenCalledOnce();

    rerender(<PdfViewer documentPath="inactive.pdf" url="inactive.pdf" active />);
    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(2));
    const restoredCanvas = container.querySelector("canvas");
    expect(restoredCanvas?.width).toBeGreaterThan(0);
  });

  it("keeps initialized editor layers across inactive switches", async () => {
    const viewport = { width: 612, height: 792, clone: () => viewport };
    const renderPage = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
    const page = {
      rotate: 0,
      getViewport: vi.fn(() => viewport),
      render: renderPage,
      streamTextContent: vi.fn(() => ({})),
      getAnnotations: vi.fn(async () => []),
      cleanup: vi.fn(),
    };
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getOutline: vi.fn(async () => null),
        getPage: vi.fn(async () => page),
      }),
      destroy: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (cb: ObserverCallback) {
        return {
          observe: (target: Element) => cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );

    const { container, rerender } = render(
      <PdfViewer documentPath="editor.pdf" url="editor.pdf" active />,
    );
    await waitFor(() => expect(renderPage).toHaveBeenCalledOnce());
    const canvas = container.querySelector("canvas");
    expect(canvas?.width).toBeGreaterThan(0);

    container.querySelector<HTMLButtonElement>('[aria-label="Add text"]')?.click();
    await waitFor(() =>
      expect(container.querySelector<HTMLButtonElement>('[aria-label="Add text"]')?.disabled).toBe(
        false,
      ),
    );
    await waitFor(() =>
      expect(
        container
          .querySelector<HTMLButtonElement>('[aria-label="Add text"]')
          ?.getAttribute("aria-pressed"),
      ).toBe("true"),
    );
    window.dispatchEvent(new Event("viewright:undo"));
    window.dispatchEvent(new Event("viewright:redo"));
    expect(undo).toHaveBeenCalledOnce();
    expect(redo).toHaveBeenCalledOnce();
    const renderCountAfterEditorInit = renderPage.mock.calls.length;

    rerender(<PdfViewer documentPath="editor.pdf" url="editor.pdf" active={false} />);
    window.dispatchEvent(new Event("viewright:redo"));
    expect(redo).toHaveBeenCalledOnce();
    await waitFor(() => expect(canvas?.width).toBe(0));
    expect(container.querySelector(".canvasWrapper")).not.toBeNull();
    expect(renderPage).toHaveBeenCalledTimes(renderCountAfterEditorInit);

    rerender(<PdfViewer documentPath="editor.pdf" url="editor.pdf" active />);
    await waitFor(() => expect(container.querySelector("canvas")?.width).toBeGreaterThan(0));
    expect(renderPage).toHaveBeenCalledTimes(renderCountAfterEditorInit + 1);
  });

  it("passes preview invalidation state into the save-plan hook", () => {
    getDocument.mockReturnValue({ promise: Promise.resolve(makePdfDoc()), destroy: vi.fn() });
    const { unmount } = render(<PdfViewer documentPath="wire.pdf" url="wire.pdf" active={false} />);

    const previewArgs = previewRecompose.mock.calls.at(-1)?.[0];
    const saveArgs = savePlan.mock.calls.at(-1)?.[0];
    expect(previewArgs).toBeDefined();
    expect(saveArgs).toBeDefined();
    expect(saveArgs.invalidatePreview).toBe(invalidatePreview);
    expect(saveArgs.previewSeqRef).toBe(previewArgs.previewSeqRef);
    unmount();
  });

  it("blocks PDF history while save plan locks editor interaction", async () => {
    const viewport = { width: 612, height: 792, clone: () => viewport };
    const page = {
      rotate: 0,
      getViewport: vi.fn(() => viewport),
      render: vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })),
      streamTextContent: vi.fn(() => ({})),
      getAnnotations: vi.fn(async () => []),
      cleanup: vi.fn(),
    };
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getOutline: vi.fn(async () => null),
        getPage: vi.fn(async () => page),
      }),
      destroy: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (cb: ObserverCallback) {
        return {
          observe: (target: Element) => cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );

    const stalePdfHistory = vi.fn();
    window.addEventListener("keydown", stalePdfHistory);
    const { container } = render(<PdfViewer documentPath="locked.pdf" url="locked.pdf" active />);
    await waitFor(() =>
      expect(container.querySelector<HTMLButtonElement>('[aria-label="Add text"]')?.disabled).toBe(
        false,
      ),
    );
    container.querySelector<HTMLButtonElement>('[aria-label="Add text"]')?.click();
    await waitFor(() =>
      expect(
        container
          .querySelector<HTMLButtonElement>('[aria-label="Add text"]')
          ?.getAttribute("aria-pressed"),
      ).toBe("true"),
    );
    const setSaveLocked = savePlan.mock.calls.at(-1)?.[0]?.setSaveLocked;
    expect(setSaveLocked).toEqual(expect.any(Function));
    setSaveLocked(true);
    await waitFor(() =>
      expect(container.querySelector(".contents")?.hasAttribute("inert")).toBe(true),
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Saving PDF");

    window.dispatchEvent(new Event("viewright:undo"));
    window.dispatchEvent(new Event("viewright:redo"));
    expect(undo).not.toHaveBeenCalled();
    expect(redo).not.toHaveBeenCalled();
    const modelEditor = document.createElement("div");
    modelEditor.setAttribute("contenteditable", "true");
    container.querySelector(".contents")?.append(modelEditor);
    const modelKeymap = vi.fn();
    modelEditor.addEventListener("keydown", modelKeymap);
    modelEditor.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "z",
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(modelKeymap).not.toHaveBeenCalled();

    setSaveLocked(false);
    await waitFor(() =>
      expect(container.querySelector(".contents")?.hasAttribute("inert")).toBe(false),
    );
    window.dispatchEvent(new Event("viewright:undo"));
    window.dispatchEvent(new Event("viewright:redo"));
    expect(undo).toHaveBeenCalledOnce();
    expect(redo).toHaveBeenCalledOnce();
    const ctrlRedo = new KeyboardEvent("keydown", {
      key: "y",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(ctrlRedo);
    expect(ctrlRedo.defaultPrevented).toBe(true);
    expect(redo).toHaveBeenCalledTimes(2);
    const editableUndo = new KeyboardEvent("keydown", {
      key: "z",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    modelEditor.dispatchEvent(editableUndo);
    expect(modelKeymap).toHaveBeenCalledOnce();
    expect(editableUndo.defaultPrevented).toBe(false);
    expect(stalePdfHistory).not.toHaveBeenCalled();
    window.removeEventListener("keydown", stalePdfHistory);
  });

  it("releases failed initial rasters before retrying without census leaks", async () => {
    let rejectFirst!: (error: Error) => void;
    const firstPaint = new Promise<void>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const viewport = { width: 612, height: 792, clone: () => viewport };
    const renderPage = vi
      .fn()
      .mockImplementationOnce(() => {
        return { promise: firstPaint, cancel: vi.fn() };
      })
      .mockImplementation(() => {
        return { promise: Promise.resolve(), cancel: vi.fn() };
      });
    const page = {
      rotate: 0,
      getViewport: vi.fn(() => viewport),
      render: renderPage,
      streamTextContent: vi.fn(() => ({})),
      getAnnotations: vi.fn(async () => []),
      cleanup: vi.fn(),
    };
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getOutline: vi.fn(async () => null),
        getPage: vi.fn(async () => page),
      }),
      destroy: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (this: unknown, cb: ObserverCallback) {
        return {
          observe: (target: Element) => cb([{ target, isIntersecting: true }]),
          disconnect: vi.fn(),
        };
      }),
    );

    const { container, rerender, unmount } = render(
      <PdfViewer documentPath="retry.pdf" url="retry.pdf" active={false} />,
    );
    rerender(<PdfViewer documentPath="retry.pdf" url="retry.pdf" active />);
    await waitFor(() => expect(renderPage).toHaveBeenCalledOnce());
    rejectFirst(new Error("synthetic render failure"));
    await waitFor(() => expect(renderPage.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(getResourceCensus().byKind["pdf-page-canvas"] ?? 0).toBe(1));
    expect(container.querySelector("canvas")?.width).toBeGreaterThan(0);
    unmount();
    expect(getResourceCensus().byKind["pdf-page-canvas"] ?? 0).toBe(0);
  });
});
