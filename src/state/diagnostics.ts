// Lightweight local diagnostics. Captures uncaught errors, unhandled rejections, and each page
// load into a localStorage ring buffer that SURVIVES reloads — so a "stuck on load → unexpected
// restart" leaves a readable trail. Read via `window.vrDiagnostics()` in console.

import { createLogsClient, installWindowCrashCapture } from "@rightkit/logs";
import { invoke } from "@tauri-apps/api/core";

const KEY = "vr.diagnostics";
const LEGACY_KEYS = ["vr.telemetry", "rr.telemetry"];
const MAX = 80;
// Idle flush: bounded so a busy UI still persists the trail within ~2 s; the fallback covers WebViews
// without requestIdleCallback (WKWebView).
const FLUSH_TIMEOUT_MS = 2000;
const FLUSH_FALLBACK_DELAY_MS = 1000;
// Consecutive-event dedup: the same kind+msg firing within this window is collapsed
// into one entry. Kills hover-spam (sidebar:collapsed-close:show fires on every
// pointerenter) without losing the first occurrence or genuinely repeated events.
const DEDUP_WINDOW_MS = 1000;
let lastEventKey = "";
let lastEventAt = 0;
// Mirrors settings.tsx STORE_KEY. diagnostics runs before the React settings context, so it reads
// the persisted settings directly (once, then cached) to honor the diagnostics toggle. Default ON
// (absent settings = on).
const SETTINGS_KEY = "vr.settings.v1";
let installed = false;
const TAURI_LISTENER_TEARDOWN_RACE = "listeners[eventId].handlerId";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

// `name` carries the call site's static label ("open:start", "mdx:compile-error") so an exported
// bundle says WHAT happened rather than just how often. `detail` is deliberately absent and must stay
// that way: it holds file paths, document names, and hrefs, none of which belong in telemetry.
const sharedLogs = createLogsClient({
  invoke,
  allowedFields: ["kind", "surface", "duration_ms", "name"],
});

interface Entry {
  t: string;
  kind: "load" | "error" | "rejection" | "event" | "perf";
  msg: string;
  detail?: string;
}

function loadStoredEntries(): Entry[] {
  try {
    const raw =
      localStorage.getItem(KEY) ??
      LEGACY_KEYS.map((legacy) => localStorage.getItem(legacy)).find(Boolean) ??
      "[]";
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Entry[]).slice(-MAX) : [];
  } catch {
    return [];
  }
}

// In-memory ring. Loaded from localStorage once (lazily; the persisted format — a JSON array of
// entries under KEY, with the legacy keys as a read fallback — is unchanged) and written back on
// idle / pagehide / hidden instead of a synchronous read-parse-stringify-write per event. Tab
// switches and view changes log events, so the old per-event round trip sat on the interaction path.
let ring: Entry[] | null = null;
let dirty = false;
let legacyKeysRemoved = false;
let cancelScheduledFlush: (() => void) | null = null;
let lifecycleListenersInstalled = false;
// Cached privacy toggle. `undefined` = not read yet: read from the persisted settings once, then
// kept current by `setDiagnosticsEnabled` (App mirrors the settings context into it) and by
// `storage` events from other windows.
let enabledCache: boolean | undefined;

function ensureRing(): Entry[] {
  if (ring === null) ring = loadStoredEntries();
  return ring;
}

function enabledFromSettingsJson(raw: string | null): boolean {
  if (!raw) return true;
  try {
    return (JSON.parse(raw) as { diagnostics?: boolean }).diagnostics !== false;
  } catch {
    return true;
  }
}

/** Whether diagnostic events should be persisted. Errors are always console-logged regardless; this
 *  gates renderer storage & the native durable log through the shared settings mirror. */
function diagnosticsEnabled(): boolean {
  if (enabledCache === undefined) {
    try {
      enabledCache = enabledFromSettingsJson(localStorage.getItem(SETTINGS_KEY));
    } catch {
      enabledCache = true;
    }
    installLifecycleListeners();
  }
  return enabledCache;
}

/**
 * Keep cached privacy toggle in step with settings context. Settings provider persists localStorage
 * & SQLite mirror; App calls this whenever `settings.diagnostics` changes so hot logEvent path never
 * re-reads & re-parses settings blob.
 */
export function setDiagnosticsEnabled(enabled: boolean) {
  const was = enabledCache;
  enabledCache = enabled;
  installLifecycleListeners();
  // Entries captured while enabled were already accepted for persistence (the old code wrote them
  // synchronously); write them now rather than leaving them to a later idle flush.
  if (was !== false && !enabled) flushDiagnostics();
}

/** Write the in-memory ring to localStorage now. Runs on idle, pagehide and hidden visibility. */
export function flushDiagnostics() {
  cancelScheduledFlush?.();
  cancelScheduledFlush = null;
  if (!dirty || ring === null) return;
  dirty = false;
  try {
    localStorage.setItem(KEY, JSON.stringify(ring));
    // The current key now holds the migrated legacy trail; drop the old keys once per session.
    if (!legacyKeysRemoved) {
      for (const legacy of LEGACY_KEYS) localStorage.removeItem(legacy);
      legacyKeysRemoved = true;
    }
  } catch {
    /* storage full / unavailable — non-fatal */
  }
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

function scheduleFlush() {
  if (cancelScheduledFlush) return;
  if (typeof window === "undefined") {
    flushDiagnostics();
    return;
  }
  const w = window as IdleWindow;
  const run = () => {
    cancelScheduledFlush = null;
    flushDiagnostics();
  };
  if (typeof w.requestIdleCallback === "function") {
    const id = w.requestIdleCallback(run, { timeout: FLUSH_TIMEOUT_MS });
    cancelScheduledFlush = () => w.cancelIdleCallback?.(id);
  } else {
    const id = window.setTimeout(run, FLUSH_FALLBACK_DELAY_MS);
    cancelScheduledFlush = () => window.clearTimeout(id);
  }
}

function installLifecycleListeners() {
  if (lifecycleListenersInstalled || typeof window === "undefined") return;
  lifecycleListenersInstalled = true;
  window.addEventListener("pagehide", flushDiagnostics);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushDiagnostics();
  });
  // Settings changed in another window (same-window writes don't fire `storage`; App covers those).
  window.addEventListener("storage", (e) => {
    if (e.key === SETTINGS_KEY || e.key === null) {
      enabledCache = enabledFromSettingsJson(e.key === null ? null : e.newValue);
    }
  });
}

/** Erase the persisted diagnostic log. Exposed in Settings → Privacy and on `window.vrClearDiagnostics`. */
export function clearDiagnostics() {
  cancelScheduledFlush?.();
  cancelScheduledFlush = null;
  ring = [];
  dirty = false;
  try {
    localStorage.removeItem(KEY);
    for (const legacy of LEGACY_KEYS) localStorage.removeItem(legacy);
    legacyKeysRemoved = true;
  } catch {
    /* unavailable — non-fatal */
  }
}

// `nativeLogged`: the entry already reaches the native log through the shared crash capture, so the
// renderer-event mirror below is skipped (no double record of one uncaught error).
function push(entry: Entry, nativeLogged = false) {
  // Consecutive-event dedup: skip the same kind+msg within the window.
  const key = `${entry.kind}:${entry.msg}`;
  const now = Date.now();
  if (key === lastEventKey && now - lastEventAt < DEDUP_WINDOW_MS) return;
  lastEventKey = key;
  lastEventAt = now;

  if (diagnosticsEnabled()) {
    if (isTauri() && !nativeLogged) {
      const fields = { kind: entry.kind, surface: "renderer", name: entry.msg };
      if (entry.kind === "error" || entry.kind === "rejection") {
        sharedLogs.error("renderer_error", fields);
      } else if (entry.kind === "perf") {
        const match = entry.detail?.match(/(\d+)ms$/);
        sharedLogs.info("renderer_perf", {
          ...fields,
          duration_ms: match ? Number(match[1]) : 0,
        });
      } else {
        sharedLogs.info(`renderer_${entry.kind}`, fields);
      }
    }
    const log = ensureRing();
    log.push(entry);
    if (log.length > MAX) log.splice(0, log.length - MAX);
    dirty = true;
    // Errors are rare and are exactly what a crash trail must keep: persist those immediately.
    if (entry.kind === "error" || entry.kind === "rejection") flushDiagnostics();
    else scheduleFlush();
  }
  if (entry.kind === "error" || entry.kind === "rejection") {
    console.error("[vr]", entry.kind, entry.msg, entry.detail ?? "");
  }
}

/** Record a named lifecycle event (e.g. opening/rendering a document) for trace context. */
export function logEvent(msg: string, detail?: string) {
  push({ t: new Date().toISOString(), kind: "event", msg, detail });
}

/**
 * Record a HANDLED failure — one the app recovered from, but that must stay visible.
 *
 * Use this, not logEvent, whenever a catch block swallows something a user would call a bug.
 * `msg` now reaches telemetry as the `name` field, so an event is no longer anonymous — but it still
 * arrives as `renderer_event` at INFO level, among hundreds of routine ones. "error" arrives as
 * `renderer_error` at error level, which is what someone reading an export actually filters on.
 * (2026-07-17: the legal gate's rejected window resize was logged as an event and stayed invisible
 * because nothing distinguished it; naming helps, but level is still what makes it findable.)
 */
export function logError(msg: string, detail?: string) {
  push({ t: new Date().toISOString(), kind: "error", msg, detail });
}

/**
 * Record elapsed time for local pressure-test breadcrumbs.
 * @param startedAt Timestamp from performance.now(), not Date.now().
 */
export function logPerf(msg: string, startedAt: number, detail?: string) {
  const elapsedMs = Math.max(0, Math.round(performance.now() - startedAt));
  push({
    t: new Date().toISOString(),
    kind: "perf",
    msg,
    detail: detail ? `${detail}; ${elapsedMs}ms` : `${elapsedMs}ms`,
  });
}

export function getDiagnostics(): Entry[] {
  return ensureRing().slice();
}

export function diagnosticsText(): string {
  return JSON.stringify(getDiagnostics(), null, 2);
}

/** Collect the durable Rust bundle in Tauri; retain the browser log for QA/dev fallback. */
export async function collectDiagnosticsText(): Promise<string> {
  if (!isTauri()) return diagnosticsText();
  const bundle = await sharedLogs.collectDiagnostics<unknown>();
  return JSON.stringify(bundle, null, 2);
}

/** Clear both the compatibility browser trail and the durable shared log. */
export async function clearAllDiagnostics(): Promise<void> {
  clearDiagnostics();
  if (isTauri()) await sharedLogs.clear();
}

export function isBenignTauriListenerTeardown(reason: unknown): boolean {
  return String(reason ?? "").includes(TAURI_LISTENER_TEARDOWN_RACE);
}

/** Cap on one serialized rejection reason: a single oversized payload must not evict the whole ring. */
const MAX_REASON_CHARS = 500;

/**
 * Render a promise-rejection reason as something a human can act on.
 *
 * `String(reason)` collapsed every structured error to "[object Object]" — and a Tauri invoke
 * rejects with exactly that shape (`ViewRightError` serializes to `{ code, message }`), so the one
 * class of failure most worth diagnosing was the one class that logged nothing usable.
 */
export function describeRejectionReason(reason: unknown): string {
  if (reason === undefined || reason === null) return "unknown";
  if (typeof reason === "string") return reason.slice(0, MAX_REASON_CHARS);
  if (reason instanceof Error) {
    return `${reason.name}: ${reason.message}`.slice(0, MAX_REASON_CHARS);
  }
  if (typeof reason === "object") {
    const { code, message } = reason as { code?: unknown; message?: unknown };
    if (typeof code === "string" && typeof message === "string") {
      return `${code}: ${message}`.slice(0, MAX_REASON_CHARS);
    }
    try {
      const seen = new WeakSet<object>();
      // Circular structures are real here (DOM events, Tauri payloads); JSON.stringify throws on
      // them, and a throwing logger would lose the very error it was called to record.
      const json = JSON.stringify(reason, (_key, value) => {
        if (typeof value === "object" && value !== null) {
          if (seen.has(value as object)) return "[circular]";
          seen.add(value as object);
        }
        return value;
      });
      if (json && json !== "{}") return json.slice(0, MAX_REASON_CHARS);
    } catch {
      /* fall through to the primitive coercion below */
    }
  }
  return String(reason).slice(0, MAX_REASON_CHARS);
}

export function installDiagnostics() {
  if (installed) return;
  installed = true;
  push({
    t: new Date().toISOString(),
    kind: "load",
    msg: `loaded ${location.pathname}${location.search}`,
  });
  window.addEventListener("error", (e) => {
    // Chromium/WebView2 report a ResizeObserver callback that resized observed content as an
    // error event. It is a benign layout notice, not an app fault, so record it as an event.
    if (/^ResizeObserver loop/.test(e.message ?? "")) {
      push({ t: new Date().toISOString(), kind: "event", msg: "layout:resize-observer-loop" });
      // Benign: keep it out of the crash capture registered after this listener.
      e.stopImmediatePropagation();
      return;
    }
    push({
      t: new Date().toISOString(),
      kind: "error",
      msg: e.message || describeRejectionReason((e as ErrorEvent).error) || "error",
      detail: `${e.filename}:${e.lineno}:${e.colno}`,
    }, isTauri());
  });
  window.addEventListener("unhandledrejection", (e) => {
    const reason = (e as PromiseRejectionEvent).reason;
    if (isBenignTauriListenerTeardown(reason)) {
      e.preventDefault();
      push({ t: new Date().toISOString(), kind: "event", msg: "tauri:event-listener-teardown" });
      e.stopImmediatePropagation();
      return;
    }
    push({ t: new Date().toISOString(), kind: "rejection", msg: describeRejectionReason(reason) }, isTauri());
  });
  // Registered after the two listeners above so their benign-case stopImmediatePropagation applies.
  // Reports reach the native log through `rightkit_crash_window_error`; it honors the diagnostics
  // toggle because the native log gate drops them while diagnostics are off.
  if (isTauri()) installWindowCrashCapture({ invoke });
  // Console helpers to dump / clear the trail after a restart.
  const w = window as unknown as {
    vrDiagnostics?: () => Entry[];
    vrDiagnosticsText?: () => string;
    vrClearDiagnostics?: () => void;
    vrTelemetry?: () => Entry[];
    vrTelemetryText?: () => string;
    vrClearTelemetry?: () => void;
    rrTelemetry?: () => Entry[];
    rrTelemetryText?: () => string;
    rrClearTelemetry?: () => void;
  };
  w.vrDiagnostics = getDiagnostics;
  w.vrDiagnosticsText = diagnosticsText;
  w.vrClearDiagnostics = clearDiagnostics;
  // Legacy aliases for old dogfood notes / console muscle memory.
  w.vrTelemetry = getDiagnostics;
  w.vrTelemetryText = diagnosticsText;
  w.vrClearTelemetry = clearDiagnostics;
  w.rrTelemetry = getDiagnostics;
  w.rrTelemetryText = diagnosticsText;
  w.rrClearTelemetry = clearDiagnostics;
}
