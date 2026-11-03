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

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    const VERSION: &str = "viewright-2026-07-17-v3";
    const HASH: &str = "bcf32c8b9fb53258420473b12f69d5664b14d860a82936c441d34d0339cfdf8f";
    const CANONICAL_AT: &str = "2026-07-20T10:11:12.345Z";

    fn settings(version: &str, hash: &str, at: &str) -> Map<String, Value> {
        json!({
            "legalAcceptanceVersion": version,
            "legalMaterialSha256": hash,
            "legalAcceptedAt": at,
            "legalEligibilityBasis": "individual",
        })
        .as_object()
        .cloned()
        .expect("an object")
    }

    /// A service over a fresh receipt document in the temp folder, importing from `legacy`.
    fn service_over(name: &str, legacy: Map<String, Value>) -> (LegalReceiptService, PathBuf) {
        let dir =
            std::env::temp_dir().join(format!("viewright-legal-{}-{name}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp folder");
        let document = Document::open_path(dir.join("legal-receipt.json"), "ViewRight")
            .expect("receipt document");
        let service = LegalReceiptService::new(
            manifest().expect("manifest"),
            DocumentReceiptStore::new(document),
        )
        .with_legacy_import(move || legacy_from(&legacy));
        (service, dir)
    }

    #[test]
    fn manifest_builds_from_the_shipped_files() {
        let manifest = manifest().expect("the shipped manifest and contract agree");
        assert_eq!(manifest.version(), VERSION);
        let contract: Contract = serde_json::from_str(CONTRACT_JSON).expect("contract");
        assert_eq!(manifest.documents_hash(), contract.material_sha256);
        assert_eq!(manifest.documents_hash(), HASH);
    }

    #[test]
    fn legacy_fields_map_to_a_record() {
        let record =
            legacy_from(&settings(VERSION, HASH, CANONICAL_AT)).expect("four well-formed fields");
        assert_eq!(record.version, VERSION);
        assert_eq!(record.documents_hash, HASH);
        assert_eq!(record.accepted_at, CANONICAL_AT);
        let mut no_basis = settings(VERSION, HASH, CANONICAL_AT);
        no_basis.insert("legalEligibilityBasis".into(), Value::Null);
        assert!(legacy_from(&no_basis).is_none());
        assert!(legacy_from(&Map::new()).is_none());
    }

    #[test]
    fn current_legacy_receipt_imports_once() {
        let (service, dir) = service_over("current", settings(VERSION, HASH, CANONICAL_AT));
        let record = service.read().expect("read").expect("imported");
        assert_eq!(record.accepted_at, CANONICAL_AT);
        assert_eq!(service.read().expect("read again"), Some(record));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn stale_or_date_only_legacy_receipt_is_not_imported() {
        for (name, legacy) in [
            (
                "version",
                settings("viewright-2026-01-01-v1", HASH, CANONICAL_AT),
            ),
            ("hash", settings(VERSION, "0000", CANONICAL_AT)),
            ("date", settings(VERSION, HASH, "2026-07-20")),
        ] {
            let (service, dir) = service_over(name, legacy);
            assert_eq!(
                service.read().expect("read"),
                None,
                "{name} must not import"
            );
            assert!(
                !dir.join("legal-receipt.json").exists(),
                "{name} must not create the receipt"
            );
            let _ = std::fs::remove_dir_all(dir);
        }
    }
}
