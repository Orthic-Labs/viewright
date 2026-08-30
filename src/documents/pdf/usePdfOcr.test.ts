// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OcrLine } from "./pdfOcr";

const ocrAvailableMock = vi.hoisted(() => vi.fn());
const isProbablyScannedPageMock = vi.hoisted(() => vi.fn());
const renderPageToPngMock = vi.hoisted(() => vi.fn());
const ocrPageMock = vi.hoisted(() => vi.fn());
const isBackendUnavailableMock = vi.hoisted(() => vi.fn());

vi.mock("./pdfOcr", () => ({
  ocrAvailable: ocrAvailableMock,
  isProbablyScannedPage: isProbablyScannedPageMock,
  renderPageToPng: renderPageToPngMock,
  ocrPage: ocrPageMock,
  isBackendUnavailable: isBackendUnavailableMock,
}));

import { usePdfOcr } from "./usePdfOcr";

const lines: OcrLine[] = [
  { text: "Invoice 42", rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.04 }, confidence: null },
  { text: "Total", rect: { x: 0.1, y: 0.3, width: 0.2, height: 0.04 }, confidence: 0.9 },
];

function setup({ scanned = true, rotation = 0 } = {}) {
  const page = {
    rotate: 0,
    getViewport: vi.fn().mockReturnValue({ width: 100, height: 100 }),
  };
  const pdf = {
    numPages: 1,
    getPage: vi.fn().mockResolvedValue(page),
  };
  const pdfRef = { current: pdf } as never;
  const setPageText = vi.fn();
  const invalidatePageText = vi.fn();
  const rehighlight = vi.fn();
  isProbablyScannedPageMock.mockResolvedValue(scanned);
  ocrAvailableMock.mockResolvedValue(true);
  renderPageToPngMock.mockImplementation(async (rasterPage: { getViewport: (options: unknown) => unknown }) => {
    rasterPage.getViewport({ scale: 1 });
    return new Blob(["png"], { type: "image/png" });
  });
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
  isBackendUnavailableMock.mockImplementation((message: string) => message.startsWith("unavailable:"));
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
