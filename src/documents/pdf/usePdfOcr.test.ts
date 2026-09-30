// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OcrLine } from "./pdfOcr";

const isProbablyScannedPageMock = vi.hoisted(() => vi.fn());
const isTextlessPageMock = vi.hoisted(() => vi.fn());
const renderPageToPngMock = vi.hoisted(() => vi.fn());
const ocrPageMock = vi.hoisted(() => vi.fn());
const isBackendUnavailableMock = vi.hoisted(() => vi.fn());
const logPerfMock = vi.hoisted(() => vi.fn());
const logErrorMock = vi.hoisted(() => vi.fn());

vi.mock("./pdfOcr", () => ({
  isProbablyScannedPage: isProbablyScannedPageMock,
  isTextlessPage: isTextlessPageMock,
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
  isTextlessPageMock.mockResolvedValue(scanned);
  isProbablyScannedPageMock.mockResolvedValue(scanned);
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
      ({ currentPage = 1, currentRotation }: { currentPage?: number; currentRotation: number }) =>
        usePdfOcr({
          documentId: "test.pdf",
          pdfDoc: pdf,
          pdfRef,
          current: currentPage,
          rotation: currentRotation,
          setPageText,
          invalidatePageText,
          rehighlight,
        }),
      { initialProps: { currentPage: 1, currentRotation: rotation } },
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  isBackendUnavailableMock.mockImplementation((message: string) =>
    message.startsWith("unavailable:"),
  );
});

describe("usePdfOcr eligibility", () => {
  it("only marks an image-only page as eligible", async () => {
    const scanned = setup({ scanned: false });
    await waitFor(() => expect(isTextlessPageMock).toHaveBeenCalledOnce());
    expect(scanned.result.current.availabilityResolved).toBe(true);
    expect(scanned.result.current.ocrAvailable).toBe(true);
    expect(isProbablyScannedPageMock).not.toHaveBeenCalled();
    expect(scanned.result.current.currentPageScanned).toBe(false);
    await act(async () => scanned.result.current.recognizeCurrentPage());
    expect(renderPageToPngMock).not.toHaveBeenCalled();

    const textless = setup({ scanned: true });
    await waitFor(() => expect(textless.result.current.currentPageScanned).toBe(true));
    expect(textless.result.current.ocrAvailable).toBe(true);
  });

  it("keeps page changes text-only until OCR is explicitly requested", async () => {
    const state = setup({ scanned: true, numPages: 2 });
    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    state.rerender({ currentPage: 2, currentRotation: 0 });
    await waitFor(() => expect(isTextlessPageMock).toHaveBeenCalledTimes(2));
    expect(isProbablyScannedPageMock).not.toHaveBeenCalled();
    expect(renderPageToPngMock).not.toHaveBeenCalled();
  });
});

describe("usePdfOcr recognition", () => {
  it("inspects an explicit native-reader request before eligibility has resolved", async () => {
    const state = setup({ scanned: false });
    isProbablyScannedPageMock.mockResolvedValue(true);
    ocrPageMock.mockResolvedValue(lines);
    expect(state.result.current.currentPageScanned).toBe(false);
    await act(async () => state.result.current.recognizeCurrentPage(true));
    expect(isProbablyScannedPageMock).toHaveBeenCalledOnce();
    expect(ocrPageMock).toHaveBeenCalledOnce();
    expect(state.result.current.linesByPage.get(1)).toEqual(lines);
  });

  it("stores backend lines and injects their reading-order text into PDF find", async () => {
    const state = setup({ rotation: 90 });
    ocrPageMock.mockResolvedValue(lines);
    isProbablyScannedPageMock.mockResolvedValue(true);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());

    expect(state.setPageText).toHaveBeenCalledWith(1, "Invoice 42 Total");
    expect(state.rehighlight).toHaveBeenCalled();
    expect(state.result.current.linesByPage.get(1)).toEqual(lines);
    expect(state.result.current.currentPageState.status).toBe("done");
    expect(isProbablyScannedPageMock).toHaveBeenCalledOnce();
    expect(renderPageToPngMock).toHaveBeenCalledOnce();
    // Rotation is threaded into the rasterizer as an ABSOLUTE total rotation, not injected by
    // wrapping the page: a derived/proxied page breaks page.render(), which writes private class
    // fields on `this` (caught in browser QA as "Cannot write private member #pendingCleanup").
    expect(renderPageToPngMock).toHaveBeenCalledWith(state.page, 300, 90);
  });

  it("reports a machine-unavailable backend error without swallowing it", async () => {
    const state = setup();
    ocrPageMock.mockRejectedValue(new Error("unavailable: Vision is not installed"));
    isProbablyScannedPageMock.mockResolvedValue(true);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());

    expect(state.result.current.currentPageState).toEqual({
      status: "error",
      error: "unavailable: Vision is not installed",
    });
    expect(state.result.current.currentErrorIsBackendUnavailable).toBe(true);
  });

  it("coalesces duplicate requests while native page recognition is pending", async () => {
    const state = setup();
    let releaseRecognition!: (value: OcrLine[]) => void;
    ocrPageMock.mockReturnValueOnce(
      new Promise<OcrLine[]>((resolve) => {
        releaseRecognition = resolve;
      }),
    );

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    let first!: Promise<void>;
    let second!: Promise<void>;
    await act(async () => {
      first = state.result.current.recognizeCurrentPage();
      second = state.result.current.recognizeCurrentPage();
      await Promise.resolve();
    });
    expect(ocrPageMock).toHaveBeenCalledOnce();
    expect(state.result.current.currentPageState.status).toBe("running");

    releaseRecognition(lines);
    await act(async () => {
      await first;
      await second;
    });
    expect(renderPageToPngMock).toHaveBeenCalledOnce();
  });

  it("keeps a genuine blank-page result distinct from recognition failure", async () => {
    const state = setup();
    ocrPageMock.mockResolvedValue([]);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());

    expect(state.result.current.currentPageState).toEqual({ status: "done" });
    expect(state.result.current.linesByPage.get(1)).toEqual([]);
    expect(state.setPageText).toHaveBeenCalledWith(1, "");
  });

  it("blocks OCR from another page until the active page finishes", async () => {
    const state = setup({ numPages: 2 });
    let releaseFirst!: (value: OcrLine[]) => void;
    ocrPageMock
      .mockReturnValueOnce(
        new Promise<OcrLine[]>((resolve) => {
          releaseFirst = resolve;
        }),
      )
      .mockResolvedValue(lines);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    const first = state.result.current.recognizeCurrentPage();
    await waitFor(() => expect(ocrPageMock).toHaveBeenCalledOnce());

    state.rerender({ currentPage: 2, currentRotation: 0 });
    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => {
      await state.result.current.recognizeCurrentPage();
      await state.result.current.recognizeDocument();
    });
    expect(ocrPageMock).toHaveBeenCalledOnce();

    releaseFirst(lines);
    await act(async () => first);
    await act(async () => state.result.current.recognizeCurrentPage());
    expect(ocrPageMock).toHaveBeenCalledTimes(2);
    expect(state.result.current.currentPageState.status).toBe("done");
  });

  it("returns a changed scan candidate to idle when explicit image inspection disagrees", async () => {
    const state = setup();
    isProbablyScannedPageMock.mockResolvedValue(false);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());

    expect(state.result.current.currentPageState.status).toBe("idle");
    expect(renderPageToPngMock).not.toHaveBeenCalled();
  });

  it("reports an ordinary recognition error", async () => {
    const state = setup();
    ocrPageMock.mockRejectedValue(new Error("malformed PNG"));
    isProbablyScannedPageMock.mockResolvedValue(true);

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

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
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
    isProbablyScannedPageMock.mockResolvedValue(true);

    await waitFor(() => expect(state.result.current.currentPageScanned).toBe(true));
    await act(async () => state.result.current.recognizeCurrentPage());
    expect(state.result.current.linesByPage.has(1)).toBe(true);

    state.rerender({ currentRotation: 90 });
    await waitFor(() => expect(state.result.current.linesByPage.has(1)).toBe(false));
    expect(state.invalidatePageText).toHaveBeenCalledWith(1);
    expect(state.result.current.currentPageState.status).toBe("idle");
  });
});
