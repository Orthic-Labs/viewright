// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
const readTextMock = vi.hoisted(() => vi.fn());
const pdfjsMock = vi.hoisted(() => ({
  AnnotationMode: {
    DISABLE: 0,
  },
  OPS: {
    paintImageXObject: 1,
    paintJpegXObject: 2,
    paintInlineImageXObject: 3,
    paintImageMaskXObject: 4,
    showText: 5,
  },
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("pdfjs-dist", () => pdfjsMock);
vi.mock("./usePdfSearch", () => ({ readPdfPageText: readTextMock }));

import {
  isBackendUnavailable,
  isProbablyScannedPage,
  isTextlessPage,
  MACOS_VISION_UNAVAILABLE_PREFIX,
  ocrAvailable,
  ocrPage,
  OCR_UNSUPPORTED_PLATFORM_PREFIX,
  renderPageToPng,
  WINDOWS_OCR_UNAVAILABLE_PREFIX,
} from "./pdfOcr";

beforeEach(() => {
  invokeMock.mockReset();
  readTextMock.mockReset();
  vi.restoreAllMocks();
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
});

function pageWithOperators(fnArray: number[]) {
  return {
    getOperatorList: vi.fn().mockResolvedValue({ fnArray }),
  } as never;
}

describe("PDF scanned-page detection", () => {
  it("checks only text while browsing for OCR eligibility", async () => {
    readTextMock.mockResolvedValue("");
    const page = pageWithOperators([pdfjsMock.OPS.paintImageXObject]);

    await expect(isTextlessPage(page)).resolves.toBe(true);
    expect(page.getOperatorList).not.toHaveBeenCalled();
  });

  it("does not classify a page with usable text as scanned", async () => {
    readTextMock.mockResolvedValue("  text from the streamed layer  ");
    const page = pageWithOperators([pdfjsMock.OPS.paintImageXObject]);

    await expect(isProbablyScannedPage(page)).resolves.toBe(false);
    expect(page.getOperatorList).not.toHaveBeenCalled();
  });

  it("does not classify a textless page with no image operators as scanned", async () => {
    readTextMock.mockResolvedValue("");
    const page = pageWithOperators([pdfjsMock.OPS.showText]);

    await expect(isProbablyScannedPage(page)).resolves.toBe(false);
  });

  it("classifies a textless page with an image operator as scanned", async () => {
    readTextMock.mockResolvedValue(" \n\t");
    const page = pageWithOperators([pdfjsMock.OPS.paintImageXObject]);

    await expect(isProbablyScannedPage(page)).resolves.toBe(true);
  });
});

describe("PDF OCR rasterization", () => {
  it("renders at the requested DPI and returns PNG bytes", async () => {
    const blob = new Blob(["png"], { type: "image/png" });
    const context = {} as CanvasRenderingContext2D;
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue(context),
      toBlob: vi.fn((callback: BlobCallback) => callback(blob)),
    } as unknown as HTMLCanvasElement;
    vi.spyOn(document, "createElement").mockReturnValue(canvas);
    const page = {
      getViewport: vi.fn().mockReturnValue({ width: 1224, height: 1584 }),
      render: vi.fn().mockReturnValue({ promise: Promise.resolve() }),
    } as never;

    await expect(renderPageToPng(page, 144)).resolves.toBe(blob);
    expect(page.getViewport).toHaveBeenCalledWith({ scale: 2 });
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(page.render).toHaveBeenCalledWith({
      canvas,
      canvasContext: context,
      viewport: { width: 1224, height: 1584 },
      intent: "print",
      annotationMode: pdfjsMock.AnnotationMode.DISABLE,
    });
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/png");
  });

  it("retains the raster until asynchronous PNG encoding finishes", async () => {
    let encode!: BlobCallback;
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({})),
      toBlob: vi.fn((callback: BlobCallback) => {
        encode = callback;
      }),
    } as unknown as HTMLCanvasElement;
    vi.spyOn(document, "createElement").mockReturnValue(canvas);
    const page = {
      getViewport: vi.fn(() => ({ width: 100, height: 200 })),
      render: vi.fn(() => ({ promise: Promise.resolve() })),
    } as never;
    const result = renderPageToPng(page);
    await Promise.resolve();
    expect(canvas.toBlob).toHaveBeenCalled();
    expect(canvas.width).toBe(100);
    const blob = new Blob(["encoded"]);
    encode(blob);
    await expect(result).resolves.toBe(blob);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("fails clearly when the canvas has no 2D context", async () => {
    const canvas = { getContext: vi.fn().mockReturnValue(null) } as unknown as HTMLCanvasElement;
    vi.spyOn(document, "createElement").mockReturnValue(canvas);
    const page = {
      getViewport: vi.fn().mockReturnValue({ width: 10, height: 10 }),
    } as never;

    await expect(renderPageToPng(page)).rejects.toThrow("canvas 2D context unavailable");
  });
});

describe("PDF OCR bridge", () => {
  it("sends PNG bytes as the raw ocr_page IPC body", async () => {
    const lines = [{ text: "scan", rect: { x: 0, y: 0, width: 1, height: 1 }, confidence: null }];
    const png = new Uint8Array([1, 2, 3]);
    invokeMock.mockResolvedValue(lines);

    await expect(ocrPage(png)).resolves.toEqual(lines);
    expect(invokeMock).toHaveBeenCalledWith("ocr_page", png);
  });

  it("checks native OCR availability", async () => {
    invokeMock.mockResolvedValue(true);

    await expect(ocrAvailable()).resolves.toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("ocr_available", undefined);
  });
});

describe("OCR backend errors", () => {
  it.each([
    WINDOWS_OCR_UNAVAILABLE_PREFIX,
    MACOS_VISION_UNAVAILABLE_PREFIX,
    OCR_UNSUPPORTED_PLATFORM_PREFIX,
  ])("recognizes the machine-unavailable prefix %s", (prefix) => {
    expect(isBackendUnavailable(`${prefix} details`)).toBe(true);
  });

  it("does not classify an ordinary per-page failure as backend unavailable", () => {
    expect(isBackendUnavailable("Cannot decode image: malformed PNG")).toBe(false);
  });
});
