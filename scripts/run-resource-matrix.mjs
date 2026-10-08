#!/usr/bin/env node
// Evidence consolidator for the cross-format resource contract. It accepts raw JSON/JSONL emitted
// by Browser CDP or Computer Use runs, validates coverage, and never fabricates unavailable metrics.

import { pathToFileURL } from "node:url";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { compactRecord, validateFullMatrix, validateRecord } from "./resource-matrix-contract.mjs";

function usage() {
  return `Usage: node scripts/run-resource-matrix.mjs --input <records.json|records.jsonl> [--input ...] --output <matrix.json> [--require-full]

Input records must use schema_version 1. Capture browser records from
window.__viewrightResourceCensus() and native records with Computer Use plus the temporary
pdf_bench_process_memory command where present. Null means unavailable; guessed metrics are rejected.
--require-full enforces A–E, B/E all six formats, & dirty DOCX plus either dirty PDF or
not_applicable.pdf="read-only" at 10+50-tab stress.`;
}

export function parseArgs(argv) {
  const inputs = [];
  let output = null;
  let requireFull = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--input") {
      const value = argv[++index];
      if (!value || value.startsWith("--")) throw new Error("--input requires a path");
      inputs.push(resolve(value));
    } else if (arg === "--output") {
      const value = argv[++index];
      if (!value || value.startsWith("--")) throw new Error("--output requires a path");
      output = resolve(value);
    } else if (arg === "--require-full") {
      requireFull = true;
    } else if (arg === "--help" || arg === "-h") {
      return { help: true };
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!inputs.length) throw new Error("At least one --input is required");
  if (!output) throw new Error("--output is required");
  return { help: false, inputs, output, requireFull };
}

export function readRecords(path) {
  const text = readFileSync(path, "utf8").trim();
  if (!text) return [];
  if (path.endsWith(".jsonl")) return text.split(/\r?\n/).map((line) => JSON.parse(line));
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : parsed.records;
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return usage();
  if (existsSync(args.output))
    throw new Error(`Refusing to overwrite existing evidence: ${args.output}`);
  const records = args.inputs.flatMap(readRecords);
  records.forEach(validateRecord);
  if (args.requireFull) validateFullMatrix(records);
  await mkdir(dirname(args.output), { recursive: true });
  const artifact = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    complete: args.requireFull,
    records: records.map(compactRecord),
  };
  writeFileSync(args.output, `${JSON.stringify(artifact, null, 2)}\n`, { flag: "wx" });
  return `${records.length} resource-matrix records → ${args.output}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then(console.log)
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
