#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

const failures = [];

function read(path) {
  return readFileSync(join(ROOT, path), "utf8");
}

function json(path) {
  return JSON.parse(read(path));
}

function requireIncludes(path, text) {
  const source = read(path);
  if (!source.includes(text)) failures.push(`${path} must include: ${text}`);
}

function forbidIncludes(path, text) {
  const source = read(path);
  if (source.includes(text)) failures.push(`${path} must not include: ${text}`);
}

function requireLfOnly(path) {
  const raw = readFileSync(join(ROOT, path));
  if (raw.includes(Buffer.from("\r\n")))
    failures.push(`${path} must be LF-only for bash on Windows`);
}

const packageJson = json("package.json");
const tauriConfig = json("src-tauri/tauri.conf.json");
const version = packageJson.version;

if (!VERSION_RE.test(version)) failures.push(`package.json version is not semver-like: ${version}`);
if (tauriConfig.version !== version) {
  failures.push(
    `src-tauri/tauri.conf.json version ${tauriConfig.version} must equal package.json version ${version}`,
  );
}

if (packageJson.pnpm !== undefined) {
  failures.push('package.json must not contain ignored "pnpm" settings; use pnpm-workspace.yaml');
}
requireIncludes("pnpm-workspace.yaml", "onlyBuiltDependencies:");
requireIncludes("pnpm-workspace.yaml", "overrides:");
requireIncludes("pnpm-workspace.yaml", "undici: 7.29.0");

requireIncludes("vite.config.ts", "__APP_VERSION__");
requireIncludes("src/vite-env.d.ts", "declare const __APP_VERSION__: string");
requireIncludes("src/state/updateLicense.ts", "export const APP_VERSION = resolvedAppVersion();");
forbidIncludes("src/state/updateLicense.ts", 'APP_VERSION = "0.1.0"');
requireIncludes("src/state/updateLicense.ts", "import.meta.env.PROD");
requireIncludes("src/state/updateLicense.ts", "FALLBACK_APP_VERSION");

const expectedWindows = `ViewRight_${version}_x64-setup.exe`;
const expectedMac = `ViewRight_${version}_universal.dmg`;
const releaseConfig = (await import(new URL("../right-release.config.mjs", import.meta.url)))
  .default;
const buildInputIncludes = new Set(releaseConfig.buildInputs?.include ?? []);
const buildInputExcludes = new Set(releaseConfig.buildInputs?.exclude ?? []);
for (const input of [
  "right-release.config.mjs",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "patches/**",
  "src/**",
  "public/**",
  "shared/document_formats.tsv",
  "vendor/docx-editor/**",
  "src-tauri/src/**",
  "src-tauri/crates/**",
  "src-tauri/icons/filetypes/**",
  "src-tauri/dmg/**",
  "src-tauri/windows/hooks.nsi",
  "legal/**",
  "scripts/build-windows-nsis.mjs",
  "scripts/patch-tauri-bundle-type.mjs",
  "scripts/build-mac-notarized.sh",
  "scripts/check-release-truth.mjs",
  "scripts/copy-installer.mjs",
]) {
  if (!buildInputIncludes.has(input)) failures.push(`buildInputs.include must contain ${input}`);
}
for (const excluded of [
  "**/*.test.*",
  "**/__tests__/**",
  "src-tauri/tests/**",
  "src-tauri/crates/**/tests/**",
  "qa/**",
  "node_modules/**",
  ".right-release/**",
  "dist/**",
  "src-tauri/target/**",
  "*.dmg",
  "*.exe",
]) {
  if (!buildInputExcludes.has(excluded))
    failures.push(`buildInputs.exclude must contain ${excluded}`);
}
if (buildInputIncludes.has("scripts/**"))
  failures.push(
    "buildInputs must name production scripts instead of including test and QA scripts wholesale",
  );
if (!JSON.stringify(releaseConfig.targets.win.sign.files).includes(expectedWindows)) {
  failures.push(`right-release Windows sign target must resolve to ${expectedWindows}`);
}
if (!JSON.stringify(releaseConfig.targets.mac.artifacts).includes(expectedMac)) {
  failures.push(`right-release Mac artifact target must resolve to ${expectedMac}`);
}
if (releaseConfig.distribution?.provider !== "r2-rightapps") {
  failures.push("ViewRight distribution.provider must remain r2-rightapps");
}
for (const platform of ["mac", "win"]) {
  const target = releaseConfig.targets?.[platform];
  const publishArgs = target?.publish?.args?.join(" ");
  if (
    target?.publish?.cmd !== "right-release" ||
    publishArgs !== `publish-update --config right-release.config.mjs --platform ${platform}`
  ) {
    failures.push(`${platform} publication must use configured RightApps/R2 publish-update target`);
  }
  for (const artifact of target?.installer?.artifacts ?? []) {
    if (!artifact.key?.includes("/installers/") || !artifact.key?.includes("/current/")) {
      failures.push(`${platform} installer must use stable R2 current key`);
    }
  }
  for (const artifact of target?.updater?.artifacts ?? []) {
    if (!artifact.key?.includes("/updates/") || !artifact.key?.includes("/current/")) {
      failures.push(`${platform} updater must use stable R2 current key`);
    }
  }
}
for (const [name, command] of Object.entries(packageJson.scripts ?? {})) {
  if (/\bright-release\s+upload\b/.test(command)) {
    failures.push(`${name} must not expose GitHub release upload in ViewRight`);
  }
}
if (!releaseConfig.checks?.includes("release:truth")) {
  failures.push("right-release checks must run release:truth before every build");
}
forbidIncludes("right-release.config.mjs", "ViewRight_0.1.3");
forbidIncludes("scripts/check-live-commerce-routes.mjs", "ViewRight_0.1.3");
requireIncludes("scripts/check-live-commerce-routes.mjs", "const version = packageJson.version");

for (const path of ["scripts/qa-browser.sh", "scripts/qa-browser-stop.sh"]) {
  requireLfOnly(path);
  requireIncludes(path, "set -euo pipefail");
}

for (const [script, command] of Object.entries({
  "package:win": "right-release build --platform win",
  "build:exe": "right-release build --platform win",
  "build:mac": "right-release build --platform mac",
})) {
  if (packageJson.scripts?.[script] !== command) {
    failures.push(`${script} must enter the canonical RightKit release pipeline`);
  }
}
// `mac:dmg`/`mac:dmg:signed`/`mac:dmg:notarized` used to repeat the same
// `right-release build --platform mac` literal under three names that implied
// three different signing levels while producing one identical (always
// notarized) build. They are now thin pointers to the one canonical name.
for (const script of ["mac:dmg", "mac:dmg:signed", "mac:dmg:notarized"]) {
  if (packageJson.scripts?.[script] !== "pnpm run build:mac") {
    failures.push(`${script} must stay a thin pointer to build:mac`);
  }
}
if (
  packageJson.scripts?.["rightkit:package:win"] !==
  "pnpm run release:truth && node scripts/build-windows-nsis.mjs"
) {
  failures.push("rightkit:package:win must remain the Windows config hook");
}
if (
  packageJson.scripts?.["rightkit:package:mac"] !==
  "bash scripts/build-mac-notarized.sh --finalize-right-release"
) {
  failures.push("rightkit:package:mac must remain the macOS config hook");
}
if (packageJson.scripts?.["build:linux"] !== undefined) {
  failures.push("build:linux must not expose an unmanaged production packaging entrypoint");
}
if (packageJson.scripts?.["build:linux:local:unsigned"] !== "tauri build --bundles appimage,deb") {
  failures.push("build:linux:local:unsigned must remain explicitly local and unsigned");
}
if (packageJson.scripts?.["release:truth"] !== "node scripts/check-release-truth.mjs") {
  failures.push('package.json script "release:truth" must run scripts/check-release-truth.mjs');
}
// Version-agnostic: the declared pin must be exact, installed, and a release the installed
// @rightkit/release manifest lists (current, staged or legacy). `right-release doctor` enforces the
// same contract; this keeps the check from needing an edit on every release bump.
const declaredRelease = packageJson.devDependencies?.["@rightkit/release"];
if (!/^\d+\.\d+\.\d+$/.test(declaredRelease ?? "")) {
  failures.push("package.json must pin @rightkit/release to an exact version");
} else {
  const installedPath = "node_modules/@rightkit/release/package.json";
  const manifestPath = "node_modules/@rightkit/release/rightkit-versions.json";
  const installed = existsSync(join(ROOT, installedPath))
    ? JSON.parse(read(installedPath)).version
    : null;
  if (installed !== declaredRelease) {
    failures.push(
      `installed @rightkit/release ${installed ?? "missing"} must equal declared ${declaredRelease}`,
    );
  } else if (existsSync(join(ROOT, manifestPath))) {
    const manifest = JSON.parse(read(manifestPath));
    const allowed = [
      manifest.npm?.["@rightkit/release"],
      manifest.stagedNpm?.["@rightkit/release"],
      ...(manifest.legacyNpm?.["@rightkit/release"] ?? []),
    ];
    if (!allowed.includes(declaredRelease)) {
      failures.push(
        `@rightkit/release ${declaredRelease} is not listed in its own version manifest`,
      );
    }
  }
}
if (releaseConfig.targets.mac.package?.args?.[1] !== "rightkit:package:mac") {
  failures.push("RightKit macOS target must use the internal macOS package hook");
}
if (releaseConfig.targets.win.package?.args?.[1] !== "rightkit:package:win") {
  failures.push("RightKit Windows target must use the internal Windows package hook");
}

const staleDocs = [
  ["README.md", "0.1.0 beta"],
  ["README.md", "unsigned in this beta"],
  ["docs/ARCHITECTURE.md", "complete Windows Azure Trusted Signing verification"],
  ["docs/GO-TO-MARKET.md", "Azure Trusted Signing verification is the current Windows blocker"],
  ["docs/SIGNING.md", "GitHub Actions"],
  ["AGENTS.md", "Remaining Windows release blocker is Azure Trusted Signing verification"],
  ["CLAUDE.md", "Remaining Windows release blocker is Azure Trusted Signing verification"],
];
for (const [path, text] of staleDocs) {
  if (existsSync(join(ROOT, path))) forbidIncludes(path, text);
}

// Test-control surface (rightkit-qa `control` server, QA keys, QA commands) must be impossible in release.
// Proof of the artifact lives in scripts/check-release-test-switches.mjs; these rules keep the build
// wiring honest so that scan always runs and nothing feeds a test feature into a release build.
const TEST_FEATURES = ["dev-control", "qa-native", "dev-native", "bench-native"];
{
  const cargo = read("src-tauri/Cargo.toml");
  const featuresStart = cargo.search(/^\[features\]/m);
  const featuresBody =
    featuresStart < 0 ? "" : cargo.slice(featuresStart).split(/^\[(?!features\])/m)[0];
  const defaultMatch = /^default\s*=\s*\[([^\]]*)\]/m.exec(featuresBody);
  for (const feature of TEST_FEATURES) {
    if (defaultMatch && new RegExp(`["']${feature}["']`).test(defaultMatch[1])) {
      failures.push(`src-tauri/Cargo.toml default features must not include ${feature}`);
    }
  }
  if (!/^dev-control\s*=/m.test(featuresBody)) {
    failures.push("src-tauri/Cargo.toml must declare the dev-control feature");
  }

  // Every command reachable from the release targets: config args, the scripts they name, and the
  // package.json scripts those call (bounded by a visited set).
  const reachable = new Map();
  const visitScript = (name) => {
    const text = packageJson.scripts?.[name];
    if (text === undefined || reachable.has(`pkg:${name}`)) return;
    reachable.set(`pkg:${name}`, text);
    visitText(text);
  };
  const visitFile = (file) => {
    if (reachable.has(file) || !existsSync(join(ROOT, file))) return;
    const text = read(file);
    reachable.set(file, text);
    visitText(text);
  };
  const visitText = (text) => {
    for (const m of text.matchAll(/\bscripts\/[A-Za-z0-9_./-]+\.(?:mjs|js|sh|ts)/g))
      visitFile(m[0]);
    for (const m of text.matchAll(/\b(?:pnpm|npm)\s+run\s+([A-Za-z0-9:_-]+)/g)) visitScript(m[1]);
  };
  for (const target of Object.values(releaseConfig.targets ?? {})) {
    for (const step of [target.prePackage, target.package, target.postSign, target.publish]) {
      if (!step) continue;
      const line = [step.cmd, ...(step.args ?? [])].join(" ");
      reachable.set(`config:${line}`, line);
      visitText(line);
      // `pnpm run <name>` is split across args in the config.
      const runIndex = (step.args ?? []).indexOf("run");
      if (runIndex >= 0 && step.args[runIndex + 1]) visitScript(step.args[runIndex + 1]);
    }
  }
  const featureFlag = /(?:--features|-F)[=\s]+["']?[^\s"']*?\b(?:dev-control|qa-native)\b/;
  // The two check scripts name these flags in order to forbid them; they build nothing.
  const CHECKERS = new Set([
    "scripts/check-release-truth.mjs",
    "scripts/check-release-test-switches.mjs",
  ]);
  for (const [where, text] of reachable) {
    if (CHECKERS.has(where)) continue;
    if (featureFlag.test(text) || /--all-features/.test(text)) {
      failures.push(
        `release command ${where} must not enable dev-control or qa-native (or --all-features)`,
      );
    }
  }

  // (c) Both release build scripts must scan the built binary, before anything is signed.
  for (const script of ["scripts/build-mac-notarized.sh", "scripts/build-windows-nsis.mjs"]) {
    requireIncludes(script, "check-release-test-switches.mjs");
  }
  const macSource = read("scripts/build-mac-notarized.sh");
  const macScan = macSource.indexOf("check-release-test-switches.mjs");
  const macSign = macSource.indexOf("codesign --force");
  if (macScan >= 0 && macSign >= 0 && macScan > macSign) {
    failures.push("scripts/build-mac-notarized.sh must scan for test switches before codesign");
  }
}

if (failures.length > 0) {
  console.error(`release truth check failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`release truth check passed for ViewRight ${version}`);
