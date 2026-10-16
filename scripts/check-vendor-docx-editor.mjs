#!/usr/bin/env node
// Guards the vendored EigenPal tree at vendor/docx-editor/.
//
// Fails when:
//   - any `.git` entry (file or directory) exists anywhere under vendor/docx-editor/
//     (nested Git metadata breaks reproducibility of the tracked tree);
//   - any `node_modules` directory exists under vendor/docx-editor/ (installed output
//     must never live in the vendor tree);
//   - a packages/<pkg>/package.json version differs from the version recorded in
//     vendor/docx-editor/VERSION;
//   - the VERSION file's package set differs from PACKAGES in
//     scripts/re-vendor-eigenpal.mjs (the matched set re-vendoring writes).
//
// Usage:
//   node scripts/check-vendor-docx-editor.mjs   exit 1 on any violation

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR_ROOT = join(REPO_ROOT, "vendor", "docx-editor");
const VERSION_FILE = join(VENDOR_ROOT, "VERSION");
const REVENDOR_SCRIPT = join(REPO_ROOT, "scripts", "re-vendor-eigenpal.mjs");

const failures = [];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.name === ".git") out.push({ kind: ".git", path: full });
    if (entry.name === "node_modules" && entry.isDirectory()) {
      out.push({ kind: "node_modules", path: full });
      continue;
    }
    if (entry.isDirectory()) walk(full, out);
  }
  return out;
}

for (const hit of walk(VENDOR_ROOT)) {
  failures.push(`${hit.kind} present in vendor tree: ${hit.path.slice(REPO_ROOT.length + 1)}`);
}

// VERSION lines look like: "- @eigenpal/docx-editor-<pkg> <version>".
const recorded = new Map();
for (const match of readFileSync(VERSION_FILE, "utf8").matchAll(
  /^-\s+@eigenpal\/docx-editor-([a-z]+)\s+(\S+)\s*$/gm,
)) {
  recorded.set(match[1], match[2]);
}
if (recorded.size === 0) {
  failures.push("VERSION file lists no @eigenpal/docx-editor-* packages");
}

const revendorMatch = readFileSync(REVENDOR_SCRIPT, "utf8").match(/const PACKAGES = \[([^\]]*)\]/);
const revendorPackages = revendorMatch
  ? [...revendorMatch[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]).sort()
  : [];
if (revendorPackages.length === 0) {
  failures.push("could not read PACKAGES from scripts/re-vendor-eigenpal.mjs");
}
const recordedNames = [...recorded.keys()].sort();
if (JSON.stringify(recordedNames) !== JSON.stringify(revendorPackages)) {
  failures.push(
    `VERSION packages [${recordedNames.join(", ")}] differ from re-vendor PACKAGES [${revendorPackages.join(", ")}]`,
  );
}

for (const [pkg, recordedVersion] of recorded) {
  const pkgJsonPath = join(VENDOR_ROOT, "packages", pkg, "package.json");
  let actual;
  try {
    actual = JSON.parse(readFileSync(pkgJsonPath, "utf8")).version;
  } catch {
    failures.push(`missing or unreadable ${pkgJsonPath.slice(REPO_ROOT.length + 1)}`);
    continue;
  }
  if (actual !== recordedVersion) {
    failures.push(
      `@eigenpal/docx-editor-${pkg} is ${actual} in packages/${pkg}/package.json but VERSION records ${recordedVersion}`,
    );
  }
}

if (failures.length > 0) {
  console.error(`check-vendor-docx-editor: failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(
  `check-vendor-docx-editor: OK — no .git or node_modules under vendor/docx-editor; ${recorded.size} package version(s) match VERSION.`,
);
