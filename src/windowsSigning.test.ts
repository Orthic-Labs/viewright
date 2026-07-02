import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Windows signing wiring", () => {
  it("keeps Azure signing out of the Tauri bundle step and routes build:exe through right-release", () => {
    const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
      version: string;
      scripts: Record<string, string>;
    };
    const releaseConfig = readFileSync(resolve(process.cwd(), "right-release.config.mjs"), "utf8");
    const config = JSON.parse(readFileSync(resolve(process.cwd(), "src-tauri", "tauri.conf.json"), "utf8")) as {
      bundle: { windows: { signCommand?: string } };
    };

    expect(config.bundle.windows.signCommand).toBeUndefined();
    expect(packageJson.scripts["build:exe"]).toContain("right-release/release.mjs --platform win");
    expect(packageJson.scripts["build:exe"]).not.toContain("--skip-hardening");
    expect(packageJson.scripts["release:truth"]).toBe("node scripts/check-release-truth.mjs");
    expect(packageJson.scripts["package:win"]).toBe(
      "pnpm run release:truth && node scripts/build-windows-nsis.mjs",
    );
    expect(releaseConfig).toContain('cmd: "pnpm"');
    expect(releaseConfig).toContain('args: ["run", "package:win"]');
    expect(releaseConfig).toContain("const version = packageJson.version");
    expect(releaseConfig).toContain("`src-tauri/target/release/bundle/nsis/ViewRight_${version}_x64-setup.exe`");
    expect(releaseConfig).not.toContain(`ViewRight_${packageJson.version}_x64-setup.exe"`);
    expect(releaseConfig).toContain('postSign: { cmd: "node", args: ["scripts/copy-installer.mjs"] }');

    const wrapper = readFileSync(resolve(process.cwd(), "scripts", "build-windows-nsis.mjs"), "utf8");
    expect(wrapper).toContain("VIEWRIGHT_TAURI_BUILD_TIMEOUT_MS");
    expect(wrapper).toContain("VIEWRIGHT_TAURI_POST_ARTIFACT_TIMEOUT_MS");
    expect(wrapper).toContain("TAURI_SIGNING_PRIVATE_KEY");
    expect(wrapper).toContain("TAURI_SIGNING_PRIVATE_KEY_PASSWORD");
    expect(wrapper).toContain("taskkill");
  });
});
