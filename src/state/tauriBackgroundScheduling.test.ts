import { describe, expect, it } from "vitest";
import tauriConfig from "../../src-tauri/tauri.conf.json";

describe("native background scheduling", () => {
  it("keeps the main WebView progressing while inactive", () => {
    const mainWindow = tauriConfig.app.windows.find((window) => window.label === "main");
    expect(mainWindow?.backgroundThrottling).toBe("throttle");
  });
});
