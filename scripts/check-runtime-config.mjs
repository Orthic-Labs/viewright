#!/usr/bin/env node

// Read-only repository gate for runtime platform and Windows release wiring.
// It validates user-visible configuration contracts without importing product
// helpers or invoking a build, signer, publisher, Cargo, or browser.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const rootArgIndex = process.argv.indexOf("--root");
const root = resolve(
  rootArgIndex >= 0 ? (process.argv[rootArgIndex + 1] ?? process.cwd()) : process.cwd(),
);
const failures = [];

function file(path) {
  const full = join(root, path);
  if (!existsSync(full)) {
    failures.push(`${path} is missing`);
    return "";
  }
  return readFileSync(full, "utf8");
}

function json(path) {
  try {
    return JSON.parse(file(path));
  } catch (error) {
    failures.push(
      `${path} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {};
  }
}

function requireText(path, text) {
  if (!file(path).includes(text)) failures.push(`${path} must include ${JSON.stringify(text)}`);
}

function forbidText(path, text) {
  if (file(path).includes(text)) failures.push(`${path} must not include ${JSON.stringify(text)}`);
}

function requireValue(value, expected, label) {
  if (value !== expected) failures.push(`${label} must equal ${JSON.stringify(expected)}`);
}

function hasPath(value, expected, label) {
  if (!Array.isArray(value) || !value.includes(expected)) {
    failures.push(`${label} must include ${JSON.stringify(expected)}`);
  }
}

function hasStableKey(value, label, directory) {
  if (
    typeof value !== "string" ||
    !value.includes(`/${directory}/`) ||
    !value.includes("/current/")
  ) {
    failures.push(`${label} must use stable /${directory}/current/ key`);
  }
}

// Icon import boundary: this is deliberately an executable source scan so a
// barrel import cannot hide behind a deleted helper test.
const srcDir = join(root, "src");
if (existsSync(srcDir)) {
  for (const entry of readdirSync(srcDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    const source = readFileSync(path, "utf8");
    const barrel = /^\s*import\s+(?!type\b)[^;\n]*from\s*["']@phosphor-icons\/react["']/gm;
    if (barrel.test(source))
      failures.push(`${relative(root, path)} imports values from Phosphor barrel`);
  }
}

// Platform contract: browser QA overrides remain gated, native platform data
// remains available, and shortcut vocabulary stays observable in UI labels.
const platform = file("src/platform.ts");
for (const text of [
  'if (!import.meta.env.DEV && import.meta.env.VITE_VIEWRIGHT_BROWSER_QA !== "1") return "";',
  "userAgentData?.platform",
  "navigator.platform",
  'return override === "mac" || override === "macos";',
  'return override === "windows" || override === "win";',
  'Ctrl: "⌘"',
  'Alt: "⌥"',
  'Shift: "⇧"',
  'Esc: "esc"',
]) {
  if (!platform.includes(text))
    failures.push(`src/platform.ts must include ${JSON.stringify(text)}`);
}
if (
  !/export function formatShortcut\(shortcut: string\)[\s\S]*?return shortcut\.replace\(/.test(
    platform,
  )
) {
  failures.push("src/platform.ts must expose formatShortcut replacement contract");
}

const packageJson = json("package.json");
const tauriConfig = json("src-tauri/tauri.conf.json");
const windows = tauriConfig.bundle?.windows ?? {};
if (Object.hasOwn(windows, "signCommand"))
  failures.push("Tauri bundle.windows must not define signCommand");
requireValue(windows.nsis?.installerIcon, "icons/icon.ico", "Tauri NSIS installerIcon");
requireValue(
  packageJson.scripts?.["release:truth"],
  "node scripts/check-release-truth.mjs",
  "package release:truth",
);
for (const script of ["build:exe", "package:win"]) {
  requireValue(
    packageJson.scripts?.[script],
    "right-release build --platform win",
    `package ${script}`,
  );
  if (
    /(?:\.\.|file:|link:|workspace:|--skip-hardening)/.test(packageJson.scripts?.[script] ?? "")
  ) {
    failures.push(`package ${script} must stay on canonical RightRelease command`);
  }
}
requireValue(
  packageJson.scripts?.["rightkit:package:win"],
  "pnpm run release:truth && node scripts/build-windows-nsis.mjs",
  "package rightkit:package:win",
);

const releaseSource = file("right-release.config.mjs");
if (!releaseSource.includes("const version = packageJson.version")) {
  failures.push("right-release.config.mjs must derive artifact names from packageJson.version");
}
let releaseConfig = {};
try {
  releaseConfig =
    (await import(pathToFileURL(join(root, "right-release.config.mjs")).href)).default ?? {};
} catch (error) {
  failures.push(
    `right-release.config.mjs could not be loaded: ${error instanceof Error ? error.message : String(error)}`,
  );
}
requireValue(releaseConfig.version, packageJson.version, "right-release version");
requireValue(
  releaseConfig.distribution?.provider,
  "r2-rightapps",
  "right-release distribution.provider",
);
hasPath(releaseConfig.checks, "release:truth", "right-release checks");
const winTarget = releaseConfig.targets?.win ?? {};
requireValue(winTarget.signed, true, "right-release Windows signed");
requireValue(
  winTarget.signingContract,
  "windows-raw-exe-authenticode-before-nsis-v1",
  "right-release Windows signingContract",
);
requireValue(winTarget.prePackage?.cmd, "node", "right-release Windows prePackage command");
hasPath(
  winTarget.prePackage?.args,
  "scripts/build-windows-nsis.mjs",
  "right-release Windows prePackage args",
);
requireValue(winTarget.package?.cmd, "pnpm", "right-release Windows package command");
hasPath(winTarget.package?.args, "rightkit:package:win", "right-release Windows package args");
requireValue(winTarget.postSign?.cmd, "node", "right-release Windows postSign command");
hasPath(
  winTarget.postSign?.args,
  "scripts/copy-installer.mjs",
  "right-release Windows postSign args",
);
hasPath(
  winTarget.sign?.prePackageFiles,
  "src-tauri/target/release/viewright.exe",
  "right-release Windows sign prePackageFiles",
);
if (
  !JSON.stringify(winTarget.sign?.files ?? []).includes(
    `ViewRight_${packageJson.version}_x64-setup.exe`,
  )
) {
  failures.push("right-release Windows sign files must derive expected versioned installer");
}
for (const artifact of winTarget.installer?.artifacts ?? [])
  hasStableKey(artifact.key, "right-release Windows installer", "installers/windows");
for (const artifact of winTarget.updater?.artifacts ?? [])
  hasStableKey(artifact.key, "right-release Windows updater", "updates/windows");

const buildWrapper = file("scripts/build-windows-nsis.mjs");
for (const text of [
  "VIEWRIGHT_TAURI_BUILD_TIMEOUT_MS",
  "VIEWRIGHT_TAURI_POST_ARTIFACT_TIMEOUT_MS",
  "TAURI_SIGNING_PRIVATE_KEY",
  "TAURI_SIGNING_PRIVATE_KEY_PASSWORD",
  "...process.env",
  "materializeManagedArtifact(managedRawExePath, rawExePath)",
  'process.platform === "win32" ? "pnpm.cmd" : "pnpm"',
])
  requireText("scripts/build-windows-nsis.mjs", text);
forbidText("scripts/build-windows-nsis.mjs", "patchTauriBundleTypeForNsis(rawExePath)");
if (
  buildWrapper.indexOf("materializeManagedArtifact(managedRawExePath, rawExePath)") >=
  buildWrapper.lastIndexOf("if (!existsSync(installerPath))")
) {
  failures.push("managed raw EXE must materialize before installer existence check");
}
for (const text of ["parseRustHostTriple", "materializeManagedArtifact", "resolveTargetRoot"])
  requireText("scripts/lib/target-root.mjs", text);
requireText(
  "scripts/patch-tauri-bundle-type.mjs",
  'patchTauriBundleType(path, { bundle: "nsis" })',
);

const hooks = file("src-tauri/windows/hooks.nsi");
for (const text of [
  "!macroundef CheckIfAppIsRunning",
  "--prepare-setup",
  "nsis_tauri_utils::FindProcessCurrentUser",
  "CreateFileW",
  "Sleep",
  "Function ViewRightResumeAfterSetup",
  "viewright.exe.install-backup",
  "Function ViewRightRestoreInstallerBackup",
  "Function .onInstFailed",
  "!define MUI_CUSTOMFUNCTION_ABORT ViewRightOnUserAbort",
  "!macro NSIS_HOOK_POSTINSTALL",
])
  requireText("src-tauri/windows/hooks.nsi", text);
for (const text of [
  "--restore-setup",
  "Save the documents listed there",
  "SendMessage $R1 0x0010",
  "KillProcess",
  "taskkill",
  "Function .onUserAbort",
])
  forbidText("src-tauri/windows/hooks.nsi", text);
const processGateStart = hooks.indexOf("!macro CheckIfAppIsRunning");
const processGateEnd = hooks.indexOf("!macroend", processGateStart);
const processGate =
  processGateStart >= 0 && processGateEnd > processGateStart
    ? hooks.slice(processGateStart, processGateEnd)
    : "";
if ((processGate.match(/!ifdef __UNINSTALL__/g) ?? []).length !== 2)
  failures.push("NSIS process gate must branch uninstall twice");
for (const text of [
  "Goto viewright_uninstall_wait_${ViewRightSetupGateId}",
  "Goto viewright_setup_ready_${ViewRightSetupGateId}",
]) {
  if (!processGate.includes(text))
    failures.push(`NSIS process gate must include ${JSON.stringify(text)}`);
}
if (processGate.includes('$EXEPATH" "$INSTDIR\\uninstall.exe'))
  failures.push("NSIS process gate must not identify uninstall by executable path");
if ((hooks.match(/Exec '\"\$INSTDIR\\viewright\.exe\"'/g) ?? []).length !== 3)
  failures.push("NSIS hooks must retain three recovery relaunch Exec calls");
for (const pattern of [/Rename[^\n]+install-backup/, /Delete[^\n]+install-backup/])
  if (!pattern.test(hooks)) failures.push(`NSIS hooks must match ${pattern}`);

if (failures.length) {
  console.error(`runtime config check failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(
  `runtime config check passed (icons, platform contract, Windows signing boundary, and RightRelease artifact graph)`,
);
