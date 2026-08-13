#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveSharedQaScript } from "./qa-shared.mjs";

function winArg(args, name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

function assertWindowsShotArgs(args) {
  const allowedValueArgs = new Set([
    "--route",
    "--url",
    "--out",
    "--width",
    "--height",
    "--port",
    "--qa-env",
  ]);
  const allowedFlagArgs = new Set([]);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (allowedValueArgs.has(arg)) {
      if (!args[i + 1]) throw new Error(`Missing value for ${arg}`);
      i += 1;
      continue;
    }
    if (allowedFlagArgs.has(arg)) continue;
    if (arg === "--start") {
      throw new Error(
        "Windows qa:shot does not support --start; use --url with an already-running app instead.",
      );
    }
    throw new Error(`Unsupported Windows qa:shot argument: ${arg}`);
  }
}

function runWindowsShot(args) {
  assertWindowsShotArgs(args);
  const script = resolve("scripts", "qa-shot.ps1");
  const psArgs = [
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    script,
    "-Route",
    winArg(args, "--route", "/?qa=1"),
    "-Out",
    winArg(args, "--out", ".cache\\qa-shots\\app.png"),
    "-QaEnv",
    winArg(args, "--qa-env", "VITE_VIEWRIGHT_BROWSER_QA=1"),
    "-Width",
    winArg(args, "--width", "1365"),
    "-Height",
    winArg(args, "--height", "900"),
  ];
  const url = winArg(args, "--url", null);
  if (url) psArgs.push("-Url", url);
  const port = winArg(args, "--port", null);
  if (port) psArgs.push("-Port", port);
  return spawnSync("powershell", psArgs, { stdio: "inherit", shell: false });
}

function printWindowsHelp() {
  console.log(`Usage:
  pnpm qa:shot -- [--route "/?qa=1"] [--out ".cache\\qa-shots\\app.png"] [--width 1365] [--height 900]
  pnpm qa:shot -- --url "http://127.0.0.1:1422/?qa=1" --out ".cache\\qa-shots\\app.png"

Windows options:
  --route <route>        Route to open on the local Vite server. Default: /?qa=1
  --url <url>            Capture an already-running app URL instead of starting Vite.
  --out <path>           Screenshot path. Default: .cache\\qa-shots\\app.png
  --width <px>           Viewport width. Default: 1365
  --height <px>          Viewport height. Default: 900
  --port <port>          Local Vite port. Default: OS-assigned free loopback port.
  --qa-env <NAME=VALUE>  Env var for Vite. Default: VITE_VIEWRIGHT_BROWSER_QA=1
  --help                 Show help.

Unsupported on Windows:
  --start                Use --url with an already-running app instead.`);
}

const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
if (process.platform === "win32" && (args.includes("--help") || args.includes("-h"))) {
  printWindowsHelp();
  process.exit(0);
}
if (process.platform === "win32") {
  const result = runWindowsShot(args);
  process.exit(result.status ?? 1);
}

const shared = resolveSharedQaScript("qa-shot.mjs");
if (!args.includes("--url") && !args.some((arg) => arg.startsWith("--url="))) {
  const urlFile = resolve(".cache/qa-browser/url.txt");
  if (existsSync(urlFile)) {
    args.unshift("--url", readFileSync(urlFile, "utf8").trim());
  }
}

const result = spawnSync(process.execPath, [shared, ...args], { stdio: "inherit", shell: false });
process.exit(result.status ?? 1);
