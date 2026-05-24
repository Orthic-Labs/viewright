#!/usr/bin/env node
// Detects whether the pinned react-filerobot-image-editor is behind the latest STABLE release on its
// current major line. Detection only — never changes anything.
//
// Why this differs from the EigenPal check: Filerobot is a normal registry dependency (Dependabot
// would see it too), BUT it's intentionally pinned to the React-18 line (4.x). Its npm `latest`
// dist-tag points at a 5.x BETA that requires React 19, so a naive "behind latest" check would always
// fire on noise. So we track the latest *stable* version within the pinned major (4.x), and surface a
// stable next-major (5.x) only as an informational "React-19 migration available" — not as "behind".
//
// Usage:
//   node scripts/check-filerobot-currency.mjs           human summary, exit 0 (CI-safe)
//   node scripts/check-filerobot-currency.mjs --json      machine JSON, exit 0
//   node scripts/check-filerobot-currency.mjs --check      exit 1 if behind on the pinned line

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PKG = "react-filerobot-image-editor";

const args = new Set(process.argv.slice(2));
const asJson = args.has("--json");
const gate = args.has("--check");

/** Compare release versions (ignores prerelease — callers filter those out). -1/0/1. */
function cmpSemver(a, b) {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
  return 0;
}

function pinnedVersion() {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
  const spec = pkg.dependencies?.[PKG] ?? pkg.devDependencies?.[PKG] ?? "";
  return spec.replace(/^[\^~]/, "").trim(); // we pin exact, but tolerate a range prefix
}

function allStableVersions() {
  // execSync (shell) so npm's .cmd shim works on Windows; package name is a fixed literal.
  const out = execSync(`npm view ${PKG} versions --json`, { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "ignore"] });
  const versions = JSON.parse(out);
  return versions.filter((v) => /^\d+\.\d+\.\d+$/.test(v)); // stable only — drop betas/prereleases
}

const pinned = pinnedVersion();
const pinnedMajor = parseInt(pinned.split(".")[0], 10);

let report = { pkg: PKG, pinned, latestInLine: pinned, behind: false, newMajor: null, networkError: null };
try {
  const stable = allStableVersions();
  const inLine = stable.filter((v) => parseInt(v.split(".")[0], 10) === pinnedMajor).sort(cmpSemver);
  const latestInLine = inLine[inLine.length - 1] ?? pinned;
  const overallMax = stable.slice().sort(cmpSemver).pop();
  const newMajor = overallMax && parseInt(overallMax.split(".")[0], 10) > pinnedMajor ? overallMax : null;
  report = {
    pkg: PKG,
    pinned,
    latestInLine,
    behind: cmpSemver(pinned, latestInLine) < 0,
    newMajor, // a stable next-major exists (React-19 migration); informational, NOT "behind"
    networkError: null,
  };
} catch (err) {
  report.networkError = err.message || String(err);
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else if (report.networkError) {
  console.warn(`filerobot-currency: could not reach npm registry (${report.networkError}). Skipping check.`);
} else {
  const flag = report.behind ? "  ⚠ BEHIND" : "  up to date";
  console.log(`${PKG}: pinned ${report.pinned}  latest ${pinnedMajor}.x ${report.latestInLine}${flag}`);
  if (report.behind) {
    console.log(`\n→ A newer ${pinnedMajor}.x is published. Bump the pin in package.json, then pnpm install && pnpm test.`);
  }
  if (report.newMajor) {
    console.log(`  note: ${report.newMajor} (stable) exists on a newer major — needs React 19, so it's a deliberate migration, not auto-tracked.`);
  }
}

process.exit(gate && report.behind ? 1 : 0);
