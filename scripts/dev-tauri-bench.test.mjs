import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  benchmarkTauriConfig,
  INTERNAL_TEST_TEMP,
  prepareMacAppBundle,
} from "./dev-tauri-bench.mjs";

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

test("mac benchmark app bundle is staged on internal system temp", () => {
  if (process.platform !== "darwin") return;
  const sourceRoot = mkdtempSync(join(tmpdir(), "viewright-bench-source-test-"));
  const binary = join(sourceRoot, "viewright-bench");
  writeFileSync(binary, "test");
  const prepared = prepareMacAppBundle(binary, process.pid);
  try {
    expect(prepared.bundle?.startsWith(INTERNAL_TEST_TEMP)).toBe(true);
    expect(prepared.bundle?.startsWith("/private/tmp/")).toBe(true);
    expect(prepared.bundle?.startsWith(process.cwd())).toBe(false);
  } finally {
    if (prepared.cleanupRoot) rmSync(prepared.cleanupRoot, { recursive: true, force: true });
    rmSync(sourceRoot, { recursive: true, force: true });
  }
});
