#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const UNKNOWN_MARKER = Buffer.from("__TAURI_BUNDLE_TYPE_VAR_UNK", "ascii");
const NSIS_MARKER = Buffer.from("__TAURI_BUNDLE_TYPE_VAR_NSS", "ascii");

export function patchTauriBundleTypeForNsis(path) {
  const before = readFileSync(path);
  const matches = findMatches(before, UNKNOWN_MARKER);
  if (matches.length !== 1) {
    throw new Error(
      `expected exactly one Tauri unknown bundle marker in ${path}; found ${matches.length}`,
    );
  }

  const offset = matches[0];
  const after = Buffer.from(before);
  NSIS_MARKER.copy(after, offset);
  const expectedChanges = markerChanges(offset);
  const actualChanges = [];
  for (let index = 0; index < before.length; index += 1) {
    if (before[index] !== after[index]) actualChanges.push(index);
  }
  if (actualChanges.join(",") !== expectedChanges.join(",")) {
    throw new Error(`unexpected Tauri bundle marker mutation in ${path}`);
  }

  writeFileSync(path, after);
  const written = readFileSync(path);
  if (!written.equals(after) || findMatches(written, UNKNOWN_MARKER).length !== 0) {
    throw new Error(`failed to verify Tauri NSIS bundle marker in ${path}`);
  }
  return { offset, changedBytes: actualChanges.length, size: written.length };
}

function findMatches(haystack, needle) {
  const matches = [];
  for (
    let offset = haystack.indexOf(needle);
    offset !== -1;
    offset = haystack.indexOf(needle, offset + 1)
  ) {
    matches.push(offset);
  }
  return matches;
}

function markerChanges(offset) {
  const changes = [];
  for (let index = 0; index < UNKNOWN_MARKER.length; index += 1) {
    if (UNKNOWN_MARKER[index] !== NSIS_MARKER[index]) changes.push(offset + index);
  }
  return changes;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const path = process.argv[2];
  if (!path) throw new Error("usage: node scripts/patch-tauri-bundle-type.mjs <viewright.exe>");
  console.error(JSON.stringify(patchTauriBundleTypeForNsis(resolve(path))));
}
