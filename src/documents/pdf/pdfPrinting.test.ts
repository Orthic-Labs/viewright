// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getDocument = vi.hoisted(() => vi.fn());
vi.mock("pdfjs-dist", () => ({
  getDocument,
  GlobalWorkerOptions: { workerSrc: "" },
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "worker-url" }));

const printHost = vi.hoisted(() =>
  vi.fn(async (fill: (host: HTMLDivElement) => unknown) => {
    const host = document.createElement("div");
    host.setAttribute("data-vr-print-host", "");
    document.body.appendChild(host);
    const result = await fill(host);
    return result !== false;
  }),
);
vi.mock("../../app/printPipelineShared", () => ({
  mountPrintImage: async (host: HTMLDivElement, src: string, cssText: string) => {
    const img = document.createElement("img");
    img.style.cssText = cssText;
    img.src = src;
    host.appendChild(img);
    await img.decode();
  },
  printHost,
}));

import { printPdfBytes } from "./pdfPrinting";

if (!("decode" in HTMLImageElement.prototype)) {
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    writable: true,
    value: () => Promise.resolve(),
  });
}

function makePage(overrides: Record<string, unknown> = {}) {
  return {
    getViewport: () => ({ width: 100, height: 200 }),
    render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
    cleanup: vi.fn(),
    ...overrides,
  };
}

function mockDocument(numPages: number, page = makePage(), destroy = vi.fn(async () => {})) {
  const doc = {
    numPages,
    getPage: vi.fn(async () => page),
  };
  getDocument.mockReturnValue({ promise: Promise.resolve(doc), destroy });
  return { doc, destroy };
}

describe("printPdfBytes resource lifecycle", () => {
  beforeEach(() => {
    getDocument.mockReset();
    printHost.mockClear();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("prepares pages sequentially, releases each canvas, & retains all images", async () => {
    const canvases: HTMLCanvasElement[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => ({}) as unknown as CanvasRenderingContext2D) as never,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      canvases.push(this);
      return "data:image/png;base64,PAGE";
    });
    const { destroy } = mockDocument(3);

    await expect(printPdfBytes(new Uint8Array([1, 2, 3]))).resolves.toBe(true);

    expect(canvases).toHaveLength(3);
    expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true);
    expect(document.body.querySelectorAll("[data-vr-print-host] img")).toHaveLength(3);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("destroys loading task on timeout & rejection", async () => {
    vi.useFakeTimers();
    const destroy = vi.fn(async () => {});
    getDocument.mockReturnValue({ promise: new Promise(() => {}), destroy });
    const timedOut = printPdfBytes(new Uint8Array([1]));
    const timeoutResult = expect(timedOut).rejects.toThrow("pdf.js getDocument timed out");
    await vi.advanceTimersByTimeAsync(20_000);
    await timeoutResult;
    expect(destroy).toHaveBeenCalledTimes(1);

    const rejectedDestroy = vi.fn(async () => {});
    getDocument.mockReturnValue({
      promise: Promise.reject(new Error("invalid PDF")),
      destroy: rejectedDestroy,
    });
    await expect(printPdfBytes(new Uint8Array([1]))).rejects.toThrow("invalid PDF");
    expect(rejectedDestroy).toHaveBeenCalledTimes(1);
  });

  it("cancels render before releasing page resources on timeout", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const cleanup = vi.fn();
    const destroy = vi.fn(async () => {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => ({}) as unknown as CanvasRenderingContext2D) as never,
    );
    mockDocument(
      1,
      makePage({ render: () => ({ promise: new Promise(() => {}), cancel }), cleanup }),
      destroy,
    );

    const pending = printPdfBytes(new Uint8Array([1]));
    const result = expect(pending).rejects.toThrow("pdf.js render(page 1) timed out");
    await vi.advanceTimersByTimeAsync(50_000);
    await result;
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("fails explicitly when page canvas context is unavailable", async () => {
    const page = makePage();
    const { destroy } = mockDocument(1, page);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    await expect(printPdfBytes(new Uint8Array([1]))).rejects.toThrow(
      "PDF print page 1 has no 2D canvas context",
    );
    expect(page.cleanup).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("does not turn destroy rejection into an unhandled print failure", async () => {
    const destroy = vi.fn(async () => {
      throw new Error("destroy failed");
    });
    mockDocument(0, makePage(), destroy);

    await expect(printPdfBytes(new Uint8Array([1]))).resolves.toBe(false);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("returns the original error when cleanup stalls", async () => {
    vi.useFakeTimers();
    const destroy = vi.fn(() => new Promise<void>(() => {}));
    getDocument.mockReturnValue({ promise: Promise.reject(new Error("invalid PDF")), destroy });
    const result = expect(printPdfBytes(new Uint8Array([1]))).rejects.toThrow("invalid PDF");
    await vi.advanceTimersByTimeAsync(5_000);
    await result;
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
