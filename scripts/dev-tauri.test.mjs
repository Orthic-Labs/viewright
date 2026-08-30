import { expect, test } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createDevConfigOverride,
  createTauriArgs,
  resolveAppArgs,
  writeFileIfChanged,
} from "./dev-tauri.mjs";
import { devInfoPlist, splitCargoRunArgs } from "./tauri-dev-runner.mjs";

test("Tauri dev override runs Vite from repository root", () => {
  const root = "/workspace/viewright";
  const config = createDevConfigOverride(1437, root);

  expect(config.build.beforeDevCommand).toEqual({
    script: "node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 1437 --strictPort",
    cwd: root,
    wait: false,
  });
});

test("Tauri dev override leaves frontend distribution relative to src-tauri base config", () => {
  const config = createDevConfigOverride(1437, "/workspace/viewright");

  expect(config.build.frontendDist).toBeUndefined();
  expect(config.build.devUrl).toBe("http://127.0.0.1:1437");
  expect(config.app.windows[0].backgroundThrottling).toBe("throttle");
});

test("Tauri dev uses devUrl-compatible native Cargo feature before runner arguments", () => {
  expect(
    createTauriArgs(
      "/repo/node_modules/@tauri-apps/cli/tauri.js",
      "/repo/.cache/dev.json",
      ["--fixture", "sample.md"],
      "darwin",
      "/repo/scripts/tauri-dev-runner.mjs",
    ),
  ).toEqual([
    "/repo/node_modules/@tauri-apps/cli/tauri.js",
    "dev",
    "--runner",
    "/repo/scripts/tauri-dev-runner.mjs",
    "--config",
    "/repo/.cache/dev.json",
    "--features",
    "dev-native",
    "--",
    "--",
    "--fixture",
    "sample.md",
  ]);
});

test("macOS dev runner builds then launches app arguments from internal bundle", () => {
  expect(
    splitCargoRunArgs([
      "run",
      "--no-default-features",
      "--features",
      "dev-native",
      "--",
      "--fixture",
      "/Users/test/fixture.md",
    ]),
  ).toEqual({
    cargoArgs: [
      "build",
      "--no-default-features",
      "--features",
      "dev-native",
      "--message-format=json-render-diagnostics",
    ],
    appArgs: ["--fixture", "/Users/test/fixture.md"],
    buildsExecutable: true,
  });
});

test("internal macOS dev bundle has isolated identity without file associations", () => {
  const plist = devInfoPlist("0.1.97");
  expect(plist).toContain("<string>app.viewright.dev</string>");
  expect(plist).toContain("<string>ViewRight Dev</string>");
  expect(plist).not.toContain("CFBundleDocumentTypes");
  expect(plist).not.toContain("UTExportedTypeDeclarations");
});

test("Tauri dev resolves repository-relative document paths before changing cwd", () => {
  expect(resolveAppArgs(["--fixture", "package.json"], process.cwd())).toEqual([
    "--fixture",
    `${process.cwd()}/package.json`,
  ]);
});

test("managed native build reads the active dynamic Tauri config", () => {
  const buildScript = readFileSync(new URL("../src-tauri/build.rs", import.meta.url), "utf8");

  expect(buildScript).toContain("../.cache/tauri-dev/tauri.dev.active.json");
  expect(buildScript).toContain('std::env::set_var("TAURI_CONFIG", &compact_config)');
  expect(buildScript).toContain("cargo:rustc-env=TAURI_CONFIG=");
});

test("unchanged active config keeps its modification time for Cargo cache reuse", () => {
  const root = mkdtempSync(join(tmpdir(), "viewright-dev-config-"));
  const path = join(root, "active.json");
  try {
    expect(writeFileIfChanged(path, '{"port":1423}')).toBe(true);
    const before = readFileSync(path, "utf8");
    expect(writeFileIfChanged(path, '{"port":1423}')).toBe(false);
    expect(readFileSync(path, "utf8")).toBe(before);
    expect(writeFileIfChanged(path, '{"port":1424}')).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
