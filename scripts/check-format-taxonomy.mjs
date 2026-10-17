#!/usr/bin/env node
/**
 * Format taxonomy agreement check (issue #167).
 *
 * One source of truth for extension -> format kind:
 *   shared/document_formats.tsv        extension, format, optional MIME
 * Shared classification cases:
 *   shared/document_format_cases.tsv   path, expected format
 *
 * Both runtime layers must read these files and nothing else:
 *   - Rust: src-tauri/src/documents.rs include_str!s the table; documents_tests.rs asserts
 *     `format_of` against every case row (cargo test, verify:rust).
 *   - TypeScript: src/documents/documentFormats.ts imports the table with ?raw; the e2e journey
 *     runDocumentFormatClassification opens every case row through the real open path.
 *
 * This script fails when:
 *   1. the table is malformed (bad field count, bad extension, duplicate extension, unknown
 *      format, image row without an image/* MIME) or uses a format the TypeScript DocFormat does
 *      not declare;
 *   2. a case row expects a format that the table does not produce under the shared rule
 *      (extensionless and dotfile names are "txt"; unlisted extensions are "unknown");
 *   3. a format kind has no case row, so the cross-check cannot notice its divergence;
 *   4. a layer stops reading the shared files.
 *
 * Usage: node scripts/check-format-taxonomy.mjs
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const TABLE = "shared/document_formats.tsv";
const CASES = "shared/document_format_cases.tsv";
const failures = [];

function fail(message) {
  failures.push(message);
}

function read(relative) {
  const path = join(ROOT, relative);
  if (!existsSync(path)) {
    fail(`${relative} is missing`);
    return "";
  }
  return readFileSync(path, "utf8");
}

/** Data rows only: comments and blank lines are skipped by both runtime parsers. CR is tolerated. */
function dataRows(source) {
  return source
    .split(/\r?\n/)
    .map((line, index) => ({ line, lineNo: index + 1 }))
    .filter(({ line }) => line.trim() !== "" && !line.startsWith("#"));
}

// --- DocFormat from the TypeScript type is the authority for which kinds exist.
const typesSource = read("src/documents/types.ts");
const docFormatBlock = typesSource.match(/export type DocFormat\s*=([\s\S]*?);/)?.[1] ?? "";
const docFormats = new Set([...docFormatBlock.matchAll(/"([a-z]+)"/g)].map((m) => m[1]));
if (docFormats.size === 0) fail("could not read DocFormat union from src/documents/types.ts");
// DocumentFormatEntry excludes web/unknown: the table may name only real document kinds.
const tableFormats = new Set([...docFormats].filter((f) => f !== "web" && f !== "unknown"));

// --- Table hygiene and extension -> format map.
const formatByExtension = new Map();
for (const { line, lineNo } of dataRows(read(TABLE))) {
  const fields = line.split("\t").map((field) => field.trim());
  if (fields.length < 2 || fields.length > 3) {
    fail(`${TABLE}:${lineNo} expected 2 or 3 tab-separated fields, found ${fields.length}`);
    continue;
  }
  const [extension, format, mime] = fields;
  if (!/^[a-z0-9]+$/.test(extension)) {
    fail(`${TABLE}:${lineNo} extension ${JSON.stringify(extension)} must be lowercase alphanumeric`);
  }
  if (formatByExtension.has(extension)) {
    fail(`${TABLE}:${lineNo} duplicate extension ${extension} (first-wins vs last-wins diverge)`);
  }
  if (!tableFormats.has(format)) {
    fail(`${TABLE}:${lineNo} format ${JSON.stringify(format)} is not a DocFormat kind`);
  }
  if (format === "image" && !(mime ?? "").startsWith("image/")) {
    fail(`${TABLE}:${lineNo} image row needs an image/* MIME`);
  }
  formatByExtension.set(extension, format);
}

// --- The shared rule every layer implements (documents.rs format_of, types.ts formatFromPath).
function expectedFormat(name) {
  const base = name.split(/[\\/]/).pop() ?? name;
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "txt"; // extensionless or dotfile
  const extension = base.slice(dot + 1).toLowerCase();
  return formatByExtension.get(extension) ?? "unknown";
}

// --- Case rows agree with the table and cover every kind.
const covered = new Set();
for (const { line, lineNo } of dataRows(read(CASES))) {
  const [name, expected] = line.split("\t").map((field) => field.trim());
  if (!name || !expected) {
    fail(`${CASES}:${lineNo} expected path<TAB>format`);
    continue;
  }
  const actual = expectedFormat(name);
  if (actual !== expected) {
    fail(`${CASES}:${lineNo} ${JSON.stringify(name)} expects ${expected} but the table gives ${actual}`);
  }
  covered.add(expected);
}
for (const format of [...tableFormats, "unknown"]) {
  if (!covered.has(format)) fail(`${CASES} has no row for kind ${format}`);
}

// --- Each layer must keep reading the shared files (no private extension lists).
const layerHooks = [
  ["src-tauri/src/documents.rs", 'include_str!("../../shared/document_formats.tsv")'],
  ["src-tauri/src/documents_tests.rs", "include_str!(\"../../shared/document_format_cases.tsv\")"],
  ["src/documents/documentFormats.ts", 'from "../../shared/document_formats.tsv?raw"'],
  ["scripts/qa-document-io-e2e.mjs", "shared/document_format_cases.tsv"],
];
for (const [file, needle] of layerHooks) {
  if (!read(file).includes(needle)) fail(`${file} no longer reads the shared taxonomy (${needle})`);
}

if (failures.length > 0) {
  console.error("Format taxonomy agreement check failed:");
  for (const message of failures) console.error(`  - ${message}`);
  process.exit(1);
}
console.log(
  `Format taxonomy agreement: ${formatByExtension.size} extensions, ${
    dataRows(read(CASES)).length
  } cases, kinds ${[...tableFormats, "unknown"].sort().join(", ")}.`,
);
