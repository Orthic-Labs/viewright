import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertLegalReleaseContract } from "@rightkit/release/legal-contract.mjs";

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

// Adrian's decision (2026-07-17): the in-app legal gate (src/app/AppRoot.tsx, wired via the shared
// @rightkit/legal-ui LegalGate) is the ONLY EULA acceptance surface for every Right Suite desktop
// app — no duplicate installer clickthrough. The published @rightkit/release legal-contract.mjs was
// updated (0.2.28) to match: it now REJECTS a Windows installer bundle.licenseFile outright ("must
// be absent: the in-app legal gate is the only assent surface, and an installer license page
// duplicates it without recording acceptance") instead of requiring one. This fixture mirrors that.
function fixture({ licenseFile } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "viewright-legal-"));
  const legalDir = path.join(root, "legal");
  const tauriDir = path.join(root, "src-tauri");
  mkdirSync(legalDir, { recursive: true });
  mkdirSync(tauriDir, { recursive: true });
  const documents = [
    ["license", "LICENSE.md", "Ownership notice\n", "agree", true],
    ["eula", "EULA.md", "End user license agreement\n", "agree", true],
    ["acceptable_use", "ACCEPTABLE_USE.md", "Acceptable use\n", "agree", true],
    ["product_schedule", "PRODUCT_SCHEDULE.md", "Product schedule\n", "agree", true],
    ["privacy_notice", "PRIVACY_NOTICE.md", "Privacy notice\n", "acknowledge", false],
    [
      "third_party_notices",
      "THIRD_PARTY_NOTICES.md",
      "Build provenance: fixture; inputs: Cargo.lock=abc pnpm-lock=def; generated-by=fixture\n",
      "notice",
      false,
    ],
  ];
  for (const [, file, bytes] of documents) writeFileSync(path.join(legalDir, file), bytes);
  const manifest = {
    schema: 2,
    suite: "right-suite-desktop",
    appKey: "viewright",
    productName: "ViewRight",
    licensor: "Damned Ventures LLC",
    effectiveDate: "2026-07-16",
    acceptanceVersion: "viewright-test-v1",
    documents: documents.map(([role, file, bytes, treatment, material]) => ({
      id: `viewright-${role}`,
      role,
      title: role,
      version: "1.0",
      path: file,
      sha256: digest(bytes),
      publicUrl: `https://viewright.cc/legal/${role}/`,
      treatment,
      material,
    })),
  };
  writeFileSync(
    path.join(legalDir, "legal-manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  writeFileSync(
    path.join(tauriDir, "tauri.conf.json"),
    JSON.stringify({ bundle: licenseFile ? { licenseFile } : {} }),
  );
  return {
    root,
    legal: { manifest: "legal/legal-manifest.json", tauriConfig: "src-tauri/tauri.conf.json" },
    manifest,
  };
}

test("accepts a complete hash-bound ViewRight fixture snapshot with no installer licenseFile", () => {
  const { root, legal } = fixture();
  const result = assertLegalReleaseContract(root, legal, "viewright", "win");
  assert.equal(result.appKey, "viewright");
  assert.equal(result.documents.length, 6);
});

test("rejects changed legal bytes", () => {
  const { root, legal } = fixture();
  writeFileSync(path.join(root, "legal", "EULA.md"), "changed after approval\n");
  assert.throws(
    () => assertLegalReleaseContract(root, legal, "viewright", "win"),
    /EULA\.md.*sha-?256/i,
  );
});

test("rejects ANY installer license clickthrough — even one pointing at the exact snapshot EULA — because the in-app gate is the sole assent surface", () => {
  const { root, legal } = fixture({ licenseFile: "../legal/EULA.md" });
  assert.throws(
    () => assertLegalReleaseContract(root, legal, "viewright", "win"),
    /licenseFile must be absent/i,
  );
});

test("rejects unresolved release placeholders", () => {
  const { root, legal, manifest } = fixture();
  const text = "[COUNSEL: complete before release]\n";
  writeFileSync(path.join(root, "legal", "EULA.md"), text);
  manifest.documents.find((document) => document.role === "eula").sha256 = digest(text);
  writeFileSync(path.join(root, "legal", "legal-manifest.json"), JSON.stringify(manifest));
  assert.throws(
    () => assertLegalReleaseContract(root, legal, "viewright", "win"),
    /placeholder|release blocker/i,
  );
});

test("ViewRight's own release config carries no installer EULA clickthrough on either platform", async () => {
  const tauriConf = JSON.parse(
    await readFile(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"),
  );
  assert.equal(
    "licenseFile" in tauriConf.bundle,
    false,
    "Windows NSIS must not show a license page",
  );
  const macBuildScript = await readFile(
    new URL("../scripts/build-mac-notarized.sh", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(macBuildScript, /--eula/i, "the macOS DMG must not carry an SLA resource");
});

test("the real ViewRight legal snapshot passes the installed release-gate contract (in-app-gate-only architecture)", async () => {
  const configModule = await import(
    pathToFileURL(path.join(APP_ROOT, "right-release.config.mjs")).href
  );
  const config = configModule.default;
  assert.ok(config.legal, "right-release.config.mjs must declare a legal block");
  const result = assertLegalReleaseContract(APP_ROOT, config.legal, config.app, "win");
  assert.equal(result.appKey, "viewright");
  assert.equal(result.acceptanceVersion, "viewright-2026-07-17-v3");
  assert.equal(result.documents.length, 6);
});
