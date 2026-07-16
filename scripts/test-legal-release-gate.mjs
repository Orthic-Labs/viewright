import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertLegalReleaseContract } from "@rightkit/release/legal-contract.mjs";

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function fixture() {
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
  writeFileSync(path.join(legalDir, "legal-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(
    path.join(tauriDir, "tauri.conf.json"),
    JSON.stringify({ bundle: { licenseFile: "../legal/EULA.md" } }),
  );
  return {
    root,
    legal: { manifest: "legal/legal-manifest.json", tauriConfig: "src-tauri/tauri.conf.json" },
    manifest,
  };
}

test("accepts a complete hash-bound ViewRight fixture snapshot and exact installer EULA", () => {
  const { root, legal } = fixture();
  const result = assertLegalReleaseContract(root, legal, "viewright", "win");
  assert.equal(result.appKey, "viewright");
  assert.equal(result.documents.length, 6);
});

test("rejects changed legal bytes", () => {
  const { root, legal } = fixture();
  writeFileSync(path.join(root, "legal", "EULA.md"), "changed after approval\n");
  assert.throws(() => assertLegalReleaseContract(root, legal, "viewright", "win"), /EULA\.md.*sha-?256/i);
});

test("rejects a non-EULA installer clickthrough", () => {
  const { root, legal } = fixture();
  writeFileSync(
    path.join(root, "src-tauri", "tauri.conf.json"),
    JSON.stringify({ bundle: { licenseFile: "../legal/LICENSE.md" } }),
  );
  assert.throws(() => assertLegalReleaseContract(root, legal, "viewright", "win"), /licenseFile.*EULA/i);
});

test("rejects unresolved release placeholders", () => {
  const { root, legal, manifest } = fixture();
  const text = "[COUNSEL: complete before release]\n";
  writeFileSync(path.join(root, "legal", "EULA.md"), text);
  manifest.documents.find((document) => document.role === "eula").sha256 = digest(text);
  writeFileSync(path.join(root, "legal", "legal-manifest.json"), JSON.stringify(manifest));
  assert.throws(() => assertLegalReleaseContract(root, legal, "viewright", "win"), /placeholder|release blocker/i);
});

test("the real ViewRight legal snapshot passes the installed release-gate contract", async () => {
  const configModule = await import(pathToFileURL(path.join(APP_ROOT, "right-release.config.mjs")).href);
  const config = configModule.default;
  assert.ok(config.legal, "right-release.config.mjs must declare a legal block");
  const result = assertLegalReleaseContract(APP_ROOT, config.legal, config.app, "win");
  assert.equal(result.appKey, "viewright");
  assert.equal(result.acceptanceVersion, "viewright-2026-07-17-v3");
  assert.equal(result.documents.length, 6);
});
