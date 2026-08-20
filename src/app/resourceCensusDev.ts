import { getResourceCensus, type ResourceCensus } from "./resourceCensus";

type ResourceMatrixFormat = "shell" | "txt" | "md" | "html" | "docx" | "image" | "pdf";
type ResourceMatrixScenario = "A" | "B" | "E";
const RESOURCE_MATRIX_FORMATS = new Set<ResourceMatrixFormat>([
  "shell",
  "txt",
  "md",
  "html",
  "docx",
  "image",
  "pdf",
]);
const MATRIX_POLL_MS = 100;
const MATRIX_QUIET_MS = 1_000;
const MATRIX_TIMEOUT_MS = 45_000;

declare global {
  interface Window {
    /**
     * Development/QA-only read surface for the cross-format resource matrix. It deliberately
     * exposes a snapshot function, not mutable registry state or app controls.
     */
    __viewrightResourceCensus?: () => ResourceCensus;
    /** Development-only one-shot matrix probe status, for native QA inspection. */
    __viewrightResourceMatrixStatus?: () => {
      readonly state: string;
      readonly error: string | null;
    };
  }
}

/** Install only in dev or an explicitly-built browser-QA artifact; production has no global. */
export function installResourceCensusDevHook(): void {
  if (typeof window === "undefined") return;
  if (!import.meta.env.DEV && import.meta.env.VITE_VIEWRIGHT_BROWSER_QA !== "1") return;
  window.__viewrightResourceCensus = getResourceCensus;
  installResourceMatrixAutopilot();
}

function resourceMatrixFormat(): ResourceMatrixFormat | null {
  const raw = import.meta.env.VITE_RESOURCE_MATRIX_FORMAT;
  return RESOURCE_MATRIX_FORMATS.has(raw as ResourceMatrixFormat)
    ? (raw as ResourceMatrixFormat)
    : null;
}

function resourceMatrixScenario(format: ResourceMatrixFormat): ResourceMatrixScenario | null {
  if (format === "shell") return "A";
  const raw = import.meta.env.VITE_RESOURCE_MATRIX_SCENARIO;
  return raw === "B" || raw === "E" ? raw : null;
}

function resourceMatrixRuntime() {
  const memory = (
    performance as Performance & {
      memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
    }
  ).memory;
  return {
    js_heap_used_bytes: memory?.usedJSHeapSize ?? null,
    js_heap_total_bytes: memory?.totalJSHeapSize ?? null,
    js_heap_limit_bytes: memory?.jsHeapSizeLimit ?? null,
  };
}

function resourceMatrixTransfer() {
  const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  return {
    requests: entries.length,
    transfer_bytes: entries.reduce((total, entry) => total + (entry.transferSize || 0), 0),
    decoded_body_bytes: entries.reduce((total, entry) => total + (entry.decodedBodySize || 0), 0),
  };
}

function resourceMatrixReady(format: ResourceMatrixFormat, census: ResourceCensus): boolean {
  if (format === "shell") return census.heavy === 0;
  if (format === "pdf") return (census.byKind["pdf-page-canvas"] ?? 0) > 0;
  return (census.byFormat[format]?.live ?? 0) > 0;
}

async function resourceMatrixProcessMemory() {
  if (!("__TAURI_INTERNALS__" in window)) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<{
      app_process_rss_bytes: number;
      app_process_tree_rss_bytes: number;
      app_process_count: number;
    } | null>("pdf_bench_process_memory");
  } catch {
    return null;
  }
}

async function writeResourceMatrixResult(runId: string, result: unknown): Promise<void> {
  if (!("__TAURI_INTERNALS__" in window)) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("pdf_bench_write_result", { runId, result });
}

/**
 * Native first-open collector. It is explicitly opt-in, uses existing debug-only PDF benchmark
 * commands solely as an append-only local artifact sink, & leaves all production behavior alone.
 */
function installResourceMatrixAutopilot(): void {
  if (import.meta.env.VITE_RESOURCE_MATRIX_AUTOPILOT !== "1") return;
  const format = resourceMatrixFormat();
  const runId = import.meta.env.VITE_RESOURCE_MATRIX_RUN_ID;
  const scenario = format ? resourceMatrixScenario(format) : null;
  if (!format || !scenario || !runId || !("__TAURI_INTERNALS__" in window)) return;
  const startedAt = performance.now();
  const baseline = getResourceCensus();
  const state = { value: "waiting", error: null as string | null };
  window.__viewrightResourceMatrixStatus = () => ({ state: state.value, error: state.error });
  let quietSince: number | null = null;
  let lastSignature = "";
  const deadline = startedAt + MATRIX_TIMEOUT_MS;

  const complete = async (
    error: string | null,
    steady: ResourceCensus,
    afterClose: ResourceCensus | null,
    usefulReadyAt: number,
  ) => {
    if (state.value === "writing" || state.value === "written" || state.value === "failed") return;
    state.value = "writing";
    state.error = error;
    const result = {
      schema_version: 1,
      scenario,
      platform: navigator.userAgent.includes("Windows") ? "windows" : "macos",
      format: format === "shell" ? null : format,
      sample_id: runId,
      method: "native-resource-matrix-autopilot",
      fixture:
        format === "shell"
          ? null
          : {
              source_filename: import.meta.env.VITE_RESOURCE_MATRIX_FIXTURE_FILENAME ?? null,
              bytes: Number(import.meta.env.VITE_RESOURCE_MATRIX_FIXTURE_BYTES) || null,
              sha256: import.meta.env.VITE_RESOURCE_MATRIX_FIXTURE_SHA256 ?? null,
            },
      useful_paint_ms: error ? null : Math.max(0, usefulReadyAt - startedAt),
      peak_observed_ms: Math.max(0, performance.now() - startedAt),
      resources: { before: baseline, steady, after_close: afterClose },
      runtime: resourceMatrixRuntime(),
      process_memory: await resourceMatrixProcessMemory(),
      transfer: resourceMatrixTransfer(),
      close: { attempted: scenario === "E" },
      tab_count: null,
      dirty_formats: [],
      error,
    };
    try {
      await writeResourceMatrixResult(runId, result);
      state.value = "written";
    } catch (writeError) {
      state.value = "failed";
      state.error = `artifact write failed: ${String(writeError)}`;
    }
  };

  const closeAndComplete = (steady: ResourceCensus, usefulReadyAt: number) => {
    state.value = "closing";
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "w",
        code: "KeyW",
        ctrlKey: navigator.userAgent.includes("Windows"),
        metaKey: !navigator.userAgent.includes("Windows"),
        bubbles: true,
        cancelable: true,
      }),
    );
    const pollClose = () => {
      const current = getResourceCensus();
      if (format !== "shell" && (current.byFormat[format]?.live ?? 0) === 0) {
        void complete(null, steady, current, usefulReadyAt);
        return;
      }
      if (performance.now() >= deadline) {
        void complete(
          `timed out waiting for ${format} close release`,
          steady,
          current,
          usefulReadyAt,
        );
        return;
      }
      window.setTimeout(pollClose, MATRIX_POLL_MS);
    };
    window.setTimeout(pollClose, MATRIX_POLL_MS);
  };

  const poll = () => {
    if (state.value !== "waiting") return;
    const now = performance.now();
    const current = getResourceCensus();
    if (!resourceMatrixReady(format, current)) {
      if (now >= deadline)
        void complete(`timed out waiting for ${format} useful readiness`, current, null, now);
      else window.setTimeout(poll, MATRIX_POLL_MS);
      return;
    }
    const signature = JSON.stringify(current);
    if (signature !== lastSignature) {
      lastSignature = signature;
      quietSince = now;
    }
    if (quietSince !== null && now - quietSince >= MATRIX_QUIET_MS) {
      if (scenario === "E") closeAndComplete(current, now);
      else void complete(null, current, null, now);
      return;
    }
    window.setTimeout(poll, MATRIX_POLL_MS);
  };
  window.setTimeout(poll, MATRIX_POLL_MS);
}
