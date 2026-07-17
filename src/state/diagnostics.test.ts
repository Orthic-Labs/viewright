// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

type DiagnosticsModule = typeof import("./diagnostics");

async function loadDiagnostics(): Promise<DiagnosticsModule> {
  vi.resetModules();
  return import("./diagnostics");
}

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

    const { getDiagnostics, logEvent } = await loadDiagnostics();
    logEvent("new event", "detail");

    expect(getDiagnostics().map((entry) => entry.msg)).toEqual(["legacy", "new event"]);
    expect(localStorage.getItem("vr.telemetry")).toBeNull();
    expect(localStorage.getItem("rr.telemetry")).toBeNull();
    expect(localStorage.getItem("vr.diagnostics")).toContain("new event");
  });

  it("respects the diagnostics privacy toggle by not writing local events", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ diagnostics: false }));

    const { getDiagnostics, logEvent, logPerf } = await loadDiagnostics();
    logEvent("should not persist");
    logPerf("should not persist perf", performance.now());

    expect(getDiagnostics()).toEqual([]);
    expect(localStorage.getItem("vr.diagnostics")).toBeNull();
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

  it("sends a handled failure to shared telemetry as renderer_error, not an anonymous event", async () => {
    // The exported diagnostics bundle strips `msg` (the client's allowedFields are kind/surface/
    // duration_ms), so a failure logged via logEvent arrives as an anonymous info-level
    // `renderer_event` — indistinguishable from hundreds of routine ones, i.e. invisible to anyone
    // reading the export. That is what hid the legal gate's rejected resize on 2026-07-17. Only the
    // level and event NAME survive the strip, so the routing is the thing worth asserting.
    const calls: Array<{ level: string; event: string }> = [];
    vi.doMock("@rightkit/logs", () => ({
      createLogsClient: () => ({
        info: (event: string) => calls.push({ level: "info", event }),
        error: (event: string) => calls.push({ level: "error", event }),
      }),
    }));
    const w = window as unknown as Record<string, unknown>;
    w.__TAURI_INTERNALS__ = {};

    try {
      const { logError, logEvent } = await loadDiagnostics();
      logEvent("a routine lifecycle event");
      logError("legal-gate:resize-failed", "window.setSize rejected");

      expect(calls).toEqual([
        { level: "info", event: "renderer_event" },
        { level: "error", event: "renderer_error" },
      ]);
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
