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
        "src-tauri/target/release/bundle/dmg/ViewRight_0.1.3_universal.dmg",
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
      sign: { files: ["src-tauri/target/release/bundle/nsis/ViewRight_0.1.3_x64-setup.exe"] },
      postSign: { cmd: "node", args: ["scripts/copy-installer.mjs"] },
      hardening: ["src-tauri/target/release/bundle/nsis"],
    },
  },
};
