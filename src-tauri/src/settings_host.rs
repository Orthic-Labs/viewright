//! The settings document over the shell's settings bridge (bogusyogi/viewright#385): the shell owns
//! the six `rightkit_settings_*` commands, the revision compare-and-swap and the change event; this
//! module supplies what the shell cannot know.
//!
//! * the document, `settings-v2.json` in the app root, a NEW file beside the older `settings.json`;
//! * the schema: the top-level keys the renderer may write (the `Settings` fields of
//!   `src/settings/settings.tsx`; the renderer owns their values and normalises them on read);
//! * the one-time import of the older document: its fields become top-level keys of the new one,
//!   only when the new document does not exist yet, inside the store's write lock. The older
//!   document is only read, never rewritten or removed, so a rollback build and the legal receipt
//!   import (`legal_host.rs`) keep reading it;
//! * the diagnostics gate: `logs::set_enabled` runs after every committed change, and the early
//!   reads before the first native event read the new document (the older one until it exists).
//!
//! The explorer record stays on `commands/settings.rs`.

use std::sync::OnceLock;

use rightkit_app_settings::Document;
use rightkit_tauri_shell::host::{
    ServiceTrust, SettingsBridge, SettingsHostService, SettingsSubscription, StaticSchema,
};
use serde_json::{Map, Value};

/// The version the new document is stored under; the shell refuses a document stored under a higher
/// one. The renderer's own `migrate()` works on fields inside the object, so this stays 1.
const SCHEMA_VERSION: u32 = 1;

/// The top-level keys the renderer may set or reset: the `Settings` fields of
/// `src/settings/settings.tsx` (a unit test compares this list with its `DEFAULTS`).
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

/// Write the older settings object into `document` as its top-level keys, only when `document` holds
/// nothing yet. Atomic with that check (`Document::import_if_missing` runs inside the write lock), so
/// the import happens once, and a document that exists is never overwritten. Reads the document back
/// and fails unless it equals what was imported. `None` or an empty object (nothing stored, or an
/// older document that could not be read) imports nothing and writes nothing. Returns whether a
/// document was written.
pub(crate) fn import_legacy(
    document: &Document,
    legacy: Option<Map<String, Value>>,
) -> Result<bool, String> {
    let Some(legacy) = legacy.filter(|settings| !settings.is_empty()) else {
        return Ok(false);
    };
    let expected = Value::Object(legacy.clone());
    let wrote = document
        .import_if_missing(SCHEMA_VERSION, || Ok(Some(Value::Object(legacy))))
        .map_err(|e| format!("importing the older settings failed: {e}"))?;
    if wrote {
        let stored = document
            .get()
            .map_err(|e| format!("reading the imported settings back failed: {e}"))?;
        if stored.map(|state| state.value) != Some(expected) {
            return Err("the imported settings did not read back equal".into());
        }
    }
    Ok(wrote)
}

/// Whether the renderer must not write this session: the older document could not be read and the new
/// one does not exist yet, so a first write would create an empty `settings-v2.json` that hides the
/// user's older settings for good (the import runs only while the new document is missing). The next
/// launch retries the import.
fn hold_back_writes(legacy_unreadable: bool, document: &Document) -> bool {
    legacy_unreadable && document.get().map_or(true, |stored| stored.is_none())
}

/// The diagnostics choice in a settings object: on unless it holds `false`.
fn diagnostics_of(settings: &Value) -> bool {
    settings
        .get("diagnostics")
        .and_then(Value::as_bool)
        .unwrap_or(true)
}

/// The diagnostics choice stored in `document`, or `None` when nothing is stored yet.
fn stored_diagnostics(document: &Document) -> Result<Option<bool>, String> {
    let stored = document.get().map_err(|e| e.to_string())?;
    Ok(stored.map(|state| diagnostics_of(&state.value)))
}

/// The diagnostics choice for the native log gate before the settings document is opened (early
/// startup events): the new document's, the older one's while the new one does not exist, and on
/// (the default) when neither can be read.
pub(crate) fn persisted_diagnostics_enabled() -> bool {
    let Ok(document) = open_document() else {
        return true;
    };
    match stored_diagnostics(&document) {
        Ok(Some(enabled)) => enabled,
        Ok(None) => crate::commands::settings::persisted_diagnostics_enabled(),
        Err(_) => true,
    }
}

/// Open the settings document and answer the diagnostics choice, so the opt-out is in force before
/// the first native event. If no document can be opened, recording stays off.
pub(crate) fn startup_diagnostics_enabled() -> bool {
    let Ok(document) = open_document() else {
        return false;
    };
    match stored_diagnostics(&document) {
        Ok(Some(enabled)) => enabled,
        Ok(None) => crate::commands::settings::startup_diagnostics_enabled(),
        Err(_) => true,
    }
}

/// After a committed change: apply the stored diagnostics choice to the native log gate. A document
/// that cannot be read leaves the gate as it is.
fn apply_diagnostics_gate() {
    if let Ok(document) = open_document() {
        if let Ok(Some(enabled)) = stored_diagnostics(&document) {
            crate::logs::set_enabled(enabled);
        }
    }
}

/// The settings service over `settings-v2.json`, after the one-time import of the older document. A
/// failure here must fail startup: an unregistered service answers `permission_denied`, and a
/// failed import must not let the renderer create an empty document that hides the older settings.
pub fn service() -> Result<SettingsHostService, String> {
    let document = open_document()?;
    let legacy = crate::commands::settings::read_settings();
    let hold_back = hold_back_writes(legacy.is_err(), &document);
    import_legacy(&document, legacy.ok().flatten())?;
    let bridge = SettingsBridge::new(document, schema()).read_only(hold_back);
    let gate = bridge.subscribe(|_| apply_diagnostics_gate());
    if DIAGNOSTICS_GATE.set(gate).is_err() {
        return Err("the settings service is already running".to_string());
    }
    Ok(SettingsHostService::new(bridge))
}
