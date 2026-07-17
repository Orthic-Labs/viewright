import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assertLegalManifest } from "@rightkit/legal";

const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");
const appRoot = await readFile(new URL("../src/app/AppRoot.tsx", import.meta.url), "utf8");
const settings = await readFile(new URL("../src/settings/settings.tsx", import.meta.url), "utf8");
const legalState = await readFile(new URL("../src/state/legal.ts", import.meta.url), "utf8");
const about = await readFile(new URL("../src/settings/sections/AboutSection.tsx", import.meta.url), "utf8");
const tauriConf = JSON.parse(
  await readFile(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"),
);
const manifest = JSON.parse(await readFile(new URL("../legal/legal-manifest.json", import.meta.url), "utf8"));

// Adrian's decision (2026-07-17): the in-app legal gate is the ONLY EULA acceptance surface — it
// supersedes the earlier "installer EULA is the sole surface, no in-app gate" architecture these
// tests used to lock. See scripts/test-legal-release-gate.mjs for the installer-side half of this
// (no Windows licenseFile, no macOS DMG SLA).

test("main.tsx renders AppRoot, which owns the gate/app decision — not a bare App shell", () => {
  assert.match(main, /<AppRoot\s*\/>/);
  assert.doesNotMatch(main, /from ["']\.\/app\/App["']/, "main.tsx must not import the App shell directly");
});

test("AppRoot renders the shared Right Suite legal gate and gates it on settings", () => {
  assert.match(appRoot, /from ["']@rightkit\/legal-ui["']/);
  assert.match(appRoot, /<LegalGate\b/);
  assert.match(appRoot, /legalAcceptanceCurrent/);
});

test("settings carry the app-level legal acceptance receipt (no QA bypass)", () => {
  assert.match(settings, /legalAcceptanceVersion/);
  assert.match(settings, /legalAcceptedAt/);
  assert.match(settings, /legalEligibilityBasis/);
  assert.match(settings, /legalMaterialSha256/);
  assert.doesNotMatch(settings, /qaLegalOverride|qa-legal/);
});

test("src/state/legal.ts gates on the material-document digest, not the whole manifest hash", () => {
  assert.match(legalState, /materialSha256/i);
  assert.match(legalState, /REQUIRED_LEGAL_ACCEPTANCE_VERSION/);
});

test("About still exposes every operative legal document as a permanent link", () => {
  for (const route of ["license", "eula", "acceptable-use", "product-schedule", "privacy", "third-party"]) {
    assert.match(about, new RegExp(`viewright\\.cc/(?:legal/)?${route}`));
  }
});

test("Windows NSIS carries no installer license clickthrough (gate-only EULA surface)", () => {
  assert.equal("licenseFile" in tauriConf.bundle, false);
});

test("the legal manifest is internally consistent with the acceptance contract", () => {
  assert.equal(manifest.schema, 2);
  assert.equal(manifest.suite, "right-suite-desktop");
  assert.equal(manifest.appKey, "viewright");
  assert.equal("freeWorkerMaximum" in manifest, false, "the retired Worker-threshold field must not return");
  assert.equal("paidWorkerMinimum" in manifest, false, "the retired Worker-threshold field must not return");
  const roles = manifest.documents.map((document) => document.role).sort();
  assert.deepEqual(roles, [
    "acceptable_use",
    "eula",
    "license",
    "privacy_notice",
    "product_schedule",
    "third_party_notices",
  ]);
});

test("the legal manifest validates against the published @rightkit/legal schema-2 contract", () => {
  assert.deepEqual(assertLegalManifest(manifest), manifest);
});
