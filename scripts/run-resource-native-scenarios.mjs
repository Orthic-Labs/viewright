#!/usr/bin/env node
// Native Scenario C/D runner. It opens real broker-granted files in a fresh app process, drives
// only existing tab/editor UI, & persists raw census/process evidence through the existing
// append-only native artifact sink. It never alters source fixtures or production app behavior.

import { pathToFileURL } from "node:url";
import { existsSync, writeFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fingerprint, runNativeAutopilot } from "./run-resource-native-first-open.mjs";

const FORMATS = new Set(["txt", "md", "html", "docx", "image", "pdf"]);
const HEAVY_FORMATS = new Set(["html", "docx", "image", "pdf"]);
const DEFAULT_TIMEOUT_MS = 120_000;

function usage() {
  return `Usage: node scripts/run-resource-native-scenarios.mjs --output <records.json>
  --fixture <format>=<path> [--fixture ...] [--switch] [--stress 10,50]
  [--timeout-ms 120000]
  node scripts/run-resource-native-scenarios.mjs --print-plan --fixture <format>=<path> ... [--switch] [--stress 10,50]

Runs each directed heavy A→B→A pair when --switch is supplied, then 10/50-tab stress sizes from
--stress. Stress creates disposable file copies, writes one real DOCX edit through EigenPal, closes
every tab through ViewRight's own close flow, & records the resulting census. Include docx, pdf, and
at least one other heavy fixture for stress. PDF is recorded read-only until PDF editing exists.`;
}

function needValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${flag} requires a value`);
  return value;
}

export function parseFixture(value) {
  const equals = value.indexOf("=");
  if (equals <= 0 || equals === value.length - 1)
    throw new Error("--fixture must be <format>=<path>");
  const format = value.slice(0, equals);
  if (!FORMATS.has(format)) throw new Error(`Unsupported fixture format: ${format}`);
  return { format, path: resolve(value.slice(equals + 1)) };
}

function parseStress(value) {
  const values = value.split(",").map((item) => Number(item));
  if (!values.length || values.some((item) => item !== 10 && item !== 50))
    throw new Error("--stress must be 10, 50, or 10,50");
  return [...new Set(values)];
}

export function parseArgs(argv) {
  const fixtures = [];
  let output = null;
  let switchPairs = false;
  let stress = [];
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let printPlan = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--fixture") {
      fixtures.push(parseFixture(needValue(argv, index, arg)));
      index += 1;
    } else if (arg === "--output") {
      output = resolve(needValue(argv, index, arg));
      index += 1;
    } else if (arg === "--switch") {
      switchPairs = true;
    } else if (arg === "--stress") {
      stress = parseStress(needValue(argv, index, arg));
      index += 1;
    } else if (arg === "--timeout-ms") {
      timeoutMs = Number(needValue(argv, index, arg));
      if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 5_000 || timeoutMs > 180_000)
        throw new Error("--timeout-ms must be an integer from 5000 through 180000");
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
  if (!switchPairs && !stress.length) throw new Error("Use --switch and/or --stress");
  if (!fixtures.length) throw new Error("At least one --fixture is required");
  const duplicates = fixtures.find((fixture, index) =>
    fixtures.slice(0, index).some((prior) => prior.format === fixture.format),
  );
  if (duplicates) throw new Error(`Fixture format may appear once: ${duplicates.format}`);
  const heavy = fixtures.filter((fixture) => HEAVY_FORMATS.has(fixture.format));
  if (switchPairs && heavy.length < 2)
    throw new Error("--switch requires at least two distinct heavy fixtures");
  if (stress.length) {
    if (!fixtures.some((fixture) => fixture.format === "docx"))
      throw new Error("--stress requires a docx fixture for a real dirty DOCX edit");
    if (!fixtures.some((fixture) => fixture.format === "pdf"))
      throw new Error("--stress requires a pdf fixture to record PDF read-only residency");
    if (heavy.length < 3)
      throw new Error(
        "--stress requires docx, pdf, and one other heavy fixture for a mixed tab run",
      );
  }
  return { help: false, fixtures, output, switchPairs, stress, timeoutMs, printPlan };
}

async function fixtureIdentity(fixture) {
  if (!existsSync(fixture.path)) throw new Error(`Fixture does not exist: ${fixture.path}`);
  const digest = await fingerprint(fixture.path);
  return {
    format: fixture.format,
    path: fixture.path,
    fixture: { source_filename: basename(fixture.path), ...digest },
  };
}

function runIdPart(value) {
  return value.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 80);
}

function launcher(root) {
  return resolve(root, "scripts", "dev-tauri-bench.mjs");
}

async function runPlan({ root, runId, fixtureArgs, plan, timeoutMs }) {
  const record = await runNativeAutopilot({
    fixtureArgs,
    runId,
    // Artifact timeout includes an owned Vite/native build before the in-webview scenario deadline.
    // Keep that build allowance separate so a cold first C/D run cannot be misreported as a scenario
    // failure merely because RightKit has not reached the app launch yet.
    timeoutMs: timeoutMs + 180_000,
    launcher: launcher(root),
    root,
    env: {
      VITE_RESOURCE_MATRIX_PLAN: JSON.stringify(plan),
      VITE_RESOURCE_MATRIX_TIMEOUT_MS: String(timeoutMs),
    },
  });
  if (record?.error) throw new Error(`${plan.scenario} native scenario failed: ${record.error}`);
  return record;
}

export function directedHeavyPairs(fixtures) {
  const heavy = fixtures.filter((fixture) => HEAVY_FORMATS.has(fixture.format));
  return heavy.flatMap((a) => heavy.filter((b) => b !== a).map((b) => ({ a, b })));
}

async function makeStressPlan({ fixtures, count, runId }) {
  // Stage disposable stress copies on the INTERNAL OS temp volume, never in the repo's own .cache:
  // when the checkout lives on a removable/external volume, opening documents from there makes macOS
  // prompt for removable-volume access on every run. These copies are deleted after the run, so a
  // process-temp dir is the right home. Overridable via VIEWRIGHT_STRESS_DIR for unusual setups.
  const cacheRoot = process.env.VIEWRIGHT_STRESS_DIR
    ? resolve(process.env.VIEWRIGHT_STRESS_DIR)
    : join(tmpdir(), "viewright-resource-stress");
  await mkdir(cacheRoot, { recursive: true });
  const copiedRoot = await mkdtemp(join(cacheRoot, "resource-matrix-stress-"));
  const copies = [];
  for (let index = 0; index < count; index += 1) {
    const source = fixtures[index % fixtures.length];
    const extension = extname(source.path);
    const destination = join(
      copiedRoot,
      `${String(index + 1).padStart(2, "0")}-${source.format}${extension}`,
    );
    copies.push({ ...source, path: destination });
  }
  await Promise.all(
    copies.map((copy, index) => copyFile(fixtures[index % fixtures.length].path, copy.path)),
  );
  const fixtureCopies = copies.map((copy) => ({
    ...copy,
    fixture: fixtures.find((fixture) => fixture.format === copy.format).fixture,
  }));
  const dirty = fixtureCopies.find((fixture) => fixture.format === "docx");
  if (!dirty) throw new Error("stress plan lost its DOCX copy");
  return {
    copiedRoot,
    plan: {
      scenario: "D",
      tab_count: count,
      dirty_docx_path: dirty.path,
      fixtures: fixtureCopies,
    },
    args: fixtureCopies.map((fixture) => fixture.path),
    runId: `${runId}-stress-${count}`,
  };
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return usage();
  if (args.printPlan) {
    const fixtures = await Promise.all(args.fixtures.map(fixtureIdentity));
    const plan = {
      mode: "plan",
      status: "PASS",
      launches: false,
      builds: false,
      switchPairs: args.switchPairs,
      stress: args.stress,
      fixtures,
      directedPairs: args.switchPairs ? directedHeavyPairs(fixtures) : [],
    };
    console.log(JSON.stringify(plan));
    return plan;
  }
  if (existsSync(args.output))
    throw new Error(`Refusing to overwrite existing evidence: ${args.output}`);
  const root = process.cwd();
  const fixtures = await Promise.all(args.fixtures.map(fixtureIdentity));
  const records = [];
  const prefix = `resource-scenarios-${Date.now()}`;

  if (args.switchPairs) {
    for (const { a, b } of directedHeavyPairs(fixtures)) {
      const runId = `${prefix}-switch-${runIdPart(a.format)}-${runIdPart(b.format)}`;
      records.push(
        await runPlan({
          root,
          runId,
          fixtureArgs: [a.path, b.path],
          plan: { scenario: "C", a, b },
          timeoutMs: args.timeoutMs,
        }),
      );
    }
  }

  for (const count of args.stress) {
    const stress = await makeStressPlan({ fixtures, count, runId: prefix });
    try {
      records.push(
        await runPlan({
          root,
          runId: stress.runId,
          fixtureArgs: stress.args,
          plan: stress.plan,
          timeoutMs: args.timeoutMs,
        }),
      );
    } finally {
      await rm(stress.copiedRoot, { recursive: true, force: true });
    }
  }

  await mkdir(dirname(args.output), { recursive: true });
  writeFileSync(args.output, `${JSON.stringify(records, null, 2)}\n`, { flag: "wx" });
  return `${records.length} native Scenario C/D records → ${args.output}`;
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
