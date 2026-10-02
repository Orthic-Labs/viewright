import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getResourceCensus, resetResourceCensusForTests } from "../../app/resourceCensus";
import {
  nativePdfClose,
  nativePdfClosePath,
  nativePdfFind,
  nativePdfOpen,
  listenNativePdfResource,
  nativePdfUpdate,
  resetNativePdfBridgeForTests,
  type NativePdfResourceEvent,
} from "./macPdfNativeBridge";

const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }));

const state = {
  owner: "owner-a",
  page: 1,
  numPages: 2,
  scale: 1,
  fit: null,
  rotation: 0,
  locked: false,
  hasOutline: false,
  outline: [],
};

describe("mac PDF native bridge", () => {
  beforeEach(() => {
    listen.mockReset().mockResolvedValue(vi.fn());
    resetResourceCensusForTests();
  });
  afterEach(() => {
    resetNativePdfBridgeForTests();
    invoke.mockReset();
  });

  it("serializes open, update, and close in call order", async () => {
    const calls: string[] = [];
    invoke.mockImplementation(async (command: string) => {
      calls.push(command);
      return command === "native_pdf_print"
        ? true
        : command === "native_pdf_close"
          ? undefined
          : state;
    });
    await Promise.all([
      nativePdfOpen({
        owner: "owner-a",
        path: "/tmp/a.pdf",
        frame: { x: 0, y: 0, width: 10, height: 10 },
        initialView: {},
      }),
      nativePdfUpdate({ owner: "owner-a", page: 2 }),
      nativePdfClose("owner-a"),
    ]);
    expect(calls).toEqual(["native_pdf_open", "native_pdf_update", "native_pdf_close"]);
  });

  it("keeps queue usable after a rejected native command", async () => {
    invoke.mockRejectedValueOnce(new Error("open failed")).mockResolvedValueOnce(state);
    await expect(
      nativePdfOpen({
        owner: "owner-a",
        path: "/tmp/a.pdf",
        frame: { x: 0, y: 0, width: 10, height: 10 },
        initialView: {},
      }),
    ).rejects.toThrow("open failed");
    await expect(nativePdfUpdate({ owner: "owner-a", visible: true })).resolves.toEqual(state);
  });

  it("supports app-level path close after a pane was evicted", async () => {
    invoke.mockResolvedValue(undefined);
    await nativePdfClosePath("/tmp/evicted.pdf");
    expect(invoke).toHaveBeenCalledWith("native_pdf_close", {
      owner: "",
      path: "/tmp/evicted.pdf",
      reason: "terminal-close",
    });
  });

  it("normalizes native optional active index for search provider", async () => {
    invoke.mockResolvedValue({ count: 0, activeIndex: null });
    await expect(nativePdfFind({ owner: "owner-a", clear: true })).resolves.toEqual({
      count: 0,
      activeIndex: -1,
    });
  });

  it("exposes native ownership lifecycle events for census reconciliation", async () => {
    const event = {
      owner: "owner-a",
      path: "/tmp/a.pdf",
      identity: "sha256:abc",
      generation: 4,
      phase: "parked",
      reason: "suspend",
      activeCount: 0,
      parkedCount: 1,
      releasedCount: 0,
    } as const;
    let handler: ((value: { payload: typeof event }) => void) | undefined;
    listen.mockImplementationOnce(async (_name: string, next: unknown) => {
      handler = next as (value: { payload: typeof event }) => void;
      return vi.fn();
    });
    const onResource = vi.fn();
    await listenNativePdfResource(onResource);
    expect(listen).toHaveBeenCalledWith("viewright:native-pdf-resource", expect.any(Function), {
      target: { kind: "WebviewWindow", label: "main" },
    });
    handler?.({ payload: event });
    expect(onResource).toHaveBeenCalledWith(event);
  });

  it("subscribes before opening and follows one generation through owner changes and expiry", async () => {
    let emit: ((value: { payload: NativePdfResourceEvent }) => void) | undefined;
    listen.mockImplementation(async (_name: string, handler: typeof emit) => {
      emit = handler;
      return vi.fn();
    });
    const event: NativePdfResourceEvent = {
      owner: "owner-a",
      path: "/tmp/a.pdf",
      identity: "sha256:abc",
      generation: 9,
      phase: "active",
      reason: "open",
      activeCount: 1,
      parkedCount: 0,
      releasedCount: 0,
    };
    invoke.mockImplementation(async () => {
      expect(emit).toBeDefined();
      emit?.({ payload: event });
      return state;
    });
    await nativePdfOpen({
      owner: "owner-a",
      path: event.path,
      frame: { x: 0, y: 0, width: 10, height: 10 },
      initialView: {},
    });
    expect(getResourceCensus().byKind["pdf-native-reader"]).toBe(1);
    emit?.({ payload: { ...event, phase: "parked", reason: "suspend" } });
    expect(getResourceCensus().byKind["pdf-native-parked-reader"]).toBe(1);
    emit?.({ payload: { ...event, owner: "owner-b", reason: "resume" } });
    expect(getResourceCensus().totals.acquired).toBe(1);
    expect(getResourceCensus().byKind["pdf-native-reader"]).toBe(1);
    emit?.({ payload: { ...event, owner: "owner-b", phase: "released", reason: "age-expired" } });
    expect(getResourceCensus().live).toBe(0);
    expect(getResourceCensus().totals).toEqual({ acquired: 1, released: 1 });
    resetNativePdfBridgeForTests();
    emit?.({ payload: event });
    expect(getResourceCensus().live).toBe(0);
  });
});
