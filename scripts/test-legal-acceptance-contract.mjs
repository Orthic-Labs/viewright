import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { assertLegalManifest } from "@rightkit/legal";

const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");
const settings = await readFile(new URL("../src/settings/settings.tsx", import.meta.url), "utf8");
const about = await readFile(new URL("../src/settings/sections/AboutSection.tsx", import.meta.url), "utf8");
const manifest = JSON.parse(await readFile(new URL("../legal/legal-manifest.json", import.meta.url), "utf8"));

test("the document workspace launches directly after installer EULA acceptance", () => {
  assert.doesNotMatch(main, /LegalGate|LegalAcceptance/);
  assert.match(main, /<App\s*\/>/);
});

test("no in-app legal-acceptance gate remains", async () => {
  for (const path of [
    "../src/app/LegalGate.tsx",
    "../src/app/LegalGate.test.tsx",
    "../src/app/LegalAcceptance.tsx",
    "../src/state/legal.ts",
  ]) {
    await assert.rejects(access(new URL(path, import.meta.url)), { code: "ENOENT" });
  }
});

test("settings contain no app-level legal acceptance receipt or QA bypass", () => {
  assert.doesNotMatch(settings, /legalAcceptance|legalAcceptedAt|legalEligibilityBasis|legalManifestSha256/);
  assert.doesNotMatch(settings, /qaLegalOverride|qa-legal/);
});

test("About exposes every operative legal document", () => {
  for (const route of ["license", "eula", "acceptable-use", "product-schedule", "privacy", "third-party"]) {
    assert.match(about, new RegExp(`viewright\\.cc/(?:legal/)?${route}`));
  }
  assert.doesNotMatch(about, /legalAcceptanceVersion|Accepted:/);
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
