//! ViewRight's native licence and update host: the app-side configuration of the published owners.
//!
//! `rightkit-license` 0.2.4 owns the licence lifecycle (activate, refresh, deactivate, record
//! store, anti-rollback clock) and `rightkit-tauri-shell` 0.5.1 owns the ten
//! `rightkit_license_*` / `rightkit_update_*` commands, their caller gate and the update state
//! machine. This module supplies only what the packages cannot know (docs/rightkit-exceptions/M11.md):
//!
//! * the device id source over ViewRight's keychain slot,
//! * the keychain namespaces, the licence public key and the updater public key,
//! * when the published in-memory credential guard applies (debug and test builds).
//!
//! The update hosts, the artifact path, the updater feed and the release-status URL are not
//! written here: `rightkit_license::suite_api` owns them (the Right Suite API contract) and the
//! `right_suite` constructors read them for `APP_KEY`.
//!
//! Tokens, keys and the updater endpoint never cross IPC: the renderer asks and is told.

use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use rightkit_credentials::{Config, GuardMode, Namespace, Store};
use rightkit_device::{credentials::CredentialStore, DeviceService};
use rightkit_license::{
    DeviceIdError, DeviceIdSource, LicenseClient, LicenseClientConfig, LicenseRequirement,
    LicenseSetup, UpdateAuthConfig, UpdateAuthProvider,
};
use rightkit_tauri_shell::host::{HostServicesBuilder, ServiceTrust};
use rightkit_tauri_shell::update::{
    LicenseAuthority, TauriUpdateConfig, TauriUpdateTransport, UpdateHost, UpdatePolicy,
};

/// The licence record keeps the item ViewRight has always used: service `cc.viewright.updates`,
/// account `activation`.
const RECORD_SERVICE: &str = "cc.viewright.updates";
const RECORD_ACCOUNT: &str = "activation";
const DEVICE_SERVICE: &str = "cc.viewright.device";
const DEVICE_ACCOUNT: &str = "device-id";
const CLOCK_SERVICE: &str = "cc.viewright.license-clock";
const CLOCK_ACCOUNT: &str = "highest-seen-unix";

const APP_KEY: &str = "viewright";
const LICENSE_HOST: &str = "viewright.cc";
/// The app version the licence endpoints receive. `package.json`, `tauri.conf.json` and this crate
/// carry one version (checked by `tests::version_matches_tauri_conf`), and the renderer SDK sent
/// the same string (`__APP_VERSION__`).
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

/// One timeout for the update transport. The hosts it may talk to come from the Right Suite API
/// contract for `APP_KEY` (the check host receives the activation token as Bearer; the artifact
/// host receives the signed token for a private update or nothing for a public patch, and only
/// under the contract's `/viewright` prefix).
/// PRE-RELEASE GATE: the private artifact host and path are unverified against a real paid
/// update (docs/rightkit-exceptions/M11.md#pre-release-gates).
const UPDATE_TIMEOUT: Duration = Duration::from_secs(30);
/// The only window that manages the licence or the update flow.
const WINDOWS: [&str; 1] = ["main"];

/// Ed25519 public key of the licence server (the same bytes the previous native code held).
const LICENSE_PUBKEY: [u8; 32] = [
    115, 7, 50, 136, 83, 85, 196, 64, 12, 17, 85, 146, 164, 44, 145, 184, 176, 39, 125, 70, 12,
    178, 181, 213, 156, 30, 40, 21, 167, 77, 93, 34,
];

/// Whether this process keeps its credentials in the published in-memory store instead of the OS
/// credential store (`rightkit_credentials::GuardMode::Memory`, a debug-assertions capability that
/// resolves to `Deny` in a release build).
///
/// Unit tests always do, so they can never reach the keychain. A `dev-control` build chooses at run
/// time: memory only when `app_paths::is_test_run` says the process runs in test mode, the real
/// keychain otherwise. Every other debug build (`tauri dev`, the legacy automation features) is
/// memory-only; release builds use the keychain.
fn ephemeral_store() -> bool {
    if cfg!(test) {
        return true;
    }
    if cfg!(test_mode_enabled) {
        crate::app_paths::is_test_run()
    } else {
        cfg!(debug_assertions)
    }
}

/// The credential store for one frozen ViewRight service name. Windows items keep the
/// `{account}.{service}` target the previous `keyring` backend wrote, so existing entries read in
/// place. The only app logic here is choosing when the published in-memory guard applies
/// (`ephemeral_store`).
///
/// The store is interactive: the licence client reads under its own lock, so a macOS Keychain
/// prompt is answered there (PRE-RELEASE GATE: prompt behaviour on unsigned macOS builds).
fn license_store(service: &str) -> Result<Store, String> {
    let namespace = Namespace::new(service)
        .map_err(|error| format!("could not open secure storage for {service}: {error}"))?;
    let config = Config::new(namespace).guard_when(ephemeral_store(), GuardMode::Memory);
    Ok(Store::open(config).interactive())
}

/// Gets or atomically creates the device id in the published credential-backed device store.
fn get_or_create_device(store: Store, account: &str) -> Result<String, String> {
    let credential = CredentialStore::new(store, account).map_err(|error| error.to_string())?;
    DeviceService::new(credential)
        .get_or_create()
        .map_err(|error| error.message)
}

/// The device identity of this install: the bare id in ViewRight's keychain slot, created once.
struct ViewRightDevice {
    id: OnceLock<String>,
}

impl ViewRightDevice {
    fn new() -> Self {
        Self {
            id: OnceLock::new(),
        }
    }
}

impl DeviceIdSource for ViewRightDevice {
    fn device_id(&self) -> Result<String, DeviceIdError> {
        if let Some(id) = self.id.get() {
            return Ok(id.clone());
        }
        let store = license_store(DEVICE_SERVICE).map_err(|_| DeviceIdError)?;
        let id = get_or_create_device(store, DEVICE_ACCOUNT).map_err(|_| DeviceIdError)?;
        let _ = self.id.set(id.clone());
        Ok(id)
    }

    fn device_id_hash(&self) -> Result<String, DeviceIdError> {
        Ok(rightkit_device::device_id_hash(&self.device_id()?))
    }
}

/// The licence directory beside the database: the client's operation lock, clock lock files and
/// rotation lock directories live there. Private to the user, like the rest of the app root.
fn license_dir() -> Result<PathBuf, String> {
    let db = crate::persistence::try_db_path().map_err(|error| error.to_string())?;
    let dir = db
        .parent()
        .ok_or_else(|| "the app root has no parent folder".to_string())?
        .join("license");
    std::fs::create_dir_all(&dir)
        .map_err(|error| format!("could not create the licence folder: {error}"))?;
    Ok(dir)
}

/// The updater public key from `tauri.conf.json` (`plugins.updater.pubkey`), the same value the
/// retired renderer updater used. The feed endpoint is not read from the file: it comes from the
/// Right Suite API contract (`TauriUpdateConfig::right_suite`). Native configuration only; never IPC.
fn updater_public_key(app: &tauri::AppHandle) -> Result<String, String> {
    let updater = app
        .config()
        .plugins
        .0
        .get("updater")
        .ok_or_else(|| "tauri.conf.json has no plugins.updater section".to_string())?;
    public_key_from(updater)
}

fn public_key_from(updater: &serde_json::Value) -> Result<String, String> {
    updater
        .get("pubkey")
        .and_then(|value| value.as_str())
        .filter(|value| !value.trim().is_empty())
        .map(str::to_string)
        .ok_or_else(|| "plugins.updater.pubkey is missing".to_string())
}

/// The update policy: the contract's hosts for `APP_KEY` and its release-status URL, with the
/// platform filter the status endpoint supports. `UpdatePolicy::right_suite` leaves the status URL
/// without a query (the endpoint then answers the latest release of any platform, `platform: null`),
/// while ViewRight ships per-platform releases, so the filter is appended here.
fn update_policy() -> Result<UpdatePolicy, String> {
    let mut policy = UpdatePolicy::right_suite(APP_KEY)
        .map_err(|error| format!("update policy refused: {error}"))?;
    let platform = if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "windows"
    };
    if let Some(status) = policy.release_status_url.as_mut() {
        status.query_pairs_mut().append_pair("platform", platform);
    }
    Ok(policy)
}

fn client_config() -> Result<LicenseClientConfig, String> {
    let record_store = license_store(RECORD_SERVICE)?;
    let clock_store = license_store(CLOCK_SERVICE)?;
    LicenseClientConfig::new(
        APP_KEY,
        LICENSE_HOST,
        APP_VERSION,
        LICENSE_PUBKEY,
        record_store,
        license_dir()?,
    )
    .map(|config| {
        config
            .with_account(RECORD_ACCOUNT)
            // The existing ledger item and codec, so anchors survive the move and an older build
            // still reads it.
            .with_credential_clock(clock_store, CLOCK_ACCOUNT)
    })
    .map_err(|error| format!("licence client configuration refused: {error:?}"))
}

fn update_auth_config() -> Result<UpdateAuthConfig, String> {
    UpdateAuthConfig::right_suite(APP_KEY)
        // Pro is enforced here, on every private check, download and install admission; activation
        // and refresh accept any signed token and the UI reads `view.tier`.
        .map(|config| config.with_requirement(LicenseRequirement::pro()))
        .map_err(|error| format!("update authorizer configuration refused: {error}"))
}

/// Build the licence client and the update host. Nothing here touches the network or the store.
fn build(app: &tauri::AppHandle) -> Result<(LicenseClient, UpdateHost), String> {
    let client = LicenseClient::new(
        LicenseSetup::configured(client_config()?),
        Arc::new(ViewRightDevice::new()),
    )
    .map_err(|error| format!("licence client could not start: {error:?}"))?;
    let public_key = updater_public_key(app)?;
    let policy = update_policy()?;
    let authority = LicenseAuthority::new(UpdateAuthProvider::new(&client, update_auth_config()?));
    // tauri_plugin_updater is registered before `setup` runs (lib.rs `run`), as the transport needs.
    let transport = TauriUpdateTransport::new(
        app.clone(),
        TauriUpdateConfig::right_suite(APP_KEY, &public_key, UPDATE_TIMEOUT)
            .map_err(|error| format!("update transport configuration refused: {error}"))?,
    )
    .map_err(|error| format!("update transport could not start: {error:?}"))?;
    let update = UpdateHost::new(policy, authority, transport)
        .map_err(|error| format!("update host refused: {error:?}"))?;
    Ok((client, update))
}

/// Register the licence and update services on the one `HostServices` builder: main window only.
/// A failure to configure is logged and leaves both unregistered, so their commands answer the
/// typed `unsupported` error and the app still runs as a free install.
pub fn register(builder: HostServicesBuilder, app: &tauri::AppHandle) -> HostServicesBuilder {
    match build(app) {
        Ok((client, update)) => builder
            .license_client(ServiceTrust::for_labels(WINDOWS), client)
            .update(ServiceTrust::for_labels(WINDOWS), update),
        Err(error) => {
            crate::logs::record_detail(
                "license_host_unavailable",
                rightkit_logs::Level::Error,
                error,
            );
            builder
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The licence endpoints receive the crate version; it must be the one `tauri.conf.json` ships
    /// and the renderer showed.
    #[test]
    fn version_matches_tauri_conf() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json");
        assert_eq!(conf["version"].as_str(), Some(APP_VERSION));
    }

    #[test]
    fn updater_public_key_comes_from_tauri_conf() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json");
        let public_key = public_key_from(&conf["plugins"]["updater"]).expect("public key");
        assert!(!public_key.is_empty());
        assert!(public_key_from(&serde_json::json!({})).is_err());
    }

    /// The updater feed and the hosts come from the Right Suite API contract, so `tauri.conf.json`
    /// carries no `endpoints` copy of them (the suite-api-literal pre-build gate of @rightkit/release refuses one).
    #[test]
    fn tauri_conf_carries_no_updater_endpoint() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json");
        assert!(conf["plugins"]["updater"].get("endpoints").is_none());
    }

    #[test]
    fn update_hosts_authorizer_and_transport_configure_from_the_contract() {
        assert!(update_auth_config().is_ok());
        assert!(TauriUpdateConfig::right_suite(APP_KEY, "key", UPDATE_TIMEOUT).is_ok());
        let policy = update_policy().expect("policy");
        let status = policy.release_status_url.expect("release status url");
        assert_eq!(status.scheme(), "https");
        assert!(status.path().ends_with("/viewright/releases/status.json"));
        let platform = if cfg!(target_os = "macos") {
            "darwin"
        } else {
            "windows"
        };
        assert_eq!(
            status.query(),
            Some(format!("platform={platform}").as_str())
        );
    }

    /// Only builds with the in-memory guard may run this: it must never reach the OS store.
    #[cfg(debug_assertions)]
    #[test]
    fn device_source_is_stable_and_hashes_the_bare_id() {
        let source = ViewRightDevice::new();
        let id = source.device_id().expect("device id");
        assert!(!id.trim_start().starts_with('{'));
        assert_eq!(ViewRightDevice::new().device_id().expect("again"), id);
        let hash = source.device_id_hash().expect("hash");
        assert_eq!(hash.len(), 64);
        assert_eq!(hash, rightkit_device::device_id_hash(&id));
    }
}
