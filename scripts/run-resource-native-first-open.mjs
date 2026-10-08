#!/usr/bin/env node
// Native first-open collector. It drives the opt-in dev census autopilot; it does not emulate a
// webview, infer RSS, or overwrite benchmark evidence. `pdf_bench_write_result` is the existing
// debug-only append-only artifact writer used by the temporary PDF decision harness.

import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const FORMATS = new Set(["txt", "md", "html", "docx", "image", "pdf"]);
const DEFAULT_TIMEOUT_MS = 60_000;
const POLL_MS = 200;

function usage() {
  return `Usage: node scripts/run-resource-native-first-open.mjs --output <records.json>
  [--shell] [--fixture <format>=<path> ...] [--scenario B|E] [--timeout-ms 60000]
  node scripts/run-resource-native-first-open.mjs --print-plan [--shell] --fixture <format>=<path> ...

Each fixture launches a fresh native dev process. The dev autopilot writes one durable result after
format readiness plus a 1s stable census. Include --shell for cold launch. Process RSS is captured
only through the existing debug-only pdf_bench_process_memory command. Scenario E uses ViewRight's
real close shortcut & writes only after target-format census reaches zero.`;
}

function requireValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${flag} requires a value`);
  return value;
}

function parseFixture(value) {
  const equals = value.indexOf("=");
  if (equals <= 0 || equals === value.length - 1)
    throw new Error("--fixture must be <format>=<path>");
  const format = value.slice(0, equals);
  if (!FORMATS.has(format)) throw new Error(`Unsupported fixture format: ${format}`);
  return { format, path: resolve(value.slice(equals + 1)) };
}

export function parseArgs(argv) {
  const fixtures = [];
  let shell = false;
  let output = null;
  let printPlan = false;
  let scenario = "B";
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--fixture") {
      fixtures.push(parseFixture(requireValue(argv, index, arg)));
      index += 1;
    } else if (arg === "--shell") {
      shell = true;
    } else if (arg === "--output") {
      output = resolve(requireValue(argv, index, arg));
      index += 1;
    } else if (arg === "--scenario") {
      scenario = requireValue(argv, index, arg);
      if (scenario !== "B" && scenario !== "E") throw new Error("--scenario must be B or E");
      index += 1;
    } else if (arg === "--timeout-ms") {
      timeoutMs = Number(requireValue(argv, index, arg));
      if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000)
        throw new Error("--timeout-ms must be an integer >= 1000");
      index += 1;
    } else if (arg === "--print-plan") {
      printPlan = true;
    } else if (arg === "--help" || arg === "-h") {
      return { help: true };
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!output && !printPlan) throw new Error("--output is required unless --print-plan is used");
  if (!shell && !fixtures.length) throw new Error("Use --shell and/or at least one --fixture");
  const duplicate = fixtures.find((fixture, index) =>
    fixtures.slice(0, index).some((prior) => prior.format === fixture.format),
  );
  if (duplicate) throw new Error(`Fixture format may appear once: ${duplicate.format}`);
  return { help: false, shell, fixtures, output, scenario, timeoutMs, printPlan };
}

export async function fingerprint(path) {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size < 1) throw new Error(`Fixture must be a non-empty file: ${path}`);
  const sha256 = await new Promise((resolveHash, reject) => {
    const hash = createHash("sha256");
    const input = createReadStream(path);
    input.on("error", reject);
    input.on("data", (chunk) => hash.update(chunk));
    input.on("end", () => resolveHash(hash.digest("hex")));
  });
  return { bytes: stat.size, sha256 };
}

export function artifactRoot() {
  if (process.platform === "darwin")
    return join(homedir(), "Library", "Application Support", "ViewRightDev", "pdf-bench");
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    if (!localAppData) throw new Error("LOCALAPPDATA is required on Windows");
    return join(localAppData, "ViewRightDev", "pdf-bench");
  }
  throw new Error("Native ViewRight collector supports macOS & Windows only");
}

function wait(ms) {
  return new Promise((resolveWait) => setTimeout(resolveWait, ms));
}

function readJsonl(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

export async function waitForOne(path, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const records = readJsonl(path);
    if (records.length) return records.at(-1);
    await wait(POLL_MS);
  }
  throw new Error(`Timed out waiting for native resource result: ${path}`);
}

export async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolveExit) => child.once("exit", resolveExit)),
    wait(5_000).then(() => {
      child.kill("SIGKILL");
    }),
  ]);
}

function runIdPart(value) {
  return value.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 80);
}

export async function runCase({
  format,
  fixture,
  identity,
  scenario,
  runId,
  timeoutMs,
  launcher,
  root,
}) {
  return runNativeAutopilot({
    fixtureArgs: fixture ? [fixture] : [],
    runId,
    timeoutMs,
    launcher,
    root,
    env: {
      VITE_RESOURCE_MATRIX_FORMAT: format,
      VITE_RESOURCE_MATRIX_SCENARIO: scenario,
      ...(identity
        ? {
            VITE_RESOURCE_MATRIX_FIXTURE_FILENAME: identity.sourceFilename,
            VITE_RESOURCE_MATRIX_FIXTURE_BYTES: String(identity.bytes),
            VITE_RESOURCE_MATRIX_FIXTURE_SHA256: identity.sha256,
          }
        : {}),
    },
  });
}

/** Start one native benchmark process & wait for its append-only QA artifact. Shared by B/E and C/D. */
export async function runNativeAutopilot({
  fixtureArgs,
  runId,
  timeoutMs,
  launcher,
  root,
  env = {},
}) {
  const path = join(artifactRoot(), `${runId}.jsonl`);
  if (existsSync(path)) throw new Error(`Refusing to overwrite existing native evidence: ${path}`);
  const child = spawn(process.execPath, [launcher, ...fixtureArgs], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_RESOURCE_MATRIX_AUTOPILOT: "1",
      VITE_RESOURCE_MATRIX_RUN_ID: runId,
      ...env,
    },
  });
  try {
    return await waitForOne(path, timeoutMs);
  } finally {
    await stopChild(child);
  }
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return usage();
  if (args.printPlan) {
    const fixturePlans = await Promise.all(
      args.fixtures.map(async ({ format, path }) => ({
        format,
        path,
        sourceFilename: path.split(/[\\/]/).at(-1),
        identity: await fingerprint(path),
      })),
    );
    const plan = {
      mode: "plan",
      status: "PASS",
      launches: false,
      builds: false,
      shell: args.shell,
      scenario: args.scenario,
      fixtures: fixturePlans,
    };
    console.log(JSON.stringify(plan));
    return plan;
  }
  if (existsSync(args.output))
    throw new Error(`Refusing to overwrite existing evidence: ${args.output}`);
  const root = process.cwd();
  const launcher = resolve(root, "scripts", "dev-tauri-bench.mjs");
  const prefix = `resource-${Date.now()}`;
  const cases = [
    ...(args.shell ? [{ format: "shell", fixture: null }] : []),
    ...args.fixtures.map(({ format, path }) => ({ format, fixture: path })),
  ];
  const records = [];
  for (const item of cases) {
    const runId = `${prefix}-${runIdPart(item.format)}`;
    const identity = item.fixture
      ? { ...(await fingerprint(item.fixture)), sourceFilename: item.fixture.split(/[\\/]/).at(-1) }
      : null;
    records.push(
      await runCase({
        ...item,
        identity,
        scenario: item.format === "shell" ? "A" : args.scenario,
        runId,
        timeoutMs: args.timeoutMs,
        launcher,
        root,
      }),
    );
  }
  await mkdir(dirname(args.output), { recursive: true });
  writeFileSync(args.output, `${JSON.stringify(records, null, 2)}\n`, { flag: "wx" });
  return `${records.length} native first-open records → ${args.output}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((result) => {
      if (typeof result === "string") console.log(result);
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
