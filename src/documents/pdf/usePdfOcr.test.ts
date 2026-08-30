// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OcrLine } from "./pdfOcr";

const ocrAvailableMock = vi.hoisted(() => vi.fn());
const isProbablyScannedPageMock = vi.hoisted(() => vi.fn());
const renderPageToPngMock = vi.hoisted(() => vi.fn());
const ocrPageMock = vi.hoisted(() => vi.fn());
const isBackendUnavailableMock = vi.hoisted(() => vi.fn());
const logPerfMock = vi.hoisted(() => vi.fn());
const logErrorMock = vi.hoisted(() => vi.fn());

vi.mock("./pdfOcr", () => ({
  ocrAvailable: ocrAvailableMock,
  isProbablyScannedPage: isProbablyScannedPageMock,
  renderPageToPng: renderPageToPngMock,
  ocrPage: ocrPageMock,
  isBackendUnavailable: isBackendUnavailableMock,
}));
vi.mock("../../state/diagnostics", () => ({ logPerf: logPerfMock, logError: logErrorMock }));

import { usePdfOcr } from "./usePdfOcr";

const lines: OcrLine[] = [
  { text: "Invoice 42", rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.04 }, confidence: null },
  { text: "Total", rect: { x: 0.1, y: 0.3, width: 0.2, height: 0.04 }, confidence: 0.9 },
];

function setup({ scanned = true, rotation = 0, numPages = 1 } = {}) {
  const page = {
    rotate: 0,
    getViewport: vi.fn().mockReturnValue({ width: 100, height: 100 }),
  };
  const pdf = {
    numPages,
    getPage: vi.fn().mockResolvedValue(page),
  };
  const pdfRef = { current: pdf } as never;
  const setPageText = vi.fn();
  const invalidatePageText = vi.fn();
  const rehighlight = vi.fn();
  isProbablyScannedPageMock.mockResolvedValue(scanned);
  ocrAvailableMock.mockResolvedValue(true);
  renderPageToPngMock.mockImplementation(
    async (rasterPage: { getViewport: (options: unknown) => unknown }) => {
      rasterPage.getViewport({ scale: 1 });
      return new Blob(["png"], { type: "image/png" });
    },
  );
  return {
    page,
    pdf,
    setPageText,
    invalidatePageText,
    rehighlight,
    ...renderHook(
      ({ currentRotation }: { currentRotation: number }) =>
        usePdfOcr({
          documentId: "test.pdf",
          pdfDoc: pdf,
          pdfRef,
          current: 1,
          rotation: currentRotation,
          setPageText,
          invalidatePageText,
          rehighlight,
        }),
      { initialProps: { currentRotation: rotation } },
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  isBackendUnavailableMock.mockImplementation((message: string) =>
    message.startsWith("unavailable:"),
  );
});

describe("usePdfOcr gating", () => {
  it("only marks an image-only page as eligible", async () => {
    const scanned = setup({ scanned: false });
    await waitFor(() => expect(scanned.result.current.availabilityResolved).toBe(true));
    await waitFor(() => expect(isProbablyScannedPageMock).toHaveBeenCalledOnce());
    expect(scanned.result.current.currentPageScanned).toBe(false);
    await act(async () => scanned.result.current.recognizeCurrentPage());
    expect(renderPageToPngMock).not.toHaveBeenCalled();

    const textless = setup({ scanned: true });
    await waitFor(() => expect(textless.result.current.currentPageScanned).toBe(true));
    expect(textless.result.current.ocrAvailable).toBe(true);
  });
});

describe("usePdfOcr recognition", () => {
  it("stores backend lines and injects their reading-order text into PDF find", async () => {
    const state = setup({ rotation: 90 });
    ocrPageMock.mockResolvedValue(lines);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());

    expect(state.setPageText).toHaveBeenCalledWith(1, "Invoice 42 Total");
    expect(state.rehighlight).toHaveBeenCalled();
    expect(state.result.current.linesByPage.get(1)).toEqual(lines);
    expect(state.result.current.currentPageState.status).toBe("done");
    expect(renderPageToPngMock).toHaveBeenCalledOnce();
    // Rotation is threaded into the rasterizer as an ABSOLUTE total rotation, not injected by
    // wrapping the page: a derived/proxied page breaks page.render(), which writes private class
    // fields on `this` (caught in browser QA as "Cannot write private member #pendingCleanup").
    expect(renderPageToPngMock).toHaveBeenCalledWith(state.page, 300, 90);
  });

  it("reports a machine-unavailable backend error without swallowing it", async () => {
    const state = setup();
    ocrPageMock.mockRejectedValue(new Error("unavailable: Vision is not installed"));

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());

    expect(state.result.current.currentPageState).toEqual({
      status: "error",
      error: "unavailable: Vision is not installed",
    });
    expect(state.result.current.currentErrorIsBackendUnavailable).toBe(true);
  });

  it("reports an ordinary recognition error", async () => {
    const state = setup();
    ocrPageMock.mockRejectedValue(new Error("malformed PNG"));

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());

    expect(state.result.current.currentPageState).toEqual({
      status: "error",
      error: "malformed PNG",
    });
    expect(state.result.current.currentErrorIsBackendUnavailable).toBe(false);
    expect(logErrorMock).toHaveBeenCalledWith("pdf:ocr-page-failed");
  });

  it("runs whole-document OCR for a single scanned page", async () => {
    const state = setup({ numPages: 1 });
    ocrPageMock.mockResolvedValue(lines);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    isProbablyScannedPageMock.mockReset();
    isProbablyScannedPageMock.mockResolvedValue(true);
    await act(async () => state.result.current.recognizeDocument());

    expect(renderPageToPngMock).toHaveBeenCalledOnce();
    expect(state.result.current.documentOcrState).toMatchObject({
      status: "done",
      completed: 1,
      total: 1,
      scanned: 1,
      skipped: 0,
      failed: 0,
    });
  });

  it("recognizes scanned pages sequentially, skips text pages, and reports progress", async () => {
    const state = setup({ numPages: 3 });
    ocrPageMock.mockResolvedValue(lines);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    isProbablyScannedPageMock.mockReset();
    isProbablyScannedPageMock
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    await act(async () => state.result.current.recognizeDocument());

    expect(renderPageToPngMock).toHaveBeenCalledTimes(2);
    expect(state.pdf.getPage).toHaveBeenCalledWith(1);
    expect(state.pdf.getPage).toHaveBeenCalledWith(2);
    expect(state.pdf.getPage).toHaveBeenCalledWith(3);
    expect(state.result.current.documentOcrState).toMatchObject({
      status: "done",
      completed: 3,
      total: 3,
      scanned: 2,
      skipped: 1,
      failed: 0,
    });
    expect(logPerfMock).toHaveBeenCalledWith("pdf:ocr-document", expect.any(Number), "success");
  });

  it("continues after a page recognition failure and marks document error", async () => {
    const state = setup({ numPages: 3 });
    isProbablyScannedPageMock.mockResolvedValue(true);
    ocrPageMock.mockRejectedValueOnce(new Error("bad page")).mockResolvedValue(lines);

    await waitFor(() => expect(state.result.current.ocrAvailable).toBe(true));
    await act(async () => state.result.current.recognizeDocument());

    expect(renderPageToPngMock).toHaveBeenCalledTimes(3);
    expect(state.result.current.documentOcrState).toMatchObject({
      status: "error",
      completed: 3,
      scanned: 3,
      failed: 1,
    });
    expect(logErrorMock).toHaveBeenCalledWith("pdf:ocr-page-failed");
    expect(logPerfMock).toHaveBeenCalledWith(
      "pdf:ocr-document",
      expect.any(Number),
      "partial-failure",
    );
  });

  it("cancels a document run when rotation changes", async () => {
    const state = setup({ numPages: 2 });
    isProbablyScannedPageMock.mockResolvedValue(true);
    let releaseOcr!: (value: OcrLine[]) => void;
    ocrPageMock.mockReturnValueOnce(
      new Promise((resolve) => {
        releaseOcr = resolve;
      }),
    );

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    isProbablyScannedPageMock.mockReset();
    isProbablyScannedPageMock.mockResolvedValue(true);
    let run!: Promise<void>;
    await act(async () => {
      run = state.result.current.recognizeDocument();
      await Promise.resolve();
    });
    state.rerender({ currentRotation: 90 });
    releaseOcr(lines);
    await act(async () => run);

    expect(state.result.current.documentOcrState.status).toBe("idle");
    expect(state.pdf.getPage).toHaveBeenCalledWith(1);
  });

  it("invalidates recognized text when the viewer rotation changes", async () => {
    const state = setup();
    ocrPageMock.mockResolvedValue(lines);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());
    expect(state.result.current.linesByPage.has(1)).toBe(true);

    state.rerender({ currentRotation: 90 });
    await waitFor(() => expect(state.result.current.linesByPage.has(1)).toBe(false));
    expect(state.invalidatePageText).toHaveBeenCalledWith(1);
    expect(state.result.current.currentPageState.status).toBe("idle");
  });
});
