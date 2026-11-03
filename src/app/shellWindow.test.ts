import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  fullscreen: false,
  calls: [] as string[],
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ isFullscreen: async () => h.fullscreen }),
}));

vi.mock("../state/tauriBridge", () => ({
  getShell: () => ({
    window: {
      minimize: async () => void h.calls.push("minimize"),
      toggleMaximize: async () => void h.calls.push("toggle-maximize"),
      close: async () => void h.calls.push("close"),
      do: async (action: string) => void h.calls.push(action),
    },
  }),
}));

import { exitFullscreen, windowControls } from "./shellWindow";

beforeEach(() => {
  h.fullscreen = false;
  h.calls.length = 0;
});

describe("shell window controls", () => {
  it("sends the titlebar buttons through the shell window command", async () => {
    await windowControls.minimize();
    await windowControls.toggleMaximize();
    await windowControls.close();
    expect(h.calls).toEqual(["minimize", "toggle-maximize", "close"]);
  });

  it("leaves fullscreen with the toggling shell action only when fullscreen", async () => {
    await exitFullscreen();
    expect(h.calls).toEqual([]);
    h.fullscreen = true;
    await exitFullscreen();
    expect(h.calls).toEqual(["fullscreen"]);
  });
});
