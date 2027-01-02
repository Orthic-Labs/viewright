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

use std::path::PathBuf;

use rightkit_app_settings::Document;
use rightkit_tauri_shell::host::{
    DocumentReceiptStore, LegacyReceiptKeys, LegalManifest, LegalReceiptService,
};
use serde_json::{Map, Value};

const MANIFEST_JSON: &str = include_str!("../../legal/legal-manifest.json");

/// The settings keys of the older receipt.
const LEGACY_KEYS: LegacyReceiptKeys = LegacyReceiptKeys {
    version: "legalAcceptanceVersion",
    documents_hash: "legalMaterialSha256",
    accepted_at: "legalAcceptedAt",
    eligibility_basis: "legalEligibilityBasis",
};

/// The settings document that may hold the older receipt. Read-only; nothing is written or removed.
fn older_settings() -> Option<Map<String, Value>> {
    crate::document_host::older_settings()
        .stored_object()
        .ok()
        .flatten()
}

/// The legal receipt service over `legal-receipt.json`. A failure here must fail startup: an
/// unregistered service answers `permission_denied` and would lock the user at the gate.
pub fn service() -> Result<LegalReceiptService, String> {
    let path = crate::app_paths::legal_receipt_path().map_err(|e| e.to_string())?;
    service_at(path, older_settings)
}

/// The terms this build ships.
pub fn shipped() -> Result<LegalManifest, String> {
    LegalManifest::from_browser_manifest_json(MANIFEST_JSON).map_err(|e| e.to_string())
}

/// The service over one receipt file; `older` reads the settings an older ViewRight kept its receipt in.
pub fn service_at(
    receipt: PathBuf,
    older: impl Fn() -> Option<Map<String, Value>> + Send + Sync + 'static,
) -> Result<LegalReceiptService, String> {
    let document = Document::open_path(receipt, crate::app_paths::app_data_namespace())
        .map_err(|e| e.to_string())?;
    Ok(
        LegalReceiptService::new(shipped()?, DocumentReceiptStore::new(document))
            .with_legacy_import(move || LEGACY_KEYS.record_in(&older()?)),
    )
}

/// Whether the terms this build ships have been accepted on this computer.
pub fn accepted() -> Result<bool, String> {
    let record = service()?.read().map_err(|error| error.to_string())?;
    Ok(record.is_some())
}
