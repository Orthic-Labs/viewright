// @vitest-environment node
import { describe, expect, it } from "vitest";
import { materialAcceptanceDigest, type LegalManifest } from "@rightkit/legal";
import legalManifest from "../../legal/legal-manifest.json";
import type { Settings } from "../settings/settings";
import {
  LEGAL_GATE_DOCUMENTS,
  LEGAL_MATERIAL_SHA256,
  REQUIRED_LEGAL_ACCEPTANCE_VERSION,
  legalAcceptanceCurrent,
} from "./legal";

const CURRENT_SETTINGS: Pick<
  Settings,
  "legalAcceptanceVersion" | "legalAcceptedAt" | "legalEligibilityBasis" | "legalMaterialSha256"
> = {
  legalAcceptanceVersion: REQUIRED_LEGAL_ACCEPTANCE_VERSION,
  legalAcceptedAt: "2026-07-17T09:41:12.345Z",
  legalEligibilityBasis: "individual",
  legalMaterialSha256: LEGAL_MATERIAL_SHA256,
};

function settingsWith(patch: Partial<Settings>): Settings {
  return { ...(CURRENT_SETTINGS as Settings), ...patch };
}

describe("LEGAL_GATE_DOCUMENTS", () => {
  it("lists exactly the 5 checkout-role documents, excluding third_party_notices", () => {
    expect(LEGAL_GATE_DOCUMENTS).toHaveLength(5);
    expect(LEGAL_GATE_DOCUMENTS.map((d) => d.title)).toEqual([
      "License",
      "End User License Agreement",
      "Acceptable Use Policy",
      "ViewRight Product Schedule",
      "ViewRight Privacy Notice",
    ]);
  });

  it("sources every URL from legal-manifest.json's publicUrl, not a hardcoded guess", () => {
    // The privacy notice deliberately lives at /privacy/, not /legal/privacy/ — a hardcoded
    // "/legal/privacy/" pattern (matching the other four documents) would be wrong for VR.
    const privacy = LEGAL_GATE_DOCUMENTS.find((d) => d.title === "ViewRight Privacy Notice");
    const manifestPrivacy = legalManifest.documents.find((d) => d.role === "privacy_notice");
    expect(privacy?.url).toBe(manifestPrivacy?.publicUrl);
    expect(privacy?.url).toBe("https://viewright.cc/privacy/");

    for (const doc of legalManifest.documents.filter((d) => d.role !== "third_party_notices")) {
      expect(LEGAL_GATE_DOCUMENTS.some((gateDoc) => gateDoc.url === doc.publicUrl)).toBe(true);
    }
  });
});

describe("legalAcceptanceCurrent", () => {
  it("is true when acceptance version, timestamp, basis, and material hash all match", () => {
    expect(legalAcceptanceCurrent(settingsWith({}))).toBe(true);
  });

  it("is false when the acceptance version is stale", () => {
    expect(legalAcceptanceCurrent(settingsWith({ legalAcceptanceVersion: "viewright-2020-01-01-v1" }))).toBe(
      false,
    );
  });

  it("is false when the material hash does not match (a material document changed)", () => {
    expect(legalAcceptanceCurrent(settingsWith({ legalMaterialSha256: "deadbeef" }))).toBe(false);
  });

  it("is false when no eligibility basis was recorded", () => {
    expect(legalAcceptanceCurrent(settingsWith({ legalEligibilityBasis: null }))).toBe(false);
  });

  it("is false when the timestamp is not a canonical UTC instant", () => {
    expect(legalAcceptanceCurrent(settingsWith({ legalAcceptedAt: "2026-07-17" }))).toBe(false);
    expect(legalAcceptanceCurrent(settingsWith({ legalAcceptedAt: "not a date" }))).toBe(false);
  });

  it("is false for the never-accepted default (empty strings, null basis)", () => {
    expect(
      legalAcceptanceCurrent(
        settingsWith({
          legalAcceptanceVersion: "",
          legalAcceptedAt: "",
          legalEligibilityBasis: null,
          legalMaterialSha256: "",
        }),
      ),
    ).toBe(false);
  });
});

describe("materialAcceptanceDigest (re-prompt scope)", () => {
  function fixtureManifest(overrides: {
    licenseSha?: string;
    privacySha?: string;
    thirdPartySha?: string;
  }): LegalManifest {
    return {
      ...(legalManifest as LegalManifest),
      documents: legalManifest.documents.map((document) => {
        if (document.role === "license" && overrides.licenseSha) {
          return { ...document, sha256: overrides.licenseSha };
        }
        if (document.role === "privacy_notice" && overrides.privacySha) {
          return { ...document, sha256: overrides.privacySha };
        }
        if (document.role === "third_party_notices" && overrides.thirdPartySha) {
          return { ...document, sha256: overrides.thirdPartySha };
        }
        return document;
      }),
    };
  }

  const baseline = materialAcceptanceDigest(legalManifest as LegalManifest);

  it("matches the digest baked into the generated legal-contract.json", () => {
    expect(baseline).toBe(LEGAL_MATERIAL_SHA256);
  });

  it("does NOT change when a non-material document's hash changes (privacy_notice)", () => {
    const changed = fixtureManifest({ privacySha: "1".repeat(64) });
    expect(materialAcceptanceDigest(changed)).toBe(baseline);
  });

  it("does NOT change when the third_party_notices appendix regenerates (dependency bump)", () => {
    const changed = fixtureManifest({ thirdPartySha: "2".repeat(64) });
    expect(materialAcceptanceDigest(changed)).toBe(baseline);
  });

  it("DOES change when a material document's hash changes (license/EULA class)", () => {
    const changed = fixtureManifest({ licenseSha: "3".repeat(64) });
    expect(materialAcceptanceDigest(changed)).not.toBe(baseline);
  });
});
