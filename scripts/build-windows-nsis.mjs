#!/usr/bin/env node
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";

// Failsafe: reap orphaned builds, yield to a live foreign build, prune build cache.
import "./build-guard.mjs";
import { patchTauriBundleTypeForNsis } from "./patch-tauri-bundle-type.mjs";
import { cargoTargetRoot, materializeManagedArtifact, rustHostTriple } from "./lib/target-root.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = packageJson.version;
const flags = new Set(process.argv.slice(2));
const buildOnly = flags.has("--build-only");
const bundleOnly = flags.has("--bundle-only");
if (
  buildOnly === bundleOnly ||
  [...flags].some((flag) => !["--build-only", "--bundle-only"].includes(flag))
) {
  fail("usage: node scripts/build-windows-nsis.mjs --build-only|--bundle-only");
}
const nsisDir = join(root, "src-tauri", "target", "release", "bundle", "nsis");
const rawExePath = join(root, "src-tauri", "target", "release", "viewright.exe");
const managedRawExePath = join(cargoTargetRoot(root), rustHostTriple(), "release", "viewright.exe");
const installerName = `ViewRight_${version}_x64-setup.exe`;
const installerPath = buildOnly ? rawExePath : join(nsisDir, installerName);
const rootInstallerPath = join(root, installerName);
const artifactLabel = buildOnly ? "raw EXE" : installerName;
const updaterKeyPath = join(process.env.APPDATA ?? "", "ViewRight", "updater.key");
const timeoutMs = readDurationEnv("VIEWRIGHT_TAURI_BUILD_TIMEOUT_MS", 10 * 60 * 1000);
const artifactStableMs = readDurationEnv("VIEWRIGHT_TAURI_ARTIFACT_STABLE_MS", 30 * 1000);
const postArtifactTimeoutMs = readDurationEnv(
  "VIEWRIGHT_TAURI_POST_ARTIFACT_TIMEOUT_MS",
  2 * 60 * 1000,
);
const cacheDir = join(root, ".cache");
const logPath = join(cacheDir, "build-windows-nsis.log");
const rightkitBrokerVars = [
  "CARGO_HOME",
  "CARGO_TARGET_DIR",
  "RUSTC_WRAPPER",
  "RUSTC_WORKSPACE_WRAPPER",
  "SCCACHE_DIR",
  "SCCACHE_BASEDIRS",
];

mkdirSync(cacheDir, { recursive: true });
mkdirSync(nsisDir, { recursive: true });
removeStaleOutputs();

if (bundleOnly && !existsSync(updaterKeyPath)) {
  fail(`missing updater signing key: ${updaterKeyPath}`);
}

const log = createWriteStream(logPath, { flags: "w" });
const tauriEnv = { ...process.env };
for (const variable of rightkitBrokerVars) delete tauriEnv[variable];
const tauriArgs = [
  "exec",
  "tauri",
  ...(buildOnly ? ["build", "--no-bundle"] : ["bundle", "--bundles", "nsis"]),
];
// nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true -- Windows requires cmd.exe to launch pnpm.cmd; command & argv are fixed.
const child = spawn(process.platform === "win32" ? "pnpm.cmd" : "pnpm", tauriArgs, {
  cwd: root,
  env: {
    ...tauriEnv,
    TAURI_SIGNING_PRIVATE_KEY: bundleOnly ? readFileSync(updaterKeyPath, "utf8") : "",
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? "",
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
  // Node >=20.12 / >=22 refuses to spawn .cmd/.bat shims directly (EINVAL) without a shell.
  // The signing key stays off the command line — it is passed via env, not argv.
  shell: process.platform === "win32",
});

console.error(`[build-windows-nsis] running Tauri NSIS build; log: ${logPath}`);

let finished = false;
let lastArtifactSignature = "";
let artifactStableSince = 0;
let postArtifactTimer = null;

child.stdout.pipe(log);
child.stderr.pipe(log);

const overallTimer = setTimeout(() => {
  killAndFail(`Tauri NSIS build timed out after ${Math.round(timeoutMs / 1000)}s`);
}, timeoutMs);

const artifactPoll = setInterval(() => {
  if (!existsSync(installerPath)) return;
  const stats = statSync(installerPath);
  const signature = `${stats.size}:${stats.mtimeMs}`;
  if (signature !== lastArtifactSignature) {
    lastArtifactSignature = signature;
    artifactStableSince = Date.now();
    return;
  }
  if (postArtifactTimer || Date.now() - artifactStableSince < artifactStableMs) return;
  console.error(`[build-windows-nsis] ${artifactLabel} is stable; waiting for Tauri to exit`);
  postArtifactTimer = setTimeout(() => {
    killAndFail(
      `Tauri did not exit within ${Math.round(postArtifactTimeoutMs / 1000)}s after ${artifactLabel} stabilized`,
    );
  }, postArtifactTimeoutMs);
}, 1000);

child.on("error", (error) => {
  clearTimers();
  fail(`failed to start Tauri build: ${error.message}`);
});

child.on("exit", (code) => {
  finished = true;
  clearTimers();
  log.end();
  if (code !== 0) {
    printLogTail();
    process.exit(code ?? 1);
  }
  if (buildOnly) {
    const materialized = materializeManagedArtifact(managedRawExePath, rawExePath);
    if (materialized.copied) {
      console.error(`[build-windows-nsis] materialized managed raw EXE: ${managedRawExePath}`);
    }
    const receipt = patchTauriBundleTypeForNsis(rawExePath);
    console.error(`[build-windows-nsis] prepared NSIS bundle marker: ${JSON.stringify(receipt)}`);
  }
  if (!existsSync(installerPath)) {
    printLogTail();
    fail(`Tauri exited successfully but did not produce ${installerPath}`);
  }
  console.error(`[build-windows-nsis] built ${installerPath}`);
});

function removeStaleOutputs() {
  const files = buildOnly
    ? [rawExePath, managedRawExePath]
    : [installerPath, `${installerPath}.sig`, rootInstallerPath, `${rootInstallerPath}.sig`];
  for (const file of files) {
    rmSync(file, { force: true });
  }
}

function killAndFail(message) {
  if (!finished) killProcessTree(child.pid);
  clearTimers();
  log.end();
  printLogTail();
  fail(message);
}

function clearTimers() {
  clearTimeout(overallTimer);
  clearInterval(artifactPoll);
  if (postArtifactTimer) clearTimeout(postArtifactTimer);
}

function killProcessTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
}

function printLogTail() {
  if (!existsSync(logPath)) return;
  const lines = readFileSync(logPath, "utf8").trimEnd().split(/\r?\n/).slice(-80);
  if (lines.length) console.error(lines.join("\n"));
}

function readDurationEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function fail(message) {
  console.error(`[build-windows-nsis] ${message}`);
  process.exit(1);
}
