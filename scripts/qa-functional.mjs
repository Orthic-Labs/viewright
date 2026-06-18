#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveSharedQaScript } from "./qa-shared.mjs";

const shared = resolveSharedQaScript("qa-functional.mjs");
const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
if (!args.includes("--url") && !args.some((arg) => arg.startsWith("--url="))) {
  const urlFile = resolve(".cache/qa-browser/url.txt");
  if (existsSync(urlFile)) {
    args.unshift("--url", readFileSync(urlFile, "utf8").trim());
  }
}

const result = spawnSync(process.execPath, [shared, ...args], { stdio: "inherit", shell: false });
process.exit(result.status ?? 1);
