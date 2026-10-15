use std::{
    path::PathBuf,
    sync::{Arc, LazyLock},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[cfg(vr_stores_ephemeral)]
use std::sync::Mutex;

use base64::Engine;
#[cfg(vr_stores_keychain)]
use rightkit_license::ClockDecodeError;
use rightkit_license::{
    AntiRollbackClock, ClockError, ClockState, ClosureClockStore, ClosureClockStoreError,
    LicenseRequirement, Lifecycle, LifecycleContext, LifecycleMessageContext,
    LifecycleMessageFormatter, LifecycleMessageKind, LifecycleMessages, LockFailure, ProcessAnchor,
    RefreshJudgement, RefreshParams, RefreshRejection, RefreshResponse, RejectedToken,
    StoredCredential, TokenKeptReason, VerifyError,
};
#[cfg(vr_stores_keychain)]
use rightkit_credentials::{Config, Interaction, Namespace, Secret, Store, WindowsTarget};
use rightkit_device::{DeviceService, NoopHook, SecureService, SecureStore, StorageError};
use serde::{Deserialize, Serialize};

use crate::error::ViewRightError;
use crate::native_license_adapter::get_or_create_device;

#[cfg(vr_stores_keychain)]
const SERVICE: &str = "cc.viewright.updates";
#[cfg(vr_stores_keychain)]
const USER: &str = "activation";
#[cfg(vr_stores_keychain)]
const DEVICE_SERVICE: &str = "cc.viewright.device";
#[cfg(vr_stores_keychain)]
const DEVICE_USER: &str = "device-id";
#[cfg(vr_stores_keychain)]
const CLOCK_SERVICE: &str = "cc.viewright.license-clock";
#[cfg(vr_stores_keychain)]
const CLOCK_USER: &str = "highest-seen-unix";
const LICENSE_REFRESH_URL: &str = "https://viewright.cc/v1/licenses/refresh";
const SIGNED_LICENSE_REQUIRED: &str = "A current signed update license is required.";
const LICENSE_EXPIRED: &str = "The signed update license has expired.";
// The `VerifyError::InvalidLifecycle` text, as a live token with inconsistent claims shows it.
const LICENSE_LIFECYCLE_INVALID: &str = "license lifecycle claims are invalid";
const LICENSE_NOT_ACTIVE: &str = "The server no longer considers this update license active.";
const CLOCK_MISSING: &str =
    "secure license clock is missing; correct the clock and reactivate online";
const CLOCK_MISSING_BEFORE_REPAIR: &str =
    "secure license clock is missing; reactivate before online repair";
// Stands in for the trusted time inside the "not yet valid" text, see `lifecycle_message`.
const NOW_MARKER: &str = "{now}";

type ClockGet = fn() -> Result<Option<ClockState>, String>;
type ClockSet = fn(&ClockState) -> Result<(), String>;
type LicenseClockError = ClockError<ClosureClockStoreError<String>>;

/// The anti-rollback clock for this process. The ledger stays in the keychain entry ViewRight has
/// always used; the store serialises every read-compare-write on an OS lock, so a second process
/// (or a second launch) cannot move the trusted mark backwards. The closures run under that lock,
/// so they use the non-interactive entry and never prompt (see `clock_get`). A lock file that
/// cannot be opened degrades to no cross-process exclusion for the call and is logged once; a lock
/// that is held is always waited for.
static CLOCK: LazyLock<AntiRollbackClock<ClosureClockStore<ClockGet, ClockSet>>> =
    LazyLock::new(|| {
        AntiRollbackClock::new(
            ClosureClockStore::new(
                clock_lock_path(),
                clock_get as ClockGet,
                clock_set as ClockSet,
            )
            .with_lock_failure(LockFailure::Degrade)
            .with_degraded_report(report_clock_lock_degraded),
            ProcessAnchor::new(system_now_unix().unwrap_or_default()),
        )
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

/// Unauthenticated peek at the token payload. Only used to read the issue time before the first
/// signature check at activation; every grant decision runs on an authenticated entitlement.
#[derive(Debug, Deserialize)]
struct SignedLifecycleClaims {
    iat: i64,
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

#[cfg(vr_stores_keychain)]
struct LicenseKeyringStore;
#[cfg(vr_stores_keychain)]
struct DeviceKeyringStore;

#[cfg(vr_stores_ephemeral)]
struct EphemeralLicenseStore;
#[cfg(vr_stores_ephemeral)]
struct EphemeralDeviceStore;

/// Which back end holds the license, the device id and the clock for this process.
///
/// Release builds compile only `Keychain`. Debug and legacy automation builds compile only
/// `Ephemeral`. A `dev-control` build compiles both and `test_mode::select` chooses once per call
/// from the decision made at start: the real keychain unless the process runs in test mode.
enum Backend {
    #[cfg(vr_stores_keychain)]
    Keychain,
    #[cfg(vr_stores_ephemeral)]
    Ephemeral,
}

fn backend() -> Backend {
    #[cfg(all(vr_stores_keychain, vr_stores_ephemeral))]
    {
        crate::test_mode::select(|| Backend::Keychain, || Backend::Ephemeral)
    }
    #[cfg(all(vr_stores_keychain, not(vr_stores_ephemeral)))]
    {
        Backend::Keychain
    }
    #[cfg(all(not(vr_stores_keychain), vr_stores_ephemeral))]
    {
        Backend::Ephemeral
    }
}

/// The license store every command uses; it forwards to the selected back end.
struct LicenseStore;
/// The device-id store; it forwards to the selected back end.
struct DeviceStore;

static LICENSE_STORE: LicenseStore = LicenseStore;
static DEVICE_STORE: LazyLock<DeviceService<DeviceStore>> =
    LazyLock::new(|| DeviceService::new(DeviceStore));
#[cfg(vr_stores_ephemeral)]
static EPHEMERAL_LICENSE: LazyLock<Mutex<Option<StoredUpdateLicense>>> =
    LazyLock::new(|| Mutex::new(None));
#[cfg(vr_stores_ephemeral)]
static EPHEMERAL_DEVICE: LazyLock<Mutex<Option<String>>> = LazyLock::new(|| Mutex::new(None));
#[cfg(vr_stores_ephemeral)]
static EPHEMERAL_CLOCK: LazyLock<Mutex<Option<ClockState>>> = LazyLock::new(|| Mutex::new(None));

impl SecureStore<StoredUpdateLicense> for LicenseStore {
    fn get(&self) -> Result<Option<StoredUpdateLicense>, String> {
        match backend() {
            #[cfg(vr_stores_keychain)]
            Backend::Keychain => LicenseKeyringStore.get(),
            #[cfg(vr_stores_ephemeral)]
            Backend::Ephemeral => EphemeralLicenseStore.get(),
        }
    }

    fn set(&self, value: &StoredUpdateLicense) -> Result<(), String> {
        match backend() {
            #[cfg(vr_stores_keychain)]
            Backend::Keychain => LicenseKeyringStore.set(value),
            #[cfg(vr_stores_ephemeral)]
            Backend::Ephemeral => EphemeralLicenseStore.set(value),
        }
    }

    fn delete(&self) -> Result<(), String> {
        match backend() {
            #[cfg(vr_stores_keychain)]
            Backend::Keychain => LicenseKeyringStore.delete(),
            #[cfg(vr_stores_ephemeral)]
            Backend::Ephemeral => EphemeralLicenseStore.delete(),
        }
    }
}

impl SecureStore<String> for DeviceStore {
    fn get(&self) -> Result<Option<String>, String> {
        match backend() {
            #[cfg(vr_stores_keychain)]
            Backend::Keychain => DeviceKeyringStore.get(),
            #[cfg(vr_stores_ephemeral)]
            Backend::Ephemeral => EphemeralDeviceStore.get(),
        }
    }

    fn set(&self, id: &String) -> Result<(), String> {
        match backend() {
            #[cfg(vr_stores_keychain)]
            Backend::Keychain => DeviceKeyringStore.set(id),
            #[cfg(vr_stores_ephemeral)]
            Backend::Ephemeral => EphemeralDeviceStore.set(id),
        }
    }

    fn delete(&self) -> Result<(), String> {
        match backend() {
            #[cfg(vr_stores_keychain)]
            Backend::Keychain => DeviceKeyringStore.delete(),
            #[cfg(vr_stores_ephemeral)]
            Backend::Ephemeral => EphemeralDeviceStore.delete(),
        }
    }
}

#[cfg(vr_stores_keychain)]
fn keyring_message(error: ViewRightError) -> String {
    match error {
        ViewRightError::Keyring(message) => message,
        other => other.to_string(),
    }
}

fn storage_error(error: StorageError) -> ViewRightError {
    ViewRightError::Keyring(error.message)
}

/// Opens the OS credential store under the app's frozen service name. Windows items keep the
/// `{account}.{service}` target that the previous `keyring` backend wrote, so existing entries
/// read in place. Interactive so a Keychain access prompt can still be answered by the user.
#[cfg(vr_stores_keychain)]
fn secure_store(service: &str, what: &str) -> Result<Store, ViewRightError> {
    open_secure_store(service, what, Interaction::Interactive)
}

#[cfg(vr_stores_keychain)]
fn open_secure_store(
    service: &str,
    what: &str,
    interaction: Interaction,
) -> Result<Store, ViewRightError> {
    let namespace = Namespace::new(service)
        .map_err(|error| ViewRightError::Keyring(format!("could not open secure {what}: {error}")))?
        .windows_target(WindowsTarget::KeyringCompat);
    Ok(Store::open(Config::new(namespace).interaction(interaction)))
}

#[cfg(vr_stores_keychain)]
fn secure_get(
    store: Result<Store, ViewRightError>,
    account: &str,
    what: &str,
) -> Result<Option<String>, String> {
    let store = store.map_err(keyring_message)?;
    match store.get(account) {
        Ok(Some(secret)) => secret
            .expose_str()
            .map(|raw| Some(raw.to_owned()))
            .map_err(|error| format!("could not read {what} from secure storage: {error}")),
        Ok(None) => Ok(None),
        Err(error) => Err(format!(
            "could not read {what} from secure storage: {error}"
        )),
    }
}

#[cfg(vr_stores_keychain)]
fn secure_set(
    store: Result<Store, ViewRightError>,
    account: &str,
    raw: &str,
    what: &str,
) -> Result<(), String> {
    store
        .map_err(keyring_message)?
        .set(account, &Secret::from_string(raw))
        .map_err(|error| format!("could not save {what} to secure storage: {error}"))
}

#[cfg(vr_stores_keychain)]
fn secure_delete(
    store: Result<Store, ViewRightError>,
    account: &str,
    what: &str,
) -> Result<(), String> {
    store
        .map_err(keyring_message)?
        .delete(account)
        .map(|_| ())
        .map_err(|error| format!("could not remove {what} from secure storage: {error}"))
}

#[cfg(vr_stores_keychain)]
impl SecureStore<StoredUpdateLicense> for LicenseKeyringStore {
    fn get(&self) -> Result<Option<StoredUpdateLicense>, String> {
        match secure_get(entry(), USER, "update license")? {
            Some(raw) => serde_json::from_str(&raw)
                .map(Some)
                .map_err(|error| format!("stored update license is malformed: {error}")),
            None => Ok(None),
        }
    }

    fn set(&self, value: &StoredUpdateLicense) -> Result<(), String> {
        let raw = serde_json::to_string(value)
            .map_err(|error| format!("could not serialize update license: {error}"))?;
        secure_set(entry(), USER, &raw, "update license")
    }

    fn delete(&self) -> Result<(), String> {
        secure_delete(entry(), USER, "update license")
    }
}

#[cfg(vr_stores_ephemeral)]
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

#[cfg(vr_stores_keychain)]
impl SecureStore<String> for DeviceKeyringStore {
    fn get(&self) -> Result<Option<String>, String> {
        match secure_get(device_entry(), DEVICE_USER, "device id")? {
            Some(raw) => serde_json::from_str::<StoredDeviceId>(&raw)
                .map(|stored| (!stored.id.trim().is_empty()).then_some(stored.id))
                .map_err(|error| format!("stored device id is malformed: {error}")),
            None => Ok(None),
        }
    }

    fn set(&self, id: &String) -> Result<(), String> {
        let raw = serde_json::to_string(&StoredDeviceId { id: id.clone() })
            .map_err(|error| format!("could not serialize device id: {error}"))?;
        secure_set(device_entry(), DEVICE_USER, &raw, "device id")
    }

    fn delete(&self) -> Result<(), String> {
        secure_delete(device_entry(), DEVICE_USER, "device id")
    }
}

#[cfg(vr_stores_ephemeral)]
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
    // Read before any store call, outside its lock: a Keychain prompt is answered here.
    let prior_clock = read_license_clock()?;
    if clock_was_initialized && prior_clock.is_none() {
        return Err(ViewRightError::Keyring(CLOCK_MISSING.to_string()));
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
            // First anchor: the ledger starts at the later of the wall clock and the token's issue
            // time. `iat` is signed but not fresh, so it alone could set the clock back.
            CLOCK
                .reanchor(claims.iat, system_now_unix()?, false)
                .map_err(clock_error)?;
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
            Some(SIGNED_LICENSE_REQUIRED.to_string()),
        ));
    };
    let device_id = native_device_id()?;
    // Read the clock record here, where a Keychain prompt can be answered. The reads the store
    // makes under its lock are non-interactive.
    read_license_clock()?;
    // The shared evaluator authenticates the token before it touches the clock: a token that does
    // not authenticate is reported `invalid` and never reaches the clock logic.
    let requirement = LicenseRequirement::pro();
    let formatter: Arc<LifecycleMessageFormatter> = Arc::new(lifecycle_message);
    let context = LifecycleContext::new(&LICENSE_PUBKEY, "viewright", &device_id)
        .with_requirement(&requirement)
        .with_messages(lifecycle_messages())
        .with_formatter(&formatter);
    let report = rightkit_license::evaluate_lifecycle(
        &context,
        &CLOCK,
        StoredCredential::Signed {
            token,
            clock_initialized: license.license_clock_initialized,
        },
        now_unix,
    )
    .map_err(clock_error)?;

    // The evaluator has committed the clock on every path that reaches classification.
    if report.clock_initialized && !license.license_clock_initialized {
        license.license_clock_initialized = true;
        LICENSE_STORE
            .set(&license)
            .map_err(ViewRightError::Keyring)?;
    }
    let message = report
        .message
        .clone()
        .map(|text| match report.effective_now {
            Some(now) => text.replace(NOW_MARKER, &now.to_string()),
            None => text,
        });
    let mut snapshot = lifecycle_snapshot(
        report.lifecycle.snapshot_kind(),
        report.grants_access(),
        report.expires_at,
        report.confirmation_due_at,
        message,
    );
    if !matches!(
        report.lifecycle,
        Lifecycle::Unlicensed | Lifecycle::Invalid | Lifecycle::ClockRepairRequired
    ) {
        snapshot.entitlement_id = report
            .entitlement
            .as_ref()
            .map(|entitlement| entitlement.id.clone());
    }
    Ok(snapshot)
}

/// ViewRight's own texts for the shared lifecycle report. The migration state is never produced
/// here, the unsigned and revoked texts are not reachable (the record is checked before the
/// evaluator runs), and the clock-repair and invalid-token texts stay the shared defaults, which
/// read the way ViewRight's did.
#[allow(clippy::field_reassign_with_default)]
fn lifecycle_messages() -> LifecycleMessages {
    // `LifecycleMessages` is non-exhaustive, so it cannot be built with a struct literal.
    let mut messages = LifecycleMessages::default();
    messages.expired = Some(LICENSE_EXPIRED);
    messages.invalid_lifecycle = Some(LICENSE_LIFECYCLE_INVALID);
    messages
}

/// The "not yet valid" text, which carries values. It reads as `VerifyError::NotYetValid` did.
/// The formatter is not told the trusted time, so the text holds `NOW_MARKER` where it goes and
/// `lifecycle_snapshot_inner` fills it from the report.
fn lifecycle_message(context: &LifecycleMessageContext) -> Option<String> {
    match (context.kind, context.issued_at) {
        (LifecycleMessageKind::IssuedInTheFuture, Some(iat)) => Some(format!(
            "license token is not yet valid ({NOW_MARKER} < {iat})"
        )),
        _ => None,
    }
}

fn clock_error(error: LicenseClockError) -> ViewRightError {
    match error {
        ClockError::Missing => ViewRightError::Keyring(CLOCK_MISSING.to_string()),
        // The keychain closure's own text, as before the shared store.
        ClockError::Storage(ClosureClockStoreError::Store(message)) => {
            ViewRightError::Keyring(message)
        }
        other => ViewRightError::Keyring(other.to_string()),
    }
}

/// The lock file sits beside the database, in the app's own data directory.
fn clock_lock_path() -> PathBuf {
    crate::persistence::db_path().with_file_name("license-clock.lock")
}

/// Called once, by the store, when the lock file cannot be opened and a call proceeds without it.
fn report_clock_lock_degraded(error: &std::io::Error) {
    let detail = rightkit_logs::redact_quoted(&rightkit_logs::scrub_text(&format!(
        "license clock lock unavailable, continuing without cross-process exclusion: {error}"
    )));
    crate::logs::record_detail(
        "license_clock_lock_degraded",
        rightkit_logs::Level::Warn,
        detail,
    );
}

/// Reads the clock record outside the store's lock, through the interactive entry, so a Keychain
/// access prompt is answered before any lock is taken.
fn read_license_clock() -> Result<Option<ClockState>, ViewRightError> {
    match backend() {
        #[cfg(vr_stores_ephemeral)]
        Backend::Ephemeral => ephemeral_clock_get().map_err(ViewRightError::Keyring),
        #[cfg(vr_stores_keychain)]
        Backend::Keychain => {
            match secure_get(license_clock_entry(), CLOCK_USER, "license clock")
                .map_err(ViewRightError::Keyring)?
            {
                Some(raw) => decode_license_clock(&raw)
                    .map(Some)
                    .map_err(ViewRightError::Keyring),
                None => Ok(None),
            }
        }
    }
}

/// The store's read. It runs under the store's lock, so it uses the non-interactive entry: a read
/// that would prompt fails instead of holding the lock behind a dialog.
fn clock_get() -> Result<Option<ClockState>, String> {
    match backend() {
        #[cfg(vr_stores_ephemeral)]
        Backend::Ephemeral => ephemeral_clock_get(),
        #[cfg(vr_stores_keychain)]
        Backend::Keychain => {
            match secure_get(license_clock_quiet_entry(), CLOCK_USER, "license clock")? {
                Some(raw) => decode_license_clock(&raw).map(Some),
                None => Ok(None),
            }
        }
    }
}

/// The store's write; non-interactive for the same reason as `clock_get`.
fn clock_set(state: &ClockState) -> Result<(), String> {
    match backend() {
        #[cfg(vr_stores_ephemeral)]
        Backend::Ephemeral => {
            *EPHEMERAL_CLOCK
                .lock()
                .map_err(|_| "ephemeral license clock lock poisoned".to_string())? =
                Some(state.clone());
            Ok(())
        }
        #[cfg(vr_stores_keychain)]
        Backend::Keychain => secure_set(
            license_clock_quiet_entry(),
            CLOCK_USER,
            &state.encode(),
            "license clock",
        ),
    }
}

#[cfg(vr_stores_ephemeral)]
fn ephemeral_clock_get() -> Result<Option<ClockState>, String> {
    EPHEMERAL_CLOCK
        .lock()
        .map_err(|_| "ephemeral license clock lock poisoned".to_string())
        .map(|value| value.clone())
}

#[cfg(vr_stores_keychain)]
fn decode_license_clock(raw: &str) -> Result<ClockState, String> {
    // The shared decoder reads both the v1 JSON record and the original bare-integer record.
    ClockState::decode(raw).map_err(|error| match error {
        ClockDecodeError::UnsupportedVersion(_) => {
            "stored license clock has an unsupported version".to_string()
        }
        ClockDecodeError::Malformed => "stored license clock is malformed".to_string(),
    })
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
    let clock_initialized = license.license_clock_initialized;
    // Read before the network call and before any store call, outside the store's lock: a Keychain
    // prompt is answered here. The write below re-plans against the ledger as it is then.
    let prior_clock = read_license_clock()?;
    if clock_initialized && prior_clock.is_none() {
        return Err(ViewRightError::Keyring(
            CLOCK_MISSING_BEFORE_REPAIR.to_string(),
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
    // One attempt inside a 10 second budget: the refresh is user-triggered and its reply is
    // single-use, so the shared client's retry policy stays off here.
    let client = rightkit_http::Client::new(rightkit_http::ClientConfig {
        connect_timeout: Some(Duration::from_secs(10)),
        request_timeout: Duration::from_secs(10),
        response_timeout: Some(Duration::from_secs(10)),
        max_redirects: 10,
        retry: rightkit_http::RetryPolicy::none(),
        ..rightkit_http::ClientConfig::default()
    });
    let response = client
        .send(
            &rightkit_http::Request::post(LICENSE_REFRESH_URL)
                .header("content-type", "application/json")
                .body(request_body.into_bytes()),
        )
        .map_err(|error| ViewRightError::Other(format!("license refresh failed: {error}")))?;
    let body = response.text();
    let response: LicenseRefreshResponse = serde_json::from_str(&body).map_err(|error| {
        ViewRightError::Other(format!("license refresh response is malformed: {error}"))
    })?;

    // The shared judgement decides status, replay of the cached token, authentication, lifecycle at
    // the token's own issue time, the paid tier and the replay guard, in that order.
    let wall_now = system_now_unix()?;
    let requirement = LicenseRequirement::pro();
    let mut params = RefreshParams::new(
        &LICENSE_PUBKEY,
        "viewright",
        &device_id,
        &activation_token,
        wall_now,
    );
    params.cached_token = old_signed_token.as_deref();
    params.clock_initialized = clock_initialized;
    params.requirement = Some(&requirement);
    let judged = RefreshResponse {
        status: response.status.clone(),
        signed_token: response.signed_token.clone(),
        message: response.message.clone(),
        extra: serde_json::Map::new(),
    };
    let (signed_token, server_iat) =
        match rightkit_license::judge_refresh_response(&params, &judged, prior_clock.as_ref()) {
            RefreshJudgement::ReplaceToken {
                token, entitlement, ..
            } => (token, entitlement.iat),
            RefreshJudgement::Revoked { message } => {
                return Err(ViewRightError::Other(
                    message.unwrap_or_else(|| LICENSE_NOT_ACTIVE.to_string()),
                ));
            }
            RefreshJudgement::NoNewToken { reason } => {
                return Err(ViewRightError::Other(match reason {
                    TokenKeptReason::ServerReturnedSameToken => {
                        "The server returned a replayed signed update-license token.".to_string()
                    }
                    _ => "The active refresh response did not include a signed token.".to_string(),
                }));
            }
            RefreshJudgement::Rejected { rejection, token } => {
                return Err(ViewRightError::Other(refresh_rejection_message(
                    &rejection, token,
                )));
            }
            RefreshJudgement::LedgerMissing => {
                return Err(ViewRightError::Keyring(
                    CLOCK_MISSING_BEFORE_REPAIR.to_string(),
                ));
            }
            // A judgement this build does not know is refused.
            _ => {
                return Err(ViewRightError::Other(
                    "The refresh response could not be judged.".to_string(),
                ));
            }
        };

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

    // Clock first: interruption between writes can only fail closed. The re-anchor is planned
    // again against the ledger as it is now, so a newer anchor written meanwhile survives.
    CLOCK
        .reanchor(server_iat, wall_now, clock_initialized)
        .map_err(|error| match error {
            ClockError::ReplayedAnchor { .. } => ViewRightError::Other(
                "The server returned an old or replayed license timestamp.".to_string(),
            ),
            ClockError::Missing => ViewRightError::Keyring(CLOCK_MISSING_BEFORE_REPAIR.to_string()),
            other => clock_error(other),
        })?;
    LICENSE_STORE.set(&license).map_err(ViewRightError::Keyring)
}

/// The refusal text for a refresh reply the server called active but the judgement rejected.
/// Authentication, expiry and lifecycle failures keep the wording they had when `verify_token`
/// judged the reply; a payload that cannot be read at all keeps its bare description.
fn refresh_rejection_message(rejection: &RefreshRejection, token: Option<RejectedToken>) -> String {
    match (rejection, token) {
        (
            RefreshRejection::InvalidToken(
                error @ (VerifyError::Malformed | VerifyError::BadEncoding | VerifyError::Parse(_)),
            ),
            _,
        ) => error.to_string(),
        (RefreshRejection::InvalidToken(error), _) => {
            format!("fresh license token verification failed: {error}")
        }
        (RefreshRejection::NotActive(_), Some(claims)) => {
            let error = if claims.iat >= claims.exp {
                VerifyError::Expired {
                    exp: claims.exp,
                    now: claims.iat,
                }
            } else {
                VerifyError::InvalidLifecycle
            };
            format!("fresh license token verification failed: {error}")
        }
        (RefreshRejection::ReplayedServerTime { .. }, _) => {
            "The server returned an old or replayed license timestamp.".to_string()
        }
        _ => "The fresh signed token does not grant active paid updates.".to_string(),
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

#[cfg(vr_stores_keychain)]
fn entry() -> Result<Store, ViewRightError> {
    secure_store(SERVICE, "update license")
}

#[cfg(vr_stores_keychain)]
fn device_entry() -> Result<Store, ViewRightError> {
    secure_store(DEVICE_SERVICE, "device id")
}

#[cfg(vr_stores_keychain)]
fn license_clock_entry() -> Result<Store, ViewRightError> {
    secure_store(CLOCK_SERVICE, "license clock")
}

/// The same item, opened so that an access that would prompt fails instead. For the clock
/// store's closures only, which run under its lock.
#[cfg(vr_stores_keychain)]
fn license_clock_quiet_entry() -> Result<Store, ViewRightError> {
    open_secure_store(CLOCK_SERVICE, "license clock", Interaction::NonInteractive)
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
