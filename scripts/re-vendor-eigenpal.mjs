#!/usr/bin/env node
// Re-vendors the @eigenpal/docx-editor packages from npm at a chosen version, as a MATCHED SET.
//
// Why a script (and why it's safe): EigenPal versions every package in lockstep, and the npm
// tarballs ship the PREBUILT `dist/` — so adopting an upstream fix is "re-pull the matched
// tarballs", NOT "rebuild from source". We never build their toolchain because we never modify
// their code; we only consume the version they already built. This keeps the offline/reproducible
// vendored tree while making upgrades a one-command, human-gated action.
//
// Usage:
//   node scripts/re-vendor-eigenpal.mjs <version>            dry-run: print the plan, change nothing
//   node scripts/re-vendor-eigenpal.mjs <version> --apply    replace vendor/docx-editor/packages/*
//   node scripts/re-vendor-eigenpal.mjs latest --apply       adopt the current `latest` dist-tag
//
// After --apply:  pnpm install && pnpm test, review core's CHANGELOG, eyeball a real Word doc.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = ["core", "react", "i18n", "agents"]; // the full matched set (react pulls the other 3)
const VENDOR_DIR = join(REPO_ROOT, "vendor", "docx-editor", "packages");
const REQUIRED_REACT_BRIDGE = [
  "DocxHostToolbarContext",
  "renderToolbar",
  "onEditorViewReady",
  "disableFindReplaceShortcuts",
  "showOutline",
];

const [versionArg, ...rest] = process.argv.slice(2);
const apply = rest.includes("--apply");

if (!versionArg) {
  console.error("usage: node scripts/re-vendor-eigenpal.mjs <version|latest> [--apply]");
  process.exit(2);
}

function runFile(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...opts,
  });
}

function npm(args, opts = {}) {
  return runFile(process.platform === "win32" ? "npm.cmd" : "npm", args, opts);
}

function tar(args, opts = {}) {
  return runFile("tar", args, opts);
}

// Resolve `latest` to a concrete version so the whole set is pinned to the same number.
let version = versionArg;
if (version === "latest") {
  version = npm(["view", "@eigenpal/docx-editor-core", "dist-tags.latest"]).trim();
  console.log(`Resolved latest → ${version}`);
}

const currentVendored = JSON.parse(
  readFileSync(join(VENDOR_DIR, "core", "package.json"), "utf8"),
).version;

console.log(`Re-vendor plan: @eigenpal/docx-editor-{${PACKAGES.join(",")}}`);
console.log(`  ${currentVendored}  →  ${version}`);
console.log(`  target: ${VENDOR_DIR}`);
if (!apply) {
  console.log("\nDry run — nothing changed. Re-run with --apply to execute.");
  process.exit(0);
}

const work = mkdtempSync(join(tmpdir(), "eigenpal-revendor-"));
const staged = new Map();
try {
  for (const pkg of PACKAGES) {
    const spec = `@eigenpal/docx-editor-${pkg}@${version}`;
    console.log(`\n• ${spec}`);

    // npm pack --json prints the tarball metadata, including its filename.
    const meta = JSON.parse(npm(["pack", spec, "--json", "--pack-destination", work]));
    const tarball = join(work, meta[0].filename);

    // Extract into work/<pkg>/ — every npm tarball roots at a "package/" dir. tar ships on
    // Windows 10+/11 and all CI runners, and handles .tgz.
    const extractDir = join(work, pkg);
    tar(["-xzf", tarball, "-C", work]);
    // tar extracts to work/package — move it aside per-pkg to avoid collisions across the loop.
    const extractedPkgRoot = join(work, "package");
    cpSync(extractedPkgRoot, extractDir, { recursive: true });
    rmSync(extractedPkgRoot, { recursive: true, force: true });

    // Defensive: the published tarball MUST contain prebuilt dist/. If a future release ever
    // publishes source-only, fail loudly rather than vendoring an unusable tree.
    if (!existsSync(join(extractDir, "dist"))) {
      throw new Error(
        `${spec} tarball has no dist/ — published source-only? Aborting before touching vendor/.`,
      );
    }

    // Published tarballs intentionally contain only dist/. ViewRight's React adapter is a source
    // fork (the app imports src/viewright.ts directly), so carry its source overlay forward
    // instead of silently deleting the host bridge and local patches.
    const currentDir = join(VENDOR_DIR, pkg);
    const currentSrc = join(currentDir, "src");
    if (existsSync(currentSrc)) cpSync(currentSrc, join(extractDir, "src"), { recursive: true });

    if (pkg === "react") {
      // The published React dist does not include ViewRight's host-owned toolbar bridge. Keep the
      // already-built local dist alongside its source overlay until that bridge is upstreamed.
      const currentDist = join(currentDir, "dist");
      if (existsSync(currentDist)) {
        rmSync(join(extractDir, "dist"), { recursive: true, force: true });
        cpSync(currentDist, join(extractDir, "dist"), { recursive: true });
        console.log("  retained local React dist overlay (ViewRight host bridge)");
      }
    }

    if (pkg === "react") {
      const adapterPath = join(extractDir, "src", "components", "DocxEditor.tsx");
      const adapter = existsSync(adapterPath) ? readFileSync(adapterPath, "utf8") : "";
      const missing = REQUIRED_REACT_BRIDGE.filter((needle) => !adapter.includes(needle));
      if (missing.length) {
        throw new Error(
          `${spec} overlay is missing ViewRight's DOCX host bridge (${missing.join(", ")}). Aborting before touching vendor/. Port the bridge patch onto the new adapter first, then rerun the script.`,
        );
      }
    }

    staged.set(pkg, extractDir);
    console.log(`  staged → ${extractDir}`);
  }

  // All downloads, overlays, and bridge checks complete before touching vendor/. Replacement is
  // rollback-protected so a copy failure cannot leave a partially updated matched set.
  const backup = mkdtempSync(join(VENDOR_DIR, ".eigenpal-backup-"));
  const moved = [];
  const installed = [];
  try {
    for (const pkg of PACKAGES) {
      renameSync(join(VENDOR_DIR, pkg), join(backup, pkg));
      moved.push(pkg);
    }
    for (const pkg of PACKAGES) {
      const dest = join(VENDOR_DIR, pkg);
      cpSync(staged.get(pkg), dest, { recursive: true });
      installed.push(pkg);
      console.log(`  vendored → ${dest}`);
    }
    rmSync(backup, { recursive: true, force: true });
  } catch (error) {
    for (const pkg of installed) {
      const dest = join(VENDOR_DIR, pkg);
      if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
    }
    for (const pkg of moved) renameSync(join(backup, pkg), join(VENDOR_DIR, pkg));
    rmSync(backup, { recursive: true, force: true });
    throw error;
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(`\nDone. All ${PACKAGES.length} packages re-vendored at ${version}.`);
console.log("Next (human-gated):");
console.log("  1. pnpm install          # relink the file: deps, refresh the lockfile");
console.log(
  "  2. pnpm test             # guard tests catch dropped props / un-deduped ProseMirror",
);
console.log(
  "  3. review vendor/docx-editor/packages/core/CHANGELOG.md for parser/serializer changes",
);
console.log("  4. open a real Word doc in the app and verify round-trip + find before shipping");
