import { expect, test } from "vitest";
import { benchmarkTauriConfig } from "./dev-tauri-bench.mjs";

test("benchmark Tauri config preserves platform window shape & creates main visible", () => {
  const config = benchmarkTauriConfig("darwin", () =>
    JSON.stringify({
      app: {
        windows: [
          { label: "main", visible: false, width: 1100, titleBarStyle: "Overlay" },
          { label: "secondary", visible: false, width: 400 },
        ],
      },
    }),
  );
  expect(config.app.windows).toEqual([
    { label: "main", visible: true, width: 1100, titleBarStyle: "Overlay" },
    { label: "secondary", visible: false, width: 400 },
  ]);
});
