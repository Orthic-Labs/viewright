import { readFileSync } from "node:fs";
import path from "node:path";

const packageJson = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const version = packageJson.version;
const macDmg = `ViewRight_${version}_universal.dmg`;
// winPackage builds with an explicit --target (rightkit#345), so output lands under target/<triple>/release.
const windowsRawExe = "src-tauri/target/x86_64-pc-windows-msvc/release/viewright.exe";
const windowsNsisDir = "src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis";
const windowsInstaller = `${windowsNsisDir}/ViewRight_${version}_x64-setup.exe`;
const macApp = "src-tauri/target/universal-apple-darwin/release/bundle/macos/ViewRight.app";
const macUpdater = "ViewRight.app.tar.gz";

export default {
  schema: 1,
  app: "viewright",
  version,
  distribution: { provider: "r2-rightapps" },
  packageManager: "pnpm",
  deps: { workdirs: [".", "workers/waitlist"] },
  checks: ["release:truth", "typecheck"],
  // ViewRight alone may inspect the HTML content it opens, never its own UI or shell
  // (devtools-policy.json `contentOnlyApps`; Cargo.toml selects rightkit-tauri-shell/content-devtools).
  devtools: "content-only",
  // ViewRight test-control names that must never appear in a release binary. The release-switch
  // scan matches them as Latin-1 and UTF-16LE on top of its own registry.
  releaseSwitches: {
    // Hand-off notes with probe programs; nothing under tasks/ is compiled or bundled. scripts/ cannot be
    // listed: vite.config.ts imports scripts/lib, so its reads are inventoried in switches.json instead.
    nonShipped: [
      { dir: "tasks", reason: "hand-off notes and probe programs; not compiled, bundled or referenced by any build step" },
    ],
    forbid: [
      { name: "RIGHTKIT-TEST-MODE-COMPILED", class: "S1" },
      { name: "RIGHTKIT-QA-CONTROL-SERVER-PRESENT", class: "S1" },
      { name: "RIGHTKIT_CONTROL_SERVICE", class: "S3" },
      { name: "RIGHTKIT QA CONTROL SERVER ACTIVE", class: "S1" },
      { name: "RIGHTKIT_VIEWRIGHT_QA_DATA_DIR", class: "S4" },
      { name: "RIGHTKIT_VIEWRIGHT_QA_HOME", class: "S4" },
      { name: "RIGHTKIT_VIEWRIGHT_QA_OPEN", class: "S4" },
      { name: "RIGHTKIT_QA_NATIVE", class: "S1" },
      { name: "RIGHTKIT_QA_HIDDEN", class: "S1" },
      { name: "viewright.traffic_lights", class: "S1" },
      { name: "viewright.stage_board", class: "S1" },
      { name: "viewright.paste_from_board", class: "S1" },
      // Browser-QA fixtures and dev harnesses are build-time dead code in a release bundle.
      { name: "browserQa", class: "S1" },
      { name: "__viewrightQaPerf", class: "S1" },
      { name: "__viewrightQaMarkdown", class: "S1" },
      { name: "__viewrightResourceCensus", class: "S1" },
      { name: "__viewrightResourceMatrixStatus", class: "S1" },
      // The PDF benchmark commands exist only in the debug bench-native build.
      { name: "pdf_bench_write_result", class: "S1" },
      { name: "pdf_bench_process_memory", class: "S1" },
    ],
  },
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
      "scripts/lib/target-root.mjs",
      "scripts/check-release-truth.mjs",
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
    npmNotices: {
      output: "legal/THIRD_PARTY_NPM_LICENSES.html",
      productName: "ViewRight",
      exclude: ["@rightkit/"],
    },
  },
  // Web frontend build alone (`right-release build --web`): typecheck then Vite, no Tauri.
  web: {
    build: [
      { node: "node_modules/typescript/bin/tsc", nodeFlags: ["--disable-warning=DEP0205"] },
      {
        node: "node_modules/vite/bin/vite.js",
        args: ["build"],
        nodeFlags: ["--disable-warning=DEP0205"],
      },
    ],
  },
  // `right-release test`: the E2E suites in order, stopping at the first failure.
  tests: {
    eventPrefix: "e2e",
    runners: {
      vitest: {
        node: "node_modules/vitest/vitest.mjs",
        nodeFlags: ["--no-experimental-webstorage"],
        nodeOptions: ["--no-experimental-webstorage"],
      },
    },
    suites: [
      {
        name: "tooling",
        runner: "vitest",
        args: ["run", "scripts/test-tooling-e2e.test.mjs", "--no-file-parallelism", "--maxWorkers=1"],
      },
      {
        name: "runtime-config",
        node: "scripts/test-runtime-config-e2e.test.mjs",
        nodeFlags: ["--test"],
      },
      { name: "checkout-http", node: "scripts/qa-functions-consolidation.mjs" },
      { name: "documents-browser", node: "scripts/qa-browser-functional.mjs", args: ["--reuse-build"] },
      // Toolbar, status and popover geometry across formats and window widths (own Vite server).
      { name: "toolbar-popovers", node: "scripts/qa-toolbar-popovers.mjs" },
      // Registered module journeys run in short browser sessions of their own (12 per process): one
      // long session accumulates enough page churn that late journeys time out.
      {
        name: "documents-journeys",
        node: "scripts/qa-browser-functional.mjs",
        args: ["--reuse-build", "--keep-going"],
        journeys: {
          file: "scripts/qa-e2e-journeys.json",
          key: "journeys",
          chunk: 12,
          flag: "--journey",
        },
      },
    ],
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
              // Release builds never pass this feature; the releaseSwitches scan
              // (releaseSwitches.forbid) proves it from the built binary.
              "--features",
              "dev-control",
              "--debug",
              "--",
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
              // Release builds never pass this feature; the releaseSwitches scan
              // (releaseSwitches.forbid) proves it from the built binary.
              "--features",
              "dev-control",
              "--debug",
              "--",
              "--locked",
            ],
          },
        ],
        // rightkit#345: one fixed Developer ID install path under the production id, replaced in place.
        // Dev builds install at the production path under the production bundle id so macOS privacy
        // grants survive (decisions.md 2026-10-17). @rightkit/release 0.2.174 tauri-devid signs with the
        // stable Developer ID and never creates <dest>.previous; older DMGs reinstall. No backup option.
        install: {
          kind: "tauri-devid",
          productName: "ViewRight",
          manifestPath: "src-tauri/Cargo.toml",
          targetTriple: "aarch64-apple-darwin",
          destination: "/Applications/ViewRight.app",
          bundleId: "app.viewright",
          verifyBinaries: ["Contents/MacOS/viewright"],
        },
      },
    },
  },
  targets: {
    mac: {
      signed: true,
      signingContract: "macos-developer-id-notarized-portable-v1",
      // rightkit#345: tauri build (universal) -> sign -> notarize+staple the .app -> branded DMG -> sign -> notarize.
      macPackage: { updater: true, cargoTargetRoot: true },
      sign: { prePackageFiles: [macApp] },
      notarize: { app: macApp, file: macDmg, profile: "apple-dev-notary" },
      // Branding formerly read from tauri.macos.conf.json bundle.macOS.dmg by build-mac-notarized.sh.
      dmg: {
        volname: "ViewRight",
        background: "src-tauri/dmg/background.tiff",
        window: [660, 400],
        appPosition: [158, 231],
        applicationsPosition: [492, 231],
        iconSize: 128,
      },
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
            file: macUpdater,
            signature: `${macUpdater}.sig`,
            platform: "darwin-aarch64",
            key: "viewright/updates/mac/current/ViewRight.app.tar.gz",
          },
          {
            file: macUpdater,
            signature: `${macUpdater}.sig`,
            platform: "darwin-x86_64",
            key: "viewright/updates/mac/current/ViewRight.app.tar.gz",
          },
        ],
      },
    },
    win: {
      signed: true,
      signingContract: "windows-raw-exe-authenticode-before-nsis-v1",
      // rightkit#345: tauri build --no-bundle -> marker -> sign raw EXE -> NSIS bundle -> verify -> sign installer -> updater sig.
      winPackage: { installer: "nsis", productName: "ViewRight", updater: true, cargoTargetRoot: true },
      publish: {
        cmd: "right-release",
        args: ["publish-update", "--config", "right-release.config.mjs", "--platform", "win"],
      },
      artifacts: [windowsNsisDir],
      sign: {
        prePackageFiles: [windowsRawExe],
        files: [windowsInstaller],
      },
      // Keeps exactly the current installer in RIGHT_RELEASE_ARTIFACT_DIR (outside the repository).
      mirror: [{ file: windowsInstaller, pruneSuffix: "-setup.exe" }],
      postSign: {
        cmd: "right-release",
        args: ["mirror-root-artifact", "--config", "right-release.config.mjs", "--platform", "win"],
      },
      hardening: [windowsNsisDir],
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
