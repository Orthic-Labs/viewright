use std::collections::HashMap;

use keyring_core::{Entry, Error as KeyringError};
use serde::{Deserialize, Serialize};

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
pub fn secure_update_license_get() -> Result<Option<StoredUpdateLicense>, String> {
    match entry()?.get_password() {
        Ok(raw) => serde_json::from_str(&raw)
            .map(Some)
            .map_err(|e| format!("stored update license is malformed: {e}")),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(e) => Err(format!(
            "could not read update license from secure storage: {e}"
        )),
    }
}

#[tauri::command]
pub fn secure_update_license_set(license: StoredUpdateLicense) -> Result<(), String> {
    let raw = serde_json::to_string(&license)
        .map_err(|e| format!("could not serialize update license: {e}"))?;
    entry()?
        .set_password(&raw)
        .map_err(|e| format!("could not save update license to secure storage: {e}"))
}

#[tauri::command]
pub fn secure_update_license_delete() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(e) => Err(format!(
            "could not remove update license from secure storage: {e}"
        )),
    }
}

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, USER).map_err(|e| format!("could not open secure update license: {e}"))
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

fn device_entry() -> Result<Entry, String> {
    Entry::new(DEVICE_SERVICE, DEVICE_USER)
        .map_err(|e| format!("could not open secure device id: {e}"))
}

#[tauri::command]
pub fn secure_device_id_get() -> Result<Option<StoredDeviceId>, String> {
    match device_entry()?.get_password() {
        Ok(raw) => serde_json::from_str(&raw)
            .map(Some)
            .map_err(|e| format!("stored device id is malformed: {e}")),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(e) => Err(format!("could not read device id from secure storage: {e}")),
    }
}

#[tauri::command]
pub fn secure_device_id_set(value: StoredDeviceId) -> Result<(), String> {
    let raw =
        serde_json::to_string(&value).map_err(|e| format!("could not serialize device id: {e}"))?;
    device_entry()?
        .set_password(&raw)
        .map_err(|e| format!("could not save device id to secure storage: {e}"))
}
