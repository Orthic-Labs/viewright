// Lightweight client telemetry. Captures uncaught errors, unhandled rejections, and each page
// load into a localStorage ring buffer that SURVIVES reloads — so a "stuck on load → unexpected
// restart" leaves a readable trail (in dev the Vite server log shows reload reasons; this catches
// real app-side errors, incl. in the production build). Read via `window.rrTelemetry()` in console.

const KEY = "rr.telemetry";
const MAX = 80;

interface Entry {
  t: string;
  kind: "load" | "error" | "rejection" | "event";
  msg: string;
  detail?: string;
}

function push(entry: Entry) {
  try {
    const log: Entry[] = JSON.parse(localStorage.getItem(KEY) || "[]");
    log.push(entry);
    while (log.length > MAX) log.shift();
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    /* storage full / unavailable — non-fatal */
  }
  if (entry.kind === "error" || entry.kind === "rejection") {
    console.error(`[rr] ${entry.kind}: ${entry.msg}`, entry.detail ?? "");
  }
}

/** Record a named lifecycle event (e.g. opening/rendering a document) for trace context. */
export function logEvent(msg: string, detail?: string) {
  push({ t: new Date().toISOString(), kind: "event", msg, detail });
}

export function installTelemetry() {
  push({ t: new Date().toISOString(), kind: "load", msg: `loaded ${location.pathname}${location.search}` });
  window.addEventListener("error", (e) =>
    push({ t: new Date().toISOString(), kind: "error", msg: e.message || "error", detail: `${e.filename}:${e.lineno}:${e.colno}` }),
  );
  window.addEventListener("unhandledrejection", (e) =>
    push({ t: new Date().toISOString(), kind: "rejection", msg: String((e as PromiseRejectionEvent).reason ?? "unknown") }),
  );
  // Console helper to dump the trail after a restart.
  (window as unknown as { rrTelemetry?: () => Entry[] }).rrTelemetry = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "[]");
    } catch {
      return [];
    }
  };
}
