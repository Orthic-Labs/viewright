#!/usr/bin/env node
// Start (or report) the detached Vite QA server: `pnpm qa:browser`. Stop with `pnpm qa:browser:stop`.
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isProcessAlive, readDetachedRecord, startDevServer, stopDevServer } from "@rightkit/qa";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cache = join(root, ".cache", "qa-browser");
const recordPath = join(cache, "server.json");
mkdirSync(cache, { recursive: true });

async function main() {
  const existing = readDetachedRecord(recordPath);
  if (existing) {
    if (isProcessAlive(existing.pid)) {
      console.log(`ViewRight QA already running: ${existing.url}/?qa=1`);
      return;
    }
    // Stale record: stopDevServer removes it when its process is gone.
    await stopDevServer({ recordPath });
  }
  const override = process.env.VIEWRIGHT_QA_PORT;
  const ports = override
    ? [Number(override)]
    : Array.from({ length: 200 }, (_, index) => 1422 + index);
  const server = await startDevServer({
    command: process.execPath,
    args: [
      "./node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      "{port}",
      "--strictPort",
    ],
    cwd: root,
    env: { VITE_VIEWRIGHT_BROWSER_QA: "1" },
    portEnv: "VITE_PORT",
    ports,
    detached: true,
    recordPath,
    readiness: {
      urls: (port) => [`http://127.0.0.1:${port}/`],
      attemptTimeoutMs: 15_000,
      totalTimeoutMs: 30_000,
      intervalMs: 250,
    },
  });
  console.log(`ViewRight QA URL: ${server.url}/?qa=1`);
  console.log(`ViewRight QA PID: ${server.pid}`);
  console.log(`ViewRight QA log: ${server.logPath}`);
}

main().catch((error) => {
  console.error(error?.message ?? String(error));
  process.exit(1);
});
