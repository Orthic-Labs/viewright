import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  aggregate,
  artifactCandidates,
  buildPlan,
  INTERNAL_TEST_TEMP,
  parseArgs,
  runExecution,
  stageFixturesToInternal,
  validateExecutionResults,
  waitForResults,
} from "./run-pdf-bench-matrix.mjs";

test("matrix stages opened PDF fixtures on internal system temp", () => {
  const sourceRoot = mkdtempSync(join(tmpdir(), "viewright-bench-fixture-source-"));
  const source = join(sourceRoot, "ordinary.pdf");
  writeFileSync(source, "pdf fixture");
  const staged = stageFixturesToInternal([
    {
      path: source,
      sourceFilename: "ordinary.pdf",
      bytes: 11,
      sha256: "a".repeat(64),
      label: "ordinary",
    },
  ]);
  try {
    expect(staged.fixtures[0].path.startsWith(INTERNAL_TEST_TEMP)).toBe(true);
    if (process.platform === "darwin") {
      expect(staged.fixtures[0].path.startsWith("/private/tmp/")).toBe(true);
    }
    expect(staged.fixtures[0].path.startsWith(process.cwd())).toBe(false);
    expect(readFileSync(staged.fixtures[0].path, "utf8")).toBe("pdf fixture");
  } finally {
    rmSync(staged.stageRoot, { recursive: true, force: true });
    rmSync(sourceRoot, { recursive: true, force: true });
  }
});

function validResult(execution, mode) {
  const snapshot = {
    stream: { total_bytes_read: 10 },
    process_memory: { app_process_rss_bytes: 1, app_process_tree_rss_bytes: 2, process_count: 1 },
  };
  return {
    schema_version: 1,
    run_id: execution.runId,
    mode,
    error: null,
    fixture_label: execution.fixture.label,
    source_filename: execution.fixture.sourceFilename,
    fixture_bytes: execution.fixture.bytes,
    fixture_sha256: execution.fixture.sha256,
    fixture_identity_status: "matched",
    document_ready_ms: 1,
    first_canvas_ms: 2,
    first_canvas_page: 1,
    late_page_ms: 3,
    late_page_target: 2,
    first_canvas_snapshot: snapshot,
    late_page_snapshot: snapshot,
    settled_snapshot: snapshot,
  };
}

test("matrix parser keeps fixture labels aligned & fresh-process interleaves modes", () => {
  expect(parseArgs(["--fixture", "default.pdf"]).latePage).toBe(90);
  expect(parseArgs(["--fixture", "default.pdf", "--password", "viewright"]).password).toBe(
    "viewright",
  );
  const parsed = parseArgs([
    "--fixture",
    "first.pdf",
    "--fixture",
    "second.pdf",
    "--label",
    "normal",
    "--label",
    "large",
    "--modes",
    "buffer,url-native",
    "--repeats",
    "2",
    "--late-page",
    "45",
    "--password",
    "viewright",
    "--launch",
    "fresh-process",
  ]);
  expect(parsed.fixtures.map((fixture) => fixture.label)).toEqual(["normal", "large"]);
  expect(parsed.latePage).toBe(45);
  const plan = buildPlan({
    fixtures: [
      { ...parsed.fixtures[0], bytes: 10, sha256: "a".repeat(64), sourceFilename: "first.pdf" },
    ],
    modes: parsed.modes,
    repeats: parsed.repeats,
    latePage: parsed.latePage,
    password: parsed.password,
    launch: parsed.launch,
    artifactRoot: "/tmp/pdf-bench-test",
    runPrefix: "test",
  });
  expect(plan.map((entry) => entry.modes[0])).toEqual([
    "buffer",
    "url-native",
    "buffer",
    "url-native",
  ]);
  expect(plan.every((entry) => entry.kind === "app-cold-cache-warm")).toBe(true);
  expect(plan.every((entry) => entry.latePage === 45)).toBe(true);
  expect(plan.every((entry) => entry.password === "viewright")).toBe(true);
});

test("matrix runner accepts durable JSONL from a fake child then terminates it", async () => {
  const child = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.pid = null;
  const kills = [];
  child.kill = (signal) => {
    kills.push(signal);
    child.signalCode = signal;
    queueMicrotask(() => child.emit("exit", null, signal));
    return true;
  };
  const execution = {
    fixture: {
      label: "fixture",
      bytes: 10,
      sha256: "a".repeat(64),
      sourceFilename: "fixture.pdf",
      path: "/tmp/fixture.pdf",
    },
    modes: ["buffer", "url-native"],
    repeats: 1,
    runId: "test-run",
    artifactPath: "/tmp/unused-pdf-bench.jsonl",
    kind: "document-warm",
    password: "viewright",
  };
  let childEnv;
  let polls = 0;
  const completed = await runExecution({
    execution,
    launcher: "/tmp/fake-launcher.mjs",
    timeoutMs: 1_000,
    spawnImpl: (_command, _args, options) => {
      childEnv = options.env;
      return child;
    },
    read: () => {
      polls += 1;
      return polls < 2
        ? []
        : [validResult(execution, "buffer"), validResult(execution, "url-native")];
    },
  });
  expect(completed.results).toHaveLength(2);
  expect(kills).toEqual(["SIGTERM"]);
  expect(childEnv.VITE_PDF_BENCH_PASSWORD).toBe("viewright");
});

test("matrix runner waits for each requested mode, not only total sample count", async () => {
  let reads = 0;
  const completed = await waitForResults({
    paths: ["/tmp/fake-pdf-bench.jsonl"],
    expected: 2,
    modes: ["buffer", "url-native"],
    repeats: 1,
    timeoutMs: 100,
    pollMs: 0,
    read: () => {
      reads += 1;
      return reads === 1
        ? [{ mode: "buffer" }, { mode: "buffer" }]
        : [{ mode: "buffer" }, { mode: "url-native" }];
    },
  });
  expect(reads).toBe(2);
  expect(completed.results.map((result) => result.mode)).toEqual(["buffer", "url-native"]);
});

test("matrix rejects wrong fixture identity, missing resource samples, & duplicate modes", () => {
  const execution = {
    fixture: {
      label: "fixture",
      bytes: 10,
      sha256: "a".repeat(64),
      sourceFilename: "fixture.pdf",
    },
    modes: ["buffer", "url-native"],
    repeats: 1,
    runId: "strict-run",
  };
  const good = [validResult(execution, "buffer"), validResult(execution, "url-native")];
  expect(validateExecutionResults(execution, good)).toEqual(good);
  expect(() =>
    validateExecutionResults(execution, [
      { ...good[0], fixture_identity_status: "mismatch" },
      good[1],
    ]),
  ).toThrow(/not matched/);
  expect(() =>
    validateExecutionResults(execution, [{ ...good[0], late_page_snapshot: null }, good[1]]),
  ).toThrow(/late_page_snapshot.stream/);
  expect(() => validateExecutionResults(execution, [good[0], good[0]])).toThrow(/mode buffer/);
});

test("artifact lookup includes fixed app-data path & RightKit managed homes", () => {
  const paths = artifactCandidates({
    runId: "candidate-run",
    artifactPath: "/tmp/candidate-run.jsonl",
  });
  expect(paths[0]).toBe("/tmp/candidate-run.jsonl");
  expect(paths.every((path) => path.endsWith("candidate-run.jsonl"))).toBe(true);
});

test("aggregate reports medians & preserves fresh-process cache wording", () => {
  const aggregateResult = aggregate(
    [
      {
        fixture: { label: "large", bytes: 100, sha256: "b".repeat(64) },
        artifactPath: "/tmp/a.jsonl",
        kind: "app-cold-cache-warm",
        results: [
          {
            mode: "url-native",
            first_canvas_ms: 30,
            late_page_target: 90,
            late_page_ms: 90,
            late_page_snapshot: {
              stream: { total_bytes_read: 60 },
              resources: { estimatedBytes: 400 },
            },
            error: null,
          },
          {
            mode: "url-native",
            first_canvas_ms: 10,
            late_page_target: 90,
            late_page_ms: 30,
            late_page_snapshot: {
              stream: { total_bytes_read: 20 },
              resources: { estimatedBytes: 200 },
            },
            error: "one failure",
          },
          {
            mode: "url-native",
            first_canvas_ms: 20,
            late_page_target: 90,
            late_page_ms: 60,
            late_page_snapshot: {
              stream: { total_bytes_read: 40 },
              resources: { estimatedBytes: 300 },
            },
            error: null,
          },
        ],
      },
    ],
    { launch: "fresh-process", modes: ["url-native"], repeats: 3, latePage: 90 },
  );
  expect(aggregateResult.launch_note).toMatch(/app-cold\/cache-warm/);
  expect(aggregateResult.rows[0].medians.first_canvas_ms).toBe(20);
  expect(aggregateResult.rows[0].errors).toBe(1);
  expect(aggregateResult.rows[0].medians.late_page_ms).toBe(60);
  expect(aggregateResult.rows[0].medians.late_page_resource_estimated_bytes).toBe(300);
  expect(aggregateResult.rows[0].late_page_targets).toEqual([90]);
  expect(aggregateResult.rows[0].late_page_snapshots).toHaveLength(3);
});
