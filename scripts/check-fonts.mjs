#!/usr/bin/env node
// Guards the offline font kit: every url("/fonts/…") referenced from the shared theme,
// src/styles/index.css or index.html must exist on disk in public/fonts/, and every file actually present in
// public/fonts/ must be referenced somewhere (no orphans quietly bloating the bundle).
//
// Why this exists: public/ was deleted in an earlier cleanup and no .woff2 was ever re-tracked
// in git, so every @font-face 404'd silently and the whole app ran on system-font fallbacks —
// including the brand fonts (Sentient/Switzer). Vite's build only warns ("…didn't resolve at
// build time"), it doesn't fail, so this regression shipped invisibly. This script fails loud.
//
// Usage:
//   node scripts/check-fonts.mjs           exit 1 on any missing/orphaned font file

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sharedTheme } from "./lib/shared-source.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FONTS_DIR = join(REPO_ROOT, "public", "fonts");
const SOURCES = [join(REPO_ROOT, "src", "styles", "index.css"), join(REPO_ROOT, "index.html")];
const FONT_URL_RE = /url\(["']?(\/fonts\/[^"')]+)["']?\)|href=["'](\/fonts\/[^"']+)["']/g;
// Non-font assets that are legitimately allowed to live alongside the woff2 files.
const ALLOWED_NON_FONT_FILES = new Set(["LICENSE-fontshare.txt"]);

function referencedFontFiles() {
  const referenced = new Set();
  for (const text of [sharedTheme(), ...SOURCES.map((path) => readFileSync(path, "utf8"))]) {
    for (const match of text.matchAll(FONT_URL_RE)) {
      const url = match[1] ?? match[2];
      if (!url) continue;
      referenced.add(url.replace(/^\/fonts\//, ""));
    }
  }
  return referenced;
}

function filesOnDisk() {
  let entries;
  try {
    entries = readdirSync(FONTS_DIR);
  } catch (err) {
    if (err.code === "ENOENT") return new Set();
    throw err;
  }
  return new Set(entries.filter((name) => !ALLOWED_NON_FONT_FILES.has(name)));
}

const referenced = referencedFontFiles();
const onDisk = filesOnDisk();

const missing = [...referenced].filter((name) => !onDisk.has(name)).sort();
const orphaned = [...onDisk].filter((name) => !referenced.has(name)).sort();

if (referenced.size === 0) {
  console.error("check-fonts: found zero /fonts/ references in src/styles/index.css + index.html.");
  console.error(
    "This almost certainly means the scan regex broke, not that fonts were removed on purpose.",
  );
  process.exit(1);
}

if (missing.length === 0 && orphaned.length === 0) {
  console.log(
    `check-fonts: OK — ${referenced.size} referenced font file(s), all present in public/fonts/.`,
  );
  process.exit(0);
}

if (missing.length > 0) {
  console.error(
    `check-fonts: MISSING ${missing.length} font file(s) referenced in CSS/HTML but absent from public/fonts/:`,
  );
  for (const name of missing) console.error(`  - ${name}`);
}
if (orphaned.length > 0) {
  console.error(
    `check-fonts: ORPHANED ${orphaned.length} font file(s) present in public/fonts/ but never referenced:`,
  );
  for (const name of orphaned) console.error(`  - ${name}`);
}
process.exit(1);
