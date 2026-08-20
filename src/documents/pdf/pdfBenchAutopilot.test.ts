// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfBenchResult } from "./pdfBench";

const logEvent = vi.fn();

vi.mock("../../state/diagnostics", () => ({ logEvent }));

type Autopilot = typeof import("./pdfBenchAutopilot");

async function loadAutopilot(): Promise<Autopilot> {
  vi.resetModules();
  return import("./pdfBenchAutopilot");
}

function result(mode: "buffer" | "url-native" | "custom-range"): PdfBenchResult {
  return {
    schema_version: 1,
    mode,
    run_id: `${mode}-run`,
    launch_kind: "warm",
    run_index: 1,
    run_total: 2,
    started_at: new Date(0).toISOString(),
    platform: "test",
    user_agent: "test",
    pdfjs_version: "test",
    document_ready_ms: 4,
    first_canvas_ms: 8,
    first_canvas_page: 1,
    baseline_memory: null,
    baseline_runtime: {
      js_heap_used_bytes: null,
      js_heap_total_bytes: null,
      js_heap_limit_bytes: null,
      longtask_count: 0,
      longtask_duration_ms: 0,
    },
    first_canvas_snapshot: null,
    late_page_target: null,
    late_page_request_ms: null,
    late_page_ms: null,
    late_page_snapshot: null,
    settled_snapshot: null,
    fixture_label: "fixture",
    source_filename: "fixture.pdf",
    fixture_bytes: 10,
    fixture_sha256: "a".repeat(64),
    fixture_identity_status: "matched",
    error: null,
  };
}

describe("PDF benchmark autopilot", () => {
  beforeEach(() => {
    localStorage.clear();
    logEvent.mockClear();
    vi.unstubAllEnvs();
    (import.meta.env as Record<string, unknown>).DEV = true;
    (import.meta.env as Record<string, unknown>).MODE = "test";
  });

  it("creates interleaved mode plan with requested repeats", async () => {
    const { startAutopilot, autopilotCurrentMode, autopilotOnComplete, autopilotStatus } =
      await loadAutopilot();

    startAutopilot("matrix", ["buffer", "url-native"], 3, false);
    expect(autopilotStatus()).toMatchObject({
      modes: ["buffer", "url-native"],
      repeats: 3,
      index: 0,
      done: false,
    });
    expect(autopilotCurrentMode()).toBe("buffer");

    autopilotOnComplete(result("buffer"));
    expect(autopilotStatus()).toMatchObject({ index: 1, done: false });
    expect(autopilotCurrentMode()).toBe("url-native");
    expect(localStorage.getItem("vr.pdf.bench.mode")).toBe("url-native");
  });

  it("auto-starts from env once, parses valid modes, & rejects invalid repeat", async () => {
    vi.stubEnv("VITE_PDF_BENCH_AUTOPILOT", "1");
    vi.stubEnv("VITE_PDF_BENCH_LABEL", "env-matrix");
    vi.stubEnv("VITE_PDF_BENCH_MODES", "url-native, nope, custom-range");
    vi.stubEnv("VITE_PDF_BENCH_REPEATS", "not-a-number");
    vi.stubEnv("VITE_PDF_BENCH_RUN_ID", "env-run");
    const { maybeAutoStartFromEnv, autopilotStatus } = await loadAutopilot();

    // jsdom cannot perform a real reload; plan creation is the contract under test.
    maybeAutoStartFromEnv();
    expect(autopilotStatus()).toMatchObject({
      label: "env-matrix",
      runId: "env-run",
      modes: ["url-native", "custom-range"],
      repeats: 3,
      index: 0,
      done: false,
    });
  });

  it("does not restart an in-flight plan for same run id, but replaces a prior launch", async () => {
    vi.stubEnv("VITE_PDF_BENCH_AUTOPILOT", "1");
    vi.stubEnv("VITE_PDF_BENCH_LABEL", "same");
    vi.stubEnv("VITE_PDF_BENCH_RUN_ID", "run-1");
    const autopilot = await loadAutopilot();
    autopilot.startAutopilot("same", ["buffer"], 2, false, "run-1");
    localStorage.setItem("vr.pdf.bench.mode", "custom-range");
    autopilot.maybeAutoStartFromEnv();
    expect(autopilot.autopilotStatus()).toMatchObject({ label: "same", index: 0 });
    expect(localStorage.getItem("vr.pdf.bench.mode")).toBe("custom-range");

    vi.stubEnv("VITE_PDF_BENCH_RUN_ID", "run-2");
    autopilot.maybeAutoStartFromEnv();
    expect(autopilot.autopilotStatus()).toMatchObject({
      label: "same",
      runId: "run-2",
      index: 0,
      done: false,
    });
  });

  it("advances exactly once per completion & marks final run done", async () => {
    const { startAutopilot, autopilotOnComplete, autopilotStatus } = await loadAutopilot();
    startAutopilot("single", ["buffer"], 2, false);

    autopilotOnComplete(result("buffer"));
    autopilotOnComplete(result("buffer"));
    expect(autopilotStatus()).toMatchObject({ index: 2, done: true });
    expect(logEvent).toHaveBeenCalledWith("pdf-bench-autopilot-done", expect.any(String));
  });
});
