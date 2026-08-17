import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { patchTauriBundleTypeForNsis } from "../scripts/patch-tauri-bundle-type.mjs";
import { materializeManagedArtifact, parseRustHostTriple } from "../scripts/lib/target-root.mjs";

describe("Windows signing wiring", () => {
  it("keeps Azure signing out of the Tauri bundle step and routes build:exe through right-release", () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(process.cwd(), "package.json"), "utf8"),
    ) as {
      version: string;
      scripts: Record<string, string>;
    };
    const releaseConfig = readFileSync(resolve(process.cwd(), "right-release.config.mjs"), "utf8");
    const config = JSON.parse(
      readFileSync(resolve(process.cwd(), "src-tauri", "tauri.conf.json"), "utf8"),
    ) as {
      bundle: { windows: { signCommand?: string; nsis?: { installerIcon?: string } } };
    };

    expect(config.bundle.windows.signCommand).toBeUndefined();
    expect(config.bundle.windows.nsis?.installerIcon).toBe("icons/icon.ico");
    expect(packageJson.scripts["build:exe"]).toBe("right-release build --platform win");
    expect(packageJson.scripts["build:exe"]).not.toMatch(/(?:\.\.\/|file:|link:|workspace:)/);
    expect(packageJson.scripts["build:exe"]).not.toContain("--skip-hardening");
    expect(packageJson.scripts["release:truth"]).toBe("node scripts/check-release-truth.mjs");
    expect(packageJson.scripts["package:win"]).toBe("right-release build --platform win");
    expect(releaseConfig).toContain('cmd: "pnpm"');
    expect(releaseConfig).toContain('args: ["run", "rightkit:package:win", "--bundle-only"]');
    expect(releaseConfig).toContain("const version = packageJson.version");
    expect(releaseConfig).toContain(
      "`src-tauri/target/release/bundle/nsis/ViewRight_${version}_x64-setup.exe`",
    );
    expect(releaseConfig).not.toContain(`ViewRight_${packageJson.version}_x64-setup.exe"`);
    expect(releaseConfig).toContain(
      'postSign: { cmd: "node", args: ["scripts/copy-installer.mjs"] }',
    );

    const wrapper = readFileSync(
      resolve(process.cwd(), "scripts", "build-windows-nsis.mjs"),
      "utf8",
    );
    expect(wrapper).toContain("VIEWRIGHT_TAURI_BUILD_TIMEOUT_MS");
    expect(wrapper).toContain("VIEWRIGHT_TAURI_POST_ARTIFACT_TIMEOUT_MS");
    expect(wrapper).toContain("TAURI_SIGNING_PRIVATE_KEY");
    expect(wrapper).toContain("TAURI_SIGNING_PRIVATE_KEY_PASSWORD");
    for (const variable of [
      "CARGO_HOME",
      "CARGO_TARGET_DIR",
      "RUSTC_WRAPPER",
      "RUSTC_WORKSPACE_WRAPPER",
      "SCCACHE_DIR",
      "SCCACHE_BASEDIRS",
    ]) {
      expect(wrapper).toContain(`"${variable}"`);
    }
    expect(wrapper).toContain(
      "for (const variable of rightkitBrokerVars) delete tauriEnv[variable]",
    );
    expect(wrapper).toContain("...tauriEnv");
    expect(wrapper).toMatch(/const tauriArgs = \[\s*"exec",\s*"tauri"/);
    expect(wrapper).toContain('process.platform === "win32" ? "pnpm.cmd" : "pnpm"');
    expect(wrapper).toContain("taskkill");
    expect(wrapper).not.toContain("patchTauriBundleTypeForNsis(rawExePath)");
    expect(wrapper).toContain("materializeManagedArtifact(managedRawExePath, rawExePath)");
    expect(
      wrapper.indexOf("materializeManagedArtifact(managedRawExePath, rawExePath)"),
    ).toBeLessThan(wrapper.lastIndexOf("if (!existsSync(installerPath))"));
    expect(releaseConfig).toContain('"scripts/lib/target-root.mjs"');
  });

  it("materializes managed target output for Tauri signing and bundling", () => {
    const directory = mkdtempSync(join(tmpdir(), "viewright-managed-target-"));
    const source = join(directory, "target", "x86_64-pc-windows-msvc", "release", "viewright.exe");
    const destination = join(directory, "target", "release", "viewright.exe");
    mkdirSync(join(directory, "target", "x86_64-pc-windows-msvc", "release"), {
      recursive: true,
    });
    writeFileSync(source, "signed-next");
    try {
      expect(parseRustHostTriple("rustc 1.97.1\nhost: x86_64-pc-windows-msvc\n")).toBe(
        "x86_64-pc-windows-msvc",
      );
      expect(materializeManagedArtifact(source, destination)).toMatchObject({ copied: true });
      expect(readFileSync(destination, "utf8")).toBe("signed-next");
      writeFileSync(destination, "stale");
      expect(materializeManagedArtifact(source, destination)).toMatchObject({ copied: true });
      expect(readFileSync(destination, "utf8")).toBe("signed-next");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("patches exactly one Tauri bundle marker before Authenticode signing", () => {
    const directory = mkdtempSync(join(tmpdir(), "viewright-tauri-marker-"));
    const executable = join(directory, "viewright.exe");
    const unknown = Buffer.from("__TAURI_BUNDLE_TYPE_VAR_UNK", "ascii");
    const nsis = Buffer.from("__TAURI_BUNDLE_TYPE_VAR_NSS", "ascii");
    const before = Buffer.concat([Buffer.from("prefix"), unknown, Buffer.from("suffix")]);
    writeFileSync(executable, before);

    try {
      const receipt = patchTauriBundleTypeForNsis(executable);
      const after = readFileSync(executable);
      const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
      expect(receipt).toEqual({
        file: executable,
        bundle: "nsis",
        offset: 6,
        changedBytes: 3,
        alreadyPatched: false,
        size: before.length,
        beforeSha256: sha256(before),
        afterSha256: sha256(after),
      });
      expect(after.length).toBe(before.length);
      expect(after.subarray(6, 6 + nsis.length)).toEqual(nsis);
      expect([...after].filter((byte, index) => byte !== before[index])).toHaveLength(3);

      expect(patchTauriBundleTypeForNsis(executable)).toMatchObject({
        file: executable,
        bundle: "nsis",
        alreadyPatched: true,
        offset: 6,
        changedBytes: 0,
        size: before.length,
      });
      writeFileSync(executable, Buffer.concat([unknown, unknown]));
      expect(() => patchTauriBundleTypeForNsis(executable)).toThrow(/found 2/);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("replaces Tauri's force-kill running-app gate with automatic recovery and relaunch", () => {
    const hooks = readFileSync(resolve(process.cwd(), "src-tauri", "windows", "hooks.nsi"), "utf8");

    expect(hooks).toContain("!macroundef CheckIfAppIsRunning");
    expect(hooks).toContain("--prepare-setup");
    expect(hooks).not.toContain("--restore-setup");
    expect(hooks).toContain("nsis_tauri_utils::FindProcessCurrentUser");
    expect(hooks).toContain("CreateFileW");
    expect(hooks).toContain("Sleep");
    expect(hooks).not.toContain("Save the documents listed there");
    expect(hooks).not.toContain("SendMessage $R1 0x0010");
    expect(hooks).not.toContain("KillProcess");
    expect(hooks).not.toContain("taskkill");
    expect(hooks).toMatch(
      /Function ViewRightResumeAfterSetup[\s\S]*Exec '"\$INSTDIR\\viewright\.exe"'/,
    );
    expect(hooks).toMatch(/viewright_setup_cancel_[\s\S]*Exec '"\$INSTDIR\\viewright\.exe"'/);
    expect(hooks.match(/Exec '"\$INSTDIR\\viewright\.exe"'/g)).toHaveLength(3);
  });

  it("distinguishes uninstall from setup without relying on the uninstaller executable path", () => {
    const hooks = readFileSync(resolve(process.cwd(), "src-tauri", "windows", "hooks.nsi"), "utf8");
    const processGate = hooks.slice(
      hooks.indexOf("!macro CheckIfAppIsRunning"),
      hooks.indexOf("!macroend", hooks.indexOf("!macro CheckIfAppIsRunning")),
    );

    expect(processGate.match(/!ifdef __UNINSTALL__/g)).toHaveLength(2);
    expect(processGate).toContain("Goto viewright_uninstall_wait_${ViewRightSetupGateId}");
    expect(processGate).toContain("Goto viewright_setup_ready_${ViewRightSetupGateId}");
    expect(processGate).not.toContain('$EXEPATH" "$INSTDIR\\uninstall.exe');
  });

  it("keeps a recoverable copy of the installed executable until setup succeeds", () => {
    const hooks = readFileSync(resolve(process.cwd(), "src-tauri", "windows", "hooks.nsi"), "utf8");

    expect(hooks).toContain("viewright.exe.install-backup");
    expect(hooks).toContain("Function ViewRightRestoreInstallerBackup");
    expect(hooks).toContain("Function .onInstFailed");
    expect(hooks).toContain("!define MUI_CUSTOMFUNCTION_ABORT ViewRightOnUserAbort");
    expect(hooks).toContain("Function ViewRightOnUserAbort");
    expect(hooks).not.toContain("Function .onUserAbort");
    const processGate = hooks.slice(
      hooks.indexOf("!macro CheckIfAppIsRunning"),
      hooks.indexOf("!macroend", hooks.indexOf("!macro CheckIfAppIsRunning")),
    );
    expect(processGate).not.toContain("Call ViewRightRestoreInstallerBackup");
    expect(hooks).toContain("!macro NSIS_HOOK_POSTINSTALL");
    expect(hooks).toMatch(/Rename[^\n]+install-backup/);
    expect(hooks).toMatch(/Delete[^\n]+install-backup/);
  });
});
