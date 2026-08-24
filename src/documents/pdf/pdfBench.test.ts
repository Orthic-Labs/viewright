// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const getResourceCensus = vi.fn(() => ({
  live: 0,
  heavy: 0,
  estimatedBytes: 0,
  pinnedDirty: 0,
  evictableDirty: 0,
  byKind: {},
  byFormat: {},
}));
const autopilotOnComplete = vi.fn();
const autopilotStatus = vi.fn(() => null);

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../../app/resourceCensus", () => ({ getResourceCensus }));
vi.mock("./pdfBenchAutopilot", () => ({
  autopilotOnComplete,
  autopilotStatus,
  maybeAutoStartFromEnv: vi.fn(),
  startAutopilot: vi.fn(),
  stopAutopilot: vi.fn(),
}));

const stats = {
  enabled: true,
  resource_bytes: 100,
  head_requests: 1,
  full_get_requests: 0,
  range_get_requests: 2,
  rejected_range_requests: 0,
  full_bytes_read: 0,
  range_bytes_read: 100,
  total_bytes_read: 100,
  max_response_bytes: 64,
};

const originalNavigatorPlatform = window.navigator.platform;

function setNavigatorPlatform(platform: string): void {
  Object.defineProperty(window.navigator, "platform", {
    configurable: true,
    value: platform,
  });
}

async function loadBench() {
  vi.resetModules();
  return import("./pdfBench");
}

async function flush() {
  for (let index = 0; index < 12; index += 1) {
    await vi.runAllTicks();
    await Promise.resolve();
  }
}

describe("PDF benchmark lifecycle", () => {
  afterEach(() => setNavigatorPlatform(originalNavigatorPlatform));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.unstubAllEnvs();
    localStorage.clear();
    invoke.mockReset();
    getResourceCensus.mockClear();
    autopilotOnComplete.mockReset();
    autopilotStatus.mockReset();
    autopilotStatus.mockReturnValue(null);
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
    invoke.mockImplementation(async (command: string) => {
      if (command === "pdf_bench_process_memory") {
        return {
          app_process_rss_bytes: 1,
          app_process_tree_rss_bytes: 2,
          app_process_count: 1,
        };
      }
      if (command === "pdf_bench_stream_stats") return stats;
      if (command === "pdf_bench_write_result") return "/tmp/result.jsonl";
      return null;
    });
  });

  it("uses custom range as normal default on macOS", async () => {
    setNavigatorPlatform("MacIntel");
    const bench = await loadBench();

    expect(bench.getPdfBenchLoadMode()).toBe("custom-range");
  });

  it("uses the portable buffer path outside Tauri", async () => {
    setNavigatorPlatform("MacIntel");
    delete (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    const bench = await loadBench();

    expect(bench.getPdfBenchLoadMode()).toBe("buffer");
  });

  it("keeps prior full-buffer default on Windows until WebView2 corpus exists", async () => {
    setNavigatorPlatform("Win32");
    const bench = await loadBench();

    expect(bench.getPdfBenchLoadMode()).toBe("buffer");
  });

  it("allows benchmark mode to override Windows safe default", async () => {
    setNavigatorPlatform("Win32");
    localStorage.setItem("vr.pdf.bench.enabled", "1");
    localStorage.setItem("vr.pdf.bench.mode", "custom-range");
    const bench = await loadBench();

    expect(bench.getPdfBenchLoadMode()).toBe("custom-range");
  });

  it("clamps late target 90 to navigator page 8 & records page 8 completion", async () => {
    vi.stubEnv("VITE_PDF_BENCH_LATE_PAGE", "90");
    const bench = await loadBench();
    localStorage.setItem("vr.pdf.bench.enabled", "1");
    const navigator = vi.fn((requested: number) => Math.min(requested, 8));
    bench.registerPdfBenchLatePageNavigator(navigator);

    await bench.beginPdfBench("broker://pdf", "test", "buffer");
    bench.markPdfBenchDocumentReady("broker://pdf");
    bench.markPdfBenchFirstCanvasPaint("broker://pdf", 1);
    await flush();
    expect(navigator).toHaveBeenCalledWith(90);

    bench.markPdfBenchFirstCanvasPaint("broker://pdf", 8);
    await flush();
    await vi.advanceTimersByTimeAsync(2_500);
    await flush();

    expect(autopilotOnComplete).toHaveBeenCalledTimes(1);
    expect(autopilotOnComplete.mock.calls[0][0]).toMatchObject({
      late_page_target: 8,
      late_page_ms: expect.any(Number),
      late_page_snapshot: expect.any(Object),
      error: null,
    });
  });

  it("records zero-cost late-page evidence when target clamps to first page", async () => {
    vi.stubEnv("VITE_PDF_BENCH_LATE_PAGE", "90");
    const bench = await loadBench();
    localStorage.setItem("vr.pdf.bench.enabled", "1");
    bench.registerPdfBenchLatePageNavigator(() => 1);

    await bench.beginPdfBench("broker://one-page", "test", "buffer");
    bench.markPdfBenchDocumentReady("broker://one-page");
    bench.markPdfBenchFirstCanvasPaint("broker://one-page", 1);
    await flush();
    await vi.advanceTimersByTimeAsync(2_500);
    await flush();

    expect(autopilotOnComplete.mock.calls[0][0]).toMatchObject({
      late_page_target: 1,
      late_page_ms: 0,
      late_page_snapshot: expect.any(Object),
      error: null,
    });
  });

  it("awaits native durable write before advancing autopilot", async () => {
    const writeResult = Promise.withResolvers<string>();
    invoke.mockImplementation(async (command: string) => {
      if (command === "pdf_bench_process_memory") {
        return {
          app_process_rss_bytes: 1,
          app_process_tree_rss_bytes: 2,
          app_process_count: 1,
        };
      }
      if (command === "pdf_bench_stream_stats") return stats;
      if (command === "pdf_bench_write_result") return writeResult.promise;
      return null;
    });
    const bench = await loadBench();
    localStorage.setItem("vr.pdf.bench.enabled", "1");
    await bench.beginPdfBench("broker://pdf", "test", "buffer");
    bench.markPdfBenchFirstCanvasPaint("broker://pdf", 1);
    await flush();
    await vi.advanceTimersByTimeAsync(2_500);
    await flush();

    expect(invoke).toHaveBeenCalledWith("pdf_bench_write_result", expect.any(Object));
    expect(autopilotOnComplete).not.toHaveBeenCalled();
    writeResult.resolve("/tmp/result.jsonl");
    await flush();
    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(autopilotOnComplete).toHaveBeenCalledTimes(1);
  });

  it("does not advance autopilot when durable write fails", async () => {
    invoke.mockImplementation(async (command: string) => {
      if (command === "pdf_bench_process_memory") {
        return {
          app_process_rss_bytes: 1,
          app_process_tree_rss_bytes: 2,
          app_process_count: 1,
        };
      }
      if (command === "pdf_bench_stream_stats") return stats;
      if (command === "pdf_bench_write_result") throw new Error("disk full");
      return null;
    });
    const bench = await loadBench();
    localStorage.setItem("vr.pdf.bench.enabled", "1");
    await bench.beginPdfBench("broker://pdf", "test", "buffer");
    bench.markPdfBenchFirstCanvasPaint("broker://pdf", 1);
    await flush();
    await vi.advanceTimersByTimeAsync(2_500);
    await flush();

    expect(invoke).toHaveBeenCalledWith("pdf_bench_write_result", expect.any(Object));
    expect(autopilotOnComplete).not.toHaveBeenCalled();
  });

  it("keeps benchmark lifecycle alive when WebView rejects long-task observation", async () => {
    const original = globalThis.PerformanceObserver;
    Object.defineProperty(globalThis, "PerformanceObserver", {
      configurable: true,
      value: class UnsupportedPerformanceObserver {
        constructor() {
          throw new Error("longtask observer unsupported");
        }
      },
    });
    try {
      const bench = await loadBench();
      localStorage.setItem("vr.pdf.bench.enabled", "1");
      await expect(bench.beginPdfBench("broker://pdf", "test", "buffer")).resolves.toBeUndefined();
      bench.markPdfBenchFirstCanvasPaint("broker://pdf", 1);
      await flush();
      await vi.advanceTimersByTimeAsync(2_500);
      await flush();
      expect(autopilotOnComplete).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, "PerformanceObserver", {
        configurable: true,
        value: original,
      });
    }
  });
});
