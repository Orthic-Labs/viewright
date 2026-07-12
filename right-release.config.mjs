import { readFileSync } from "node:fs";

const packageJson = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const version = packageJson.version;
const macDmg = `src-tauri/target/release/bundle/dmg/ViewRight_${version}_universal.dmg`;
const windowsInstaller = `src-tauri/target/release/bundle/nsis/ViewRight_${version}_x64-setup.exe`;

export default {
  schema: 1,
  app: "viewright",
  productName: "ViewRight",
  version,
  packageManager: "pnpm",
  deps: { workdirs: [".", "workers/waitlist"] },
  checks: ["typecheck"],
  targets: {
    mac: {
      signed: true,
      package: { cmd: "pnpm", args: ["run", "mac:dmg:notarized"] },
      artifacts: [macDmg],
      hardening: [macDmg],
      publish: { cmd: "right-release", args: ["publish-update", "--config", "right-release.config.mjs", "--platform", "mac"] },
      installer: { artifacts: [{ file: macDmg, key: "viewright/installers/mac/current/ViewRight_universal.dmg" }] },
      updater: { artifacts: [
        { file: "src-tauri/target/universal-apple-darwin/release/bundle/macos/ViewRight.app.tar.gz", signature: "src-tauri/target/universal-apple-darwin/release/bundle/macos/ViewRight.app.tar.gz.sig", platform: "darwin-aarch64", key: "viewright/updates/mac/current/ViewRight.app.tar.gz" },
        { file: "src-tauri/target/universal-apple-darwin/release/bundle/macos/ViewRight.app.tar.gz", signature: "src-tauri/target/universal-apple-darwin/release/bundle/macos/ViewRight.app.tar.gz.sig", platform: "darwin-x86_64", key: "viewright/updates/mac/current/ViewRight.app.tar.gz" },
      ] },
    },
    win: {
      signed: true,
      package: {
        cmd: "pnpm",
        args: ["run", "package:win"],
      },
      artifacts: ["src-tauri/target/release/bundle/nsis"],
      sign: { files: [windowsInstaller] },
      postSign: { cmd: "node", args: ["scripts/copy-installer.mjs"] },
      hardening: ["src-tauri/target/release/bundle/nsis"],
      publish: { cmd: "right-release", args: ["publish-update", "--config", "right-release.config.mjs", "--platform", "win"] },
      installer: { artifacts: [{ file: windowsInstaller, key: "viewright/installers/windows/current/ViewRight_x64-setup.exe" }] },
      updater: { artifacts: [{ file: windowsInstaller, signature: `${windowsInstaller}.sig`, platform: "windows-x86_64", key: "viewright/updates/windows/current/ViewRight_x64-setup.exe" }] },
    },
  },
};
