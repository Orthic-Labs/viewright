//! Native legal receipt (bogusyogi/viewright#388): the shell owns the three `rightkit_legal_receipt_*`
//! commands, the acceptance time and the store; this module supplies what the shell cannot know.
//!
//! * the manifest the app requires: the version from `legal/legal-manifest.json`, the material hash
//!   from the generated contract (`src/generated/legal-contract.json`), and the document list the
//!   gate declares (`@rightkit/legal`'s `acceptanceDeclaration(...).documents`, in manifest order);
//! * the receipt document, `legal-receipt.json` in the app root, beside `settings.json`;
//! * the one-time import of the older receipt, four flat keys in the settings document. The
//!   importer only reads: the old keys stay where they are, ignored once the native receipt exists.
//!
//! The renderer never writes a receipt: `create` compares what the gate showed with this manifest,
//! stamps native UTC time and stores the record.

use rightkit_app_settings::Document;
use rightkit_tauri_shell::host::{
    DeclaredDocument, DocumentReceiptStore, LegalManifest, LegalReceiptService, LegalRecord,
};
use serde::Deserialize;
use serde_json::{json, Map, Value};

const MANIFEST_JSON: &str = include_str!("../../legal/legal-manifest.json");
const CONTRACT_JSON: &str = include_str!("../../src/generated/legal-contract.json");

/// One document of `legal/legal-manifest.json`: the fields the gate declares, nothing else.
#[derive(Deserialize)]
struct ManifestDoc {
    id: String,
    role: String,
    version: String,
    sha256: String,
    treatment: String,
    material: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestFile {
    acceptance_version: String,
    documents: Vec<ManifestDoc>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Contract {
    acceptance_version: String,
    material_sha256: String,
}

/// Version from the manifest, hash from the generated contract, documents in manifest order.
fn manifest() -> Result<LegalManifest, String> {
    let file: ManifestFile = serde_json::from_str(MANIFEST_JSON).map_err(|e| e.to_string())?;
    let contract: Contract = serde_json::from_str(CONTRACT_JSON).map_err(|e| e.to_string())?;
    if contract.acceptance_version != file.acceptance_version {
        return Err("legal-contract.json is out of sync with legal-manifest.json".into());
    }
    let documents = file
        .documents
        .into_iter()
        .map(|d| DeclaredDocument {
            id: Some(d.id),
            role: Some(d.role),
            version: Some(d.version),
            sha256: Some(d.sha256),
            treatment: Some(d.treatment),
            material: Some(d.material),
            ..DeclaredDocument::default()
        })
        .collect();
    LegalManifest::new(file.acceptance_version, contract.material_sha256, documents)
        .map_err(|e| e.to_string())
}

/// The older receipt in a settings object: four flat fields. `None` unless all four are present and
/// shaped like a record (the service then checks version, hash and time against the manifest).
fn legacy_from(settings: &Map<String, Value>) -> Option<LegalRecord> {
    serde_json::from_value(json!({
        "version": settings.get("legalAcceptanceVersion")?.as_str()?,
        "documentsHash": settings.get("legalMaterialSha256")?.as_str()?,
        "acceptedAt": settings.get("legalAcceptedAt")?.as_str()?,
        "eligibilityBasis": settings.get("legalEligibilityBasis")?,
    }))
    .ok()
}

/// Today's receipt from the settings document. Read-only; nothing is written or removed.
fn legacy_record() -> Option<LegalRecord> {
    legacy_from(&crate::commands::settings::stored_settings()?)
}

/// The legal receipt service over `legal-receipt.json`. A failure here must fail startup: an
/// unregistered service answers `permission_denied` and would lock the user at the gate.
pub fn service() -> Result<LegalReceiptService, String> {
    let path = crate::app_paths::legal_receipt_path().map_err(|e| e.to_string())?;
    let document = Document::open_path(path, crate::app_paths::app_data_namespace())
        .map_err(|e| e.to_string())?;
    Ok(
        LegalReceiptService::new(manifest()?, DocumentReceiptStore::new(document))
            .with_legacy_import(legacy_record),
    )
}

/// Whether the terms this build ships have been accepted on this computer.
pub fn accepted() -> Result<bool, String> {
    let record = service()?.read().map_err(|error| error.to_string())?;
    Ok(record.is_some())
}
