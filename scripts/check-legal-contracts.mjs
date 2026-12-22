#!/usr/bin/env node
// Executable legal/config contract validator. It reports one machine-readable receipt so the
// subprocess E2E suite can exercise all legal outcomes without a source-only node:test suite.

import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertLegalManifest } from "@rightkit/legal";
import { assertLegalReleaseContract } from "@rightkit/release/legal-contract.mjs";
import { readShippedSource } from "./lib/shared-source.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function read(relative) {
  return readFileSync(path.join(ROOT, relative), "utf8");
}

function expectReject(fn, pattern) {
  try {
    fn();
  } catch (error) {
    if (pattern.test(String(error))) return;
    throw error;
  }
  throw new Error(`Expected rejection matching ${pattern}`);
}

function releaseFixture({ licenseFile } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "viewright-legal-cli-"));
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

async function runChecks() {
  const checks = [];
  const pending = [];
  const check = async (name, fn) => {
    try {
      await fn();
      checks.push({ name, status: "PASS" });
    } catch (error) {
      checks.push({ name, status: "FAIL", error: String(error?.message ?? error) });
    }
  };
  const record = (name, fn) => {
    const promise = check(name, fn);
    pending.push(promise);
    return promise;
  };
  const main = read("src/main.tsx");
  const appRoot = readShippedSource("src/app/AppRoot.tsx");
  const settings = readShippedSource("src/settings/settings.tsx");
  const legalState = readShippedSource("src/state/legal.ts");
  const about = read("src/settings/sections/AboutSection.tsx");
  const tauriConf = JSON.parse(read("src-tauri/tauri.conf.json"));
  const manifest = JSON.parse(read("legal/legal-manifest.json"));
  const releaseConfig = pathToFileURL(path.join(ROOT, "right-release.config.mjs")).href;

  record("acceptance-main-owns-gate", () => {
    if (!/<AppRoot\s*\/>/.test(main) || /\bApp\b[^;]*from ["']@rightkit\/document-workspace["']/.test(main))
      throw new Error("main gate wiring changed");
  });
  record("acceptance-shared-legal-gate", () => {
    if (
      // First run is @rightkit/onboarding; its legal step renders the shared @rightkit/legal-ui gate.
      !/@rightkit\/onboarding/.test(appRoot) ||
      !/<Onboarding\b|_jsx\(Onboarding\b/.test(appRoot) ||
      !/LEGAL_GATE_DOCUMENTS/.test(appRoot) ||
      !/createNativeLegalReceiptPort/.test(appRoot)
    )
      throw new Error("shared legal gate missing");
  });
  record("acceptance-receipt-fields", () => {
    for (const field of [
      "legalAcceptanceVersion",
      "legalAcceptedAt",
      "legalEligibilityBasis",
      "legalMaterialSha256",
    ])
      if (!settings.includes(field)) throw new Error(`missing ${field}`);
    if (/qaLegalOverride|qa-legal/.test(settings)) throw new Error("QA legal bypass present");
  });
  record("acceptance-material-digest", () => {
    if (
      !/materialSha256/i.test(legalState) ||
      !/REQUIRED_LEGAL_ACCEPTANCE_VERSION/.test(legalState)
    )
      throw new Error("material digest gate missing");
  });
  record("acceptance-operative-links", () => {
    for (const route of [
      "license",
      "eula",
      "acceptable-use",
      "product-schedule",
      "privacy",
      "third-party",
    ])
      if (
        !manifest.documents.some((document) =>
          new RegExp(`viewright\\.cc/(?:legal/)?${route}`).test(document.publicUrl ?? ""),
        )
      )
        throw new Error(`missing ${route} link`);
    // About renders every manifest document; a hand-written subset would drift from the manifest.
    if (!/documents=\{LEGAL_ABOUT_LINKS\}|LEGAL_ABOUT_LINKS\.map\(/.test(about)) throw new Error("About does not render LEGAL_ABOUT_LINKS");
  });
  record("acceptance-no-installer-license", () => {
    if ("licenseFile" in tauriConf.bundle) throw new Error("installer licenseFile present");
  });
  record("acceptance-manifest-shape", () => {
    if (
      manifest.schema !== 2 ||
      manifest.suite !== "right-suite-desktop" ||
      manifest.appKey !== "viewright"
    )
      throw new Error("manifest identity changed");
    const roles = manifest.documents.map((document) => document.role).sort();
    const expected = [
      "acceptable_use",
      "eula",
      "license",
      "privacy_notice",
      "product_schedule",
      "third_party_notices",
    ];
    if (JSON.stringify(roles) !== JSON.stringify(expected))
      throw new Error("manifest roles changed");
  });
  record("acceptance-manifest-schema", () => {
    if (JSON.stringify(assertLegalManifest(manifest)) !== JSON.stringify(manifest))
      throw new Error("manifest schema rejection");
  });
  record("acceptance-window-capability", () => {
    const capability = JSON.parse(read("src-tauri/capabilities/default.json"));
    for (const permission of ["core:window:allow-set-size", "core:window:allow-center"])
      if (!capability.permissions.includes(permission)) throw new Error(`missing ${permission}`);
  });

  const valid = releaseFixture();
  try {
    record("release-valid-snapshot", () => {
      const result = assertLegalReleaseContract(valid.root, valid.legal, "viewright", "win");
      if (result.documents.length !== 6) throw new Error("valid snapshot document count changed");
    });
    record("release-rejects-changed-bytes", () => {
      writeFileSync(path.join(valid.root, "legal", "EULA.md"), "changed after approval\n");
      const manifestPath = path.join(valid.root, "legal", "legal-manifest.json");
      expectReject(
        () => assertLegalReleaseContract(valid.root, valid.legal, "viewright", "win"),
        /EULA.*sha-?256/i,
      );
      writeFileSync(manifestPath, readFileSync(manifestPath, "utf8"));
    });
  } finally {
    rmSync(valid.root, { recursive: true, force: true });
  }
  const clickthrough = releaseFixture({ licenseFile: "../legal/EULA.md" });
  try {
    record("release-rejects-installer-clickthrough", () =>
      expectReject(
        () => assertLegalReleaseContract(clickthrough.root, clickthrough.legal, "viewright", "win"),
        /licenseFile must be absent/i,
      ),
    );
  } finally {
    rmSync(clickthrough.root, { recursive: true, force: true });
  }
  const placeholder = releaseFixture();
  try {
    record("release-rejects-placeholder", () => {
      const text = "[COUNSEL: complete before release]\n";
      writeFileSync(path.join(placeholder.root, "legal", "EULA.md"), text);
      placeholder.manifest.documents.find((document) => document.role === "eula").sha256 =
        digest(text);
      writeFileSync(
        path.join(placeholder.root, "legal", "legal-manifest.json"),
        JSON.stringify(placeholder.manifest),
      );
      expectReject(
        () => assertLegalReleaseContract(placeholder.root, placeholder.legal, "viewright", "win"),
        /placeholder|release blocker/i,
      );
    });
  } finally {
    rmSync(placeholder.root, { recursive: true, force: true });
  }
  record("release-production-no-clickthrough", () => {
    if ("licenseFile" in tauriConf.bundle)
      throw new Error("production clickthrough present");
  });
  record("release-production-contract", async () => {
    const config = (await import(releaseConfig)).default;
    const result = assertLegalReleaseContract(ROOT, config.legal, config.app, "win");
    if (result.acceptanceVersion !== "viewright-2026-07-17-v3" || result.documents.length !== 6)
      throw new Error("production release contract changed");
  });

  const licenseHost = read("src-tauri/src/license_host.rs");
  const rustLib = read("src-tauri/src/lib.rs");
  const bridge = readShippedSource("src/state/tauriBridge.ts");
  const updateLicense = read("src/state/updateLicense.ts");
  const licenseBlock = read("src/settings/sections/UpdateLicenseBlock.tsx");
  record("license-native-lifecycle", () => {
    // The shell owns the licence lifecycle, clock and update authorization; the app only
    // configures the client and registers the shell's ten commands.
    for (const [text, markers] of [
      [licenseHost, ["LicenseClientConfig::suite(", "LicenseRequirement::pro()", "license_client("]],
      [rustLib, ["license_host::register"]],
      [updateLicense, ["createLicenseClient", "createNativeUpdateClient"]],
      // The shared section calls refresh, activate and deactivate on the client it is handed.
      [licenseBlock, ["licenseSection({\n        client,", ".status()"]],
    ])
      for (const marker of markers)
        if (!text.includes(marker)) throw new Error(`missing ${marker}`);
    if (/hasProUpdateEntitlement\(license/.test(updateLicense))
      throw new Error("renderer entitlement shortcut present");
  });
  record("license-webview-holds-no-credentials", () => {
    for (const forbidden of [
      "Bearer ",
      "activationToken",
      "signedToken",
      "X-ViewRight-Device",
      "/v1/licenses/",
      "getSecureUpdateLicense",
      "setSecureUpdateLicense",
      "license_lifecycle_snapshot",
      "license_refresh_and_reanchor",
      "secure_update_license",
      "secure_device_id_get_or_create",
    ])
      for (const [name, text] of [
        ["updateLicense.ts", updateLicense],
        ["UpdateLicenseBlock.tsx", licenseBlock],
        ["tauriBridge.ts", bridge],
      ])
        if (text.includes(forbidden)) throw new Error(`${name} still carries ${forbidden}`);
    if (/draftKey|setKey|useState<string>\(""\)/.test(licenseBlock))
      throw new Error("licence key held in renderer state");
    if (/localStorage\.setItem/.test(licenseBlock) || /localStorage\.setItem\([^)]*(?:icense|ey)/.test(updateLicense))
      throw new Error("licence data written to web storage");
  });
  await Promise.all(pending);
  return checks;
}

const checks = await runChecks();
const result = {
  schemaVersion: 1,
  status: checks.every((check) => check.status === "PASS") ? "PASS" : "FAIL",
  caseCount: checks.length,
  checks,
};
if (process.argv.includes("--json")) console.log(JSON.stringify(result));
else console.log(`${result.status}: ${result.caseCount} legal contract checks`);
if (result.status !== "PASS") process.exitCode = 1;
