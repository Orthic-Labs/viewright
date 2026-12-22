import legalContract from "../generated/legal-contract.json";
import legalManifest from "../../legal/legal-manifest.json";
import {
  acceptanceDeclaration,
  isCanonicalUtcTimestamp,
  type LegalManifest,
} from "@rightkit/legal/browser";
import { manifestGateDocuments } from "@rightkit/legal-ui";
import type {
  HistoricalLegalReceipt,
  LegalAcceptanceRecord,
  SettingsBackend,
  SettingsSnapshot,
  SettingsValues,
} from "@rightkit/onboarding";
import { logError } from "./diagnostics";

export const REQUIRED_LEGAL_ACCEPTANCE_VERSION = legalContract.acceptanceVersion;
export const LEGAL_MATERIAL_SHA256 = legalContract.materialSha256;

/** The document set the gate declares to the native receipt service (id, role, version, sha256,
 *  treatment, material, in manifest order). `src-tauri/src/legal_host.rs` builds the same list. */
export const LEGAL_RECEIPT_DOCUMENTS = acceptanceDeclaration(
  legalManifest as unknown as LegalManifest,
).documents;

// The manifest's suite-wide document titles ("Right Suite Desktop License v1.0
// Ownership Notice") are too long for the gate's compact document list — these
// three roles get a short display title instead. product_schedule and
// privacy_notice already carry ViewRight-specific titles in the manifest
// ("ViewRight Product Schedule" / "ViewRight Privacy Notice"), so those pass
// through unchanged.
const GATE_DOCUMENT_SHORT_TITLES: Partial<Record<string, string>> = {
  license: "License",
  eula: "End User License Agreement",
  acceptable_use: "Acceptable Use Policy",
};

/**
 * The checkout-role documents shown on the first-run/re-acceptance gate: every
 * manifest document EXCEPT third_party_notices (a build-provenance appendix —
 * not something a user agrees to at first run). Titles/URLs are sourced from
 * legal-manifest.json, never hardcoded, so a publicUrl change (e.g. VR's
 * privacy_notice lives at /privacy/, not /legal/privacy/) or a title change
 * propagates automatically instead of drifting out of sync with the gate.
 */
export const LEGAL_GATE_DOCUMENTS = manifestGateDocuments(legalManifest, {
  shortTitles: GATE_DOCUMENT_SHORT_TITLES,
  excludeRoles: ["third_party_notices"],
});

/** Permanent legal links in Settings. Each manifest document declares a public URL. */
export const LEGAL_ABOUT_LINKS = manifestGateDocuments(legalManifest, {
  shortTitles: {
    license: "Ownership Notice",
    eula: "EULA",
    acceptable_use: "Acceptable Use",
    product_schedule: "Product Schedule",
    privacy_notice: "Privacy",
    third_party_notices: "Third-party Notices",
  },
}).flatMap(({ title, url }) => (url === undefined ? [] : [{ title, url }]));

/** True only when the native receipt is current: the acceptance version and material-document hash
 *  match the generated contract (src/generated/legal-contract.json, synced from legal-manifest.json
 *  by scripts/sync-legal-acceptance-contract.mjs) and the time is a canonical UTC instant. The
 *  native service filters the same way; this is the renderer's own check of what it was told. */
export function legalRecordCurrent(
  record: LegalAcceptanceRecord | HistoricalLegalReceipt | null | undefined,
): record is LegalAcceptanceRecord {
  return (
    !!record &&
    !("current" in record) &&
    record.version === REQUIRED_LEGAL_ACCEPTANCE_VERSION &&
    record.documentsHash === LEGAL_MATERIAL_SHA256 &&
    isCanonicalUtcTimestamp(record.acceptedAt)
  );
}

const ONBOARDING_STORE_KEY = "vr.onboarding.v1";

/**
 * Backing store for onboarding's own progress record (`onboarding.state`). The legal receipt is NOT
 * kept here: the native receipt service owns it and it reaches onboarding through `legalReceipt`.
 * A storage failure throws so the gate surfaces it instead of silently dropping progress.
 */
export function createOnboardingSettingsBackend(): SettingsBackend {
  let revision = 0;
  const read = (): SettingsValues => {
    const raw = localStorage.getItem(ONBOARDING_STORE_KEY);
    if (!raw) return {};
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      logError("onboarding:progress-unreadable");
      return {};
    }
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as SettingsValues)
      : {};
  };
  const snapshot = (values: SettingsValues): SettingsSnapshot => ({ values, revision });
  return {
    async load() {
      return snapshot(read());
    },
    async patch(patch) {
      const values = { ...read(), ...patch };
      localStorage.setItem(ONBOARDING_STORE_KEY, JSON.stringify(values));
      revision += 1;
      return snapshot(values);
    },
  };
}
