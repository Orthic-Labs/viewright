#!/usr/bin/env node
// Stop the detached Vite QA server started by `pnpm qa:browser`.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readDetachedRecord, stopDevServer } from "@rightkit/qa";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const recordPath = join(root, ".cache", "qa-browser", "server.json");

async function main() {
  const record = readDetachedRecord(recordPath);
  if (!record) {
    console.log("ViewRight QA is not running.");
    return;
  }
  const stopped = await stopDevServer({ recordPath });
  console.log(
    stopped
      ? `Stopped ViewRight QA PID ${record.pid}.`
      : `ViewRight QA PID ${record.pid} was not running.`,
  );
}

main().catch((error) => {
  console.error(error?.message ?? String(error));
  process.exit(1);
});
