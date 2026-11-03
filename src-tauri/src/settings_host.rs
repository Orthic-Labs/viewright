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
fn import_legacy(document: &Document, legacy: Option<Map<String, Value>>) -> Result<bool, String> {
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
    let _ = DIAGNOSTICS_GATE.set(gate);
    Ok(SettingsHostService::new(bridge))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rightkit_document_workspace::settings::{SettingsStore, SETTINGS_KEY};
    use serde_json::json;
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    const NAMESPACE: &str = "ViewRight";

    /// A fresh app-data folder in the temp folder, holding the namespace folder.
    fn data_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "viewright-settings-host-{}-{name}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join(NAMESPACE)).expect("temp folder");
        dir
    }

    fn old_path(dir: &Path) -> PathBuf {
        dir.join(NAMESPACE).join("settings.json")
    }

    fn new_path(dir: &Path) -> PathBuf {
        dir.join(NAMESPACE).join("settings-v2.json")
    }

    fn new_document(dir: &Path) -> Document {
        Document::open_path(new_path(dir), NAMESPACE).expect("new document")
    }

    /// The older store over the folder, seeded the way the older build wrote it.
    fn old_store(dir: &Path, seed: Option<&str>) -> SettingsStore {
        let store = SettingsStore::new(Some(dir.to_path_buf()), NAMESPACE);
        if let Some(raw) = seed {
            store
                .set(SETTINGS_KEY, raw, None, None)
                .expect("seed the older document");
        }
        store
    }

    fn legacy_of(store: &SettingsStore) -> Option<Map<String, Value>> {
        crate::commands::settings::settings_from(store)
    }

    #[test]
    fn the_older_string_becomes_top_level_keys() {
        let dir = data_dir("import");
        let seed = r#"{"themeId":"black-grey","fontSizePx":18,"diagnostics":false,"legalAcceptedAt":"2026-07-20T10:11:12.345Z","removedSetting":{"a":[1,2]}}"#;
        let old = old_store(&dir, Some(seed));
        let document = new_document(&dir);
        let wrote = import_legacy(&document, legacy_of(&old)).expect("import");
        assert!(wrote);
        let stored = document.get().expect("read").expect("a document");
        assert_eq!(stored.version, SCHEMA_VERSION);
        assert_eq!(stored.value, serde_json::from_str::<Value>(seed).unwrap());
        assert_eq!(stored.value["fontSizePx"], 18);
        assert!(!diagnostics_of(&stored.value));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_missing_older_string_starts_empty_and_writes_nothing() {
        let dir = data_dir("missing");
        let old = old_store(&dir, None);
        let document = new_document(&dir);
        let wrote = import_legacy(&document, legacy_of(&old)).expect("import");
        assert!(!wrote);
        assert!(document.get().expect("read").is_none());
        assert!(
            !new_path(&dir).exists(),
            "nothing is created for the new document"
        );
        assert!(
            !old_path(&dir).exists(),
            "nothing is created for the older document"
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_corrupt_older_document_starts_empty_and_is_left_alone() {
        let dir = data_dir("corrupt");
        let garbage: &[u8] = b"{ this is not json \xff\xfe";
        std::fs::write(old_path(&dir), garbage).expect("write garbage");
        let old = old_store(&dir, None);
        let document = new_document(&dir);
        let wrote = import_legacy(&document, legacy_of(&old))
            .expect("a corrupt older document is not an error");
        assert!(!wrote);
        assert!(!new_path(&dir).exists());
        assert_eq!(std::fs::read(old_path(&dir)).expect("older file"), garbage);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn nothing_or_an_empty_object_imports_nothing() {
        let dir = data_dir("empty");
        let document = new_document(&dir);
        assert!(!import_legacy(&document, None).expect("none"));
        assert!(!import_legacy(&document, Some(Map::new())).expect("empty"));
        assert!(document.get().expect("read").is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn an_existing_new_document_is_not_overwritten() {
        let dir = data_dir("existing");
        let old = old_store(&dir, Some(r#"{"themeId":"black-grey","fontSizePx":18}"#));
        let document = new_document(&dir);
        let created = document
            .put(SCHEMA_VERSION, json!({"themeId": "viewright-paper"}), None)
            .expect("create the new document");
        let wrote = import_legacy(&document, legacy_of(&old)).expect("import");
        assert!(!wrote);
        let stored = document.get().expect("read").expect("a document");
        assert_eq!(stored.value, json!({"themeId": "viewright-paper"}));
        assert_eq!(stored.revision, created.revision);
        // Running it again changes nothing either.
        assert!(!import_legacy(&document, legacy_of(&old)).expect("import again"));
        assert_eq!(
            document.get().expect("read").expect("a document").value,
            stored.value
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_older_document_bytes_are_unchanged_by_the_import_and_later_writes() {
        let dir = data_dir("bytes");
        let old = old_store(
            &dir,
            Some(r#"{"themeId":"black-grey","fontSizePx":18,"diagnostics":false}"#),
        );
        let before = std::fs::read(old_path(&dir)).expect("older file");
        let document = new_document(&dir);
        assert!(import_legacy(&document, legacy_of(&old)).expect("import"));
        assert_eq!(std::fs::read(old_path(&dir)).expect("older file"), before);
        // Later settings writes land in the new document only.
        let bridge = SettingsBridge::new(new_document(&dir), schema());
        bridge
            .patch(&json!({"fontSizePx": 20}), None)
            .expect("patch");
        assert_eq!(std::fs::read(old_path(&dir)).expect("older file"), before);
        assert_eq!(legacy_of(&old).expect("still readable")["fontSizePx"], 18);
        assert_eq!(
            new_document(&dir)
                .get()
                .expect("read")
                .expect("a document")
                .value["fontSizePx"],
            20
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_bridge_limits_keys_checks_revisions_and_tells_the_gate() {
        let dir = data_dir("bridge");
        let bridge = SettingsBridge::new(new_document(&dir), schema());
        let changes = Arc::new(AtomicUsize::new(0));
        let seen = Arc::clone(&changes);
        let _subscription = bridge.subscribe(move |_| {
            seen.fetch_add(1, Ordering::SeqCst);
        });
        let first = bridge
            .patch(&json!({"diagnostics": false}), Some(0))
            .expect("patch");
        assert_eq!(
            changes.load(Ordering::SeqCst),
            1,
            "a commit reaches the subscriber"
        );
        assert!(!diagnostics_of(&first.values));
        let unknown = bridge
            .patch(&json!({"notASetting": 1}), None)
            .expect_err("unknown key");
        assert_eq!(unknown.code(), "invalid");
        let stale = bridge
            .patch(&json!({"fontSizePx": 18}), Some(0))
            .expect_err("stale revision");
        assert_eq!(stale.code(), "revision_conflict");
        assert_eq!(
            changes.load(Ordering::SeqCst),
            1,
            "a refused write is not a change"
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn diagnostics_default_on() {
        assert!(diagnostics_of(&json!({})));
        assert!(diagnostics_of(&json!({"diagnostics": "no"})));
        assert!(diagnostics_of(&json!({"diagnostics": true})));
        assert!(!diagnostics_of(&json!({"diagnostics": false})));
    }

    #[test]
    fn the_key_list_matches_the_renderer_defaults() {
        const SOURCE: &str = include_str!("../../src/settings/settings.tsx");
        let block = SOURCE
            .split("const DEFAULTS: Settings = {")
            .nth(1)
            .and_then(|rest| rest.split("\n};").next())
            .expect("the DEFAULTS block of settings.tsx");
        let mut declared: Vec<&str> = block
            .lines()
            .filter_map(|line| {
                let (name, _) = line.strip_prefix("  ")?.split_once(':')?;
                (!name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric()))
                    .then_some(name)
            })
            .collect();
        declared.sort_unstable();
        let mut listed = SETTINGS_KEYS.to_vec();
        listed.sort_unstable();
        assert_eq!(
            listed, declared,
            "SETTINGS_KEYS must list every Settings field"
        );
    }

    #[test]
    fn an_unreadable_older_document_holds_back_writes_until_the_new_one_exists() {
        let dir = data_dir("hold-back");
        let document = new_document(&dir);
        assert!(
            hold_back_writes(true, &document),
            "unreadable + no new document"
        );
        assert!(
            !hold_back_writes(false, &document),
            "readable older document"
        );
        import_legacy(
            &document,
            Some(json!({ "theme": "dark" }).as_object().cloned().unwrap()),
        )
        .expect("import");
        assert!(
            !hold_back_writes(true, &document),
            "the new document already exists"
        );
    }
}
