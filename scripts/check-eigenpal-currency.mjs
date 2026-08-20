#!/usr/bin/env node
// Detects whether the vendored legacy @eigenpal/docx-editor packages are behind npm `latest`,
// and reports the current official successor namespace. Detection only — it never changes anything.
// Adoption is a deliberate human step
// via scripts/re-vendor-eigenpal.mjs.
//
// Why this exists: the `pnpm.overrides` in package.json pin EigenPal to `file:./vendor/...`,
// which BLINDS Dependabot/Renovate (they track registry ranges, but the override masks the
// registry). Without this check, "are we behind?" is answered only by someone remembering to
// look — the exact failure mode we refuse to live with.
//
// Usage:
//   node scripts/check-eigenpal-currency.mjs           human summary, always exit 0 (CI-safe)
//   node scripts/check-eigenpal-currency.mjs --json     machine JSON, always exit 0
//   node scripts/check-eigenpal-currency.mjs --check     exit 1 if behind (for gating jobs)
//
// Only legacy `core` and `react` are gated: those are the packages ViewRight actually imports.
// `core` is the compat-critical one (OOXML parser/serializer/layout/ProseMirror schema);
// `react` is the adapter whose public props our toolbar/find/outline architecture depends on.
// `agents`/`i18n` move in lockstep but are noise for us, so we don't gate on them.

// The upstream public packages moved to @docx-editor.dev in 2.x. We report that line for
// migration planning, but its availability must never turn the legacy vendor check red: moving
// namespaces is an API/license/fidelity decision, not an automatic dependency bump.
const SUCCESSOR = ["core", "react"];

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TRACKED = ["core", "react"];

const args = new Set(process.argv.slice(2));
const asJson = args.has("--json");
const gate = args.has("--check");

/** Compare two semver strings. Returns -1 if a<b, 0 if equal, 1 if a>b. Prerelease ranks below its release. */
function cmpSemver(a, b) {
  const parse = (v) => {
    const [core, pre = ""] = String(v).split("-", 2);
    const nums = core.split(".").map((n) => Number.parseInt(n, 10) || 0);
    return { nums, pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((pa.nums[i] || 0) !== (pb.nums[i] || 0))
      return (pa.nums[i] || 0) < (pb.nums[i] || 0) ? -1 : 1;
  }
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1; // release > prerelease
  if (!pb.pre) return -1;
  return pa.pre < pb.pre ? -1 : 1;
}

function vendoredVersion(pkg) {
  const p = join(REPO_ROOT, "vendor", "docx-editor", "packages", pkg, "package.json");
  return JSON.parse(readFileSync(p, "utf8")).version;
}

function latestVersion(name) {
  // `latest` dist-tag, not the newest of all tags — avoids chasing prereleases/betas.
  const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
  const out = execFileSync(npmBin, ["view", name, "dist-tags.latest"], {
    encoding: "utf8",
    timeout: 30_000,
    stdio: ["ignore", "pipe", "ignore"],
  });
  return out.trim();
}

const report = [];
let anyBehind = false;
let networkError = null;

for (const pkg of TRACKED) {
  const vendored = vendoredVersion(pkg);
  let latest = null;
  try {
    latest = latestVersion(`@eigenpal/docx-editor-${pkg}`);
  } catch (err) {
    networkError = err.message || String(err);
    continue;
  }
  const behind = cmpSemver(vendored, latest) < 0;
  if (behind) anyBehind = true;
  report.push({ pkg: `@eigenpal/docx-editor-${pkg}`, vendored, latest, behind });
}

const successor = [];
for (const pkg of SUCCESSOR) {
  try {
    const name = `@docx-editor.dev/${pkg}`;
    successor.push({ pkg: name, latest: latestVersion(name) });
  } catch (err) {
    networkError ??= err.message || String(err);
  }
}

if (asJson) {
  console.log(
    JSON.stringify({ behind: anyBehind, networkError, packages: report, successor }, null, 2),
  );
} else if (networkError && report.length === 0) {
  console.warn(
    `eigenpal-currency: could not reach npm registry (${networkError}). Skipping check.`,
  );
} else {
  console.log("EigenPal vendored-vs-latest:");
  for (const r of report) {
    const flag = r.behind ? "  ⚠ BEHIND" : "  up to date";
    console.log(
      `  ${r.pkg.padEnd(34)} vendored ${r.vendored.padEnd(10)} latest ${r.latest.padEnd(10)}${flag}`,
    );
  }
  if (successor.length) {
    console.log("Official successor namespace (informational; not an automatic migration):");
    for (const r of successor) console.log(`  ${r.pkg.padEnd(34)} latest ${r.latest}`);
  }
  if (networkError) console.warn(`  (note: some packages skipped — ${networkError})`);
  if (anyBehind) {
    console.log("");
    console.log(
      "→ A newer EigenPal is published. Review core's changelog, then adopt the matched set:",
    );
    console.log("    node scripts/re-vendor-eigenpal.mjs <version>        # dry-run plan");
    console.log("    node scripts/re-vendor-eigenpal.mjs <version> --apply");
    console.log("  Then: pnpm install && pnpm test, and eyeball a real Word doc before shipping.");
  }
}

// Detection never breaks CI unless explicitly asked to gate.
process.exit(gate && anyBehind ? 1 : 0);
