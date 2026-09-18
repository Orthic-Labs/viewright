use std::{
    sync::LazyLock,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
use std::collections::HashMap;
#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
use std::sync::Mutex;
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
use std::sync::OnceLock;

use base64::Engine;
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
use keyring_core::{Entry, Error as KeyringError};
use rightkit_license::VerifyError;
use rightkit_tauri::{DeviceService, NoopHook, SecureService, SecureStore, StorageError};
use serde::{Deserialize, Serialize};

use crate::error::ViewRightError;
use crate::license_clock::{
    reanchor_license_clock, reconcile_license_clock, LicenseClockDecision, LicenseClockState,
    CLOCK_ROLLBACK_TOLERANCE_SECS,
};
use crate::native_license_adapter::get_or_create_device;

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
const SERVICE: &str = "cc.viewright.updates";
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
const USER: &str = "activation";
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
const DEVICE_SERVICE: &str = "cc.viewright.device";
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
const DEVICE_USER: &str = "device-id";
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
const CLOCK_SERVICE: &str = "cc.viewright.license-clock";
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
const CLOCK_USER: &str = "highest-seen-unix";
const LICENSE_REFRESH_URL: &str = "https://viewright.cc/v1/licenses/refresh";
const CLOCK_WRITE_INTERVAL_SECS: i64 = 60;

struct ProcessClockAnchor {
    id: String,
    started: Instant,
    wall_at_start: i64,
}

static PROCESS_CLOCK: LazyLock<ProcessClockAnchor> = LazyLock::new(|| {
    let wall_at_start = system_now_unix().unwrap_or_default();
    let mut nonce = [0_u8; 16];
    let _ = getrandom::fill(&mut nonce);
    let nonce = nonce
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    ProcessClockAnchor {
        id: format!("{}-{wall_at_start}-{nonce}", std::process::id()),
        started: Instant::now(),
        wall_at_start,
    }
});

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredUpdateLicense {
    pub activated_at: Option<String>,
    pub activation_token: Option<String>,
    pub device_id: String,
    pub entitlements: Option<serde_json::Value>,
    pub entitlement_stage: Option<String>,
    pub key: Option<String>,
    pub license_id: Option<String>,
    pub license_issued_at: Option<String>,
    #[serde(default)]
    pub license_clock_initialized: bool,
    pub license_kind: Option<String>,
    pub last_refreshed_at: Option<String>,
    pub message: Option<String>,
    pub signed_token: Option<String>,
    pub status: String,
    #[serde(default, alias = "updatesUntil")]
    pub valid_until: Option<String>,
    pub confirmation_due_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenseLifecycleSnapshot {
    kind: &'static str,
    is_pro: bool,
    entitlement_id: Option<String>,
    expires_at_unix: Option<i64>,
    confirmation_due_at_unix: Option<i64>,
    message: Option<String>,
}

#[derive(Debug, Deserialize)]
struct SignedLifecycleClaims {
    id: String,
    iat: i64,
    exp: i64,
    #[serde(default)]
    license_kind: Option<String>,
    #[serde(default)]
    entitlement_stage: Option<String>,
    #[serde(default)]
    license_issued_at: Option<i64>,
    #[serde(default)]
    confirmation_due_at: Option<i64>,
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
#[derive(Debug, Deserialize, Serialize)]
struct StoredLicenseClock {
    v: u8,
    highest_seen: i64,
    trusted_process: String,
    #[serde(default)]
    last_server_iat: i64,
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
impl From<StoredLicenseClock> for LicenseClockState {
    fn from(value: StoredLicenseClock) -> Self {
        Self {
            highest_seen: value.highest_seen,
            trusted_process: value.trusted_process,
            last_server_iat: value.last_server_iat,
        }
    }
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
impl From<&LicenseClockState> for StoredLicenseClock {
    fn from(value: &LicenseClockState) -> Self {
        Self {
            v: 1,
            highest_seen: value.highest_seen,
            trusted_process: value.trusted_process.clone(),
            last_server_iat: value.last_server_iat,
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LicenseRefreshRequest<'a> {
    app: &'static str,
    activation_token: &'a str,
    device_id: &'a str,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LicenseRefreshResponse {
    status: String,
    signed_token: Option<String>,
    valid_until: Option<String>,
    entitlements: Option<serde_json::Value>,
    license_kind: Option<String>,
    entitlement_stage: Option<String>,
    license_issued_at: Option<String>,
    confirmation_due_at: Option<String>,
    message: Option<String>,
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
struct LicenseKeyringStore;
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
struct DeviceKeyringStore;

#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
struct EphemeralLicenseStore;
#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
struct EphemeralDeviceStore;

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
static LICENSE_STORE: LicenseKeyringStore = LicenseKeyringStore;
#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
static LICENSE_STORE: EphemeralLicenseStore = EphemeralLicenseStore;
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
static DEVICE_STORE: LazyLock<DeviceService<DeviceKeyringStore>> =
    LazyLock::new(|| DeviceService::new(DeviceKeyringStore));
#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
static DEVICE_STORE: LazyLock<DeviceService<EphemeralDeviceStore>> =
    LazyLock::new(|| DeviceService::new(EphemeralDeviceStore));
#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
static EPHEMERAL_LICENSE: LazyLock<Mutex<Option<StoredUpdateLicense>>> =
    LazyLock::new(|| Mutex::new(None));
#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
static EPHEMERAL_DEVICE: LazyLock<Mutex<Option<String>>> = LazyLock::new(|| Mutex::new(None));
#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
static EPHEMERAL_CLOCK: LazyLock<Mutex<Option<LicenseClockState>>> =
    LazyLock::new(|| Mutex::new(None));
#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
static SECURE_STORE_INITIALIZED: OnceLock<Result<(), String>> = OnceLock::new();

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn keyring_message(error: ViewRightError) -> String {
    match error {
        ViewRightError::Keyring(message) => message,
        other => other.to_string(),
    }
}

fn storage_error(error: StorageError) -> ViewRightError {
    ViewRightError::Keyring(error.message)
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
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

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn ensure_secure_license_store() -> Result<(), ViewRightError> {
    SECURE_STORE_INITIALIZED
        .get_or_init(init_secure_license_store)
        .as_ref()
        .map_err(|error| ViewRightError::Keyring(error.clone()))
        .copied()
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn keyring_set_json(
    entry_result: Result<Entry, ViewRightError>,
    raw: &str,
    what: &str,
) -> Result<(), String> {
    entry_result
        .map_err(keyring_message)?
        .set_password(raw)
        .map_err(|error| format!("could not save {what} to secure storage: {error}"))
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn keyring_delete(entry_result: Result<Entry, ViewRightError>, what: &str) -> Result<(), String> {
    match entry_result.map_err(keyring_message)?.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(error) => Err(format!(
            "could not remove {what} from secure storage: {error}"
        )),
    }
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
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
        keyring_set_json(entry(), &raw, "update license")
    }

    fn delete(&self) -> Result<(), String> {
        keyring_delete(entry(), "update license")
    }
}

#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
impl SecureStore<StoredUpdateLicense> for EphemeralLicenseStore {
    fn get(&self) -> Result<Option<StoredUpdateLicense>, String> {
        EPHEMERAL_LICENSE
            .lock()
            .map_err(|_| "ephemeral license store lock poisoned".to_string())
            .map(|value| value.clone())
    }

    fn set(&self, value: &StoredUpdateLicense) -> Result<(), String> {
        *EPHEMERAL_LICENSE
            .lock()
            .map_err(|_| "ephemeral license store lock poisoned".to_string())? =
            Some(value.clone());
        Ok(())
    }

    fn delete(&self) -> Result<(), String> {
        *EPHEMERAL_LICENSE
            .lock()
            .map_err(|_| "ephemeral license store lock poisoned".to_string())? = None;
        Ok(())
    }
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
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
        keyring_set_json(device_entry(), &raw, "device id")
    }

    fn delete(&self) -> Result<(), String> {
        keyring_delete(device_entry(), "device id")
    }
}

#[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
impl SecureStore<String> for EphemeralDeviceStore {
    fn get(&self) -> Result<Option<String>, String> {
        EPHEMERAL_DEVICE
            .lock()
            .map_err(|_| "ephemeral device store lock poisoned".to_string())
            .map(|value| value.clone())
    }

    fn set(&self, id: &String) -> Result<(), String> {
        *EPHEMERAL_DEVICE
            .lock()
            .map_err(|_| "ephemeral device store lock poisoned".to_string())? = Some(id.clone());
        Ok(())
    }

    fn delete(&self) -> Result<(), String> {
        *EPHEMERAL_DEVICE
            .lock()
            .map_err(|_| "ephemeral device store lock poisoned".to_string())? = None;
        Ok(())
    }
}

fn secure_update_license_get_inner() -> Result<Option<StoredUpdateLicense>, ViewRightError> {
    SecureService::new(&LICENSE_STORE, &NoopHook)
        .get()
        .map_err(storage_error)
}

#[tauri::command]
pub async fn secure_update_license_get() -> Result<Option<StoredUpdateLicense>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(secure_update_license_get_inner)
        .await
        .map_err(|error| ViewRightError::Other(format!("join secure license read: {error}")))?
}

fn secure_update_license_set_inner(mut value: StoredUpdateLicense) -> Result<(), ViewRightError> {
    let clock_was_initialized = LICENSE_STORE
        .get()
        .map_err(ViewRightError::Keyring)?
        .is_some_and(|current| current.license_clock_initialized);
    let prior_clock = read_license_clock()?;
    if clock_was_initialized && prior_clock.is_none() {
        return Err(ViewRightError::Keyring(
            "secure license clock is missing; correct the clock and reactivate online".to_string(),
        ));
    }
    if let Some(token) = value.signed_token.as_deref() {
        if prior_clock.is_none() {
            let claims = signed_lifecycle_claims(token)?;
            let device_id = native_device_id()?;
            let verified = rightkit_license::verify_token(
                token,
                &LICENSE_PUBKEY,
                "viewright",
                &device_id,
                claims.iat,
            )
            .map_err(|error| {
                ViewRightError::Other(format!("initial license verification failed: {error}"))
            })?;
            if !verified.is_pro() {
                return Err(ViewRightError::Other(
                    "initial signed license does not grant paid updates".to_string(),
                ));
            }
            persist_license_clock(
                &LicenseClockState {
                    highest_seen: system_now_unix()?.max(claims.iat),
                    trusted_process: PROCESS_CLOCK.id.clone(),
                    last_server_iat: claims.iat,
                },
                None,
                true,
            )?;
        }
        value.license_clock_initialized = true;
    } else {
        value.license_clock_initialized = clock_was_initialized;
    }
    SecureService::new(&LICENSE_STORE, &NoopHook)
        .set(&value)
        .map_err(storage_error)
}

#[tauri::command]
pub async fn secure_update_license_set(value: StoredUpdateLicense) -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || secure_update_license_set_inner(value))
        .await
        .map_err(|error| ViewRightError::Other(format!("join secure license write: {error}")))?
}

fn secure_update_license_delete_inner() -> Result<(), ViewRightError> {
    SecureService::new(&LICENSE_STORE, &NoopHook)
        .delete()
        .map_err(storage_error)
}

#[tauri::command]
pub async fn secure_update_license_delete() -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(secure_update_license_delete_inner)
        .await
        .map_err(|error| ViewRightError::Other(format!("join secure license delete: {error}")))?
}

fn lifecycle_snapshot_inner(now_unix: i64) -> Result<LicenseLifecycleSnapshot, ViewRightError> {
    let Some(mut license) = secure_update_license_get_inner()? else {
        return Ok(lifecycle_snapshot("free", false, None, None, None));
    };
    let Some(token) = license.signed_token.as_deref() else {
        return Ok(lifecycle_snapshot(
            "invalid",
            false,
            None,
            None,
            Some("A current signed update license is required.".to_string()),
        ));
    };
    let device_id = native_device_id()?;
    let claims = signed_lifecycle_claims(token)?;
    let prior_clock = read_license_clock()?;
    if license.license_clock_initialized && prior_clock.is_none() {
        return Err(ViewRightError::Keyring(
            "secure license clock is missing; correct the clock and reactivate online".to_string(),
        ));
    }
    let (effective_now, next_clock) = match reconcile_license_clock(
        now_unix,
        monotonic_now_unix(),
        &PROCESS_CLOCK.id,
        prior_clock.as_ref(),
    ) {
        LicenseClockDecision::Trusted {
            effective_now,
            next,
        } => (effective_now, next),
        LicenseClockDecision::Rollback { highest_seen } => {
            return Ok(lifecycle_snapshot(
                "clock_repair_required",
                false,
                Some(claims.exp),
                claims.confirmation_due_at,
                Some(format!(
                    "device clock moved backwards or stopped advancing after restart (last trusted time {highest_seen})"
                )),
            ));
        }
    };

    let verified = match rightkit_license::verify_token(
        token,
        &LICENSE_PUBKEY,
        "viewright",
        &device_id,
        effective_now,
    ) {
        Ok(entitlement) => entitlement,
        Err(VerifyError::Expired { .. }) => rightkit_license::verify_token(
            token,
            &LICENSE_PUBKEY,
            "viewright",
            &device_id,
            claims.exp.saturating_sub(1),
        )
        .map_err(|error| {
            ViewRightError::Other(format!("license lifecycle verification failed: {error}"))
        })?,
        Err(error) => {
            return Ok(lifecycle_snapshot(
                "invalid",
                false,
                Some(claims.exp),
                claims.confirmation_due_at,
                Some(error.to_string()),
            ));
        }
    };

    if !verified.is_pro() {
        return Ok(lifecycle_snapshot(
            "free",
            false,
            Some(claims.exp),
            claims.confirmation_due_at,
            None,
        ));
    }
    if effective_now.saturating_add(CLOCK_ROLLBACK_TOLERANCE_SECS) < claims.iat {
        return Ok(lifecycle_snapshot(
            "invalid",
            false,
            Some(claims.exp),
            claims.confirmation_due_at,
            Some("The license issue time is later than the device clock.".to_string()),
        ));
    }

    persist_license_clock(&next_clock, prior_clock.as_ref(), false)?;
    if !license.license_clock_initialized {
        license.license_clock_initialized = true;
        LICENSE_STORE
            .set(&license)
            .map_err(ViewRightError::Keyring)?;
    }
    let mut snapshot = classify_signed_lifecycle(&claims, effective_now);
    snapshot.entitlement_id = Some(claims.id);
    Ok(snapshot)
}

fn read_license_clock() -> Result<Option<LicenseClockState>, ViewRightError> {
    #[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
    {
        EPHEMERAL_CLOCK
            .lock()
            .map_err(|_| ViewRightError::Keyring("ephemeral license clock lock poisoned".into()))
            .map(|value| value.clone())
    }

    #[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
    match license_clock_entry()?.get_password() {
        Ok(raw) => {
            if let Ok(stored) = serde_json::from_str::<StoredLicenseClock>(&raw) {
                if stored.v != 1 {
                    return Err(ViewRightError::Keyring(
                        "stored license clock has an unsupported version".to_string(),
                    ));
                }
                return Ok(Some(stored.into()));
            }
            raw.parse::<i64>()
                .map(|highest_seen| {
                    Some(LicenseClockState {
                        highest_seen,
                        trusted_process: "legacy".to_string(),
                        last_server_iat: 0,
                    })
                })
                .map_err(|_| ViewRightError::Keyring("stored license clock is malformed".into()))
        }
        Err(KeyringError::NoEntry) => Ok(None),
        Err(error) => Err(ViewRightError::Keyring(format!(
            "could not read license clock from secure storage: {error}"
        ))),
    }
}

fn persist_license_clock(
    next: &LicenseClockState,
    prior: Option<&LicenseClockState>,
    force: bool,
) -> Result<(), ViewRightError> {
    if !force {
        if let Some(prior) = prior {
            let identity_changed = next.trusted_process != prior.trusted_process;
            let server_iat_changed = next.last_server_iat != prior.last_server_iat;
            let interval_elapsed =
                next.highest_seen >= prior.highest_seen.saturating_add(CLOCK_WRITE_INTERVAL_SECS);
            if !identity_changed && !server_iat_changed && !interval_elapsed {
                return Ok(());
            }
        }
    }

    #[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
    {
        *EPHEMERAL_CLOCK.lock().map_err(|_| {
            ViewRightError::Keyring("ephemeral license clock lock poisoned".into())
        })? = Some(next.clone());
        Ok(())
    }

    #[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
    {
        let raw = serde_json::to_string(&StoredLicenseClock::from(next)).map_err(|error| {
            ViewRightError::Keyring(format!("could not serialize license clock: {error}"))
        })?;
        license_clock_entry()?.set_password(&raw).map_err(|error| {
            ViewRightError::Keyring(format!("could not save license clock: {error}"))
        })
    }
}

fn monotonic_now_unix() -> i64 {
    let elapsed = i64::try_from(PROCESS_CLOCK.started.elapsed().as_secs()).unwrap_or(i64::MAX);
    PROCESS_CLOCK.wall_at_start.saturating_add(elapsed)
}

fn signed_lifecycle_claims(token: &str) -> Result<SignedLifecycleClaims, ViewRightError> {
    let payload = token
        .split_once('.')
        .map(|(payload, _)| payload)
        .ok_or_else(|| ViewRightError::Other("license token is malformed".to_string()))?;
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(payload)
        .map_err(|_| ViewRightError::Other("license token is not valid base64url".to_string()))?;
    serde_json::from_slice(&bytes)
        .map_err(|error| ViewRightError::Other(format!("license payload parse error: {error}")))
}

fn classify_signed_lifecycle(
    claims: &SignedLifecycleClaims,
    now_unix: i64,
) -> LicenseLifecycleSnapshot {
    let expired = now_unix >= claims.exp;
    let valid_shape = match (
        claims.license_kind.as_deref(),
        claims.entitlement_stage.as_deref(),
        claims.license_issued_at,
        claims.confirmation_due_at,
    ) {
        (None, None, None, None) => {
            return lifecycle_snapshot(
                if expired { "invalid" } else { "active_legacy" },
                !expired,
                Some(claims.exp),
                None,
                expired.then(|| "The signed update license has expired.".to_string()),
            );
        }
        (Some("trial" | "term"), Some("time_bound"), Some(issued), None) => {
            issued <= claims.iat && claims.iat <= claims.exp
        }
        (Some("lifetime"), Some("provisional"), Some(issued), Some(due)) => {
            issued <= claims.iat && claims.iat < due && claims.exp == due
        }
        (Some("lifetime"), Some("final"), Some(issued), Some(due)) => {
            issued <= due && due <= claims.iat && claims.iat <= claims.exp
        }
        _ => false,
    };
    if !valid_shape {
        return lifecycle_snapshot(
            "invalid",
            false,
            Some(claims.exp),
            claims.confirmation_due_at,
            Some("The signed update-license lifecycle is invalid.".to_string()),
        );
    }

    match (
        claims.license_kind.as_deref(),
        claims.entitlement_stage.as_deref(),
        expired,
    ) {
        (Some("trial"), Some("time_bound"), false) => {
            lifecycle_snapshot("active_trial", true, Some(claims.exp), None, None)
        }
        (Some("trial"), Some("time_bound"), true) => {
            lifecycle_snapshot("expired_trial", false, Some(claims.exp), None, None)
        }
        (Some("term"), Some("time_bound"), false) => {
            lifecycle_snapshot("active_legacy", true, Some(claims.exp), None, None)
        }
        (Some("lifetime"), Some("provisional"), false) => lifecycle_snapshot(
            "active_lifetime_provisional",
            true,
            Some(claims.exp),
            claims.confirmation_due_at,
            None,
        ),
        (Some("lifetime"), Some("provisional"), true) => lifecycle_snapshot(
            "verification_required",
            false,
            Some(claims.exp),
            claims.confirmation_due_at,
            None,
        ),
        (Some("lifetime"), Some("final"), false) => lifecycle_snapshot(
            "active_lifetime",
            true,
            Some(claims.exp),
            claims.confirmation_due_at,
            None,
        ),
        _ => lifecycle_snapshot(
            "invalid",
            false,
            Some(claims.exp),
            claims.confirmation_due_at,
            Some("The signed update license has expired.".to_string()),
        ),
    }
}

fn lifecycle_snapshot(
    kind: &'static str,
    is_pro: bool,
    expires_at_unix: Option<i64>,
    confirmation_due_at_unix: Option<i64>,
    message: Option<String>,
) -> LicenseLifecycleSnapshot {
    LicenseLifecycleSnapshot {
        kind,
        is_pro,
        entitlement_id: None,
        expires_at_unix,
        confirmation_due_at_unix,
        message,
    }
}

fn refresh_license_and_reanchor_inner() -> Result<(), ViewRightError> {
    let Some(mut license) = secure_update_license_get_inner()? else {
        return Err(ViewRightError::Other(
            "No update license is activated on this device.".to_string(),
        ));
    };
    let activation_token = license
        .activation_token
        .clone()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            ViewRightError::Other("The activated license has no refresh credential.".to_string())
        })?;
    // Legacy paid records predate signed lifecycle tokens and the secure clock. Their
    // activation token is still a server-issued refresh credential, so allow one online
    // bootstrap and establish both pieces only after the returned token verifies locally.
    let old_signed_token = license.signed_token.clone();
    let prior_clock = read_license_clock()?;
    if license.license_clock_initialized && prior_clock.is_none() {
        return Err(ViewRightError::Keyring(
            "secure license clock is missing; reactivate before online repair".to_string(),
        ));
    }

    let device_id = native_device_id()?;
    let request = LicenseRefreshRequest {
        app: "viewright",
        activation_token: &activation_token,
        device_id: &device_id,
    };
    let request_body = serde_json::to_string(&request).map_err(|error| {
        ViewRightError::Other(format!("could not encode license refresh: {error}"))
    })?;
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10)))
        .build()
        .into();
    let mut response = agent
        .post(LICENSE_REFRESH_URL)
        .header("content-type", "application/json")
        .send(request_body)
        .map_err(|error| ViewRightError::Other(format!("license refresh failed: {error}")))?;
    let body = response.body_mut().read_to_string().map_err(|error| {
        ViewRightError::Other(format!("could not read license refresh: {error}"))
    })?;
    let response: LicenseRefreshResponse = serde_json::from_str(&body).map_err(|error| {
        ViewRightError::Other(format!("license refresh response is malformed: {error}"))
    })?;
    if response.status != "active" {
        return Err(ViewRightError::Other(response.message.unwrap_or_else(
            || "The server no longer considers this update license active.".to_string(),
        )));
    }

    let signed_token = response
        .signed_token
        .clone()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            ViewRightError::Other(
                "The active refresh response did not include a signed token.".to_string(),
            )
        })?;
    if old_signed_token.as_deref() == Some(signed_token.as_str()) {
        return Err(ViewRightError::Other(
            "The server returned a replayed signed update-license token.".to_string(),
        ));
    }
    let claims = signed_lifecycle_claims(&signed_token)?;
    let verified = rightkit_license::verify_token(
        &signed_token,
        &LICENSE_PUBKEY,
        "viewright",
        &device_id,
        claims.iat,
    )
    .map_err(|error| {
        ViewRightError::Other(format!("fresh license token verification failed: {error}"))
    })?;
    if !verified.is_pro() || !classify_signed_lifecycle(&claims, claims.iat).is_pro {
        return Err(ViewRightError::Other(
            "The fresh signed token does not grant active paid updates.".to_string(),
        ));
    }
    let next_clock = refresh_clock_from_server(claims.iat, &PROCESS_CLOCK.id, prior_clock.as_ref())
        .ok_or_else(|| {
            ViewRightError::Other(
                "The server returned an old or replayed license timestamp.".to_string(),
            )
        })?;

    license.status = "active".to_string();
    license.signed_token = Some(signed_token);
    license.valid_until = response.valid_until;
    license.entitlements = response.entitlements;
    license.license_kind = response.license_kind;
    license.entitlement_stage = response.entitlement_stage;
    license.license_issued_at = response.license_issued_at;
    license.confirmation_due_at = response.confirmation_due_at;
    license.message = response.message;
    license.license_clock_initialized = true;

    // Clock first: interruption between writes can only fail closed.
    persist_license_clock(&next_clock, prior_clock.as_ref(), true)?;
    LICENSE_STORE.set(&license).map_err(ViewRightError::Keyring)
}

fn refresh_clock_from_server(
    server_iat: i64,
    process_id: &str,
    prior: Option<&LicenseClockState>,
) -> Option<LicenseClockState> {
    match prior {
        Some(prior) => reanchor_license_clock(server_iat, process_id, prior),
        None => Some(LicenseClockState {
            highest_seen: server_iat,
            trusted_process: process_id.to_string(),
            last_server_iat: server_iat,
        }),
    }
}

#[tauri::command]
pub async fn license_lifecycle_snapshot() -> Result<LicenseLifecycleSnapshot, ViewRightError> {
    tauri::async_runtime::spawn_blocking(|| lifecycle_snapshot_inner(system_now_unix()?))
        .await
        .map_err(|error| ViewRightError::Other(format!("join license lifecycle check: {error}")))?
}

#[tauri::command]
pub async fn license_refresh_and_reanchor() -> Result<(), ViewRightError> {
    tauri::async_runtime::spawn_blocking(refresh_license_and_reanchor_inner)
        .await
        .map_err(|error| ViewRightError::Other(format!("join license refresh: {error}")))?
}

fn system_now_unix() -> Result<i64, ViewRightError> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| ViewRightError::Other("device clock is before the Unix epoch".to_string()))
        .map(|duration| duration.as_secs() as i64)
}

fn native_device_id() -> Result<String, ViewRightError> {
    get_or_create_device(&DEVICE_STORE).map_err(ViewRightError::Keyring)
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn secure_entry(service: &str, user: &str, what: &str) -> Result<Entry, ViewRightError> {
    ensure_secure_license_store()?;
    Entry::new(service, user)
        .map_err(|error| ViewRightError::Keyring(format!("could not open secure {what}: {error}")))
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn entry() -> Result<Entry, ViewRightError> {
    secure_entry(SERVICE, USER, "update license")
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn device_entry() -> Result<Entry, ViewRightError> {
    secure_entry(DEVICE_SERVICE, DEVICE_USER, "device id")
}

#[cfg(not(any(debug_assertions, feature = "qa-native", feature = "dev-native")))]
fn license_clock_entry() -> Result<Entry, ViewRightError> {
    secure_entry(CLOCK_SERVICE, CLOCK_USER, "license clock")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredDeviceId {
    pub id: String,
}

/// Reads/creates the device id in the OS secure store (Keychain / Credential Manager). Keychain
/// calls block on a system service, so the work runs on a blocking-pool thread like the other
/// license commands above.
#[tauri::command]
pub async fn secure_device_id_get_or_create() -> Result<StoredDeviceId, ViewRightError> {
    tauri::async_runtime::spawn_blocking(|| native_device_id().map(|id| StoredDeviceId { id }))
        .await
        .map_err(|error| ViewRightError::Other(format!("join secure device id: {error}")))?
}

const LICENSE_PUBKEY: [u8; 32] = [
    115, 7, 50, 136, 83, 85, 196, 64, 12, 17, 85, 146, 164, 44, 145, 184, 176, 39, 125, 70, 12,
    178, 181, 213, 156, 30, 40, 21, 167, 77, 93, 34,
];

#[cfg(test)]
mod tests {
    use super::{
        classify_signed_lifecycle, persist_license_clock, read_license_clock,
        refresh_clock_from_server, secure_device_id_get_or_create, SignedLifecycleClaims,
        StoredDeviceId, StoredUpdateLicense,
    };
    use crate::license_clock::LicenseClockState;

    const PAID_NATIVE_COMMANDS: &[&str] =
        &["license_lifecycle_snapshot", "license_refresh_and_reanchor"];

    #[cfg(any(debug_assertions, feature = "qa-native", feature = "dev-native"))]
    #[test]
    fn non_production_build_uses_process_local_ephemeral_storage() {
        use super::{SecureStore, EPHEMERAL_CLOCK, LICENSE_STORE};

        LICENSE_STORE.delete().expect("clear ephemeral license");
        EPHEMERAL_CLOCK.lock().expect("lock ephemeral clock").take();

        let first_device = tauri::async_runtime::block_on(secure_device_id_get_or_create())
            .expect("create ephemeral device")
            .id;
        let second_device = tauri::async_runtime::block_on(secure_device_id_get_or_create())
            .expect("read ephemeral device")
            .id;
        assert_eq!(first_device, second_device);

        let stored: StoredUpdateLicense = serde_json::from_value(serde_json::json!({
            "deviceId": first_device,
            "status": "active"
        }))
        .expect("build ephemeral license");
        LICENSE_STORE.set(&stored).expect("write ephemeral license");
        assert_eq!(
            LICENSE_STORE
                .get()
                .expect("read ephemeral license")
                .map(|value| value.status),
            Some("active".to_string())
        );

        let clock = LicenseClockState {
            highest_seen: 12_345,
            trusted_process: "process-test".to_string(),
            last_server_iat: 12_345,
        };
        persist_license_clock(&clock, None, true).expect("write ephemeral clock");
        assert_eq!(
            read_license_clock().expect("read ephemeral clock"),
            Some(clock)
        );

        LICENSE_STORE.delete().expect("delete ephemeral license");
        EPHEMERAL_CLOCK.lock().expect("lock ephemeral clock").take();
    }

    fn claims(
        license_kind: &str,
        entitlement_stage: &str,
        iat: i64,
        exp: i64,
        issued: i64,
        due: Option<i64>,
    ) -> SignedLifecycleClaims {
        SignedLifecycleClaims {
            id: "lic-test".to_string(),
            iat,
            exp,
            license_kind: Some(license_kind.to_string()),
            entitlement_stage: Some(entitlement_stage.to_string()),
            license_issued_at: Some(issued),
            confirmation_due_at: due,
        }
    }

    #[test]
    fn trial_dies_at_exact_signed_expiry() {
        let state = classify_signed_lifecycle(
            &claims("trial", "time_bound", 1_000, 2_000, 900, None),
            2_000,
        );
        assert_eq!(state.kind, "expired_trial");
        assert!(!state.is_pro);
    }

    #[test]
    fn secure_record_uses_shared_sdk_valid_until_field() {
        let stored: StoredUpdateLicense = serde_json::from_value(serde_json::json!({
            "deviceId": "dev-1",
            "status": "active",
            "validUntil": "2026-08-01T00:00:00Z"
        }))
        .expect("shared SDK record should deserialize");
        let encoded = serde_json::to_value(stored).expect("secure record should serialize");

        assert_eq!(encoded["validUntil"], "2026-08-01T00:00:00Z");
        assert!(encoded.get("updatesUntil").is_none());
    }

    #[test]
    fn provisional_lifetime_requires_confirmation_at_boundary() {
        let state = classify_signed_lifecycle(
            &claims("lifetime", "provisional", 1_000, 2_000, 900, Some(2_000)),
            2_000,
        );
        assert_eq!(state.kind, "verification_required");
        assert!(!state.is_pro);
    }

    #[test]
    fn final_lifetime_stays_active_offline() {
        let state = classify_signed_lifecycle(
            &claims(
                "lifetime",
                "final",
                2_100,
                253_402_300_799,
                900,
                Some(2_000),
            ),
            99_999,
        );
        assert_eq!(state.kind, "active_lifetime");
        assert!(state.is_pro);
    }

    #[test]
    fn legacy_paid_refresh_bootstraps_the_secure_clock() {
        assert_eq!(
            refresh_clock_from_server(12_345, "process-new", None),
            Some(LicenseClockState {
                highest_seen: 12_345,
                trusted_process: "process-new".to_string(),
                last_server_iat: 12_345,
            })
        );
    }

    #[test]
    fn existing_secure_clock_still_rejects_replayed_server_time() {
        let prior = LicenseClockState {
            highest_seen: 13_000,
            trusted_process: "process-old".to_string(),
            last_server_iat: 12_345,
        };
        assert_eq!(
            refresh_clock_from_server(12_345, "process-new", Some(&prior)),
            None
        );
    }

    #[test]
    fn atomic_device_id_command_accepts_no_renderer_identity_argument() {
        // The command takes zero arguments — the device id can only come from the OS secure
        // store, never from a renderer-supplied value. (Async since the keychain read moved off
        // the IPC thread; the assertion now checks the future's output type.)
        fn assert_command<Fut>(_: fn() -> Fut)
        where
            Fut: std::future::Future<Output = Result<StoredDeviceId, crate::error::ViewRightError>>,
        {
        }
        assert_command(secure_device_id_get_or_create);
    }

    #[test]
    fn paid_native_command_inventory_is_explicit() {
        assert_eq!(
            PAID_NATIVE_COMMANDS,
            &["license_lifecycle_snapshot", "license_refresh_and_reanchor"]
        );
    }
}
