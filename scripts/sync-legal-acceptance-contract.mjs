import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertLegalManifest, materialAcceptanceDigest } from "@rightkit/legal";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "legal/legal-manifest.json");
const contractPath = path.join(root, "src/generated/legal-contract.json");
const manifestBytes = readFileSync(manifestPath);
const manifest = assertLegalManifest(JSON.parse(manifestBytes.toString("utf8")));

if (typeof manifest.acceptanceVersion !== "string" || !manifest.acceptanceVersion.trim()) {
  throw new Error("legal manifest acceptanceVersion is missing");
}

// materialSha256 covers only the documents the user actually agrees to
// (license/eula/acceptable_use/product_schedule). It is deliberately NOT a
// hash of the whole manifest — privacy_notice and third_party_notices
// regenerate on every dependency bump (cargo-about + npm license scan) and
// must never force a re-prompt for a byte-identical EULA.
const contract = {
  acceptanceVersion: manifest.acceptanceVersion,
  materialSha256: materialAcceptanceDigest(manifest),
};
const staged = `${contractPath}.tmp`;
writeFileSync(staged, `${JSON.stringify(contract, null, 2)}\n`);
renameSync(staged, contractPath);
console.log(`synced legal acceptance contract ${contract.acceptanceVersion}`);
