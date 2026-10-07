#!/usr/bin/env node
// Native PDF loading matrix runner. Results are intentionally written to fresh paths: benchmark
// evidence is append-only from this runner's point of view, never cleaned up after a run.

import { createHash } from "node:crypto";
import {
  createReadStream,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MODES = new Set(["buffer", "url-native", "custom-range"]);
const DEFAULT_MODES = ["buffer", "url-native", "custom-range"];
const DEFAULT_REPEATS = 3;
const DEFAULT_LATE_PAGE = 90;
const DEFAULT_TIMEOUT_MS = 120_000;
const POLL_MS = 200;
const STOP_GRACE_MS = 5_000;
export const INTERNAL_TEST_TEMP = process.platform === "darwin" ? "/private/tmp" : tmpdir();

function usage() {
  return `Usage:
  node scripts/run-pdf-bench-matrix.mjs --fixture <path> [--fixture <path> ...]
    [--label <label> ...] [--modes buffer,url-native,custom-range]
    [--repeats 3] [--late-page 90] [--launch warm|fresh-process] [--output <aggregate.json>]
    [--password <value>]
    [--timeout-ms 120000] [--launcher scripts/dev-tauri.mjs]
  node scripts/run-pdf-bench-matrix.mjs --print-plan --fixture <path> [options]
  node scripts/run-pdf-bench-matrix.mjs --validate <receipt.json>

--launch warm starts one app process per fixture; its reloads are document-warm measurements.
--launch fresh-process starts one process per mode/repeat; it is app-cold/cache-warm, never disk-cold.
Each raw JSONL artifact and aggregate output path must be new; existing evidence is never overwritten.`;
}

function requireValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${flag} requires a value`);
  return value;
}

function parsePositiveInteger(value, flag) {
  if (!/^\d+$/.test(value) || Number(value) < 1 || !Number.isSafeInteger(Number(value))) {
    throw new Error(`${flag} must be a positive integer`);
  }
  return Number(value);
}

function parseModes(value) {
  const modes = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (!modes.length || modes.some((mode) => !MODES.has(mode))) {
    throw new Error(`--modes must contain only ${[...MODES].join(", ")}`);
  }
  if (new Set(modes).size !== modes.length) throw new Error("--modes must not repeat a mode");
  return modes;
}

export function parseArgs(argv) {
  const fixtures = [];
  const labels = [];
  let modes = DEFAULT_MODES;
  let repeats = DEFAULT_REPEATS;
  let latePage = DEFAULT_LATE_PAGE;
  let password = null;
  let launch = "warm";
  let output = null;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let launcher = join(ROOT, "scripts", "dev-tauri-bench.mjs");
  let printPlan = false;
  let validate = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--fixture") {
      fixtures.push(requireValue(argv, index, arg));
      index += 1;
    } else if (arg === "--label") {
      labels.push(requireValue(argv, index, arg));
      index += 1;
    } else if (arg === "--modes") {
      modes = parseModes(requireValue(argv, index, arg));
      index += 1;
    } else if (arg === "--repeats") {
      repeats = parsePositiveInteger(requireValue(argv, index, arg), arg);
      index += 1;
    } else if (arg === "--late-page") {
      latePage = parsePositiveInteger(requireValue(argv, index, arg), arg);
      index += 1;
    } else if (arg === "--password") {
      password = requireValue(argv, index, arg);
      index += 1;
    } else if (arg === "--launch") {
      launch = requireValue(argv, index, arg);
      if (launch !== "warm" && launch !== "fresh-process") {
        throw new Error("--launch must be warm or fresh-process");
      }
      index += 1;
    } else if (arg === "--output") {
      output = requireValue(argv, index, arg);
      index += 1;
    } else if (arg === "--timeout-ms") {
      timeoutMs = parsePositiveInteger(requireValue(argv, index, arg), arg);
      index += 1;
    } else if (arg === "--launcher") {
      launcher = requireValue(argv, index, arg);
      index += 1;
    } else if (arg === "--print-plan") {
      printPlan = true;
    } else if (arg === "--validate") {
      validate = resolve(requireValue(argv, index, arg));
      index += 1;
    } else if (arg === "--help" || arg === "-h") {
      return { help: true };
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!fixtures.length && !validate) throw new Error("At least one --fixture is required");
  if (validate && (fixtures.length || printPlan))
    throw new Error("--validate cannot be combined with --fixture or --print-plan");
  if (labels.length && labels.length !== fixtures.length) {
    throw new Error("Use either no --label values or exactly one for every --fixture");
  }

  const fixtureSpecs = fixtures.map((fixture, index) => ({
    path: resolve(fixture),
    label: labels[index] ?? basename(fixture),
  }));
  return {
    help: false,
    fixtures: fixtureSpecs,
    modes,
    repeats,
    latePage,
    password,
    launch,
    output: output ? resolve(output) : null,
    timeoutMs,
    launcher: resolve(launcher),
    printPlan,
    validate,
  };
}

export async function fingerprintFixture(spec) {
  if (!existsSync(spec.path)) throw new Error(`Fixture does not exist: ${spec.path}`);
  const stat = statSync(spec.path);
  if (!stat.isFile() || stat.size < 1)
    throw new Error(`Fixture must be a non-empty file: ${spec.path}`);
  const sha256 = await new Promise((resolveHash, reject) => {
    const hash = createHash("sha256");
    const input = createReadStream(spec.path);
    input.on("error", reject);
    input.on("data", (chunk) => hash.update(chunk));
    input.on("end", () => resolveHash(hash.digest("hex")));
  });
  return { ...spec, bytes: stat.size, sha256, sourceFilename: basename(spec.path) };
}

export function stageFixturesToInternal(
  fixtures,
  stageRoot = mkdtempSync(join(INTERNAL_TEST_TEMP, "viewright-pdf-bench-fixtures-")),
) {
  const staged = fixtures.map((fixture, index) => {
    const destination = join(
      stageRoot,
      `${String(index + 1).padStart(2, "0")}-${fixture.sourceFilename}`,
    );
    copyFileSync(fixture.path, destination);
    if (statSync(destination).size !== fixture.bytes) {
      throw new Error(`Internal benchmark fixture copy changed size: ${fixture.sourceFilename}`);
    }
    return { ...fixture, path: destination };
  });
  return { stageRoot, fixtures: staged };
}

function runIdPart(value) {
  return value.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 80) || "fixture";
}

export function buildPlan({
  fixtures,
  modes,
  repeats,
  latePage,
  password = null,
  launch,
  artifactRoot,
  runPrefix,
}) {
  const executions = [];
  for (const fixture of fixtures) {
    if (launch === "warm") {
      const runId = `${runPrefix}-${runIdPart(fixture.label)}-warm`;
      executions.push({
        fixture,
        modes,
        repeats,
        latePage,
        password,
        runId,
        artifactPath: join(artifactRoot, `${runId}.jsonl`),
        kind: "document-warm",
      });
      continue;
    }
    for (let repeat = 1; repeat <= repeats; repeat += 1) {
      for (const mode of modes) {
        const runId = `${runPrefix}-${runIdPart(fixture.label)}-${mode}-r${repeat}`;
        executions.push({
          fixture,
          modes: [mode],
          repeats: 1,
          latePage,
          password,
          runId,
          artifactPath: join(artifactRoot, `${runId}.jsonl`),
          kind: "app-cold-cache-warm",
        });
      }
    }
  }
  return executions;
}

export function readJsonl(path) {
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
  return lines.map((line, index) => {
    try {
      return JSON.parse(line);
    } catch (error) {
      throw new Error(`Invalid JSONL record ${index + 1} in ${path}: ${String(error)}`);
    }
  });
}

function resultOf(record) {
  return record && typeof record === "object" && "result" in record ? record.result : record;
}

function enoughResults(records, expected, modes, repeats) {
  const results = records.map(resultOf).filter((result) => result && typeof result === "object");
  if (results.length < expected) return false;
  // A child can emit duplicate early samples for one mode while another mode is
  // still running. Waiting on total count alone made validation report a
  // misleading "mode ... has 0 sample(s)" error before the required mode arrived.
  if (modes && repeats) {
    return modes.every(
      (mode) => results.filter((result) => result.mode === mode).length >= repeats,
    );
  }
  return true;
}

function requireFiniteMetric(result, name) {
  if (typeof result[name] !== "number" || !Number.isFinite(result[name]) || result[name] < 0) {
    throw new Error(`PDF benchmark result ${result.run_id ?? "<unknown>"} lacks ${name}`);
  }
}

/** Reject stale, partial, or wrong-fixture artifacts before they can influence a transport choice. */
export function validateExecutionResults(execution, records) {
  const results = records.map(resultOf);
  const expected = execution.modes.length * execution.repeats;
  if (results.length !== expected) {
    throw new Error(`Expected ${expected} PDF benchmark result(s), received ${results.length}`);
  }
  const modeCounts = new Map(execution.modes.map((mode) => [mode, 0]));
  for (const result of results) {
    if (!result || typeof result !== "object")
      throw new Error("PDF benchmark result is not an object");
    if (result.schema_version !== 1)
      throw new Error("PDF benchmark result schema_version must be 1");
    if (result.run_id !== execution.runId)
      throw new Error(`Wrong PDF benchmark run_id: ${result.run_id}`);
    if (!modeCounts.has(result.mode))
      throw new Error(`Unexpected PDF benchmark mode: ${result.mode}`);
    modeCounts.set(result.mode, modeCounts.get(result.mode) + 1);
    if (result.error) throw new Error(`PDF benchmark ${result.mode} failed: ${result.error}`);
    if (result.fixture_label !== execution.fixture.label)
      throw new Error(`Wrong PDF benchmark fixture label: ${result.fixture_label}`);
    if (result.source_filename !== execution.fixture.sourceFilename)
      throw new Error(`Wrong PDF benchmark source filename: ${result.source_filename}`);
    if (
      result.fixture_bytes !== execution.fixture.bytes ||
      result.fixture_sha256 !== execution.fixture.sha256
    )
      throw new Error(`Wrong PDF benchmark fixture identity for ${result.mode}`);
    if (result.fixture_identity_status !== "matched")
      throw new Error(`PDF benchmark fixture identity was not matched for ${result.mode}`);
    requireFiniteMetric(result, "document_ready_ms");
    requireFiniteMetric(result, "first_canvas_ms");
    requireFiniteMetric(result, "late_page_ms");
    if (!Number.isSafeInteger(result.first_canvas_page) || result.first_canvas_page < 1)
      throw new Error(`PDF benchmark ${result.mode} lacks first_canvas_page`);
    if (!Number.isSafeInteger(result.late_page_target) || result.late_page_target < 1)
      throw new Error(`PDF benchmark ${result.mode} lacks late_page_target`);
    for (const name of ["first_canvas_snapshot", "late_page_snapshot", "settled_snapshot"]) {
      const snapshot = result[name];
      if (!snapshot?.stream) throw new Error(`PDF benchmark ${result.mode} lacks ${name}.stream`);
      if (!snapshot.process_memory)
        throw new Error(`PDF benchmark ${result.mode} lacks ${name}.process_memory`);
    }
  }
  for (const [mode, count] of modeCounts) {
    if (count !== execution.repeats)
      throw new Error(
        `PDF benchmark mode ${mode} has ${count} sample(s), expected ${execution.repeats}`,
      );
  }
  return results;
}

export async function waitForResults({
  paths,
  expected,
  modes,
  repeats,
  timeoutMs,
  pollMs = POLL_MS,
  read = readJsonl,
}) {
  const startedAt = Date.now();
  let lastError = null;
  while (Date.now() - startedAt < timeoutMs) {
    for (const path of paths) {
      try {
        const records = read(path);
        if (enoughResults(records, expected, modes, repeats)) {
          return { artifactPath: path, results: records.map(resultOf) };
        }
      } catch (error) {
        lastError = error;
      }
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, pollMs));
  }
  const suffix = lastError ? ` Last read error: ${lastError.message}` : "";
  throw new Error(
    `Timed out waiting for ${expected} PDF benchmark result(s) at ${paths.join(", ")}.${suffix}`,
  );
}

function managedArtifactPaths(runId) {
  const externalRoot =
    process.platform === "win32" ? "D:\\.rightkit-managed" : "/Volumes/D/.rightkit-managed";
  const tmpRoot = join(externalRoot, "rightkit-build-control", "tmp");
  if (!existsSync(tmpRoot)) return [];
  const relative =
    process.platform === "darwin"
      ? join("home", "Library", "Application Support", "ViewRightDev", "pdf-bench")
      : process.platform === "win32"
        ? join("home", "AppData", "Local", "ViewRightDev", "pdf-bench")
        : join("home", ".local", "share", "ViewRightDev", "pdf-bench");
  return readdirSync(tmpRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => existsSync(join(tmpRoot, entry.name, dirname(relative))))
    .map((entry) => join(tmpRoot, entry.name, relative, `${runId}.jsonl`));
}

export function artifactCandidates(execution) {
  return [...new Set([execution.artifactPath, ...managedArtifactPaths(execution.runId)])];
}

function waitForExit(child, timeoutMs) {
  return new Promise((resolveExit) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolveExit(value);
    };
    child.once("exit", (code, signal) => finish({ code, signal }));
    setTimeout(() => finish(null), timeoutMs).unref?.();
  });
}

export async function stopChild(child, graceMs = STOP_GRACE_MS) {
  if (process.platform === "win32" && child.pid) {
    spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }

  const groupPid = child.__viewrightProcessGroup ? child.pid : null;
  const signal = (value) => {
    if (groupPid) {
      try {
        process.kill(-groupPid, value);
        return;
      } catch (error) {
        // macOS may leave system-owned WebKit descendants in this process group after every owned
        // benchmark process exits. EPERM means no process signalable by this runner remains.
        if (error?.code !== "ESRCH" && error?.code !== "EPERM") throw error;
      }
    }
    if (child.exitCode === null && child.signalCode === null) child.kill(value);
  };
  const groupAlive = () => {
    if (!groupPid) return child.exitCode === null && child.signalCode === null;
    try {
      process.kill(-groupPid, 0);
      return true;
    } catch (error) {
      if (error?.code === "ESRCH" || error?.code === "EPERM") return false;
      throw error;
    }
  };

  if (!groupAlive()) return;
  signal("SIGTERM");
  const deadline = Date.now() + graceMs;
  while (groupAlive() && Date.now() < deadline) {
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  if (!groupAlive()) return;
  signal("SIGKILL");
  await waitForExit(child, graceMs);
}

function launchEnv(execution) {
  const env = {
    ...process.env,
    VITE_PDF_BENCH_AUTOPILOT: "1",
    VITE_PDF_BENCH_RUN_ID: execution.runId,
    VITE_PDF_BENCH_MODES: execution.modes.join(","),
    VITE_PDF_BENCH_REPEATS: String(execution.repeats),
    VITE_PDF_BENCH_LABEL: execution.fixture.label,
    VITE_PDF_BENCH_FIXTURE_LABEL: execution.fixture.label,
    VITE_PDF_BENCH_FIXTURE_PATH: execution.fixture.path,
    VITE_PDF_BENCH_SOURCE_FILENAME: execution.fixture.sourceFilename,
    VITE_PDF_BENCH_FIXTURE_BYTES: String(execution.fixture.bytes),
    VITE_PDF_BENCH_FIXTURE_SHA256: execution.fixture.sha256,
    VITE_PDF_BENCH_LAUNCH_KIND: execution.kind,
    VITE_PDF_BENCH_LATE_PAGE: String(execution.latePage),
    // Native writer maps VITE_PDF_BENCH_RUN_ID to its fixed local-data artifact path. The runner
    // does not pass an arbitrary filesystem target into the app.
  };
  // Password is used only by benchmark DEV autopilot. Never include it in results or logs.
  if (execution.password) env.VITE_PDF_BENCH_PASSWORD = execution.password;
  return env;
}

export async function runExecution({
  execution,
  launcher,
  timeoutMs,
  spawnImpl = spawn,
  read = readJsonl,
}) {
  const artifactPaths = artifactCandidates(execution);
  const existingArtifact = artifactPaths.find((path) => existsSync(path));
  if (existingArtifact) {
    throw new Error(`Refusing to overwrite existing PDF benchmark evidence: ${existingArtifact}`);
  }
  const child = spawnImpl(process.execPath, [launcher, execution.fixture.path], {
    cwd: ROOT,
    env: launchEnv(execution),
    stdio: "inherit",
    detached: process.platform !== "win32",
    windowsHide: true,
  });
  child.__viewrightProcessGroup = process.platform !== "win32";
  const childFailure = new Promise((_, reject) => {
    child.once("error", (error) =>
      reject(new Error(`PDF benchmark launcher failed: ${error.message}`)),
    );
  });
  const childExit = new Promise((resolveExit) => {
    child.once("exit", (code, signal) => resolveExit({ code, signal }));
  });
  let onSigint;
  let onSigterm;
  const interrupted = new Promise((_, reject) => {
    const interrupt = (signal) => {
      void stopChild(child).finally(() =>
        reject(new Error(`PDF benchmark interrupted by ${signal}`)),
      );
    };
    onSigint = () => interrupt("SIGINT");
    onSigterm = () => interrupt("SIGTERM");
    process.once("SIGINT", onSigint);
    process.once("SIGTERM", onSigterm);
  });
  try {
    const completed = await Promise.race([
      waitForResults({
        paths: artifactPaths,
        expected: execution.modes.length * execution.repeats,
        modes: execution.modes,
        repeats: execution.repeats,
        timeoutMs,
        read,
      }),
      childFailure,
      interrupted,
      childExit.then((status) => {
        for (const artifactPath of artifactPaths) {
          const records = read(artifactPath).map(resultOf);
          if (
            enoughResults(
              records,
              execution.modes.length * execution.repeats,
              execution.modes,
              execution.repeats,
            )
          ) {
            return { artifactPath, results: records };
          }
        }
        throw new Error(
          `PDF benchmark launcher exited before writing ${execution.modes.length * execution.repeats} result(s) ` +
            `(code ${status.code ?? "none"}, signal ${status.signal ?? "none"})`,
        );
      }),
    ]);
    const results = validateExecutionResults(execution, completed.results);
    return { ...execution, artifactPath: completed.artifactPath, results };
  } finally {
    process.removeListener("SIGINT", onSigint);
    process.removeListener("SIGTERM", onSigterm);
    await stopChild(child);
  }
}

function numberAt(result, path) {
  let cursor = result;
  for (const segment of path) {
    if (!cursor || typeof cursor !== "object") return null;
    cursor = cursor[segment];
  }
  return typeof cursor === "number" && Number.isFinite(cursor) ? cursor : null;
}

export function median(values) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summaryFor(results) {
  const metrics = {
    document_ready_ms: ["document_ready_ms"],
    first_canvas_ms: ["first_canvas_ms"],
    first_canvas_bytes_read: ["first_canvas_snapshot", "stream", "total_bytes_read"],
    late_page_ms: ["late_page_ms"],
    late_page_bytes_read: ["late_page_snapshot", "stream", "total_bytes_read"],
    late_page_resource_estimated_bytes: ["late_page_snapshot", "resources", "estimatedBytes"],
    late_page_app_tree_rss_bytes: [
      "late_page_snapshot",
      "process_memory",
      "app_process_tree_rss_bytes",
    ],
    late_page_js_heap_used_bytes: ["late_page_snapshot", "runtime", "js_heap_used_bytes"],
    settled_bytes_read: ["settled_snapshot", "stream", "total_bytes_read"],
    settled_app_tree_rss_bytes: [
      "settled_snapshot",
      "process_memory",
      "app_process_tree_rss_bytes",
    ],
    settled_js_heap_used_bytes: ["settled_snapshot", "runtime", "js_heap_used_bytes"],
  };
  return Object.fromEntries(
    Object.entries(metrics).map(([name, path]) => [
      name,
      median(results.map((result) => numberAt(result, path))),
    ]),
  );
}

export function aggregate(executions, options) {
  const groups = new Map();
  for (const execution of executions) {
    for (const result of execution.results) {
      const key = `${execution.fixture.label}\u0000${result.mode ?? "unknown"}`;
      const group = groups.get(key) ?? {
        fixture_label: execution.fixture.label,
        fixture_bytes: execution.fixture.bytes,
        fixture_sha256: execution.fixture.sha256,
        mode: result.mode ?? "unknown",
        launch_kind: execution.kind,
        raw_artifacts: [],
        results: [],
      };
      group.raw_artifacts.push(execution.artifactPath);
      group.results.push(result);
      groups.set(key, group);
    }
  }
  const rows = [...groups.values()].map((group) => ({
    fixture_label: group.fixture_label,
    fixture_bytes: group.fixture_bytes,
    fixture_sha256: group.fixture_sha256,
    mode: group.mode,
    launch_kind: group.launch_kind,
    samples: group.results.length,
    errors: group.results.filter((result) => result.error).length,
    medians: summaryFor(group.results),
    late_page_targets: [
      ...new Set(group.results.map((result) => result.late_page_target).filter(Number.isInteger)),
    ],
    late_page_snapshots: group.results
      .map((result) => result.late_page_snapshot)
      .filter((snapshot) => snapshot && typeof snapshot === "object"),
    raw_artifacts: [...new Set(group.raw_artifacts)],
    results: group.results,
  }));
  return {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    launch: options.launch,
    launch_note:
      options.launch === "fresh-process"
        ? "app-cold/cache-warm: each sample starts a new app process; OS disk caches remain warm"
        : "document-warm: one app process reloads each mode/repeat sequence",
    modes: options.modes,
    repeats: options.repeats,
    late_page_requested: options.latePage,
    rows,
  };
}

function defaultOutput() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return join(ROOT, ".cache", "pdf-bench", `matrix-${stamp}.json`);
}

function nativeArtifactRoot() {
  if (process.platform === "darwin") {
    return join(
      process.env.HOME ?? ".",
      "Library",
      "Application Support",
      "ViewRightDev",
      "pdf-bench",
    );
  }
  if (process.platform === "win32") {
    const localData =
      process.env.LOCALAPPDATA ??
      (process.env.HOMEDRIVE && process.env.HOMEPATH
        ? join(process.env.HOMEDRIVE, process.env.HOMEPATH, "AppData", "Local")
        : null);
    if (!localData)
      throw new Error("Cannot locate LOCALAPPDATA for native PDF benchmark artifacts");
    return join(localData, "ViewRightDev", "pdf-bench");
  }
  return join(
    process.env.XDG_DATA_HOME ?? join(process.env.HOME ?? ".", ".local", "share"),
    "ViewRightDev",
    "pdf-bench",
  );
}

export async function main(argv = process.argv.slice(2), dependencies = {}) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(usage());
    return null;
  }
  if (options.validate) {
    const validation = JSON.parse(readFileSync(options.validate, "utf8"));
    const execution = validation.execution;
    const results = validation.results;
    if (!execution || !Array.isArray(results))
      throw new Error("--validate receipt must contain execution and results");
    const checked = validateExecutionResults(execution, results);
    const summary = aggregate(
      [{ ...execution, results: checked }],
      validation.options ?? {
        launch: execution.kind === "app-cold-cache-warm" ? "fresh-process" : "warm",
        modes: execution.modes ?? [...new Set(checked.map((result) => result.mode))],
        repeats: execution.repeats ?? 1,
        latePage: execution.latePage ?? null,
      },
    );
    console.log(
      JSON.stringify({ mode: "validate", status: "PASS", samples: checked.length, summary }),
    );
    return { mode: "validate", status: "PASS", samples: checked.length, summary };
  }
  if (options.printPlan) {
    const fixtures = [];
    for (const fixture of options.fixtures) fixtures.push(await fingerprintFixture(fixture));
    const executions = buildPlan({
      fixtures,
      modes: options.modes,
      repeats: options.repeats,
      latePage: options.latePage,
      password: options.password,
      launch: options.launch,
      artifactRoot: join(INTERNAL_TEST_TEMP, "viewright-pdf-plan"),
      runPrefix: "plan-only",
    });
    const plan = { mode: "plan", status: "PASS", launches: false, builds: false, executions };
    console.log(JSON.stringify(plan));
    return plan;
  }
  if (!existsSync(options.launcher))
    throw new Error(`Launcher does not exist: ${options.launcher}`);
  const output = options.output ?? defaultOutput();
  if (existsSync(output))
    throw new Error(`Refusing to overwrite existing aggregate evidence: ${output}`);
  await mkdir(dirname(output), { recursive: true });
  const artifactRoot = nativeArtifactRoot();
  const sourceFixtures = [];
  for (const fixture of options.fixtures) sourceFixtures.push(await fingerprintFixture(fixture));
  const staged = stageFixturesToInternal(sourceFixtures);
  try {
    const runPrefix = `${new Date().toISOString().replace(/[:.]/g, "-")}-${process.pid}`;
    const executions = buildPlan({
      fixtures: staged.fixtures,
      modes: options.modes,
      repeats: options.repeats,
      latePage: options.latePage,
      password: options.password,
      launch: options.launch,
      artifactRoot,
      runPrefix,
    });
    const complete = [];
    for (const execution of executions) {
      console.log(
        `PDF bench ${execution.kind}: ${execution.fixture.label} ${execution.modes.join(",")} x${execution.repeats}`,
      );
      complete.push(
        await runExecution({
          execution,
          launcher: options.launcher,
          timeoutMs: options.timeoutMs,
          ...dependencies,
        }),
      );
    }
    const result = aggregate(complete, options);
    writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx",
    });
    console.log(`PDF benchmark aggregate: ${output}`);
    return { output, result };
  } finally {
    rmSync(staged.stageRoot, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`run-pdf-bench-matrix failed: ${error.message}`);
    process.exitCode = 1;
  });
}
