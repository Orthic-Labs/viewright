use std::collections::HashMap;

use keyring_core::{Entry, Error as KeyringError};
use serde::{Deserialize, Serialize};

use crate::error::ViewRightError;

const SERVICE: &str = "cc.viewright.updates";
const USER: &str = "activation";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredUpdateLicense {
    pub activated_at: Option<String>,
    pub activation_token: Option<String>,
    pub device_id: String,
    pub key: Option<String>,
    pub license_id: Option<String>,
    pub message: Option<String>,
    pub status: String,
    pub updates_until: Option<String>,
    /// v2 signed entitlement token (carried by @rightkit/license v0.1.3+). Persisted
    /// here so the Rust enforcement layer can verify it offline; see `pro_entitlement()`.
    pub signed_token: Option<String>,
}

// Suite license-signing PUBLIC key (Ed25519) — the ONE production key shared by every
// Right Suite app. Verifies server-signed entitlement tokens offline. Private half
// lives only on the box (~/.rightapps-license-signing-key.pem); never rotate casually
// (a rotation means re-releasing every app with the new key).
#[allow(dead_code)]
const LICENSE_PUBKEY: [u8; 32] = [
    115, 7, 50, 136, 83, 85, 196, 64, 12, 17, 85, 146, 164, 44, 145, 184, 176, 39, 125, 70, 12,
    178, 181, 213, 156, 30, 40, 21, 167, 77, 93, 34,
];

/// The verified Pro entitlement for this device, or `None`. **Pre-wired, not yet
/// used:** ViewRight gates nothing on the license today — its only Pro benefit (paid
/// updates) is enforced server-side by the update endpoint. When a *local* Pro
/// feature is added, gate it at the Rust command boundary, e.g.
/// `if !license::pro_entitlement().map_or(false, |e| e.has_feature("x")) { return Err(..) }`.
/// Verifies signature + app + exp; device-binding is a follow-up (deviceId still lives
/// in the webview).
#[allow(dead_code)]
pub fn pro_entitlement() -> Option<rightkit_license::Entitlement> {
    let lic = secure_update_license_get().ok().flatten()?;
    let token = lic.signed_token.as_deref()?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    rightkit_license::verify_token(token, &LICENSE_PUBKEY, "viewright", &lic.device_id, now).ok()
}

pub fn init_secure_license_store() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows_native_keyring_store::Store;
        keyring_core::set_default_store(
            Store::new_with_configuration(&HashMap::new())
                .map_err(|e| format!("could not initialize Windows Credential Manager: {e}"))?,
        );
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        use apple_native_keyring_store::keychain::Store;
        keyring_core::set_default_store(
            Store::new_with_configuration(&HashMap::new())
                .map_err(|e| format!("could not initialize macOS Keychain: {e}"))?,
        );
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        use zbus_secret_service_keyring_store::Store;
        keyring_core::set_default_store(
            Store::new_with_configuration(&HashMap::new())
                .map_err(|e| format!("could not initialize Secret Service: {e}"))?,
        );
        Ok(())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        Err("secure update license storage is not supported on this platform".to_string())
    }
}

#[tauri::command]
pub fn secure_update_license_get() -> Result<Option<StoredUpdateLicense>, ViewRightError> {
    match entry()?.get_password() {
        Ok(raw) => serde_json::from_str(&raw).map(Some).map_err(|e| {
            ViewRightError::Keyring(format!("stored update license is malformed: {e}"))
        }),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(e) => Err(ViewRightError::Keyring(format!(
            "could not read update license from secure storage: {e}"
        ))),
    }
}

#[tauri::command]
pub fn secure_update_license_set(value: StoredUpdateLicense) -> Result<(), ViewRightError> {
    let raw = serde_json::to_string(&value)
        .map_err(|e| ViewRightError::Keyring(format!("could not serialize update license: {e}")))?;
    entry()?.set_password(&raw).map_err(|e| {
        ViewRightError::Keyring(format!(
            "could not save update license to secure storage: {e}"
        ))
    })
}

#[tauri::command]
pub fn secure_update_license_delete() -> Result<(), ViewRightError> {
    match entry()?.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(e) => Err(ViewRightError::Keyring(format!(
            "could not remove update license from secure storage: {e}"
        ))),
    }
}

fn entry() -> Result<Entry, ViewRightError> {
    Entry::new(SERVICE, USER)
        .map_err(|e| ViewRightError::Keyring(format!("could not open secure update license: {e}")))
}

// ─── Durable device id ───────────────────────────────────────────────────────
// Kept in the keyring so it survives an app-data / browser-storage clear; the renderer
// caches it in localStorage for synchronous access and reconciles via ensureDeviceId().
const DEVICE_SERVICE: &str = "cc.viewright.device";
const DEVICE_USER: &str = "device-id";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredDeviceId {
    pub id: String,
}

fn device_entry() -> Result<Entry, ViewRightError> {
    Entry::new(DEVICE_SERVICE, DEVICE_USER)
        .map_err(|e| ViewRightError::Keyring(format!("could not open secure device id: {e}")))
}

#[tauri::command]
pub fn secure_device_id_get() -> Result<Option<StoredDeviceId>, ViewRightError> {
    match device_entry()?.get_password() {
        Ok(raw) => serde_json::from_str(&raw)
            .map(Some)
            .map_err(|e| ViewRightError::Keyring(format!("stored device id is malformed: {e}"))),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(e) => Err(ViewRightError::Keyring(format!(
            "could not read device id from secure storage: {e}"
        ))),
    }
}

#[tauri::command]
pub fn secure_device_id_set(value: StoredDeviceId) -> Result<(), ViewRightError> {
    let raw = serde_json::to_string(&value)
        .map_err(|e| ViewRightError::Keyring(format!("could not serialize device id: {e}")))?;
    device_entry()?.set_password(&raw).map_err(|e| {
        ViewRightError::Keyring(format!("could not save device id to secure storage: {e}"))
    })
}
