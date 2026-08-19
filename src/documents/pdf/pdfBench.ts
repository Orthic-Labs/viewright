import { invoke } from "@tauri-apps/api/core";
import { getResourceCensus, type ResourceCensus } from "../../app/resourceCensus";
import {
  autopilotOnComplete,
  autopilotStatus,
  maybeAutoStartFromEnv,
  startAutopilot,
  stopAutopilot,
} from "./pdfBenchAutopilot";

export type PdfBenchLoadMode = "buffer" | "url-native" | "custom-range";

const ENABLED_KEY = "vr.pdf.bench.enabled";
const MODE_KEY = "vr.pdf.bench.mode";
const HISTORY_KEY = "vr.pdf.bench.history.v1";
const MAX_HISTORY = 40;
const SETTLE_POLL_MS = 250;
const SETTLE_QUIET_MS = 1_000;
const SETTLE_MAX_MS = 6_000;

export interface PdfBenchStreamStats {
  readonly enabled: boolean;
  readonly resource_bytes: number;
  readonly head_requests: number;
  readonly full_get_requests: number;
  readonly range_get_requests: number;
  readonly rejected_range_requests: number;
  readonly full_bytes_read: number;
  readonly range_bytes_read: number;
  readonly total_bytes_read: number;
  readonly max_response_bytes: number;
}

export interface PdfBenchProcessMemory {
  readonly root_rss_bytes: number;
  readonly tree_rss_bytes: number;
  readonly process_count: number;
}

export interface PdfBenchSnapshot {
  readonly at_ms: number;
  readonly stream: PdfBenchStreamStats | null;
  readonly process_memory: PdfBenchProcessMemory | null;
  readonly resources: ResourceCensus;
}

export interface PdfBenchResult {
  readonly schema_version: 1;
  readonly mode: PdfBenchLoadMode;
  readonly started_at: string;
  readonly platform: string;
  readonly user_agent: string;
  readonly pdfjs_version: string;
  readonly document_ready_ms: number | null;
  readonly first_canvas_ms: number | null;
  readonly first_canvas_page: number | null;
  readonly baseline_memory: PdfBenchProcessMemory | null;
  readonly first_canvas_snapshot: PdfBenchSnapshot | null;
  readonly settled_snapshot: PdfBenchSnapshot | null;
  readonly error: string | null;
}

interface MutableSession {
  readonly url: string;
  readonly mode: PdfBenchLoadMode;
  readonly startedAt: number;
  readonly startedIso: string;
  readonly platform: string;
  readonly userAgent: string;
  readonly pdfjsVersion: string;
  readonly baselineMemory: PdfBenchProcessMemory | null;
  documentReadyMs: number | null;
  firstCanvasMs: number | null;
  firstCanvasPage: number | null;
  firstCanvasSnapshot: PdfBenchSnapshot | null;
  settledSnapshot: PdfBenchSnapshot | null;
  error: string | null;
  finalized: boolean;
}

let active: MutableSession | null = null;
let settleGeneration = 0;

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function benchEnabled(): boolean {
  if (typeof window === "undefined" || !import.meta.env.DEV) return false;
  try {
    return localStorage.getItem(ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

function normalizeMode(value: string | null): PdfBenchLoadMode {
  return value === "url-native" || value === "custom-range" ? value : "buffer";
}

export function getPdfBenchLoadMode(): PdfBenchLoadMode {
  if (!benchEnabled()) return "buffer";
  try {
    return normalizeMode(localStorage.getItem(MODE_KEY));
  } catch {
    return "buffer";
  }
}

async function safeInvoke<T>(command: string): Promise<T | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<T>(command);
  } catch (error) {
    console.warn(`[pdf-bench] ${command} failed`, error);
    return null;
  }
}

async function streamStats(): Promise<PdfBenchStreamStats | null> {
  return safeInvoke<PdfBenchStreamStats>("pdf_bench_stream_stats");
}

async function processMemory(): Promise<PdfBenchProcessMemory | null> {
  return safeInvoke<PdfBenchProcessMemory>("pdf_bench_process_memory");
}

function elapsed(session: MutableSession): number {
  return Math.max(0, performance.now() - session.startedAt);
}

function serializable(session: MutableSession): PdfBenchResult {
  return {
    schema_version: 1,
    mode: session.mode,
    started_at: session.startedIso,
    platform: session.platform,
    user_agent: session.userAgent,
    pdfjs_version: session.pdfjsVersion,
    document_ready_ms: session.documentReadyMs,
    first_canvas_ms: session.firstCanvasMs,
    first_canvas_page: session.firstCanvasPage,
    baseline_memory: session.baselineMemory,
    first_canvas_snapshot: session.firstCanvasSnapshot,
    settled_snapshot: session.settledSnapshot,
    error: session.error,
  };
}

function loadHistory(): PdfBenchResult[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PdfBenchResult[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(result: PdfBenchResult): void {
  try {
    const history = loadHistory();
    history.push(result);
    while (history.length > MAX_HISTORY) history.shift();
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // Dev-only benchmark history; never an application correctness dependency.
  }
}

async function capture(session: MutableSession): Promise<PdfBenchSnapshot> {
  const [stream, memory] = await Promise.all([streamStats(), processMemory()]);
  return {
    at_ms: elapsed(session),
    stream,
    process_memory: memory,
    resources: getResourceCensus(),
  };
}

async function finalize(session: MutableSession): Promise<void> {
  if (session.finalized) return;
  session.finalized = true;
  const result = serializable(session);
  saveHistory(result);
  await safeInvoke("pdf_bench_stop");
  console.info("[pdf-bench] completed", result);
  // Unattended matrix: record to the diagnostics log and advance to the next mode. No-op unless a
  // plan is active, so hand-driven console runs behave exactly as before.
  autopilotOnComplete(result);
}

async function settle(session: MutableSession, generation: number): Promise<void> {
  const settleStarted = performance.now();
  let lastSignature = "";
  let stableSince = performance.now();

  while (
    active === session &&
    generation === settleGeneration &&
    performance.now() - settleStarted < SETTLE_MAX_MS
  ) {
    await new Promise((resolve) => window.setTimeout(resolve, SETTLE_POLL_MS));
    const stats = await streamStats();
    const signature = stats
      ? `${stats.head_requests}:${stats.full_get_requests}:${stats.range_get_requests}:${stats.total_bytes_read}`
      : "no-native-stats";

    if (signature !== lastSignature) {
      lastSignature = signature;
      stableSince = performance.now();
      continue;
    }
    if (performance.now() - stableSince >= SETTLE_QUIET_MS) break;
  }

  if (active !== session || generation !== settleGeneration) return;
  session.settledSnapshot = await capture(session);
  await finalize(session);
}

export async function beginPdfBench(
  url: string,
  pdfjsVersion: string,
  mode = getPdfBenchLoadMode(),
): Promise<void> {
  if (!benchEnabled()) return;

  settleGeneration++;
  await safeInvoke("pdf_bench_reset");
  const baselineMemory = await processMemory();

  active = {
    url,
    mode,
    startedAt: performance.now(),
    startedIso: new Date().toISOString(),
    platform: navigator.platform,
    userAgent: navigator.userAgent,
    pdfjsVersion,
    baselineMemory,
    documentReadyMs: null,
    firstCanvasMs: null,
    firstCanvasPage: null,
    firstCanvasSnapshot: null,
    settledSnapshot: null,
    error: null,
    finalized: false,
  };

  console.info(`[pdf-bench] started mode=${mode}`);
}

export function markPdfBenchDocumentReady(url: string): void {
  const session = active;
  if (!session || session.url !== url || session.documentReadyMs !== null) return;
  session.documentReadyMs = elapsed(session);
}

export function markPdfBenchFirstCanvasPaint(url: string | undefined, page: number): void {
  const session = active;
  if (!url || !session || session.url !== url || session.firstCanvasMs !== null) return;

  // Record latency before memory/stat snapshots add any benchmark work.
  session.firstCanvasMs = elapsed(session);
  session.firstCanvasPage = page;

  void capture(session).then((snapshot) => {
    if (active === session) session.firstCanvasSnapshot = snapshot;
  });

  const generation = ++settleGeneration;
  void settle(session, generation);
}

export function markPdfBenchError(url: string, error: unknown): void {
  const session = active;
  if (!session || session.url !== url || session.error) return;
  session.error = String((error as { message?: unknown })?.message ?? error);
  void capture(session).then(async (snapshot) => {
    if (active !== session) return;
    session.settledSnapshot = snapshot;
    await finalize(session);
  });
}

async function currentReport(): Promise<PdfBenchResult | null> {
  const session = active;
  if (!session) return null;
  if (!session.settledSnapshot) session.settledSnapshot = await capture(session);
  return serializable(session);
}

function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function installConsoleApi(): void {
  if (typeof window === "undefined" || !import.meta.env.DEV) return;

  const api = {
    status: () => ({
      enabled: benchEnabled(),
      mode: getPdfBenchLoadMode(),
      active: active ? serializable(active) : null,
      history_count: loadHistory().length,
    }),
    enable: (mode: PdfBenchLoadMode = "buffer", reload = true) => {
      localStorage.setItem(ENABLED_KEY, "1");
      localStorage.setItem(MODE_KEY, normalizeMode(mode));
      if (reload) location.reload();
    },
    disable: (reload = false) => {
      localStorage.removeItem(ENABLED_KEY);
      void safeInvoke("pdf_bench_stop");
      if (reload) location.reload();
    },
    setMode: (mode: PdfBenchLoadMode, reload = true) => {
      localStorage.setItem(ENABLED_KEY, "1");
      localStorage.setItem(MODE_KEY, normalizeMode(mode));
      if (reload) location.reload();
    },
    report: currentReport,
    history: loadHistory,
    clearHistory: () => localStorage.removeItem(HISTORY_KEY),
    download: async () => {
      const report = await currentReport();
      const payload = {
        schema_version: 1,
        exported_at: new Date().toISOString(),
        history: loadHistory(),
        active: report,
      };
      downloadJson(`viewright-pdf-bench-${Date.now()}.json`, payload);
      return payload;
    },
    // Unattended matrix (modes x repeats), results written to the diagnostics log.
    autopilot: (label?: string, repeats?: number) =>
      startAutopilot(label ?? "manual", undefined, repeats),
    autopilotStatus,
    stopAutopilot,
  };

  Object.defineProperty(window, "vrPdfBench", {
    configurable: true,
    enumerable: false,
    value: api,
  });

  // Env-driven start so the matrix needs no console at all:
  //   VITE_PDF_BENCH_AUTOPILOT=1 pnpm dev:tauri <file.pdf>
  maybeAutoStartFromEnv();
}

declare global {
  interface Window {
    vrPdfBench?: {
      status(): unknown;
      enable(mode?: PdfBenchLoadMode, reload?: boolean): void;
      disable(reload?: boolean): void;
      setMode(mode: PdfBenchLoadMode, reload?: boolean): void;
      report(): Promise<PdfBenchResult | null>;
      history(): PdfBenchResult[];
      clearHistory(): void;
      download(): Promise<unknown>;
      autopilot(label?: string, repeats?: number): void;
      autopilotStatus(): unknown;
      stopAutopilot(): void;
    };
  }
}

installConsoleApi();
