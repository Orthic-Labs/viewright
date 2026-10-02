// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  preparePdfLoading: vi.fn(),
  beginPdfBench: vi.fn(),
  getPdfBenchLoadMode: vi.fn(() => "buffer"),
  markPdfBenchDocumentReady: vi.fn(),
  markPdfBenchError: vi.fn(),
  acquireResource: vi.fn(),
}));

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(),
  version: "test",
  PDFDataRangeTransport: class PDFDataRangeTransport {},
}));
vi.mock("./pdfBenchTransport", () => ({ preparePdfLoading: mocks.preparePdfLoading }));
vi.mock("./pdfBench", () => ({
  beginPdfBench: mocks.beginPdfBench,
  getPdfBenchLoadMode: mocks.getPdfBenchLoadMode,
  markPdfBenchDocumentReady: mocks.markPdfBenchDocumentReady,
  markPdfBenchError: mocks.markPdfBenchError,
}));
vi.mock("../../app/resourceCensus", () => ({ acquireResource: mocks.acquireResource }));

async function loadLoader() {
  vi.resetModules();
  return import("./usePdfDocumentLoader");
}

describe("PDF benchmark password injection", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    (import.meta.env as Record<string, unknown>).DEV = true;
    mocks.preparePdfLoading.mockReset();
    mocks.beginPdfBench.mockReset().mockResolvedValue(undefined);
    mocks.getPdfBenchLoadMode.mockReset().mockReturnValue("buffer");
    mocks.markPdfBenchDocumentReady.mockReset();
    mocks.markPdfBenchError.mockReset();
    mocks.acquireResource.mockReset().mockImplementation(() => vi.fn());
  });

  it("only exposes password while DEV benchmark autopilot is armed", async () => {
    vi.stubEnv("VITE_PDF_BENCH_PASSWORD", "viewright");
    const loader = await loadLoader();
    expect(loader.getPdfBenchPassword()).toBeNull();

    vi.stubEnv("VITE_PDF_BENCH_AUTOPILOT", "1");
    const armedLoader = await loadLoader();
    expect(armedLoader.getPdfBenchPassword()).toBe("viewright");
  });

  it("does not expose empty password", async () => {
    vi.stubEnv("VITE_PDF_BENCH_AUTOPILOT", "1");
    vi.stubEnv("VITE_PDF_BENCH_PASSWORD", "");
    const loader = await loadLoader();
    expect(loader.getPdfBenchPassword()).toBeNull();
  });

  function hookArgs() {
    return {
      documentPath: "/tmp/failure.pdf",
      url: "viewright-stream://failure",
      pdfRef: { current: null },
      renderedRef: { current: new Map() },
      slotRefs: { current: new Map() },
      visibleRef: { current: new Set() },
      restoredRef: { current: false },
      reportReadyRef: { current: false },
      setCurrent: vi.fn(),
      setScale: vi.fn(),
      setRotation: vi.fn(),
      setFitMode: vi.fn(),
    } as never;
  }

  it("releases worker ownership when document loading rejects while pane stays mounted", async () => {
    const task = { promise: Promise.reject(new Error("broken PDF")), destroy: vi.fn() };
    const dispose = vi.fn();
    mocks.preparePdfLoading.mockResolvedValue({ task, promise: task.promise, dispose });
    const loader = await loadLoader();
    const args = hookArgs();
    const { result } = renderHook(() => loader.usePdfDocumentLoader(args));

    await waitFor(() => expect(result.current.error).toBe("broken PDF"));
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(mocks.acquireResource).toHaveBeenCalledTimes(1);
    expect(mocks.acquireResource.mock.results[0]?.value).toHaveBeenCalledTimes(1);
  });

  it("releases document and worker ownership when first page inspection fails", async () => {
    const doc = {
      numPages: 2,
      getOutline: vi.fn(async () => null),
      getPage: vi.fn(async () => {
        throw new Error("first page failed");
      }),
    };
    const task = { promise: Promise.resolve(doc), destroy: vi.fn() };
    const dispose = vi.fn();
    mocks.preparePdfLoading.mockResolvedValue({ task, promise: task.promise, dispose });
    const loader = await loadLoader();
    const args = hookArgs() as { pdfRef: { current: unknown } };
    const { result } = renderHook(() => loader.usePdfDocumentLoader(args as never));

    await waitFor(() => expect(result.current.error).toBe("first page failed"));
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(mocks.acquireResource).toHaveBeenCalledTimes(2);
    for (const entry of mocks.acquireResource.mock.results) {
      expect(entry.value).toHaveBeenCalledTimes(1);
    }
    expect(result.current.pdfDoc).toBeNull();
    expect(args.pdfRef.current).toBeNull();
  });
});
