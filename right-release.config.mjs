import { readFileSync } from "node:fs";
import path from "node:path";

const packageJson = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const version = packageJson.version;
const macDmg = `ViewRight_${version}_universal.dmg`;
const windowsInstaller = `src-tauri/target/release/bundle/nsis/ViewRight_${version}_x64-setup.exe`;

export default {
  schema: 1,
  app: "viewright",
  version,
  distribution: { provider: "r2-rightapps" },
  packageManager: "pnpm",
  deps: { workdirs: [".", "workers/waitlist"] },
  checks: ["release:truth", "typecheck"],
  buildInputs: {
    include: [
      "right-release.config.mjs",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "patches/**",
      "index.html",
      "tsconfig.json",
      "vite.config.ts",
      "src/**",
      "public/**",
      "shared/document_formats.tsv",
      "vendor/docx-editor/**",
      "src-tauri/Cargo.toml",
      "src-tauri/Cargo.lock",
      "src-tauri/build.rs",
      "src-tauri/Info.plist",
      "src-tauri/src/**",
      "src-tauri/crates/**",
      "src-tauri/migrations/**",
      "src-tauri/capabilities/**",
      "src-tauri/icons/32x32.png",
      "src-tauri/icons/128x128.png",
      "src-tauri/icons/128x128@2x.png",
      "src-tauri/icons/icon.icns",
      "src-tauri/icons/icon.ico",
      "src-tauri/icons/filetypes/**",
      "src-tauri/dmg/**",
      "src-tauri/windows/hooks.nsi",
      "src-tauri/tauri.conf.json",
      "src-tauri/tauri.macos.conf.json",
      "src-tauri/tauri.windows.conf.json",
      "legal/**",
      "scripts/build-windows-nsis.mjs",
      "scripts/lib/target-root.mjs",
      "scripts/patch-tauri-bundle-type.mjs",
      "scripts/build-mac-notarized.sh",
      "scripts/check-release-truth.mjs",
      "scripts/check-release-test-switches.mjs",
      "scripts/copy-installer.mjs",
    ],
    exclude: [
      "**/*.test.*",
      "**/*.spec.*",
      "**/__tests__/**",
      "src/test/**",
      "src/**/fixtures/**",
      "src-tauri/src/**/*_tests.rs",
      "src-tauri/src/**/tests.rs",
      "src-tauri/src/**/tests/**",
      "src-tauri/tests/**",
      "src-tauri/crates/**/tests/**",
      "vendor/**/tests/**",
      "vendor/**/fixtures/**",
      "qa/**",
      "node_modules/**",
      ".right-release/**",
      ".cache/**",
      "artifacts/**",
      "release-artifacts/**",
      "dist/**",
      "src-tauri/target/**",
      "*.dmg",
      "*.exe",
      "*.sig",
      "tsconfig.tsbuildinfo",
    ],
  },
  legal: {
    manifest: "legal/legal-manifest.json",
    tauriConfig: "src-tauri/tauri.conf.json",
  },
  development: {
    targets: {
      win: {
        build: [
          {
            cmd: "pnpm",
            args: [
              "exec",
              "tauri",
              "build",
              "--target",
              "x86_64-pc-windows-msvc",
              "--bundles",
              "nsis",
              "--no-sign",
              "--config",
              JSON.stringify({
                bundle: {
                  createUpdaterArtifacts: false,
                  windows: { signCommand: null },
                  macOS: { signingIdentity: "-" },
                },
              }),
              // Dev builds carry the run-time test surface (inert unless launched under test).
              // Release builds never pass this feature; scripts/check-release-test-switches.mjs
              // proves it from the built binary.
              "--features",
              "dev-control",
              "--",
              "--profile",
              "release-iterate",
              "--locked",
            ],
          },
        ],
        install: {
          kind: "tauri",
          productName: "ViewRight",
          manifestPath: "src-tauri/Cargo.toml",
          targetTriple: "x86_64-pc-windows-msvc",
          expectedInstalledPath: path.join(
            process.env.LOCALAPPDATA ?? "",
            "ViewRight",
            "viewright.exe",
          ),
        },
      },
      mac: {
        build: [
          {
            cmd: "pnpm",
            args: [
              "exec",
              "tauri",
              "build",
              "--target",
              "aarch64-apple-darwin",
              "--bundles",
              "app",
              "--no-sign",
              "--config",
              JSON.stringify({
                bundle: {
                  createUpdaterArtifacts: false,
                  windows: { signCommand: null },
                  macOS: { signingIdentity: "-" },
                },
              }),
              // Dev builds carry the run-time test surface (inert unless launched under test).
              // Release builds never pass this feature; scripts/check-release-test-switches.mjs
              // proves it from the built binary.
              "--features",
              "dev-control",
              "--",
              "--profile",
              "release-iterate",
              "--locked",
            ],
          },
        ],
        install: {
          kind: "tauri",
          productName: "ViewRight",
          manifestPath: "src-tauri/Cargo.toml",
          targetTriple: "aarch64-apple-darwin",
        },
      },
    },
  },
  targets: {
    mac: {
      signed: true,
      signingContract: "macos-developer-id-notarized-portable-v1",
      prePackage: {
        cmd: "bash",
        args: ["scripts/build-mac-notarized.sh", "--prepare-right-release"],
      },
      sign: { prePackageFiles: [macDmg] },
      notarize: { file: macDmg, profile: "apple-dev-notary" },
      package: { cmd: "pnpm", args: ["run", "rightkit:package:mac"] },
      publish: {
        cmd: "right-release",
        args: ["publish-update", "--config", "right-release.config.mjs", "--platform", "mac"],
      },
      artifacts: [macDmg],
      hardening: [macDmg],
      installer: {
        artifacts: [
          { file: macDmg, key: "viewright/installers/mac/current/ViewRight_universal.dmg" },
        ],
      },
      updater: {
        artifacts: [
          {
            file: "ViewRight.app.tar.gz",
            signature: "ViewRight.app.tar.gz.sig",
            platform: "darwin-aarch64",
            key: "viewright/updates/mac/current/ViewRight.app.tar.gz",
          },
          {
            file: "ViewRight.app.tar.gz",
            signature: "ViewRight.app.tar.gz.sig",
            platform: "darwin-x86_64",
            key: "viewright/updates/mac/current/ViewRight.app.tar.gz",
          },
        ],
      },
    },
    win: {
      signed: true,
      signingContract: "windows-raw-exe-authenticode-before-nsis-v1",
      prePackage: {
        cmd: "node",
        args: ["scripts/build-windows-nsis.mjs", "--build-only"],
      },
      package: {
        cmd: "pnpm",
        args: ["run", "rightkit:package:win", "--bundle-only"],
      },
      publish: {
        cmd: "right-release",
        args: ["publish-update", "--config", "right-release.config.mjs", "--platform", "win"],
      },
      artifacts: ["src-tauri/target/release/bundle/nsis"],
      sign: {
        prePackageFiles: ["src-tauri/target/release/viewright.exe"],
        files: [windowsInstaller],
      },
      postSign: { cmd: "node", args: ["scripts/copy-installer.mjs"] },
      hardening: ["src-tauri/target/release/bundle/nsis"],
      installer: {
        artifacts: [
          {
            file: windowsInstaller,
            key: "viewright/installers/windows/current/ViewRight_x64-setup.exe",
          },
        ],
      },
      updater: {
        artifacts: [
          {
            file: windowsInstaller,
            signature: `${windowsInstaller}.sig`,
            platform: "windows-x86_64",
            key: "viewright/updates/windows/current/ViewRight_x64-setup.exe",
          },
        ],
      },
    },
  },
};
