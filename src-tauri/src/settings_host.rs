//! The settings document over the shell's settings bridge (bogusyogi/viewright#385): the shell owns
//! the six `rightkit_settings_*` commands, the revision compare-and-swap and the change event; this
//! module supplies what the shell cannot know.
//!
//! * the document, `settings-v2.json` in the app root, a NEW file beside the older `settings.json`;
//! * the schema: the top-level keys the renderer may write (the `Settings` fields of
//!   `settings/settings.tsx` in `@rightkit/document-core`; the renderer owns their values and normalises them on read);
//! * the one-time import of the older document: its fields become top-level keys of the new one,
//!   only when the new document does not exist yet, inside the store's write lock. The older
//!   document is only read, never rewritten or removed, so a rollback build and the legal receipt
//!   import (`legal_host.rs`) keep reading it;
//! * the diagnostics gate: `logs::set_enabled` runs after every committed change, and the early
//!   reads before the first native event read the new document (the older one until it exists).
//!
//! The explorer record stays on the document commands of `rightkit-document-workspace`.

use std::sync::OnceLock;

use rightkit_app_settings::Document;
use rightkit_tauri_shell::host::{
    DefaultOnSetting, ServiceTrust, SettingsBridge, SettingsHostService, SettingsSubscription,
    StaticSchema,
};

/// The version the new document is stored under; the shell refuses a document stored under a higher
/// one. The renderer's own `migrate()` works on fields inside the object, so this stays 1.
const SCHEMA_VERSION: u32 = 1;

/// The top-level keys the renderer may set or reset: the `Settings` fields of
/// `settings/settings.tsx` in `@rightkit/document-core` (a unit test compares this list with its `DEFAULTS`).
const SETTINGS_KEYS: &[&str] = &[
    "themeId",
    "primaryAccentId",
    "secondaryAccentId",
    "customPrimary",
    "customSecondary",
    "fontFamily",
    "fontSizePx",
    "sourceFontSizePx",
    "lineHeight",
    "readingWidthPx",
    "readingWidthMode",
    "markdownReadingWidthPx",
    "markdownFontSizePx",
    "markdownLineHeight",
    "contrast",
    "motion",
    "wordWrap",
    "spellcheck",
    "formatOnSave",
    "markdownSafeHtml",
    "autoSave",
    "restoreSession",
    "diagnostics",
    "autoCheckUpdates",
    "legalAcceptanceVersion",
    "legalAcceptedAt",
    "legalEligibilityBasis",
    "legalMaterialSha256",
];

/// The diagnostics choice: on unless the stored settings hold `false`.
const DIAGNOSTICS: DefaultOnSetting = DefaultOnSetting::new("diagnostics");

/// Keeps the diagnostics gate subscribed for the life of the process (dropping it unsubscribes).
static DIAGNOSTICS_GATE: OnceLock<SettingsSubscription> = OnceLock::new();

fn schema() -> StaticSchema {
    // No per-value validator: the renderer's `parseSettingsDocument` owns normalisation, and a
    // check over the whole candidate would refuse every save while one older stored value fails it.
    // Unknown keys of an imported document are kept as they are; only a renderer write is limited.
    StaticSchema::new(SCHEMA_VERSION).keys(SETTINGS_KEYS.iter().copied())
}

/// Who may call the settings commands: the main window only (the print-preview window must not
/// reach settings). `describe` and `reset` are not used by the renderer and stay refused;
/// `unsubscribe` is authorized as `subscribe`.
pub fn trust() -> ServiceTrust {
    ServiceTrust::for_labels(["main"]).with_actions(["get", "patch", "subscribe"])
}

/// Open the new document. Nothing is created until the first write.
fn open_document() -> Result<Document, String> {
    let path = crate::app_paths::settings_document_path().map_err(|e| e.to_string())?;
    Document::open_path(path, crate::app_paths::app_data_namespace()).map_err(|e| e.to_string())
}

/// The diagnostics choice for the native log gate before the settings document is opened (early
/// startup events): the new document's, the older one's while the new one does not exist, and on
/// (the default) when neither can be read.
pub(crate) fn persisted_diagnostics_enabled() -> bool {
    DIAGNOSTICS.persisted(open_document().ok().as_ref(), || {
        crate::document_host::older_settings().persisted_diagnostics_enabled()
    })
}

/// Open the settings document and answer the diagnostics choice, so the opt-out is in force before
/// the first native event. If no document can be opened, recording stays off.
pub(crate) fn startup_diagnostics_enabled() -> bool {
    DIAGNOSTICS.startup(open_document().ok().as_ref(), || {
        crate::document_host::older_settings().startup_diagnostics_enabled()
    })
}

/// The settings service over `settings-v2.json`, after the one-time import of the older document. A
/// failure here must fail startup: an unregistered service answers `permission_denied`, and a
/// failed import must not let the renderer create an empty document that hides the older settings.
pub fn service() -> Result<SettingsHostService, String> {
    let bridge = SettingsBridge::with_legacy_import(
        open_document()?,
        schema(),
        crate::document_host::older_settings().stored_object(),
    )?;
    let gate = bridge
        .subscribe(|_| DIAGNOSTICS.apply(open_document().ok().as_ref(), crate::logs::set_enabled));
    if DIAGNOSTICS_GATE.set(gate).is_err() {
        return Err("the settings service is already running".to_string());
    }
    Ok(SettingsHostService::new(bridge))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The native side refuses a key it does not list, so a setting missing here would never be
    /// saved. The renderer's defaults come from the installed `@rightkit/document-core`.
    #[test]
    fn the_key_list_matches_the_renderer_defaults() {
        let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../node_modules/@rightkit/document-core/dist/settings/settings.js");
        let source = std::fs::read_to_string(&file)
            .unwrap_or_else(|error| panic!("{}: {error} (pnpm install)", file.display()));
        let block = source
            .split("const DEFAULTS = {")
            .nth(1)
            .and_then(|rest| rest.split("\n};").next())
            .expect("the DEFAULTS block of settings.js");
        let mut declared: Vec<&str> = block
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty() && !line.starts_with("//"))
            .map(|line| {
                line.split_once(':')
                    .map(|(name, _)| name)
                    .filter(|name| {
                        !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric())
                    })
                    .unwrap_or_else(|| panic!("a line of DEFAULTS this test cannot read: {line}"))
            })
            .collect();
        declared.sort_unstable();
        let mut listed = SETTINGS_KEYS.to_vec();
        listed.sort_unstable();
        assert_eq!(listed, declared);
    }
}
