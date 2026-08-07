import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();

function read(path: string): string {
  return readFileSync(resolve(root, path), "utf8");
}

function json<T>(path: string): T {
  return JSON.parse(read(path)) as T;
}

describe("release/update truth guard", () => {
  it("keeps package, Tauri, and frontend runtime version aligned", () => {
    const packageJson = json<{ version: string }>("package.json");
    const tauriConfig = json<{ version: string }>("src-tauri/tauri.conf.json");
    const viteConfig = read("vite.config.ts");
    const envTypes = read("src/vite-env.d.ts");
    const updateLicense = read("src/state/updateLicense.ts");

    expect(tauriConfig.version).toBe(packageJson.version);
    expect(viteConfig).toContain("__APP_VERSION__");
    expect(envTypes).toContain("declare const __APP_VERSION__: string");
    expect(updateLicense).toContain("export const APP_VERSION = resolvedAppVersion()");
    expect(updateLicense).not.toContain('export const APP_VERSION = "0.1.0"');
  });

  it("keeps release artifact expectations derived from package version", () => {
    const packageJson = json<{ scripts: Record<string, string> }>("package.json");
    const releaseConfig = read("right-release.config.mjs");
    const liveCommerce = read("scripts/check-live-commerce-routes.mjs");

    expect(packageJson.scripts["release:truth"]).toBe("node scripts/check-release-truth.mjs");
    expect(packageJson.scripts["rightkit:package:win"]).toBe(
      "pnpm run release:truth && node scripts/build-windows-nsis.mjs",
    );
    expect(releaseConfig).toContain("const version = packageJson.version");
    expect(releaseConfig).not.toContain("ViewRight_0.1.3");
    expect(liveCommerce).toContain("const version = packageJson.version");
    expect(liveCommerce).not.toContain("ViewRight_0.1.3");
  });

  it("moves pnpm settings out of the ignored package.json pnpm block", () => {
    const packageJson = json<Record<string, unknown>>("package.json");
    const workspace = read("pnpm-workspace.yaml");

    expect(packageJson.pnpm).toBeUndefined();
    expect(workspace).toContain("onlyBuiltDependencies:");
    expect(workspace).toContain("overrides:");
    expect(workspace).toContain("undici: 7.28.0");
  });

  it("keeps browser QA shell launchers LF-only for bash on Windows", () => {
    for (const path of ["scripts/qa-browser.sh", "scripts/qa-browser-stop.sh"]) {
      const raw = readFileSync(resolve(root, path));
      expect(raw.includes(Buffer.from("\r\n"))).toBe(false);
      expect(raw.toString("utf8")).toContain("set -euo pipefail");
    }
    expect(read("scripts/qa-browser.sh")).toContain("NODE_BIN=\"$(resolve_node)\"");
  });

  it("keeps browser QA mocks behind dev or explicit QA builds", () => {
    const bridge = read("src/state/tauriBridge.ts");
    expect(bridge).toContain('const qaBuild = import.meta.env.VITE_VIEWRIGHT_BROWSER_QA === "1"');
    expect(bridge).toContain("if (!import.meta.env.DEV && !qaBuild) return false");
    expect(read("scripts/qa-browser-functional.mjs")).toContain(
      'VITE_VIEWRIGHT_BROWSER_QA: "1"',
    );
  });

  it("keeps public docs from conflating signed installers with updater availability", () => {
    const readme = read("README.md");
    const architecture = read("docs/ARCHITECTURE.md");
    const gtm = read("docs/GO-TO-MARKET.md");
    const signing = read("docs/SIGNING.md");

    expect(readme).not.toContain("0.1.0 beta");
    expect(readme).not.toContain("unsigned in this beta");
    expect(readme).toContain("signed Windows installer");
    expect(architecture).not.toContain("complete Windows Azure Trusted Signing verification");
    expect(gtm).not.toContain("not complete");
    expect(signing).not.toContain("GitHub Actions");
    expect(signing).toContain("local release path");
  });
});
