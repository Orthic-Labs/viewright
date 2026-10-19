#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { CdpClient } from "@rightkit/qa";
import { launchChromeForTesting } from "@rightkit/qa-chrome";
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
  // Chrome for Testing owns its temp profile (the --profile flag is accepted for compatibility).
  let chrome;
  let cdp;
  const stdout = `browser=${browser}\n`;
  try {
    chrome = await launchChromeForTesting({
      executablePath: browser,
      args: [
        "--disable-gpu",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-extensions",
        "--disable-sync",
        "--force-device-scale-factor=1",
        `--window-size=${width},${height}`,
      ],
      profilePrefix: "viewright-shot-",
      startTimeoutMs: timeoutMs,
    });
    cdp = await CdpClient.connect(chrome.wsEndpoint, { timeout: timeoutMs });
    const { targetInfos } = await cdp.send("Target.getTargets");
    const target = targetInfos.find((info) => info.type === "page");
    const { sessionId } = await cdp.send("Target.attachToTarget", {
      targetId: target.targetId,
      flatten: true,
    });
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send(
      "Emulation.setDeviceMetricsOverride",
      { width, height, deviceScaleFactor: 1, mobile: false },
      sessionId,
    );
    const loaded = new Promise((resolveLoad) => cdp.on("Page.loadEventFired", resolveLoad, sessionId));
    await cdp.send("Page.navigate", { url }, sessionId);
    await Promise.race([
      loaded,
      new Promise((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error("load timeout"), { code: "ETIMEDOUT" })), timeoutMs),
      ),
    ]);
    await new Promise((resolveSettle) => setTimeout(resolveSettle, 1000));
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, sessionId);
    writeFileSync(out, Buffer.from(data, "base64"));
    result = { status: 0, stdout, stderr: "" };
  } catch (error) {
    result = { error: error?.code === "ETIMEDOUT" ? error : { message: error?.message ?? String(error) }, stdout, stderr: "" };
  } finally {
    cdp?.close();
    await chrome?.close();
  }
  writeFileSync(browserOut, result.stdout ?? "");
  writeFileSync(browserErr, result.error?.message ?? result.stderr ?? "");
}

if (result.error?.code === "ETIMEDOUT") {
  fail("Timed out waiting for headless browser screenshot.");
}
if (result.error) {
  fail(`Headless browser screenshot failed: ${result.error.message}`);
}
if ((result.status ?? 1) !== 0) {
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
