#!/usr/bin/env node
// Parity drift check (bogusyogi/viewright#382, desktop-shell contract C16): every Rust file under
// src-tauri/src that gates code by platform must have a row in docs/PARITY.md section 8, every path
// in section 8 must still gate by platform, and every row id used in section 8 must exist in
// sections 1 to 7. Read-only; prints each violation and exits 1.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "src-tauri", "src");
// A platform gate on one line (`cfg(windows)`, `cfg(all(feature = "x", target_os = "macos"))`); a test module at the end of a file is not behaviour.
const PLATFORM_GATE = /cfg!?\([^)]*\b(?:target_os|windows|unix)\b/;
const beforeTests = (text) => text.split("#[cfg(test)]")[0];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".rs")) out.push(full);
  }
  return out;
}

const gated = new Set(
  walk(SRC)
    .filter((file) => PLATFORM_GATE.test(beforeTests(fs.readFileSync(file, "utf8"))))
    .map((file) => path.relative(root, file).split(path.sep).join("/")),
);

const doc = fs.readFileSync(path.join(root, "docs", "PARITY.md"), "utf8").replace(/\r\n/g, "\n");
const sections = doc.split(/^## /m);
const section = (prefix) => sections.find((text) => text.startsWith(prefix)) ?? "";
const coverage = section("8.");
const rowIds = new Set();
for (const prefix of ["1.", "2.", "3.", "4.", "5.", "6.", "7."]) {
  for (const match of section(prefix).matchAll(/^\|\s*([A-Z]\d+)\s*\|/gm)) rowIds.add(match[1]);
}

const covered = new Map();
for (const match of coverage.matchAll(/^\|\s*`(src-tauri\/src\/[^`]+)`\s*\|\s*([^|]+)\|/gm)) {
  const ids = match[2]
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  covered.set(match[1], ids);
}

const problems = [];
for (const file of gated) {
  if (!covered.has(file)) {
    problems.push(`${file}: gates by platform but has no row in PARITY.md section 8`);
  }
}
for (const [file, ids] of covered) {
  if (!gated.has(file)) {
    problems.push(`${file}: listed in section 8 but no longer gates by platform`);
  }
  for (const id of ids) {
    if (!rowIds.has(id)) problems.push(`${file}: row ${id} does not exist in sections 1 to 7`);
  }
}

if (problems.length) {
  const lines = problems.map((line) => `  - ${line}`).join("\n");
  console.error(`check-parity: ${problems.length} problem(s)\n${lines}`);
  process.exit(1);
}
console.log(`check-parity: ok (${gated.size} platform-gated files, ${rowIds.size} rows)`);
