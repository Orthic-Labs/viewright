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
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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

    if (pkg === "react") {
      const adapterPath = join(extractDir, "src", "components", "DocxEditor.tsx");
      const adapter = existsSync(adapterPath) ? readFileSync(adapterPath, "utf8") : "";
      const missing = REQUIRED_REACT_BRIDGE.filter((needle) => !adapter.includes(needle));
      if (missing.length) {
        throw new Error(
          `${spec} is missing ViewRight's DOCX host bridge (${missing.join(", ")}). Aborting before touching vendor/. Port the bridge patch onto the new adapter first.`,
        );
      }
    }

    // Replace the vendored package tree wholesale.
    const dest = join(VENDOR_DIR, pkg);
    rmSync(dest, { recursive: true, force: true });
    cpSync(extractDir, dest, { recursive: true });
    console.log(`  vendored → ${dest}`);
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
