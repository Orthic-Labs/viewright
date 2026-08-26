// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { describeRejectionReason } from "./diagnostics";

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
