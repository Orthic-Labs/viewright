import { readFileSync } from "node:fs";

const packageJson = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const version = packageJson.version;
const macDmg = `src-tauri/target/release/bundle/dmg/ViewRight_${version}_universal.dmg`;
const windowsInstaller = `src-tauri/target/release/bundle/nsis/ViewRight_${version}_x64-setup.exe`;

export default {
  schema: 1,
  app: "viewright",
  packageManager: "pnpm",
  deps: { workdirs: [".", "workers/waitlist"] },
  checks: ["typecheck"],
  targets: {
    mac: {
      package: { cmd: "pnpm", args: ["run", "build:mac"] },
      publish: { cmd: "pnpm", args: ["run", "publish:r2"] },
      artifacts: [
        "src-tauri/target/universal-apple-darwin/release/bundle/macos/ViewRight.app",
        macDmg,
      ],
      hardening: ["src-tauri/target/universal-apple-darwin/release/bundle/macos/ViewRight.app"],
    },
    win: {
      package: {
        cmd: "pnpm",
        args: ["run", "package:win"],
      },
      publish: { cmd: "pnpm", args: ["run", "publish:r2"] },
      artifacts: ["src-tauri/target/release/bundle/nsis"],
      sign: { files: [windowsInstaller] },
      postSign: { cmd: "node", args: ["scripts/copy-installer.mjs"] },
      hardening: ["src-tauri/target/release/bundle/nsis"],
    },
  },
};
