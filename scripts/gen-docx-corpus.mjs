#!/usr/bin/env node
// Writes the DOCX fidelity corpus to disk (dogfood-fixtures/docx/corpus/) for local dogfooding /
// manual inspection in a real Word/LibreOffice/ViewRight app. Fixture content lives in
// scripts/lib/docx-corpus-fixtures.mjs — that module is the single source of truth, shared with
// the gate (scripts/check-docx-fidelity.mjs), which regenerates the same corpus in-memory
// instead of depending on these committed files (dogfood-fixtures/ is gitignored repo-wide).
//
// Usage:
//   node scripts/gen-docx-corpus.mjs           writes/overwrites dogfood-fixtures/docx/corpus/*.docx

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildFixtureFiles,
  findWechatSource,
  copyWechatFixture,
} from "./lib/docx-corpus-fixtures.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CORPUS_DIR = join(REPO_ROOT, "dogfood-fixtures", "docx", "corpus");

async function main() {
  mkdirSync(CORPUS_DIR, { recursive: true });
  const fixtures = await buildFixtureFiles();
  const results = [];

  for (const fixture of fixtures) {
    const outPath = join(CORPUS_DIR, `${fixture.name}.docx`);
    if (fixture.name === "00-real-wechat-docx-copy") {
      // Copy (not re-serialize) so the on-disk dogfood copy is byte-identical to the real source.
      copyWechatFixture(outPath);
      results.push({ name: fixture.name, bytes: undefined, note: fixture.note });
      continue;
    }
    writeFileSync(outPath, Buffer.from(fixture.buffer));
    results.push({ name: fixture.name, bytes: fixture.buffer.byteLength });
  }

  if (!findWechatSource()) {
    console.log(
      "NOTE: real-wechat-docx-copy.docx not found in the repo (searched dogfood-fixtures/ and repo root) — not included in the corpus. See state.md 2026-06-12 for the original dogfood evidence.",
    );
  }

  console.log(`Generated ${results.length} corpus file(s) in ${CORPUS_DIR}:`);
  for (const r of results)
    console.log(
      `  ${r.name}.docx${r.bytes ? ` (${r.bytes} bytes)` : ""}${r.note ? ` — ${r.note}` : ""}`,
    );
}

main().catch((error) => {
  console.error("gen-docx-corpus failed:", error);
  process.exit(1);
});
