//! Native legal receipt (bogusyogi/viewright#388): the shell owns the three `rightkit_legal_receipt_*`
//! commands, the acceptance time and the store; this module supplies what the shell cannot know.
//!
//! * the manifest the app requires, `legal/legal-manifest.json`; the shell reads its version and
//!   document list and computes the material hash;
//! * the receipt document, `legal-receipt.json` in the app root, beside `settings.json`;
//! * the one-time import of the older receipt, four flat keys in the settings document. The
//!   importer only reads: the old keys stay where they are, ignored once the native receipt exists.
//!
//! The renderer never writes a receipt: `create` compares what the gate showed with this manifest,
//! stamps native UTC time and stores the record.

use rightkit_app_settings::Document;
use rightkit_tauri_shell::host::{
    DocumentReceiptStore, LegacyReceiptKeys, LegalManifest, LegalReceiptService, LegalRecord,
};

const MANIFEST_JSON: &str = include_str!("../../legal/legal-manifest.json");

/// The settings keys of the older receipt.
const LEGACY_KEYS: LegacyReceiptKeys = LegacyReceiptKeys {
    version: "legalAcceptanceVersion",
    documents_hash: "legalMaterialSha256",
    accepted_at: "legalAcceptedAt",
    eligibility_basis: "legalEligibilityBasis",
};

/// Today's receipt from the settings document. Read-only; nothing is written or removed.
fn legacy_record() -> Option<LegalRecord> {
    LEGACY_KEYS.record_in(
        &crate::document_host::older_settings()
            .stored_object()
            .ok()
            .flatten()?,
    )
}

/// The legal receipt service over `legal-receipt.json`. A failure here must fail startup: an
/// unregistered service answers `permission_denied` and would lock the user at the gate.
pub fn service() -> Result<LegalReceiptService, String> {
    let path = crate::app_paths::legal_receipt_path().map_err(|e| e.to_string())?;
    let document = Document::open_path(path, crate::app_paths::app_data_namespace())
        .map_err(|e| e.to_string())?;
    let manifest =
        LegalManifest::from_browser_manifest_json(MANIFEST_JSON).map_err(|e| e.to_string())?;
    Ok(
        LegalReceiptService::new(manifest, DocumentReceiptStore::new(document))
            .with_legacy_import(legacy_record),
    )
}

/// Whether the terms this build ships have been accepted on this computer.
pub fn accepted() -> Result<bool, String> {
    let record = service()?.read().map_err(|error| error.to_string())?;
    Ok(record.is_some())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Map, Value};

    const ACCEPTED_AT: &str = "2026-07-20T10:11:12.345Z";

    fn shipped() -> LegalManifest {
        LegalManifest::from_browser_manifest_json(MANIFEST_JSON).expect("the shipped manifest")
    }

    /// The four fields an older ViewRight kept among its settings.
    fn older_settings(version: &str, hash: &str) -> Map<String, Value> {
        json!({
            "legalAcceptanceVersion": version,
            "legalMaterialSha256": hash,
            "legalAcceptedAt": ACCEPTED_AT,
            "legalEligibilityBasis": "individual",
        })
        .as_object()
        .cloned()
        .expect("an object")
    }

    /// What the service reads for a user who comes from an older ViewRight with these settings.
    fn read_after_update(name: &str, older: Map<String, Value>) -> Option<LegalRecord> {
        let started = std::time::SystemTime::UNIX_EPOCH
            .elapsed()
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("viewright-legal-{started}-{name}"));
        std::fs::create_dir_all(&dir).expect("temp folder");
        let document = Document::open_path(dir.join("legal-receipt.json"), "ViewRight")
            .expect("receipt document");
        let service = LegalReceiptService::new(shipped(), DocumentReceiptStore::new(document))
            .with_legacy_import(move || LEGACY_KEYS.record_in(&older));
        let first = service.read().expect("read");
        assert_eq!(service.read().expect("read again"), first);
        assert_eq!(
            dir.join("legal-receipt.json").exists(),
            first.is_some(),
            "{name}: a receipt is written only for an acceptance that counts"
        );
        drop(service);
        remove_temp_dir(&dir);
        first
    }

    fn remove_temp_dir(dir: &std::path::Path) {
        for entry in std::fs::read_dir(dir).expect("read temp folder") {
            let entry = entry.expect("temp entry");
            let path = entry.path();
            if path.is_dir() {
                remove_temp_dir(&path);
            } else {
                std::fs::remove_file(&path).expect("remove temp file");
            }
        }
        std::fs::remove_dir(dir).expect("remove the temp folder");
    }

    #[test]
    fn an_acceptance_from_older_settings_is_kept_for_the_shipped_documents() {
        let manifest = shipped();
        let record = read_after_update(
            "current",
            older_settings(manifest.version(), manifest.documents_hash()),
        )
        .expect("the user is not asked again");
        assert_eq!(record.version, manifest.version());
        assert_eq!(record.documents_hash, manifest.documents_hash());
        assert_eq!(record.accepted_at, ACCEPTED_AT);
    }

    #[test]
    fn an_acceptance_of_other_documents_or_without_a_basis_is_asked_again() {
        let manifest = shipped();
        let (version, hash) = (manifest.version(), manifest.documents_hash());
        let mut no_basis = older_settings(version, hash);
        no_basis.insert("legalEligibilityBasis".into(), Value::Null);
        let mut date_only = older_settings(version, hash);
        date_only.insert("legalAcceptedAt".into(), "2026-07-20".into());
        for (name, older) in [
            ("version", older_settings("viewright-2026-01-01-v1", hash)),
            ("hash", older_settings(version, "0000")),
            ("basis", no_basis),
            ("date", date_only),
        ] {
            assert_eq!(read_after_update(name, older), None, "{name}");
        }
    }
}
