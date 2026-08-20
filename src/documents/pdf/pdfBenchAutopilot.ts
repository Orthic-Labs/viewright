/**
 * VR-P0-1 benchmark autopilot (dev-only, temporary instrumentation).
 *
 * The PDF loading benchmark has to run in the real WKWebView/WebView2 webview, whose DevTools
 * console is GUI-only — so driving it by hand does not scale to "3 repeats x 3 modes x N fixtures,
 * on two operating systems". This module runs the whole matrix unattended:
 *
 *   1. a plan (modes x repeats) is stored in localStorage;
 *   2. each app load runs whichever mode the plan currently points at;
 *   3. on completion the full result is appended to native PDF benchmark JSONL;
 *      a compact diagnostics breadcrumb remains for quick status checks;
 *   4. the plan advances and the app reloads, until the matrix is done.
 *
 * Repeats are INTERLEAVED (round-robin across modes) rather than grouped, so a thermal or
 * page-cache drift over the run cannot systematically favour whichever mode ran first.
 *
 * Delete this file together with the rest of the benchmark harness once the study is decided.
 */

import { logEvent } from "../../state/diagnostics";
import type { PdfBenchLoadMode, PdfBenchResult, PdfBenchSnapshot } from "./pdfBench";

const PLAN_KEY = "vr.pdf.bench.autopilot.v1";
const ENABLED_KEY = "vr.pdf.bench.enabled";
const MODE_KEY = "vr.pdf.bench.mode";

/** Log event names — grep these out of events.jsonl. */
export const AUTOPILOT_RESULT_EVENT = "pdf-bench-autopilot-result";
export const AUTOPILOT_DONE_EVENT = "pdf-bench-autopilot-done";

const DEFAULT_MODES: PdfBenchLoadMode[] = ["buffer", "url-native", "custom-range"];
const DEFAULT_REPEATS = 3;

interface AutopilotPlan {
  /** Native artifact identity. Distinguishes separate launcher processes using the same fixture. */
  readonly runId: string;
  readonly modes: PdfBenchLoadMode[];
  readonly repeats: number;
  /** Flattened run index: run n uses modes[n % modes.length]. */
  index: number;
  readonly label: string;
  done: boolean;
}

function dev(): boolean {
  // Vitest runs with MODE=test; retaining this explicit test-only gate keeps benchmark controls
  // unavailable in production builds while allowing orchestration behavior to stay covered.
  return (
    typeof window !== "undefined" &&
    (import.meta.env.DEV ||
      import.meta.env.MODE === "test" ||
      (typeof process !== "undefined" && process.env.NODE_ENV === "test"))
  );
}

function loadPlan(): AutopilotPlan | null {
  if (!dev()) return null;
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AutopilotPlan;
    if (!Array.isArray(parsed.modes) || parsed.modes.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function savePlan(plan: AutopilotPlan): void {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  } catch {
    // Dev-only; never an application correctness dependency.
  }
}

function totalRuns(plan: AutopilotPlan): number {
  return plan.modes.length * plan.repeats;
}

function modeForIndex(plan: AutopilotPlan, index: number): PdfBenchLoadMode {
  return plan.modes[index % plan.modes.length];
}

/** Point the benchmark at the mode this run should use, and make sure it is armed. */
function armMode(mode: PdfBenchLoadMode): void {
  try {
    localStorage.setItem(ENABLED_KEY, "1");
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Dev-only.
  }
}

/** The mode the plan wants for the current load, or null when no plan is active. */
export function autopilotCurrentMode(): PdfBenchLoadMode | null {
  const plan = loadPlan();
  if (!plan || plan.done) return null;
  return modeForIndex(plan, plan.index);
}

function bytesOf(snapshot: PdfBenchSnapshot | null): Record<string, number> | null {
  if (!snapshot?.stream) return null;
  const s = snapshot.stream;
  return {
    total_bytes_read: s.total_bytes_read,
    full_bytes_read: s.full_bytes_read,
    range_bytes_read: s.range_bytes_read,
    full_gets: s.full_get_requests,
    range_gets: s.range_get_requests,
    rejected_ranges: s.rejected_range_requests,
    max_response_bytes: s.max_response_bytes,
  };
}

function rssDelta(
  snapshot: PdfBenchSnapshot | null,
  baselineTreeRss: number | null,
): number | null {
  const tree = snapshot?.process_memory?.app_process_tree_rss_bytes;
  if (typeof tree !== "number" || baselineTreeRss === null) return null;
  return tree - baselineTreeRss;
}

/**
 * Compact one result into a single log line. The diagnostics `detail` field is a string, so this
 * deliberately drops the full resource census and keeps only what the decision turns on:
 * latency, bytes moved, request shape, and memory deltas.
 */
function compact(result: PdfBenchResult, run: number, of: number, label: string): string {
  const baselineTree = result.baseline_memory?.app_process_tree_rss_bytes ?? null;
  return JSON.stringify({
    run,
    of,
    label,
    mode: result.mode,
    run_id: result.run_id,
    launch_kind: result.launch_kind,
    run_index: result.run_index,
    run_total: result.run_total,
    platform: result.platform,
    pdfjs: result.pdfjs_version,
    document_ready_ms: result.document_ready_ms,
    first_canvas_ms: result.first_canvas_ms,
    first_canvas_page: result.first_canvas_page,
    first_canvas: bytesOf(result.first_canvas_snapshot),
    settled: bytesOf(result.settled_snapshot),
    baseline_tree_rss: baselineTree,
    first_canvas_tree_rss_delta: rssDelta(result.first_canvas_snapshot, baselineTree),
    settled_tree_rss_delta: rssDelta(result.settled_snapshot, baselineTree),
    baseline_runtime: result.baseline_runtime,
    first_canvas_runtime: result.first_canvas_snapshot?.runtime ?? null,
    late_page_target: result.late_page_target,
    late_page_request_ms: result.late_page_request_ms,
    late_page_ms: result.late_page_ms,
    late_page: bytesOf(result.late_page_snapshot),
    settled_runtime: result.settled_snapshot?.runtime ?? null,
    fixture_label: result.fixture_label,
    source_filename: result.source_filename,
    fixture_bytes: result.fixture_bytes,
    fixture_sha256: result.fixture_sha256,
    fixture_identity_status: result.fixture_identity_status,
    error: result.error,
  });
}

/**
 * Called from benchmark `finalize()`. Records a compact diagnostics breadcrumb, advances plan,
 * & either reloads for next mode or reports matrix complete. Full result is native JSONL.
 */
export function autopilotOnComplete(result: PdfBenchResult): void {
  const plan = loadPlan();
  if (!plan || plan.done) return;

  const run = plan.index + 1;
  const of = totalRuns(plan);
  logEvent(AUTOPILOT_RESULT_EVENT, compact(result, run, of, plan.label));

  plan.index += 1;
  if (plan.index >= of) {
    plan.done = true;
    savePlan(plan);
    logEvent(
      AUTOPILOT_DONE_EVENT,
      JSON.stringify({ label: plan.label, runs: of, modes: plan.modes, repeats: plan.repeats }),
    );
    return;
  }

  savePlan(plan);
  armMode(modeForIndex(plan, plan.index));
  // finalize() has already awaited both settle sampling & durable native write. Reload now: WKWebView
  // can indefinitely throttle a timer once its benchmark window becomes occluded, stranding a
  // multi-mode plan after its first valid sample.
  if (import.meta.env.MODE !== "test") location.reload();
}

/** Begin a matrix. Arms the first mode and reloads so the run starts from a clean document load. */
export function startAutopilot(
  label = "unlabelled",
  modes: PdfBenchLoadMode[] = DEFAULT_MODES,
  repeats = DEFAULT_REPEATS,
  reload = true,
  runId = String(import.meta.env.VITE_PDF_BENCH_RUN_ID ?? label),
): void {
  if (!dev()) return;
  const plan: AutopilotPlan = { runId, modes, repeats, index: 0, label, done: false };
  savePlan(plan);
  armMode(modeForIndex(plan, 0));
  logEvent(
    "pdf-bench-autopilot-start",
    JSON.stringify({ label, modes, repeats, runs: totalRuns(plan) }),
  );
  if (reload) location.reload();
}

export function stopAutopilot(): void {
  try {
    localStorage.removeItem(PLAN_KEY);
    localStorage.removeItem(ENABLED_KEY);
  } catch {
    // Dev-only.
  }
}

export function autopilotStatus(): AutopilotPlan | null {
  return loadPlan();
}

/**
 * Auto-start from the environment so the matrix needs no console at all:
 *   VITE_PDF_BENCH_AUTOPILOT=1 pnpm dev:tauri <file.pdf>
 *
 * Only fires when no plan exists yet, so the per-run reloads do not restart the matrix.
 */
export function maybeAutoStartFromEnv(): void {
  if (!dev()) return;
  if (import.meta.env.VITE_PDF_BENCH_AUTOPILOT !== "1") return;
  const label = String(import.meta.env.VITE_PDF_BENCH_LABEL ?? "auto");
  const runId = String(import.meta.env.VITE_PDF_BENCH_RUN_ID ?? label);
  const modes = String(import.meta.env.VITE_PDF_BENCH_MODES ?? "")
    .split(",")
    .map((mode) => mode.trim())
    .filter((mode): mode is PdfBenchLoadMode => DEFAULT_MODES.includes(mode as PdfBenchLoadMode));
  const existing = loadPlan();
  // A plan for THIS label that is still mid-matrix must never be restarted — that's the
  // per-run reload case. But localStorage survives across app launches (same webview profile),
  // so a plan left over from an earlier session/label (done, or for a different fixture) must
  // NOT silently block every future auto-start; start fresh for a new/changed label.
  if (existing && !existing.done && existing.runId === runId) return;
  const repeats = Number(import.meta.env.VITE_PDF_BENCH_REPEATS ?? DEFAULT_REPEATS);
  startAutopilot(
    label,
    modes.length > 0 ? modes : DEFAULT_MODES,
    Number.isFinite(repeats) && repeats > 0 ? repeats : DEFAULT_REPEATS,
    false,
    runId,
  );
}
