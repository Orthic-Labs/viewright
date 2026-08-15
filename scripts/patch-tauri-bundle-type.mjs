#!/usr/bin/env node
// Delegates to @rightkit/release, which owns the Tauri bundle-marker contract
// (right-release re-runs the same step before signing). The engine version is
// idempotent: an EXE already carrying the NSIS marker reports `alreadyPatched`
// instead of failing, so this hook and the release pipeline compose cleanly.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { patchTauriBundleType } from "@rightkit/release/tauri-bundle-marker.mjs";

export function patchTauriBundleTypeForNsis(path) {
  return patchTauriBundleType(path, { bundle: "nsis" });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const path = process.argv[2];
  if (!path) throw new Error("usage: node scripts/patch-tauri-bundle-type.mjs <viewright.exe>");
  console.error(JSON.stringify(patchTauriBundleTypeForNsis(resolve(path))));
}
