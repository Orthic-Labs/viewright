#!/usr/bin/env node
// Deploy preflight for the static marketing site. Run before uploading site/ anywhere.
// Fails (exit 1) if the deploy source contains QA artifacts or local-machine references that must
// never reach production. `_qa/` and `.chrome*/` are git-ignored, but a direct rsync/scp of the
// working tree would still carry them — this is the gate that catches that.
//
//   node site/preflight.mjs

import { readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SITE_DIR = dirname(fileURLToPath(import.meta.url));

// Directory/file names that must not ship.
const FORBIDDEN_NAME = [/^_qa$/i, /^\.chrome/i, /\.tmp$/i];

// Local-machine references that must not appear in shipped text assets.
const FORBIDDEN_CONTENT = [
  { re: /[A-Za-z]:\\\\?(?:Users|Claude)\b/, label: "Windows local path" },
  { re: /\bfile:\/\//, label: "file:// URL" },
  { re: /\/(?:Users|home)\/[A-Za-z0-9._-]+\//, label: "Unix home path" },
  { re: /\blocalhost\b|\b127\.0\.0\.1\b/, label: "localhost reference" },
];

// Served asset types only. README.md and other internal docs aren't served by the static site and
// legitimately contain local paths / localhost (preview instructions), so markdown is not scanned.
const SCAN_EXT = new Set([".html", ".htm", ".css", ".js", ".mjs", ".json", ".xml", ".txt"]);
const SELF = "preflight.mjs";

const failures = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(SITE_DIR, full);
    if (FORBIDDEN_NAME.some((re) => re.test(entry.name))) {
      failures.push(`forbidden artifact: ${rel}`);
      continue; // don't descend into a flagged dir
    }
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name !== SELF && SCAN_EXT.has(extname(entry.name).toLowerCase())) {
      scanContent(full, rel);
    }
  }
}

function scanContent(full, rel) {
  let text;
  try {
    text = readFileSync(full, "utf8");
  } catch {
    return;
  }
  for (const { re, label } of FORBIDDEN_CONTENT) {
    const m = text.match(re);
    if (m) failures.push(`${label} in ${rel}: "${m[0]}"`);
  }
}

statSync(SITE_DIR); // throws if the site dir is missing
walk(SITE_DIR);

const fontCheck = spawnSync(process.execPath, ["scripts/check-site-fonts.mjs"], {
  cwd: join(SITE_DIR, ".."),
  stdio: "inherit",
  shell: false,
});
if (fontCheck.status !== 0) {
  failures.push("site font copies do not match public/fonts");
}

if (failures.length > 0) {
  console.error(`✗ site preflight FAILED — ${failures.length} issue(s):`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error("\nRemove the above before deploying site/.");
  process.exit(1);
}

console.log("✓ site preflight passed — no QA artifacts or local references found.");
