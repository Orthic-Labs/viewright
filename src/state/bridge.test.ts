// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  invoke: vi.fn(),
  convertFileSrc: vi.fn((path: string, protocol?: string) => `${protocol ?? "asset"}://${path}`),
}));

vi.mock("@tauri-apps/api/core", () => core);

import { listSystemFonts, readDocument } from "./bridge";

describe("readDocument binary stream URLs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      configurable: true,
      value: {},
    });
  });

  it("uses the opaque stream token instead of the file path for binary asset URLs", async () => {
    core.invoke.mockResolvedValueOnce({
      path: "D:\\docs\\sample.pdf",
      content: "",
      stream_token: "stream-1",
      mtime_ms: 1,
      size: 10,
    });

    const doc = await readDocument("D:\\docs\\sample.pdf");

    expect(core.convertFileSrc).toHaveBeenCalledWith("stream-1", "viewright-stream");
    expect(core.convertFileSrc).not.toHaveBeenCalledWith("D:\\docs\\sample.pdf");
    expect(doc.assetUrl).toMatch(/^viewright-stream:\/\/stream-1\?t=/);
  });

  it("loads system fonts through the desktop bridge", async () => {
    core.invoke.mockResolvedValueOnce(["Arial", "Cooper Black"]);

    await expect(listSystemFonts()).resolves.toEqual(["Arial", "Cooper Black"]);

    expect(core.invoke).toHaveBeenCalledWith("list_system_fonts", undefined);
  });
});
