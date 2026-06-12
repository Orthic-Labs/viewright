// Lightweight client telemetry. Captures uncaught errors, unhandled rejections, and each page
// load into a localStorage ring buffer that SURVIVES reloads — so a "stuck on load → unexpected
// restart" leaves a readable trail (in dev the Vite server log shows reload reasons; this catches
// real app-side errors, incl. in the production build). Read via `window.vrTelemetry()` in console.

const KEY = "vr.telemetry";
const LEGACY_KEY = "rr.telemetry";
const MAX = 80;
// Mirrors settings.tsx STORE_KEY. telemetry runs before the React settings context, so it reads the
// persisted settings directly to honor the diagnostics toggle. Default ON (absent settings = on).
const SETTINGS_KEY = "vr.settings.v1";

interface Entry {
  t: string;
  kind: "load" | "error" | "rejection" | "event" | "perf";
  msg: string;
  detail?: string;
}

/** Whether the local diagnostic log should be persisted. Errors are always console-logged regardless;
 *  this gates only the localStorage ring buffer (the persisted-renderer-data the privacy toggle owns). */
function diagnosticsEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return true;
    return (JSON.parse(raw) as { diagnostics?: boolean }).diagnostics !== false;
  } catch {
    return true;
  }
}

/** Erase the persisted diagnostic log. Exposed in Settings → Privacy and on `window.vrClearTelemetry`. */
export function clearTelemetry() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* unavailable — non-fatal */
  }
}

function push(entry: Entry) {
  if (diagnosticsEnabled()) {
    try {
      const legacy = localStorage.getItem(LEGACY_KEY);
      const log: Entry[] = JSON.parse(localStorage.getItem(KEY) || legacy || "[]");
      log.push(entry);
      while (log.length > MAX) log.shift();
      localStorage.setItem(KEY, JSON.stringify(log));
      if (legacy != null) localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* storage full / unavailable — non-fatal */
    }
  }
  if (entry.kind === "error" || entry.kind === "rejection") {
    console.error(`[vr] ${entry.kind}: ${entry.msg}`, entry.detail ?? "");
  }
}

/** Record a named lifecycle event (e.g. opening/rendering a document) for trace context. */
export function logEvent(msg: string, detail?: string) {
  push({ t: new Date().toISOString(), kind: "event", msg, detail });
}

/** Record elapsed time for local pressure-test breadcrumbs. */
export function logPerf(msg: string, startedAt: number, detail?: string) {
  const elapsedMs = Math.max(0, Math.round(performance.now() - startedAt));
  push({ t: new Date().toISOString(), kind: "perf", msg, detail: detail ? `${detail}; ${elapsedMs}ms` : `${elapsedMs}ms` });
}

export function getTelemetry(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY) || "[]");
  } catch {
    return [];
  }
}

export function telemetryText(): string {
  return JSON.stringify(getTelemetry(), null, 2);
}

export function installTelemetry() {
  push({ t: new Date().toISOString(), kind: "load", msg: `loaded ${location.pathname}${location.search}` });
  window.addEventListener("error", (e) =>
    push({ t: new Date().toISOString(), kind: "error", msg: e.message || "error", detail: `${e.filename}:${e.lineno}:${e.colno}` }),
  );
  window.addEventListener("unhandledrejection", (e) =>
    push({ t: new Date().toISOString(), kind: "rejection", msg: String((e as PromiseRejectionEvent).reason ?? "unknown") }),
  );
  // Console helpers to dump / clear the trail after a restart.
  const w = window as unknown as {
    vrTelemetry?: () => Entry[];
    vrTelemetryText?: () => string;
    vrClearTelemetry?: () => void;
    rrTelemetry?: () => Entry[];
    rrTelemetryText?: () => string;
    rrClearTelemetry?: () => void;
  };
  w.vrTelemetry = getTelemetry;
  w.vrTelemetryText = telemetryText;
  w.vrClearTelemetry = clearTelemetry;
  // Legacy aliases for old dogfood notes / console muscle memory.
  w.rrTelemetry = getTelemetry;
  w.rrTelemetryText = telemetryText;
  w.rrClearTelemetry = clearTelemetry;
}
