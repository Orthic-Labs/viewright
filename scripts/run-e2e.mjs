#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const suites = [
  [
    "tooling",
    "scripts/run-vitest.mjs",
    "run",
    "scripts/test-tooling-e2e.test.mjs",
    "--no-file-parallelism",
    "--maxWorkers=1",
  ],
  ["runtime-config", "--test", "scripts/test-runtime-config-e2e.test.mjs"],
  ["checkout-http", "scripts/qa-functions-consolidation.mjs"],
  ["documents-browser", "scripts/qa-browser-functional.mjs", "--reuse-build"],
  // Toolbar, status and popover geometry across formats and window widths (own Vite server).
  ["toolbar-popovers", "scripts/qa-toolbar-popovers.mjs"],
];

// Registered module journeys run in short browser sessions of their own: one long session
// accumulates enough page churn that late journeys time out, independent of what they test.
const JOURNEY_CHUNK = 12;
const moduleJourneys = JSON.parse(readFileSync("scripts/qa-e2e-journeys.json", "utf8")).journeys;
for (let index = 0; index < moduleJourneys.length; index += JOURNEY_CHUNK) {
  suites.push([
    `documents-journeys-${index / JOURNEY_CHUNK + 1}`,
    "scripts/qa-browser-functional.mjs",
    "--reuse-build",
    "--keep-going",
    "--journey",
    moduleJourneys.slice(index, index + JOURNEY_CHUNK).join(","),
  ]);
}

for (const [suite, ...args] of suites) {
  console.log(JSON.stringify({ event: "e2e_suite_started", suite }));
  const started = Date.now();
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: "inherit", windowsHide: true });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`${suite} stopped by ${signal}`));
      else resolve(code ?? 1);
    });
  });
  console.log(
    JSON.stringify({
      event: "e2e_suite_completed",
      suite,
      exitCode,
      durationMs: Date.now() - started,
    }),
  );
  if (exitCode !== 0) process.exit(exitCode);
}
