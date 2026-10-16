#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveSharedQaScript } from "./qa-shared.mjs";

let shared;
try {
  shared = resolveSharedQaScript("qa-functional.mjs");
} catch {
  console.error(
    [
      "qa:functional needs the out-of-repo shared QA skill (qa-functional.mjs), which was not found.",
      "Expected at ../legion/skills/qa/scripts/qa-functional.mjs, or set VIEWRIGHT_QA_SKILL_DIR to the qa skill root.",
      "For the in-repo functional browser lane, run: pnpm qa:functional:browser",
    ].join("\n"),
  );
  process.exit(2);
}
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
