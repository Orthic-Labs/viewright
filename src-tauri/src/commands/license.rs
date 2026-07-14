use std::{collections::HashMap, sync::LazyLock};

use keyring_core::{Entry, Error as KeyringError};
use rightkit_tauri::{
    DeviceService, LicenseRecord, NoopHook, SecureService, SecureStore, StorageError,
};
use serde::{Deserialize, Serialize};

use crate::error::ViewRightError;
use crate::native_license_adapter::{authorize_pro, get_or_create_device};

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

impl LicenseRecord for StoredUpdateLicense {
    fn signed_token(&self) -> Option<&str> {
        self.signed_token.as_deref()
    }
}

struct LicenseKeyringStore;
struct DeviceKeyringStore;

static LICENSE_STORE: LicenseKeyringStore = LicenseKeyringStore;
static DEVICE_STORE: LazyLock<DeviceService<DeviceKeyringStore>> =
    LazyLock::new(|| DeviceService::new(DeviceKeyringStore));

fn keyring_message(error: ViewRightError) -> String {
    match error {
        ViewRightError::Keyring(message) => message,
        other => other.to_string(),
    }
}

fn storage_error(error: StorageError) -> ViewRightError {
    ViewRightError::Keyring(error.message)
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
/// Verifies signature + app + expiry and binds the token to the native credential-store
/// device identity. Renderer-controlled license metadata is never an authorization input.
#[allow(dead_code)]
pub fn pro_entitlement() -> Option<rightkit_license::Entitlement> {
    authorize_pro::<StoredUpdateLicense, _, _>(
        &LICENSE_STORE,
        &DEVICE_STORE,
        &LICENSE_PUBKEY,
        "viewright",
    )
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

impl SecureStore<StoredUpdateLicense> for LicenseKeyringStore {
    fn get(&self) -> Result<Option<StoredUpdateLicense>, String> {
        match entry().map_err(keyring_message)?.get_password() {
            Ok(raw) => serde_json::from_str(&raw)
                .map(Some)
                .map_err(|error| format!("stored update license is malformed: {error}")),
            Err(KeyringError::NoEntry) => Ok(None),
            Err(error) => Err(format!(
                "could not read update license from secure storage: {error}"
            )),
        }
    }

    fn set(&self, value: &StoredUpdateLicense) -> Result<(), String> {
        let raw = serde_json::to_string(value)
            .map_err(|error| format!("could not serialize update license: {error}"))?;
        entry()
            .map_err(keyring_message)?
            .set_password(&raw)
            .map_err(|error| format!("could not save update license to secure storage: {error}"))
    }

    fn delete(&self) -> Result<(), String> {
        match entry().map_err(keyring_message)?.delete_credential() {
            Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
            Err(error) => Err(format!(
                "could not remove update license from secure storage: {error}"
            )),
        }
    }
}

#[tauri::command]
pub fn secure_update_license_get() -> Result<Option<StoredUpdateLicense>, ViewRightError> {
    SecureService::new(&LICENSE_STORE, &NoopHook)
        .get()
        .map_err(storage_error)
}

#[tauri::command]
pub fn secure_update_license_set(value: StoredUpdateLicense) -> Result<(), ViewRightError> {
    SecureService::new(&LICENSE_STORE, &NoopHook)
        .set(&value)
        .map_err(storage_error)
}

#[tauri::command]
pub fn secure_update_license_delete() -> Result<(), ViewRightError> {
    SecureService::new(&LICENSE_STORE, &NoopHook)
        .delete()
        .map_err(storage_error)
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

impl SecureStore<String> for DeviceKeyringStore {
    fn get(&self) -> Result<Option<String>, String> {
        match device_entry().map_err(keyring_message)?.get_password() {
            Ok(raw) => serde_json::from_str::<StoredDeviceId>(&raw)
                .map(|stored| (!stored.id.trim().is_empty()).then_some(stored.id))
                .map_err(|error| format!("stored device id is malformed: {error}")),
            Err(KeyringError::NoEntry) => Ok(None),
            Err(error) => Err(format!(
                "could not read device id from secure storage: {error}"
            )),
        }
    }

    fn set(&self, id: &String) -> Result<(), String> {
        let raw = serde_json::to_string(&StoredDeviceId { id: id.clone() })
            .map_err(|error| format!("could not serialize device id: {error}"))?;
        device_entry()
            .map_err(keyring_message)?
            .set_password(&raw)
            .map_err(|error| format!("could not save device id to secure storage: {error}"))
    }

    fn delete(&self) -> Result<(), String> {
        match device_entry().map_err(keyring_message)?.delete_credential() {
            Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
            Err(error) => Err(format!(
                "could not remove device id from secure storage: {error}"
            )),
        }
    }
}

/// Return the credential-store device identity, creating it natively exactly once.
/// The command accepts no renderer-supplied identity.
#[tauri::command]
pub fn secure_device_id_get_or_create() -> Result<StoredDeviceId, ViewRightError> {
    get_or_create_device(&DEVICE_STORE)
        .map(|id| StoredDeviceId { id })
        .map_err(ViewRightError::Keyring)
}

#[cfg(test)]
mod tests {
    use super::{secure_device_id_get_or_create, StoredDeviceId};

    #[test]
    fn atomic_device_id_command_accepts_no_renderer_identity_argument() {
        let command: fn() -> Result<StoredDeviceId, crate::error::ViewRightError> =
            secure_device_id_get_or_create;
        let _ = command;
    }
}
