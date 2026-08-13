#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { minimalPng } from "./png-fixture.mjs";

function arg(name, fallback = null) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function stopBrowserProfileProcesses(profileDir) {
  if (process.platform !== "win32") return;
  const escaped = profileDir.replace(/'/g, "''");
  const script = `
$needle = '${escaped}'
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object { ($_.Name -like 'chrome*' -or $_.Name -like 'msedge*') -and $_.CommandLine -like "*$needle*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
`;
  spawnSync("powershell", ["-NoProfile", "-Command", script], { windowsHide: true });
}

const browser = arg("--browser");
const url = arg("--url");
const out = arg("--out");
const profile = arg("--profile");
const width = Number.parseInt(arg("--width", ""), 10);
const height = Number.parseInt(arg("--height", ""), 10);
const logDir = arg("--log-dir", ".cache/qa-shot");
const port = arg("--port", "browser");
const timeoutMs = Number.parseInt(arg("--timeout-ms", "60000"), 10);
const selfTestMode = arg("--self-test-mode");

if (
  (!selfTestMode && (!browser || !url || !profile)) ||
  !out ||
  !Number.isFinite(width) ||
  !Number.isFinite(height)
) {
  fail(
    "Usage: qa-browser-shot.mjs --browser <path> --url <url> --out <png> --profile <dir> --width <px> --height <px>",
  );
}

mkdirSync(logDir, { recursive: true });
const browserOut = join(logDir, `browser-${port}.out.log`);
const browserErr = join(logDir, `browser-${port}.err.log`);

const browserArgs = [
  "--headless=new",
  "--disable-gpu",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-extensions",
  "--disable-sync",
  "--no-default-browser-check",
  "--no-first-run",
  "--force-device-scale-factor=1",
  "--virtual-time-budget=5000",
  `--user-data-dir=${profile}`,
  `--window-size=${width},${height}`,
  `--screenshot=${out}`,
  url,
];

const shotStartedAt = Date.now();
let result = null;
if (selfTestMode) {
  writeFileSync(browserOut, `self-test=${selfTestMode}\n`);
  writeFileSync(browserErr, "");
  if (selfTestMode === "success") {
    writeFileSync(out, minimalPng(width, height));
    result = { status: 0, stdout: "", stderr: "" };
  } else if (selfTestMode === "missing") {
    result = { status: 0, stdout: "", stderr: "" };
  } else if (selfTestMode === "bad-png") {
    writeFileSync(out, Buffer.alloc(1100));
    result = { status: 0, stdout: "", stderr: "" };
  } else if (selfTestMode === "timeout") {
    result = { error: { code: "ETIMEDOUT" }, stdout: "", stderr: "" };
  } else if (selfTestMode === "exit") {
    result = { status: 21, stdout: "", stderr: "" };
  } else {
    fail(`Unknown qa-browser-shot self-test mode: ${selfTestMode}`);
  }
} else {
  result = spawnSync(browser, browserArgs, {
    encoding: "utf8",
    timeout: timeoutMs,
    windowsHide: true,
  });

  writeFileSync(
    browserOut,
    [`browser=${browser}`, `args=${browserArgs.join(" ")}`, result.stdout ?? ""].join("\n"),
  );
  writeFileSync(browserErr, result.stderr ?? "");
}

if (result.error?.code === "ETIMEDOUT") {
  if (profile) stopBrowserProfileProcesses(profile);
  fail("Timed out waiting for headless browser screenshot.");
}
if (result.error) {
  if (profile) stopBrowserProfileProcesses(profile);
  fail(`Headless browser screenshot failed: ${result.error.message}`);
}
if ((result.status ?? 1) !== 0) {
  if (profile) stopBrowserProfileProcesses(profile);
  fail(`Headless browser screenshot failed with exit code ${result.status}.`);
}
if (!existsSync(out)) {
  fail("Headless browser finished but did not create a screenshot.");
}

const shotFile = statSync(out);
if (shotFile.mtimeMs < shotStartedAt || shotFile.size <= 1024) {
  fail("Headless browser did not create a fresh, non-empty screenshot.");
}

const assertResult = spawnSync(
  process.execPath,
  [join(import.meta.dirname, "qa-assert-png.mjs"), out, String(width), String(height)],
  {
    encoding: "utf8",
    windowsHide: true,
  },
);
if (assertResult.status !== 0) {
  if (assertResult.stderr) process.stderr.write(assertResult.stderr);
  if (assertResult.stdout) process.stdout.write(assertResult.stdout);
  fail("Headless browser screenshot PNG validation failed.");
}
