import legalContract from "../generated/legal-contract.json";
import legalManifest from "../../legal/legal-manifest.json";
import {
  acceptanceDeclaration,
  isCanonicalUtcTimestamp,
  type LegalManifest,
} from "@rightkit/legal";
import type {
  LegalAcceptanceRecord,
  SettingsBackend,
  SettingsSnapshot,
  SettingsValues,
} from "@rightkit/onboarding";
import type { Settings } from "../settings/settings";

export const REQUIRED_LEGAL_ACCEPTANCE_VERSION = legalContract.acceptanceVersion;
export const LEGAL_MATERIAL_SHA256 = legalContract.materialSha256;

/** The document set the gate declares to the native receipt service (id, role, version, sha256,
 *  treatment, material, in manifest order). `src-tauri/src/legal_host.rs` builds the same list. */
export const LEGAL_RECEIPT_DOCUMENTS = acceptanceDeclaration(
  legalManifest as unknown as LegalManifest,
).documents;

export type LegalEligibilityBasis = NonNullable<Settings["legalEligibilityBasis"]>;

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
export interface LegalGateDocumentLink {
  title: string;
  url: string;
}

function manifestLinks(
  shortTitles: Partial<Record<string, string>>,
  excludeRoles: string[] = [],
): LegalGateDocumentLink[] {
  return legalManifest.documents
    .filter((document) => !excludeRoles.includes(document.role))
    .map((document) => ({
      title: shortTitles[document.role] ?? document.title,
      url: document.publicUrl,
    }));
}

export const LEGAL_GATE_DOCUMENTS: LegalGateDocumentLink[] = manifestLinks(
  GATE_DOCUMENT_SHORT_TITLES,
  ["third_party_notices"],
);

/** Permanent legal links in Settings → About: every manifest document, with About's short names. */
export const LEGAL_ABOUT_LINKS: LegalGateDocumentLink[] = manifestLinks({
  license: "Ownership Notice",
  eula: "EULA",
  acceptable_use: "Acceptable Use",
  product_schedule: "Product Schedule",
  privacy_notice: "Privacy",
  third_party_notices: "Third-party Notices",
});

/** True only when the native receipt is current: the acceptance version and material-document hash
 *  match the generated contract (src/generated/legal-contract.json, synced from legal-manifest.json
 *  by scripts/sync-legal-acceptance-contract.mjs) and the time is a canonical UTC instant. The
 *  native service filters the same way; this is the renderer's own check of what it was told. */
export function legalRecordCurrent(
  record: LegalAcceptanceRecord | null | undefined,
): record is LegalAcceptanceRecord {
  return (
    !!record &&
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
    return raw ? (JSON.parse(raw) as SettingsValues) : {};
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
