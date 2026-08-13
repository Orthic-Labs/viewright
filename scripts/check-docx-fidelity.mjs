#!/usr/bin/env node
// DOCX fidelity round-trip gate (V-J). Proves the measuring stick the DOCX blank-render fix
// (state.md 2026-06-12) will be judged against: does text survive parse -> editor model ->
// serialize -> re-parse, for a diverse generated corpus covering the CJK failure class plus
// tables, lists, headers/footers, images, styles, tracked changes, comments, hyperlinks, page
// breaks, and Unicode edge cases.
//
// This gate does NOT render pixels (the ProseMirror + DOM paint path can't run headless in
// Node — ProseMirror requires a DOM). Per the lane spec's own documented fallback, it gates on
// the PARSE + SERIALIZE layer instead: parse -> editor model -> serialize back -> re-extract
// text, compared against ground truth read directly from the zip's word/document.xml.
//
// A corpus file whose ground truth is non-empty but whose parsed/round-tripped text comes back
// EMPTY is exactly the blank-render failure class (real-wechat-docx-copy.docx: 70 extractable
// text runs, blank editor). That is the one failure mode this gate refuses to tolerate as a
// known-failure entry (see assertNotBlankRender below) — everything else may be pinned in
// known-failures.json until the paint-path fix lane shrinks it.
//
// The corpus is regenerated fresh on every run (via gen-docx-corpus.mjs's buildFixtures), not
// read from committed binaries — dogfood-fixtures/ is gitignored repo-wide (see .gitignore:20),
// so committed .docx blobs would silently vanish from version control. Regenerating keeps the
// gate self-contained and the corpus reproducible from source, per the lane spec.
//
// Usage:
//   node scripts/check-docx-fidelity.mjs           human table + summary, exit 1 on gate failure
//   node scripts/check-docx-fidelity.mjs --json     machine JSON, exit 1 on gate failure
//   node scripts/check-docx-fidelity.mjs --update-known-failures   rewrite known-failures.json to match current results (manual, reviewed step — never run silently in CI)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFixtureFiles } from "./lib/docx-corpus-fixtures.mjs";
import { fidelityScore, groundTruthText, roundTripText } from "./lib/docx-fidelity-core.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// Lives alongside the gate script (NOT under dogfood-fixtures/, which .gitignore:20 excludes
// entirely) so this ledger is actually checked in, per the lane spec.
const KNOWN_FAILURES_PATH = join(REPO_ROOT, "scripts", "docx-fidelity-known-failures.json");
const FIDELITY_THRESHOLD = 0.99;

const args = new Set(process.argv.slice(2));
const asJson = args.has("--json");
const updateKnownFailures = args.has("--update-known-failures");

function readKnownFailures() {
  if (!existsSync(KNOWN_FAILURES_PATH)) return {};
  try {
    return JSON.parse(readFileSync(KNOWN_FAILURES_PATH, "utf8"));
  } catch (error) {
    throw new Error(
      `known-failures.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function evaluateFixture(name, buffer) {
  const truth = await groundTruthText(buffer);
  const { parsedText, roundTrippedText, warnings, error } = await roundTripText(buffer);
  const scoreParsed = fidelityScore(truth, parsedText);
  const scoreRoundTrip = fidelityScore(truth, roundTrippedText);
  const worstScore = Math.min(scoreParsed, scoreRoundTrip);

  // The blank-render class: truth has content but nothing survived parsing at all. This is the
  // exact failure the corpus was built to catch and is never eligible for the known-failures
  // ledger — see the module header.
  const isBlankRender = truth.trim().length > 0 && parsedText.trim().length === 0;

  return {
    name,
    truthLength: truth.length,
    scoreParsed: round3(scoreParsed),
    scoreRoundTrip: round3(scoreRoundTrip),
    passed: worstScore >= FIDELITY_THRESHOLD && !error,
    isBlankRender,
    error: error ?? null,
    warnings,
  };
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

async function main() {
  const fixtures = await buildFixtureFiles();
  const results = [];
  for (const fixture of fixtures) {
    results.push(await evaluateFixture(fixture.name, fixture.buffer));
  }

  results.sort((a, b) => a.name.localeCompare(b.name));

  const knownFailures = readKnownFailures();
  const knownNames = new Set(Object.keys(knownFailures));

  if (updateKnownFailures) {
    const next = {};
    const currentNamesForUpdate = new Set(results.map((r) => r.name));
    for (const r of results) {
      if (!r.passed) {
        next[r.name] = {
          scoreParsed: r.scoreParsed,
          scoreRoundTrip: r.scoreRoundTrip,
          note: knownFailures[r.name]?.note ?? "TODO: describe root cause once investigated",
        };
      }
    }
    // Preserve existing entries for fixtures absent from THIS run's corpus (e.g. the optional
    // real-wechat dogfood file on a machine that doesn't have it locally) — --update-known-
    // failures should never silently delete a documented failure just because the current
    // machine can't reproduce the fixture that exposes it.
    for (const [name, entry] of Object.entries(knownFailures)) {
      if (!currentNamesForUpdate.has(name) && !(name in next)) next[name] = entry;
    }
    writeFileSync(KNOWN_FAILURES_PATH, `${JSON.stringify(next, null, 2)}\n`);
    console.log(
      `Wrote ${Object.keys(next).length} known-failure entr${Object.keys(next).length === 1 ? "y" : "ies"} to ${KNOWN_FAILURES_PATH}`,
    );
    return;
  }

  // Gate logic:
  //  - Blank-render class (truth non-empty, parsed empty) is NEVER an acceptable known failure.
  //  - A failing file that IS listed in known-failures.json is pinned (does not fail the gate).
  //  - A failing file NOT in known-failures.json is a NEW regression -> gate fails.
  //  - A known-failure entry whose file now PASSES is a fixed-entry-not-removed -> gate fails
  //    (forces the ledger to shrink as the paint-path fix lane resolves entries, per spec).
  //  - A known-failure entry whose file is simply ABSENT from this run's corpus is reported as
  //    informational only, never gate-failing: the real-wechat dogfood fixture (00-*) is an
  //    optional local-only file (see docx-corpus-fixtures.mjs findWechatSource) that most
  //    machines/CI won't have, and its absence must not fail every other machine's gate run.
  const newFailures = [];
  const blankRenderFailures = [];
  const staleKnownEntries = [];
  const missingKnownEntries = [];

  for (const r of results) {
    if (r.isBlankRender) {
      blankRenderFailures.push(r.name);
      continue;
    }
    if (!r.passed && !knownNames.has(r.name)) newFailures.push(r.name);
    if (r.passed && knownNames.has(r.name)) staleKnownEntries.push(r.name);
  }

  const currentNames = new Set(results.map((r) => r.name));
  for (const knownName of knownNames) {
    if (!currentNames.has(knownName)) missingKnownEntries.push(knownName);
  }

  const gatePassed =
    newFailures.length === 0 && blankRenderFailures.length === 0 && staleKnownEntries.length === 0;

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          passed: gatePassed,
          totalFixtures: results.length,
          knownFailureCount: knownNames.size,
          newFailures,
          blankRenderFailures,
          staleKnownEntries,
          missingKnownEntries,
          results,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `DOCX fidelity corpus: ${results.length} fixture(s), threshold ${FIDELITY_THRESHOLD}`,
    );
    console.log("");
    console.log("STATUS   FIXTURE                                 TRUTH  PARSED  ROUNDTRIP  NOTE");
    for (const r of results) {
      const known = knownNames.has(r.name);
      let status = r.passed ? "PASS" : known ? "KNOWN" : "FAIL";
      if (r.isBlankRender) status = "BLANK";
      const note = r.error
        ? `ERROR: ${r.error}`
        : known && !r.passed
          ? (knownFailures[r.name]?.note ?? "")
          : "";
      console.log(
        `${status.padEnd(8)} ${r.name.padEnd(38)} ${String(r.truthLength).padEnd(6)} ${r.scoreParsed.toFixed(3).padEnd(7)} ${r.scoreRoundTrip.toFixed(3).padEnd(10)} ${note}`,
      );
    }
    console.log("");
    console.log(`Known failures pinned: ${knownNames.size}`);
    if (blankRenderFailures.length > 0) {
      console.log(
        `BLANK-RENDER CLASS (never allowed as known-failure): ${blankRenderFailures.join(", ")}`,
      );
    }
    if (newFailures.length > 0) {
      console.log(`NEW FAILURES (not in known-failures.json): ${newFailures.join(", ")}`);
      console.log(
        "  -> If this is an intentional pre-existing gap, add it via --update-known-failures and review the diff.",
      );
    }
    if (staleKnownEntries.length > 0) {
      console.log(
        `STALE KNOWN-FAILURE ENTRIES (now passing — remove from known-failures.json): ${staleKnownEntries.join(", ")}`,
      );
    }
    if (missingKnownEntries.length > 0) {
      console.log(
        `INFO: known-failure entries absent from this run's corpus (optional dogfood-only fixture not present locally — not a gate failure): ${missingKnownEntries.join(", ")}`,
      );
    }
    console.log("");
    console.log(
      gatePassed ? "PASS: docx fidelity gate green." : "FAIL: docx fidelity gate red — see above.",
    );
  }

  process.exit(gatePassed ? 0 : 1);
}

main().catch((error) => {
  console.error("check-docx-fidelity failed:", error);
  process.exit(1);
});
