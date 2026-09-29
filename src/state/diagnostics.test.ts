// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { describeRejectionReason } from "./diagnostics";

type DiagnosticsModule = typeof import("./diagnostics");

const loadedModules: DiagnosticsModule[] = [];

async function loadDiagnostics(): Promise<DiagnosticsModule> {
  vi.resetModules();
  const mod = await import("./diagnostics");
  loadedModules.push(mod);
  return mod;
}

afterEach(() => {
  // Each fresh module instance keeps its own ring + scheduled flush + window listeners; cancel them
  // so a stale instance cannot write into the next test's localStorage.
  for (const mod of loadedModules.splice(0)) mod.clearDiagnostics();
});

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("local diagnostics", () => {
  it("migrates legacy telemetry entries into the diagnostics log on the next local write", async () => {
    localStorage.setItem(
      "vr.telemetry",
      JSON.stringify([{ t: "2026-06-18T00:00:00.000Z", kind: "event", msg: "legacy" }]),
    );

    const { flushDiagnostics, getDiagnostics, logEvent } = await loadDiagnostics();
    logEvent("new event", "detail");

    expect(getDiagnostics().map((entry) => entry.msg)).toEqual(["legacy", "new event"]);
    flushDiagnostics();
    expect(localStorage.getItem("vr.telemetry")).toBeNull();
    expect(localStorage.getItem("rr.telemetry")).toBeNull();
    expect(localStorage.getItem("vr.diagnostics")).toContain("new event");
  });

  it("respects the diagnostics privacy toggle by not writing local events", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ diagnostics: false }));

    const { flushDiagnostics, getDiagnostics, logEvent, logPerf } = await loadDiagnostics();
    logEvent("should not persist");
    logPerf("should not persist perf", performance.now());
    flushDiagnostics();

    expect(getDiagnostics()).toEqual([]);
    expect(localStorage.getItem("vr.diagnostics")).toBeNull();
  });

  it("does not touch localStorage on the logEvent hot path", async () => {
    const { logEvent } = await loadDiagnostics();
    logEvent("warm-up"); // first call lazily reads settings + the stored ring once
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");

    for (let i = 0; i < 20; i++) logEvent(`tab:switch-${i}`);

    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });

  it("keeps the ring bounded to the newest 80 entries", async () => {
    localStorage.setItem(
      "vr.diagnostics",
      JSON.stringify(
        Array.from({ length: 80 }, (_, i) => ({ t: "2026-09-29", kind: "event", msg: `old-${i}` })),
      ),
    );
    const { flushDiagnostics, getDiagnostics, logEvent } = await loadDiagnostics();
    for (let i = 0; i < 100; i++) logEvent(`new-${i}`);

    const msgs = getDiagnostics().map((entry) => entry.msg);
    expect(msgs).toHaveLength(80);
    expect(msgs[0]).toBe("new-20");
    expect(msgs[79]).toBe("new-99");
    flushDiagnostics();
    expect(JSON.parse(localStorage.getItem("vr.diagnostics") ?? "[]")).toHaveLength(80);
  });

  it("persists in the existing format after an idle flush, pagehide or hidden visibility", async () => {
    vi.useFakeTimers();
    try {
      const { logEvent } = await loadDiagnostics();
      logEvent("idle flush");
      expect(localStorage.getItem("vr.diagnostics")).toBeNull();
      vi.advanceTimersByTime(2500);
      const stored = JSON.parse(localStorage.getItem("vr.diagnostics") ?? "[]");
      expect(stored).toEqual([
        { t: expect.any(String), kind: "event", msg: "idle flush", detail: undefined },
      ]);

      logEvent("pagehide flush");
      window.dispatchEvent(new Event("pagehide"));
      expect(localStorage.getItem("vr.diagnostics")).toContain("pagehide flush");

      logEvent("hidden flush");
      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      visibility.mockRestore();
      expect(localStorage.getItem("vr.diagnostics")).toContain("hidden flush");

      // A fresh module (next launch) reads back what was flushed.
      const next = await loadDiagnostics();
      expect(next.getDiagnostics().map((entry) => entry.msg)).toEqual([
        "idle flush",
        "pagehide flush",
        "hidden flush",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("persists errors immediately so a crash trail survives", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { logError } = await loadDiagnostics();
    logError("save:failed");
    expect(localStorage.getItem("vr.diagnostics")).toContain("save:failed");
    error.mockRestore();
  });

  it("honors the toggle when settings change after the flag was cached", async () => {
    const { flushDiagnostics, getDiagnostics, logEvent, setDiagnosticsEnabled } =
      await loadDiagnostics();
    logEvent("before off");
    setDiagnosticsEnabled(false);
    // Entries accepted while on are persisted when the toggle flips off.
    expect(localStorage.getItem("vr.diagnostics")).toContain("before off");
    logEvent("while off");
    flushDiagnostics();
    expect(getDiagnostics().map((entry) => entry.msg)).toEqual(["before off"]);
    expect(localStorage.getItem("vr.diagnostics")).not.toContain("while off");

    setDiagnosticsEnabled(true);
    logEvent("back on");
    expect(getDiagnostics().map((entry) => entry.msg)).toEqual(["before off", "back on"]);

    // Another window turning diagnostics off arrives as a storage event.
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "vr.settings.v1",
        newValue: JSON.stringify({ diagnostics: false }),
      }),
    );
    logEvent("off from other window");
    expect(getDiagnostics().map((entry) => entry.msg)).not.toContain("off from other window");
  });

  it("clears the in-memory ring and any pending flush", async () => {
    vi.useFakeTimers();
    try {
      const { clearDiagnostics, getDiagnostics, logEvent } = await loadDiagnostics();
      logEvent("pending");
      clearDiagnostics();
      vi.advanceTimersByTime(2500);
      expect(getDiagnostics()).toEqual([]);
      expect(localStorage.getItem("vr.diagnostics")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("exposes diagnostics helpers and legacy telemetry aliases without duplicate load entries", async () => {
    const { getDiagnostics, installDiagnostics } = await loadDiagnostics();

    installDiagnostics();
    installDiagnostics();

    const w = window as unknown as {
      vrDiagnostics: () => unknown[];
      vrDiagnosticsText: () => string;
      vrClearDiagnostics: () => void;
      vrTelemetry: () => unknown[];
      rrTelemetry: () => unknown[];
    };
    expect(w.vrDiagnostics).toBeTypeOf("function");
    expect(w.vrDiagnosticsText()).toContain("loaded");
    expect(w.vrClearDiagnostics).toBeTypeOf("function");
    expect(w.vrTelemetry()).toEqual(w.vrDiagnostics());
    expect(w.rrTelemetry()).toEqual(w.vrDiagnostics());
    expect(getDiagnostics().filter((entry) => entry.kind === "load")).toHaveLength(1);
  });

  it("downgrades Tauri's already-removed listener teardown race", async () => {
    const { getDiagnostics, installDiagnostics } = await loadDiagnostics();
    installDiagnostics();
    const rejection = new Event("unhandledrejection", { cancelable: true });
    Object.defineProperty(rejection, "reason", {
      value: new TypeError(
        "undefined is not an object (evaluating 'listeners[eventId].handlerId')",
      ),
    });

    window.dispatchEvent(rejection);

    expect(rejection.defaultPrevented).toBe(true);
    expect(getDiagnostics().some((entry) => entry.kind === "rejection")).toBe(false);
    expect(getDiagnostics().some((entry) => entry.msg === "tauri:event-listener-teardown")).toBe(
      true,
    );
  });

  it("sends a handled failure to shared telemetry as renderer_error, not an anonymous event", async () => {
    // The bundle now carries `name` (the static call-site label), so events are no longer anonymous.
    // Level still matters: an error routed as an info-level `renderer_event` is buried among hundreds
    // of routine ones, which is what hid the legal gate's rejected resize on 2026-07-17. Assert both
    // the routing and that `name` survives.
    const calls: Array<{ level: string; event: string; name?: unknown }> = [];
    vi.doMock("@rightkit/logs", () => ({
      createLogsClient: () => ({
        info: (event: string, fields?: Record<string, unknown>) =>
          calls.push({ level: "info", event, name: fields?.name }),
        error: (event: string, fields?: Record<string, unknown>) =>
          calls.push({ level: "error", event, name: fields?.name }),
      }),
    }));
    const w = window as unknown as Record<string, unknown>;
    w.__TAURI_INTERNALS__ = {};

    try {
      const { logError, logEvent } = await loadDiagnostics();
      logEvent("a routine lifecycle event");
      logError("legal-gate:resize-failed", "window.setSize rejected");

      expect(calls).toEqual([
        { level: "info", event: "renderer_event", name: "a routine lifecycle event" },
        { level: "error", event: "renderer_error", name: "legal-gate:resize-failed" },
      ]);
    } finally {
      delete w.__TAURI_INTERNALS__;
      vi.doUnmock("@rightkit/logs");
    }
  });

  it("never forwards detail to shared telemetry", async () => {
    // `detail` carries file paths, document names, and hrefs. `name` is a static call-site label and
    // is safe; detail is not, and must not ride along just because the allowlist grew.
    const fieldSets: Array<Record<string, unknown>> = [];
    vi.doMock("@rightkit/logs", () => ({
      createLogsClient: () => ({
        info: (_event: string, fields?: Record<string, unknown>) => fieldSets.push(fields ?? {}),
        error: (_event: string, fields?: Record<string, unknown>) => fieldSets.push(fields ?? {}),
      }),
    }));
    const w = window as unknown as Record<string, unknown>;
    w.__TAURI_INTERNALS__ = {};

    try {
      const { logEvent, logError } = await loadDiagnostics();
      logEvent("open:start", "D:/private/tax-return-2025.pdf");
      logError("save:failed", "C:/Users/someone/Documents/secret.docx");

      expect(fieldSets.length).toBe(2);
      for (const fields of fieldSets) {
        expect(fields).not.toHaveProperty("detail");
        expect(JSON.stringify(fields)).not.toMatch(/tax-return|secret\.docx|Users/);
      }
      expect(fieldSets.map((f) => f.name)).toEqual(["open:start", "save:failed"]);
    } finally {
      delete w.__TAURI_INTERNALS__;
      vi.doUnmock("@rightkit/logs");
    }
  });

  it("clears current diagnostics plus legacy telemetry logs", async () => {
    localStorage.setItem("vr.diagnostics", "[]");
    localStorage.setItem("vr.telemetry", "[]");
    localStorage.setItem("rr.telemetry", "[]");

    const { clearDiagnostics } = await loadDiagnostics();
    clearDiagnostics();

    expect(localStorage.getItem("vr.diagnostics")).toBeNull();
    expect(localStorage.getItem("vr.telemetry")).toBeNull();
    expect(localStorage.getItem("rr.telemetry")).toBeNull();
  });
});

describe("describeRejectionReason", () => {
  it("renders a Tauri {code,message} error instead of [object Object]", () => {
    // The real regression: an invoke rejection is a structured object, and String() flattened every
    // one of them to "[object Object]", losing the only clue to what failed.
    expect(
      describeRejectionReason({ code: "BrokerDenied", message: "path is not authorized" }),
    ).toBe("BrokerDenied: path is not authorized");
  });

  it("renders Error name and message", () => {
    expect(describeRejectionReason(new TypeError("bad input"))).toBe("TypeError: bad input");
  });

  it("survives a circular object rather than throwing", () => {
    // A logger that throws destroys the error it was called to record.
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    const described = describeRejectionReason(circular);
    expect(described).toContain("[circular]");
  });

  it("caps an oversized payload so one rejection cannot flood the ring", () => {
    const described = describeRejectionReason("x".repeat(5000));
    expect(described.length).toBeLessThanOrEqual(500);
  });

  it("passes strings through and reports nullish as unknown", () => {
    expect(describeRejectionReason("plain failure")).toBe("plain failure");
    expect(describeRejectionReason(null)).toBe("unknown");
    expect(describeRejectionReason(undefined)).toBe("unknown");
  });
});
