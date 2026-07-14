use std::{collections::HashMap, sync::Mutex};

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
/// Verifies signature + app + expiry and binds the token to the native credential-store
/// device identity. Renderer-controlled license metadata is never an authorization input.
#[allow(dead_code)]
pub fn pro_entitlement() -> Option<rightkit_license::Entitlement> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    pro_entitlement_with(
        secure_update_license_get,
        read_device_id,
        now,
        |token, native_device_id, now| {
            rightkit_license::verify_token(
                token,
                &LICENSE_PUBKEY,
                "viewright",
                native_device_id,
                now,
            )
        },
    )
}

fn pro_entitlement_with<L, D, V, LicenseError, DeviceError, VerifyError>(
    read_license: L,
    read_native_device_id: D,
    now: i64,
    verify: V,
) -> Option<rightkit_license::Entitlement>
where
    L: FnOnce() -> Result<Option<StoredUpdateLicense>, LicenseError>,
    D: FnOnce() -> Result<Option<StoredDeviceId>, DeviceError>,
    V: FnOnce(&str, &str, i64) -> Result<rightkit_license::Entitlement, VerifyError>,
{
    let license = read_license().ok().flatten()?;
    let token = license.signed_token.as_deref()?.trim();
    if token.is_empty() {
        return None;
    }

    let native_device = read_native_device_id().ok().flatten()?;
    let native_device_id = native_device.id.trim();
    if native_device_id.is_empty() {
        return None;
    }

    verify(token, native_device_id, now)
        .ok()
        .filter(rightkit_license::Entitlement::is_pro)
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
static DEVICE_ID_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredDeviceId {
    pub id: String,
}

fn device_entry() -> Result<Entry, ViewRightError> {
    Entry::new(DEVICE_SERVICE, DEVICE_USER)
        .map_err(|e| ViewRightError::Keyring(format!("could not open secure device id: {e}")))
}

fn read_device_id() -> Result<Option<StoredDeviceId>, ViewRightError> {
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

fn write_device_id(value: StoredDeviceId) -> Result<(), ViewRightError> {
    let raw = serde_json::to_string(&value)
        .map_err(|e| ViewRightError::Keyring(format!("could not serialize device id: {e}")))?;
    device_entry()?.set_password(&raw).map_err(|e| {
        ViewRightError::Keyring(format!("could not save device id to secure storage: {e}"))
    })
}

fn secure_device_id_get_or_create_with<E, R, W, G>(
    read: R,
    write: W,
    generate: G,
) -> Result<StoredDeviceId, E>
where
    R: FnOnce() -> Result<Option<StoredDeviceId>, E>,
    W: FnOnce(&StoredDeviceId) -> Result<(), E>,
    G: FnOnce() -> Result<StoredDeviceId, E>,
{
    let _guard = DEVICE_ID_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some(stored) = read()? {
        return Ok(stored);
    }
    let created = generate()?;
    write(&created)?;
    Ok(created)
}

fn generate_native_device_id() -> Result<StoredDeviceId, ViewRightError> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes)
        .map_err(|e| ViewRightError::Keyring(format!("could not generate device id: {e}")))?;
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    Ok(StoredDeviceId {
        id: format!(
            "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
            bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
            bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]
        ),
    })
}

/// Return the credential-store device identity, creating it natively exactly once.
/// The command accepts no renderer-supplied identity.
#[tauri::command]
pub fn secure_device_id_get_or_create() -> Result<StoredDeviceId, ViewRightError> {
    secure_device_id_get_or_create_with(
        read_device_id,
        |value| write_device_id(value.clone()),
        generate_native_device_id,
    )
}

#[cfg(test)]
mod tests {
    use super::{
        generate_native_device_id, pro_entitlement_with, secure_device_id_get_or_create,
        secure_device_id_get_or_create_with, StoredDeviceId, StoredUpdateLicense,
    };
    use std::sync::{Arc, Mutex};

    // Public cross-language RightKit vector: a real Ed25519-signed entitlement for
    // `heardright` / `dev-1`. These tests exercise which device identity ViewRight
    // supplies to the shared verifier; RightKit separately owns app-specific signing.
    const SIGNED_TOKEN_PUBKEY: [u8; 32] = [
        108, 142, 220, 5, 154, 87, 124, 180, 244, 31, 25, 204, 0, 155, 84, 165, 16, 227, 134, 87,
        61, 66, 199, 238, 168, 219, 128, 145, 39, 235, 80, 211,
    ];
    const SIGNED_TOKEN: &str = "eyJ2IjoyLCJpZCI6ImxpY18xIiwiYXBwIjoiaGVhcmRyaWdodCIsInRpZXIiOiJwcm8iLCJmZWF0dXJlcyI6WyJ3YWtlX3dvcmQiLCJ2b2ljZV9jb21tYW5kcyJdLCJkZXZpY2VfaWQiOiJkZXYtMSIsImlhdCI6MTAwMCwiZXhwIjo5OTk5OTk5OTk5fQ.JNmWEwG16VehpwJz9SooQIia0k1Ht0c150jca86h7sAnFj9tKuPO8yZhfyR48vx3Yd_03RQyYYtbKm08TCgsBg";
    const SIGNED_PLUS_TOKEN_PUBKEY: [u8; 32] = [
        215, 90, 152, 1, 130, 177, 10, 183, 213, 75, 254, 211, 201, 100, 7, 58, 14, 225, 114, 243,
        218, 166, 35, 37, 175, 2, 26, 104, 247, 7, 81, 26,
    ];
    const SIGNED_PLUS_TOKEN: &str = "eyJ2IjoyLCJpZCI6ImxpY19wbHVzXzEiLCJhcHAiOiJoZWFyZHJpZ2h0IiwidGllciI6InBsdXMiLCJmZWF0dXJlcyI6W10sImRldmljZV9pZCI6ImRldi0xIiwiaWF0IjoxMDAwLCJleHAiOjk5OTk5OTk5OTl9.WqUTmimRBqof30lsBcFqyiaLicd74NOFiSsYQaeDUPKA7wcyYjwG4RZVki4f_ULeIE92Auh3dVBYG2pDYUEKDw";

    fn stored_license(device_id: &str, signed_token: Option<&str>) -> StoredUpdateLicense {
        StoredUpdateLicense {
            activated_at: None,
            activation_token: None,
            device_id: device_id.to_string(),
            key: None,
            license_id: None,
            message: None,
            status: "active".to_string(),
            updates_until: None,
            signed_token: signed_token.map(str::to_string),
        }
    }

    fn entitlement(device_id: &str) -> rightkit_license::Entitlement {
        rightkit_license::Entitlement {
            v: 2,
            id: "license-1".to_string(),
            app: "viewright".to_string(),
            tier: "pro".to_string(),
            features: vec!["paid_updates".to_string()],
            device_id: device_id.to_string(),
            iat: 1,
            exp: i64::MAX,
        }
    }

    #[test]
    fn copied_valid_token_denies_when_stored_metadata_is_spoofed_on_another_native_device() {
        let result = pro_entitlement_with(
            || Ok::<_, ()>(Some(stored_license("dev-1", Some(SIGNED_TOKEN)))),
            || {
                Ok::<_, ()>(Some(StoredDeviceId {
                    id: "different-native-device".to_string(),
                }))
            },
            2_000,
            |token, native_device_id, now| {
                rightkit_license::verify_token(
                    token,
                    &SIGNED_TOKEN_PUBKEY,
                    "heardright",
                    native_device_id,
                    now,
                )
            },
        );

        assert!(result.is_none());
    }

    #[test]
    fn correct_native_device_grants_even_when_stored_metadata_is_spoofed() {
        let result = pro_entitlement_with(
            || {
                Ok::<_, ()>(Some(stored_license(
                    "spoofed-renderer-id",
                    Some(SIGNED_TOKEN),
                )))
            },
            || {
                Ok::<_, ()>(Some(StoredDeviceId {
                    id: "dev-1".to_string(),
                }))
            },
            2_000,
            |token, native_device_id, now| {
                rightkit_license::verify_token(
                    token,
                    &SIGNED_TOKEN_PUBKEY,
                    "heardright",
                    native_device_id,
                    now,
                )
            },
        );

        assert_eq!(
            result.map(|value| value.device_id),
            Some("dev-1".to_string())
        );
    }

    #[test]
    fn valid_signed_non_pro_entitlement_is_rejected() {
        let result = pro_entitlement_with(
            || Ok::<_, ()>(Some(stored_license("dev-1", Some(SIGNED_PLUS_TOKEN)))),
            || {
                Ok::<_, ()>(Some(StoredDeviceId {
                    id: "dev-1".to_string(),
                }))
            },
            2_000,
            |token, native_device_id, now| {
                rightkit_license::verify_token(
                    token,
                    &SIGNED_PLUS_TOKEN_PUBKEY,
                    "heardright",
                    native_device_id,
                    now,
                )
            },
        );

        assert!(result.is_none());
    }

    #[test]
    fn missing_empty_or_unreadable_native_identity_fails_closed() {
        let license = || Ok::<_, ()>(Some(stored_license("spoofed", Some("valid-token"))));
        let verify = |_token: &str, _device_id: &str, _now: i64| {
            Ok::<_, ()>(entitlement("should-not-verify"))
        };

        assert!(pro_entitlement_with(license, || Ok::<_, ()>(None), 10, verify).is_none());
        assert!(pro_entitlement_with(
            license,
            || Ok::<_, ()>(Some(StoredDeviceId {
                id: "   ".to_string()
            })),
            10,
            verify,
        )
        .is_none());
        assert!(pro_entitlement_with(
            license,
            || Err::<Option<StoredDeviceId>, _>("native read failed"),
            10,
            verify,
        )
        .is_none());
    }

    #[test]
    fn missing_or_empty_signed_token_fails_closed() {
        for signed_token in [None, Some(""), Some("   ")] {
            let result = pro_entitlement_with(
                || Ok::<_, ()>(Some(stored_license("spoofed", signed_token))),
                || {
                    Ok::<_, ()>(Some(StoredDeviceId {
                        id: "licensed-device".to_string(),
                    }))
                },
                10,
                |_token, _device_id, _now| Ok::<_, ()>(entitlement("licensed-device")),
            );
            assert!(result.is_none());
        }
    }

    #[test]
    fn atomic_device_id_returns_one_value_across_concurrent_first_run_calls() {
        let stored = Arc::new(Mutex::new(None::<StoredDeviceId>));
        let generated = Arc::new(Mutex::new(0_u32));
        let mut workers = Vec::new();

        for _ in 0..12 {
            let stored = Arc::clone(&stored);
            let generated = Arc::clone(&generated);
            workers.push(std::thread::spawn(move || {
                secure_device_id_get_or_create_with(
                    || Ok::<_, String>(stored.lock().unwrap().clone()),
                    |value| {
                        *stored.lock().unwrap() = Some(value.clone());
                        Ok::<_, String>(())
                    },
                    || {
                        let mut count = generated.lock().unwrap();
                        *count += 1;
                        Ok::<_, String>(StoredDeviceId {
                            id: format!("native-{count}"),
                        })
                    },
                )
                .unwrap()
            }));
        }

        let ids: Vec<_> = workers
            .into_iter()
            .map(|worker| worker.join().unwrap().id)
            .collect();
        assert!(ids.iter().all(|id| id == &ids[0]));
        assert_eq!(*generated.lock().unwrap(), 1);
    }

    #[test]
    fn atomic_device_id_command_accepts_no_renderer_identity_argument() {
        let command: fn() -> Result<StoredDeviceId, crate::error::ViewRightError> =
            secure_device_id_get_or_create;
        let _ = command;
    }

    #[test]
    fn native_device_id_is_uuid_v4() {
        let id = generate_native_device_id().unwrap().id;
        assert_eq!(id.len(), 36);
        assert_eq!(&id[14..15], "4");
        assert!(matches!(&id[19..20], "8" | "9" | "a" | "b"));
    }
}
