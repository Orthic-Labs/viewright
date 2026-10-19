#!/usr/bin/env node
// Browser-backed DOCX fidelity gate. Keep this entrypoint for existing callers while routing
// all assertions through same mandatory 25-fixture rendered corpus journey used by pnpm test:e2e.

import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { DOCX_CORPUS_MANIFEST } from "./lib/docx-corpus-qa-fixtures.mjs";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const RECEIPT_PATH = join(
  ROOT,
  ".cache",
  "qa-functional",
  "docx-corpus-consolidation-focused.json",
);
const MANDATORY_FIXTURE_NAMES = DOCX_CORPUS_MANIFEST.filter((fixture) => !fixture.optional).map(
  (fixture) => fixture.name,
);
const ALLOWED_FIXTURE_NAMES = new Set(DOCX_CORPUS_MANIFEST.map((fixture) => fixture.name));
const args = new Set(process.argv.slice(2));
const asJson = args.delete("--json");

if (args.size) {
  const unsupported = [...args];
  const result = {
    scope: "docx-corpus-consolidation",
    status: "fail",
    passed: false,
    message: `Unsupported argument(s): ${unsupported.join(", ")}`,
    failures: [],
    knownFeatureGaps: [],
  };
  if (asJson) console.log(JSON.stringify(result, null, 2));
  else console.error(`DOCX browser corpus gate failed: ${result.message}`);
  process.exit(2);
}

// Prevent a failed launch from being mistaken for a previous successful run.
rmSync(RECEIPT_PATH, { force: true });
const child = spawnSync(
  process.execPath,
  [
    join(ROOT, "scripts", "qa-browser-functional.mjs"),
    "--reuse-build",
    "--journey",
    "docx-corpus-consolidation",
  ],
  {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
    maxBuffer: 32 * 1024 * 1024,
  },
);

let receipt = null;
if (existsSync(RECEIPT_PATH)) {
  try {
    receipt = JSON.parse(readFileSync(RECEIPT_PATH, "utf8"));
  } catch {
    receipt = null;
  }
}

const childExitCode = child.status ?? 1;
const fixtures = Array.isArray(receipt?.fixtures) ? receipt.fixtures : [];
const fixtureNames = new Set(fixtures.map((fixture) => fixture?.name));
const fixtureCountOk =
  fixtureNames.size === fixtures.length &&
  fixtures.length >= MANDATORY_FIXTURE_NAMES.length &&
  fixtures.length <= DOCX_CORPUS_MANIFEST.length &&
  MANDATORY_FIXTURE_NAMES.every((name) => fixtureNames.has(name)) &&
  fixtures.every((fixture) => ALLOWED_FIXTURE_NAMES.has(fixture?.name));
const fixtureStatusesOk = fixtures.every((fixture) => fixture?.status === "pass");
const receiptShapeOk =
  receipt?.scope === "docx-corpus-consolidation" &&
  receipt?.journey === "docx-corpus-consolidation" &&
  Array.isArray(receipt?.failures) &&
  Array.isArray(receipt?.knownFeatureGaps) &&
  receipt.knownFeatureGaps.length === 0;
const gatePassed =
  childExitCode === 0 &&
  receipt?.status === "pass" &&
  receiptShapeOk &&
  fixtureCountOk &&
  fixtureStatusesOk;
if (receipt && !receiptShapeOk && receipt.status === "pass") {
  receipt = {
    ...receipt,
    status: "fail",
    failures: [...(receipt.failures ?? []), "DOCX corpus receipt shape or scope is invalid"],
  };
}
const missingMandatory = MANDATORY_FIXTURE_NAMES.filter((name) => !fixtureNames.has(name));
if (receipt && missingMandatory.length) {
  // A declared (non-optional) fixture that is absent is a hard failure, never a skip.
  receipt = {
    ...receipt,
    status: "fail",
    failures: [
      ...(receipt.failures ?? []),
      `Declared DOCX fixture(s) missing from the run: ${missingMandatory.join(", ")}`,
    ],
  };
}
for (const fixture of DOCX_CORPUS_MANIFEST.filter((entry) => entry.optional)) {
  if (!fixtureNames.has(fixture.name)) {
    console.log(`SKIP (optional dogfood fixture absent): ${fixture.name}`);
  }
}
if (receipt && !fixtureCountOk && receipt.status === "pass") {
  receipt = {
    ...receipt,
    status: "fail",
    failures: [
      ...(receipt.failures ?? []),
      `Expected all ${MANDATORY_FIXTURE_NAMES.length} mandatory DOCX fixtures plus only the optional manifest entries, observed ${fixtures.length}`,
    ],
  };
}
if (receipt && !fixtureStatusesOk && receipt.status === "pass") {
  receipt = {
    ...receipt,
    status: "fail",
    failures: [...(receipt.failures ?? []), "DOCX corpus receipt contains a non-passing fixture"],
  };
}

if (asJson) {
  const output = receipt ?? {
    scope: "docx-corpus-consolidation",
    journey: "docx-corpus-consolidation",
    status: "fail",
    failures: ["DOCX browser corpus did not produce a focused receipt"],
    knownFeatureGaps: [],
    fixtures: [],
  };
  console.log(
    JSON.stringify(
      {
        ...output,
        passed: gatePassed,
        totalFixtures: Array.isArray(output.fixtures) ? output.fixtures.length : 0,
        results: Array.isArray(output.fixtures) ? output.fixtures : [],
      },
      null,
      2,
    ),
  );
} else {
  if (child.stdout) process.stdout.write(child.stdout);
  if (child.stderr) process.stderr.write(child.stderr);
  console.log(
    gatePassed
      ? `PASS: DOCX browser corpus gate green (${fixtures.length} fixtures).`
      : "FAIL: DOCX browser corpus gate red — see above.",
  );
}

process.exit(gatePassed ? 0 : childExitCode || 1);
