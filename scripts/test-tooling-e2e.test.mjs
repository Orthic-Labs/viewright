import { expect, test } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();

function runTool(script, args, env = {}) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", script), ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...env },
    maxBuffer: 16 * 1024 * 1024,
  });
}

function text(result) {
  return `${result.stdout}\n${result.stderr}`;
}

function tempRoot() {
  return mkdtempSync(join(tmpdir(), "viewright-tooling-e2e-"));
}

function census(live = 0) {
  return {
    live,
    heavy: 0,
    estimatedBytes: 0,
    pinnedDirty: 0,
    evictableDirty: 0,
    totals: { acquired: live, released: 0 },
  };
}

function resourceRecord(overrides = {}) {
  return {
    schema_version: 1,
    scenario: "B",
    platform: "browser",
    format: "txt",
    sample_id: "browser-txt-first-open",
    method: "browser-cdp",
    useful_paint_ms: 12,
    peak_observed_ms: 34,
    resources: { before: census(), steady: census(1), after_close: census() },
    runtime: { js_heap_used_bytes: null, js_heap_total_bytes: null, js_heap_limit_bytes: null },
    process_memory: null,
    transfer: { requests: 2, transfer_bytes: 3, decoded_body_bytes: 4 },
    close: { attempted: true },
    tab_count: null,
    dirty_formats: [],
    fixture: { source_filename: "fixture.txt", bytes: 7, sha256: "a".repeat(64) },
    ...overrides,
  };
}

function fullMatrix() {
  const formats = ["txt", "md", "html", "docx", "image", "pdf"];
  const records = [
    resourceRecord({ scenario: "A", format: null, sample_id: "cold", fixture: null }),
    resourceRecord({ scenario: "C", format: null, sample_id: "switch", fixture: undefined }),
  ];
  for (const scenario of ["B", "E"]) {
    for (const format of formats) {
      const nativeRecord = scenario === "B" && format === "txt";
      records.push(
        resourceRecord({
          scenario,
          format,
          sample_id: nativeRecord ? "native-txt-first-open" : `${scenario}-${format}`,
          platform: nativeRecord ? "macos" : "browser",
          process_memory: nativeRecord
            ? {
                app_process_rss_bytes: 10,
                app_process_tree_rss_bytes: 20,
                app_process_count: 2,
              }
            : null,
          fixture: nativeRecord
            ? { source_filename: "native-source.txt", bytes: 123, sha256: "c".repeat(64) }
            : { source_filename: `${format}.fixture`, bytes: 7, sha256: "b".repeat(64) },
        }),
      );
    }
  }
  for (const tab_count of [10, 50]) {
    records.push(
      resourceRecord({
        scenario: "D",
        format: null,
        sample_id: `stress-${tab_count}`,
        fixture: null,
        tab_count,
        dirty_formats: ["docx"],
        not_applicable: { pdf: "read-only" },
      }),
    );
  }
  return records;
}

test("file-association CLI passes source plus temp bundle, then reports malformed bundle state", () => {
  const root = tempRoot();
  try {
    const sourcePlist = readFileSync(join(ROOT, "src-tauri", "Info.plist"), "utf8");
    const builtPlist = join(root, "Info.plist");
    writeFileSync(builtPlist, sourcePlist);

    const pass = runTool("check-mac-file-associations.mjs", [], {
      VIEWRIGHT_BUILT_APP: builtPlist,
    });
    expect(pass.status).toBe(0);
    expect(text(pass)).toContain("check-mac-file-associations: PASS");

    for (const [key, expected] of [
      ["CFBundleDisplayName", "CFBundleDisplayName must be exactly ViewRight"],
      ["CFBundleName", "CFBundleName must be exactly ViewRight"],
    ]) {
      const malformed = sourcePlist.replace(
        new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*`),
        "$1ViewRight Native QA",
      );
      writeFileSync(builtPlist, malformed);
      const fail = runTool("check-mac-file-associations.mjs", [], {
        VIEWRIGHT_BUILT_APP: builtPlist,
      });
      expect(fail.status).not.toBe(0);
      expect(text(fail)).toContain(expected);
    }

    writeFileSync(builtPlist, sourcePlist.replace(/\s*<string>ps1<\/string>/, ""));
    const missingExtension = runTool("check-mac-file-associations.mjs", [], {
      VIEWRIGHT_BUILT_APP: builtPlist,
    });
    expect(missingExtension.status).not.toBe(0);
    expect(text(missingExtension)).toContain(
      "supported extensions missing from CFBundleDocumentTypes: ps1",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("resource-matrix CLI writes complete receipt and rejects invalid close or stress transitions", () => {
  const root = tempRoot();
  try {
    const input = join(root, "records.json");
    const output = join(root, "matrix.json");
    const records = fullMatrix();
    writeFileSync(input, `${JSON.stringify(records)}\n`);

    const pass = runTool("run-resource-matrix.mjs", [
      "--input",
      input,
      "--output",
      output,
      "--require-full",
    ]);
    expect(pass.status).toBe(0);
    expect(text(pass)).toContain("resource-matrix records");
    const artifact = JSON.parse(readFileSync(output, "utf8"));
    expect(artifact).toMatchObject({ schema_version: 1, complete: true });
    expect(artifact.records).toHaveLength(records.length);
    expect(
      artifact.records.find((record) => record.sample_id === "native-txt-first-open"),
    ).toMatchObject({
      platform: "macos",
      app_process_tree_rss_bytes: 20,
      fixture: { source_filename: "native-source.txt", bytes: 123, sha256: "c".repeat(64) },
    });
    expect(artifact.records.find((record) => record.sample_id === "E-md")).toMatchObject({
      js_heap_used_bytes: null,
      app_process_tree_rss_bytes: null,
      resources: { steady: census(1) },
    });

    const brokenClose = join(root, "broken-close.json");
    const brokenCloseOutput = join(root, "broken-close-output.json");
    writeFileSync(
      brokenClose,
      JSON.stringify([
        resourceRecord({ resources: { before: census(), steady: census(1), after_close: null } }),
      ]),
    );
    const closeFail = runTool("run-resource-matrix.mjs", [
      "--input",
      brokenClose,
      "--output",
      brokenCloseOutput,
    ]);
    expect(closeFail.status).not.toBe(0);
    expect(text(closeFail)).toContain("close requires resources.after_close");
    expect(existsSync(brokenCloseOutput)).toBe(false);

    const brokenStress = join(root, "broken-stress.json");
    const brokenStressOutput = join(root, "broken-stress-output.json");
    const invalid = fullMatrix();
    invalid.find((record) => record.scenario === "D" && record.tab_count === 50).dirty_formats = [];
    writeFileSync(brokenStress, JSON.stringify(invalid));
    const stressFail = runTool("run-resource-matrix.mjs", [
      "--input",
      brokenStress,
      "--output",
      brokenStressOutput,
      "--require-full",
    ]);
    expect(stressFail.status).not.toBe(0);
    expect(text(stressFail)).toContain("Scenario D 50-tab stress must expose dirty DOCX");
    expect(existsSync(brokenStressOutput)).toBe(false);

    const brokenExemption = join(root, "broken-exemption.json");
    const brokenExemptionOutput = join(root, "broken-exemption-output.json");
    const exemptionInvalid = fullMatrix();
    exemptionInvalid.find(
      (record) => record.scenario === "D" && record.tab_count === 10,
    ).not_applicable = { docx: "read-only" };
    writeFileSync(brokenExemption, JSON.stringify(exemptionInvalid));
    const exemptionFail = runTool("run-resource-matrix.mjs", [
      "--input",
      brokenExemption,
      "--output",
      brokenExemptionOutput,
      "--require-full",
    ]);
    expect(exemptionFail.status).not.toBe(0);
    expect(text(exemptionFail)).toContain("Scenario D only permits not_applicable.pdf");
    expect(existsSync(brokenExemptionOutput)).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("native first-open CLI reports help and rejects missing or duplicate fixture transitions", () => {
  const root = tempRoot();
  try {
    const help = runTool("run-resource-native-first-open.mjs", ["--help"]);
    expect(help.status).toBe(0);
    expect(text(help)).toContain("Usage: node scripts/run-resource-native-first-open.mjs");

    const output = join(root, "native.json");
    const missing = runTool("run-resource-native-first-open.mjs", ["--output", output]);
    expect(missing.status).not.toBe(0);
    expect(text(missing)).toContain("Use --shell and/or at least one --fixture");
    expect(existsSync(output)).toBe(false);

    const fixture = join(root, "sample.txt");
    writeFileSync(fixture, "fixture");
    const duplicate = runTool("run-resource-native-first-open.mjs", [
      "--fixture",
      `txt=${fixture}`,
      "--fixture",
      `txt=${fixture}`,
      "--output",
      output,
    ]);
    expect(duplicate.status).not.toBe(0);
    expect(text(duplicate)).toContain("Fixture format may appear once: txt");
    expect(existsSync(output)).toBe(false);

    const malformed = runTool("run-resource-native-first-open.mjs", [
      "--fixture",
      `txt=${fixture}`,
      "--fixture",
      "pdf:/tmp/invalid-delimiter.pdf",
      "--output",
      output,
    ]);
    expect(malformed.status).not.toBe(0);
    expect(text(malformed)).toContain("--fixture must be <format>=<path>");
    expect(existsSync(output)).toBe(false);

    const forbiddenScenario = runTool("run-resource-native-first-open.mjs", [
      "--fixture",
      `pdf=${fixture}`,
      "--scenario",
      "D",
      "--output",
      output,
    ]);
    expect(forbiddenScenario.status).not.toBe(0);
    expect(text(forbiddenScenario)).toContain("--scenario must be B or E");
    expect(existsSync(output)).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("native scenario CLI reports help and rejects incomplete stress plans before launch", () => {
  const root = tempRoot();
  try {
    const help = runTool("run-resource-native-scenarios.mjs", ["--help"]);
    expect(help.status).toBe(0);
    expect(text(help)).toContain("Usage: node scripts/run-resource-native-scenarios.mjs");

    const output = join(root, "scenarios.json");
    const noPlan = runTool("run-resource-native-scenarios.mjs", [
      "--fixture",
      "docx=/tmp/docx.fixture",
      "--output",
      output,
    ]);
    expect(noPlan.status).not.toBe(0);
    expect(text(noPlan)).toContain("Use --switch and/or --stress");
    expect(existsSync(output)).toBe(false);

    const missingPdf = runTool("run-resource-native-scenarios.mjs", [
      "--fixture",
      "docx=/tmp/docx.fixture",
      "--fixture",
      "image=/tmp/image.fixture",
      "--stress",
      "10",
      "--output",
      output,
    ]);
    expect(missingPdf.status).not.toBe(0);
    expect(text(missingPdf)).toContain("--stress requires a pdf fixture");
    expect(existsSync(output)).toBe(false);

    const missingDocx = runTool("run-resource-native-scenarios.mjs", [
      "--fixture",
      "pdf=/tmp/pdf.fixture",
      "--fixture",
      "image=/tmp/image.fixture",
      "--stress",
      "10",
      "--output",
      output,
    ]);
    expect(missingDocx.status).not.toBe(0);
    expect(text(missingDocx)).toContain("--stress requires a docx fixture");
    expect(existsSync(output)).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dev, benchmark, association, and PDF CLIs expose safe plan/validate outcomes", () => {
  const root = tempRoot();
  try {
    const devPlan = runTool("dev-tauri.mjs", ["--print-plan", "--fixture", "package.json"]);
    expect(devPlan.status).toBe(0);
    const devReceipt = JSON.parse(devPlan.stdout);
    expect(devReceipt).toMatchObject({ mode: "plan", launches: false, builds: false });
    expect(devReceipt.config.build.devUrl).toBe("http://127.0.0.1:1422");
    expect(devReceipt.config.app.windows[0].backgroundThrottling).toBe("throttle");
    expect(devReceipt.tauriArgs).toContain("dev-native");
    expect(devReceipt.config.identifier).toBe("app.viewright");
    if (process.platform === "darwin") {
      expect(devReceipt.macCommands.install).toEqual([
        "pnpm",
        "exec",
        "right-release",
        "dev",
        "--platform",
        "mac",
      ]);
    }

    const benchmarkPlan = runTool("dev-tauri-bench.mjs", ["--print-plan"]);
    expect(benchmarkPlan.status).toBe(0);
    const benchmarkReceipt = JSON.parse(benchmarkPlan.stdout);
    expect(benchmarkReceipt).toMatchObject({ mode: "plan", launches: false, builds: false });
    expect(benchmarkReceipt.config.app.windows).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: "main", visible: true })]),
    );

    const pdfFixture = join(root, "sample.pdf");
    writeFileSync(pdfFixture, "pdf-fixture");
    const pdfPlan = runTool("run-pdf-bench-matrix.mjs", [
      "--print-plan",
      "--fixture",
      pdfFixture,
      "--modes",
      "buffer,url-native",
      "--repeats",
      "1",
      "--late-page",
      "2",
    ]);
    expect(pdfPlan.status).toBe(0);
    const pdfPlanReceipt = JSON.parse(pdfPlan.stdout);
    expect(pdfPlanReceipt).toMatchObject({
      mode: "plan",
      status: "PASS",
      launches: false,
      builds: false,
    });
    expect(pdfPlanReceipt.executions).toHaveLength(1);
    expect(pdfPlanReceipt.executions[0]).toMatchObject({
      modes: ["buffer", "url-native"],
      repeats: 1,
      latePage: 2,
    });

    const pdfExecution = {
      fixture: {
        label: "sample.pdf",
        sourceFilename: "sample.pdf",
        bytes: 11,
        sha256: "a".repeat(64),
        path: pdfFixture,
      },
      modes: ["buffer"],
      repeats: 1,
      runId: "validate-run",
      artifactPath: join(root, "validate-run.jsonl"),
      kind: "document-warm",
      latePage: 2,
    };
    const snapshot = {
      stream: { total_bytes_read: 10 },
      process_memory: { app_process_rss_bytes: 1, app_process_tree_rss_bytes: 2, process_count: 1 },
    };
    const pdfResult = {
      schema_version: 1,
      run_id: pdfExecution.runId,
      mode: "buffer",
      error: null,
      fixture_label: pdfExecution.fixture.label,
      source_filename: pdfExecution.fixture.sourceFilename,
      fixture_bytes: pdfExecution.fixture.bytes,
      fixture_sha256: pdfExecution.fixture.sha256,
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
    const pdfReceiptPath = join(root, "pdf-validation.json");
    writeFileSync(
      pdfReceiptPath,
      JSON.stringify({ execution: pdfExecution, results: [pdfResult] }),
    );
    const pdfValidate = runTool("run-pdf-bench-matrix.mjs", ["--validate", pdfReceiptPath]);
    expect(pdfValidate.status).toBe(0);
    expect(JSON.parse(pdfValidate.stdout)).toMatchObject({
      mode: "validate",
      status: "PASS",
      samples: 1,
    });
    const pdfBrokenPath = join(root, "pdf-validation-broken.json");
    writeFileSync(
      pdfBrokenPath,
      JSON.stringify({
        execution: pdfExecution,
        results: [{ ...pdfResult, fixture_identity_status: "mismatch" }],
      }),
    );
    const pdfBroken = runTool("run-pdf-bench-matrix.mjs", ["--validate", pdfBrokenPath]);
    expect(pdfBroken.status).not.toBe(0);
    expect(text(pdfBroken)).toContain("fixture identity was not matched");

    const artifact = {
      path: "/tmp/ViewRight-after.app",
      version: "0.1.98",
      sha256: "b".repeat(64),
    };
    const associationValidation = join(root, "association-validation.json");
    writeFileSync(
      associationValidation,
      JSON.stringify({
        scenario: "C",
        evidence: {
          observedAt: "2026-10-07T10:00:00Z",
          before: {
            viewright: {
              path: "/tmp/ViewRight-before.app",
              version: "0.1.97",
              sha256: "a".repeat(64),
            },
            handlers: [],
          },
          after: { viewright: artifact, handlers: [] },
          events: [
            { kind: "explicit-default", path: artifact.path, observedAt: "2026-10-07T10:00:01Z" },
          ],
          opens: [
            {
              fixturePath: "/tmp/fresh.md",
              appPath: artifact.path,
              bundleId: "app.viewright",
              observedAt: "2026-10-07T10:00:02Z",
            },
          ],
        },
      }),
    );
    const associationPass = runTool("run-mac-association-matrix.mjs", [
      "--validate",
      associationValidation,
    ]);
    expect(associationPass.status).toBe(0);
    expect(JSON.parse(associationPass.stdout)).toMatchObject({
      mode: "validate",
      status: "PASS",
      scenario: "C",
    });
    const associationBrokenPath = join(root, "association-validation-broken.json");
    writeFileSync(
      associationBrokenPath,
      JSON.stringify({ scenario: "C", evidence: { observedAt: "2026-10-07T10:00:00Z" } }),
    );
    const associationBroken = runTool("run-mac-association-matrix.mjs", [
      "--validate",
      associationBrokenPath,
    ]);
    expect(associationBroken.status).not.toBe(0);
    expect(text(associationBroken)).toContain("before.viewright artifact is incomplete");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("regression guard marker scanner validates focused and plain fixture files through its CLI", () => {
  const root = tempRoot();
  try {
    const source = (head, ...chain) => [head, ...chain, "('case', () => {})"].join("");
    const cases = [
      [source("it", ".", "skip"), true],
      [source("test", ".", "only"), true],
      ["describe" + "." + "todo('later')", true],
      [source("it", ".", "concurrent", ".", "only"), true],
      ["test" + "." + "each([[1]]) ." + "skip('case', () => {})", true],
      [source("it"), false],
      ["expect(label).toContain('skip only todo')", false],
    ];
    for (const [index, [source, rejected]] of cases.entries()) {
      const fixture = join(root, `marker-${index}.mjs`);
      writeFileSync(fixture, source);
      const result = runTool("check-regression-guards.mjs", ["--scan-markers", fixture]);
      expect(result.status !== 0).toBe(rejected);
      expect(JSON.parse(result.stdout)).toMatchObject({
        mode: "scan-markers",
        status: rejected ? "FAIL" : "PASS",
      });
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("native collector CLIs accept valid bounded fixture plans without launching", () => {
  const root = tempRoot();
  try {
    const fixtures = {};
    for (const format of ["docx", "pdf", "image"]) {
      fixtures[format] = join(root, `fixture.${format}`);
      writeFileSync(fixtures[format], `${format}-fixture`);
    }
    const firstOpen = runTool("run-resource-native-first-open.mjs", [
      "--print-plan",
      "--shell",
      "--fixture",
      `pdf=${fixtures.pdf}`,
    ]);
    expect(firstOpen.status).toBe(0);
    expect(JSON.parse(firstOpen.stdout)).toMatchObject({
      mode: "plan",
      status: "PASS",
      launches: false,
      builds: false,
      shell: true,
      scenario: "B",
      fixtures: [expect.objectContaining({ format: "pdf", sourceFilename: "fixture.pdf" })],
    });

    const scenarios = runTool("run-resource-native-scenarios.mjs", [
      "--print-plan",
      "--fixture",
      `docx=${fixtures.docx}`,
      "--fixture",
      `pdf=${fixtures.pdf}`,
      "--fixture",
      `image=${fixtures.image}`,
      "--switch",
      "--stress",
      "10,50",
    ]);
    expect(scenarios.status).toBe(0);
    expect(JSON.parse(scenarios.stdout)).toMatchObject({
      mode: "plan",
      status: "PASS",
      launches: false,
      builds: false,
      switchPairs: true,
      stress: [10, 50],
      directedPairs: expect.arrayContaining([
        expect.objectContaining({
          a: expect.objectContaining({ format: "docx" }),
          b: expect.objectContaining({ format: "pdf" }),
        }),
      ]),
    });
    expect(JSON.parse(scenarios.stdout).directedPairs).toHaveLength(6);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("legal contract CLI validates acceptance, release, and license outcomes as one receipt", () => {
  const result = runTool("check-legal-contracts.mjs", ["--json"]);
  expect(result.status).toBe(0);
  const receipt = JSON.parse(result.stdout);
  expect(receipt).toMatchObject({ schemaVersion: 1, status: "PASS", caseCount: 17 });
  expect(receipt.checks).toHaveLength(17);
  expect(receipt.checks.every((check) => check.status === "PASS")).toBe(true);
});
