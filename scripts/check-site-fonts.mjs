#!/usr/bin/env node
// Site font guard: every woff2 referenced by site/assets/fonts.css must exist on disk.
// The site self-hosts weight-split woff2 (Sentient/Switzer/Spline Sans Mono) so a broken
// @font-face url() would silently ship a fallback face. This catches that before deploy.
// (Replaces the old app<->site hash-parity check, which assumed both used the same
//  variable-font files; the site moved to weight-split faces in the 2026-06 retheme.)
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.cwd();
const cssPath = join(root, "site", "assets", "fonts.css");

if (!existsSync(cssPath)) {
  console.error("site/assets/fonts.css is missing — the site has no self-hosted font manifest.");
  process.exit(1);
}

const css = readFileSync(cssPath, "utf8");
const cssDir = dirname(cssPath);
const refs = [...css.matchAll(/url\(\s*['"]?([^'")]+\.woff2)['"]?\s*\)/g)].map((m) => m[1]);

if (refs.length === 0) {
  console.error("No woff2 @font-face references found in site/assets/fonts.css.");
  process.exit(1);
}

const problems = [];
for (const ref of refs) {
  const file = join(cssDir, ref);
  if (!existsSync(file)) {
    problems.push(`${ref} — referenced by fonts.css but missing on disk`);
  } else if (statSync(file).size === 0) {
    problems.push(`${ref} — file is empty`);
  }
}

if (problems.length) {
  console.error(`Site font guard failed (${problems.length}):`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    "Add the missing woff2 to site/assets/fonts/ or fix the fonts.css url() before deploying.",
  );
  process.exit(1);
}

console.log(`✓ site fonts: ${refs.length} @font-face references all resolve.`);
