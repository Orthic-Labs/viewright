import { afterEach, describe, expect, it, vi } from "vitest";
import {
  nativePdfClose,
  nativePdfFind,
  nativePdfOpen,
  nativePdfUpdate,
  resetNativePdfBridgeForTests,
} from "./macPdfNativeBridge";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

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

  it("normalizes native optional active index for search provider", async () => {
    invoke.mockResolvedValue({ count: 0, activeIndex: null });
    await expect(nativePdfFind({ owner: "owner-a", clear: true })).resolves.toEqual({
      count: 0,
      activeIndex: -1,
    });
  });
});
