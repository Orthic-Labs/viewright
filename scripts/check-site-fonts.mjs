#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const fonts = [
  "Inter-Variable.woff2",
  "JetBrainsMono-Variable.woff2",
  "SourceSerif4-Italic-Variable.woff2",
  "SourceSerif4-Variable.woff2",
];

const root = process.cwd();
const mismatches = [];

function digest(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

for (const font of fonts) {
  const app = join(root, "public", "fonts", font);
  const site = join(root, "site", "assets", "fonts", font);
  if (digest(app) !== digest(site)) mismatches.push(font);
}

if (mismatches.length) {
  console.error(`Font sync check failed: ${mismatches.join(", ")}`);
  console.error("Copy the matching files from public/fonts/ to site/assets/fonts/ before deploying.");
  process.exit(1);
}

console.log("✓ site font copies match public/fonts.");
