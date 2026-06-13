#!/usr/bin/env node
// Mint a ViewRight update-access license key into the LICENSES KV namespace.
//
// Usage:
//   node scripts/mint-license.mjs --tier personal  --email a@b.com
//   node scripts/mint-license.mjs --tier household --email a@b.com --updates-until 2028-06-13
//   node scripts/mint-license.mjs --tier personal  --key VR-ABCD-EF12-3456   (use a specific key)
//   node scripts/mint-license.mjs --tier personal  --dry-run                 (print, do not write)
//
// Tiers:   personal -> 2 devices,  household -> 5 devices
// updates: omit for LIFETIME (updatesUntil = null); pass an ISO date to cap the update window.
//
// Requires wrangler auth (the same login used to deploy). Account + namespace are pinned below.

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ACCOUNT_ID = "03ae77ccd7a07bcbb2dcfde47fa7ba3a";
const KV_NAMESPACE_ID = "a5e9caf0b946436e9713f4f416226f82"; // binding: LICENSES
const SEATS = { personal: 2, household: 5 };
// Unambiguous alphabet (no 0/O/1/I) for hand-typable keys.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function arg(name, fallback = undefined) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

function group(n) {
  const bytes = randomBytes(n);
  let out = "";
  for (let i = 0; i < n; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

function generateKey() {
  return `VR-${group(4)}-${group(4)}-${group(4)}`;
}

const tier = String(arg("tier", "personal")).toLowerCase();
if (!SEATS[tier]) {
  console.error(`Unknown tier "${tier}". Use: personal | household`);
  process.exit(1);
}
const dryRun = arg("dry-run", false) === true;
const email = typeof arg("email") === "string" ? arg("email") : undefined;
const updatesUntilArg = arg("updates-until");
const updatesUntil =
  typeof updatesUntilArg === "string" ? new Date(updatesUntilArg).toISOString() : null; // null = lifetime
const key = typeof arg("key") === "string" ? String(arg("key")).toUpperCase() : generateKey();

const record = {
  licenseId: "lic_" + randomBytes(8).toString("hex"),
  tier,
  seats: SEATS[tier],
  updatesUntil,
  email,
  createdAt: new Date().toISOString(),
  revoked: false,
  devices: [],
};

const kvKey = `key:${key}`;
const value = JSON.stringify(record);

console.log("─".repeat(60));
console.log(`License key : ${key}`);
console.log(`Tier        : ${tier} (${record.seats} devices)`);
console.log(`Updates     : ${updatesUntil ? `until ${updatesUntil}` : "LIFETIME"}`);
console.log(`Email       : ${email ?? "(none)"}`);
console.log(`licenseId   : ${record.licenseId}`);
console.log("─".repeat(60));

if (dryRun) {
  console.log("[dry-run] KV write skipped. Record:");
  console.log(value);
  process.exit(0);
}

// Write the value via a temp file (--path) so shell quoting never mangles the JSON.
const tmp = join(tmpdir(), `vr-license-${record.licenseId}.json`);
writeFileSync(tmp, value, "utf8");
try {
  execFileSync(
    "npx",
    ["--yes", "wrangler@4", "kv", "key", "put", kvKey, "--path", tmp, "--namespace-id", KV_NAMESPACE_ID, "--remote"],
    { stdio: "inherit", shell: true, env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID } },
  );
  console.log(`\n✓ Minted ${key} — give this key to the buyer; they enter it in Settings ▸ Updates.`);
} catch (err) {
  console.error(`\n✗ KV write failed: ${err.message}`);
  process.exit(1);
}
finally {
  try {
    unlinkSync(tmp);
  } catch {
    /* ignore */
  }
}
