//! ViewRight's native licence and update host: the app-side configuration of the published owners.
//!
//! `rightkit-license` 0.2.4 owns the licence lifecycle (activate, refresh, deactivate, record
//! store, anti-rollback clock) and `rightkit-tauri-shell` 0.5.1 owns the ten
//! `rightkit_license_*` / `rightkit_update_*` commands, their caller gate and the update state
//! machine. This module supplies only what the packages cannot know (docs/rightkit-exceptions/M11.md):
//!
//! * the device id source over ViewRight's frozen keychain slot and its legacy `{"id"}` codec,
//! * the keychain namespaces, public key, hosts and updater settings,
//! * the ephemeral back end of dev-control and test builds (M11 b4).
//!
//! Tokens, keys and the updater endpoint never cross IPC: the renderer asks and is told.

use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

#[cfg(vr_stores_ephemeral)]
use rightkit_credentials::MemoryBackend;
use rightkit_credentials::{Backend, Config, Namespace, Store, WindowsTarget};
use rightkit_license::{
    DeviceIdError, DeviceIdSource, LegacySource, LicenseClient, LicenseClientConfig,
    LicenseRequirement, LicenseSetup, UpdateAuthConfig, UpdateAuthProvider,
};
use rightkit_tauri_shell::host::{HostServicesBuilder, ServiceTrust};
use rightkit_tauri_shell::update::{
    LicenseAuthority, TauriUpdateConfig, TauriUpdateTransport, UpdateHost, UpdateHostPolicy,
    UpdatePolicy,
};
use tauri::Url;

use crate::native_license_adapter::get_or_create_device;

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

/// Hosts the updater may talk to. The check host serves the manifest and receives the activation
/// token as Bearer; the artifact host receives the signed token (private update) or nothing
/// (public patch) and only under `ARTIFACT_PATH_PREFIX`.
/// PRE-RELEASE GATE: the private artifact host and path are unverified against a real paid
/// update (docs/rightkit-exceptions/M11.md#pre-release-gates).
const CHECK_HOSTS: [&str; 1] = ["api.spoares.com"];
const ARTIFACT_HOSTS: [&str; 1] = ["pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev"];
const ARTIFACT_PATH_PREFIX: &str = "/viewright";
const UPDATE_TIMEOUT: Duration = Duration::from_secs(30);
/// The only window that manages the licence or the update flow.
const WINDOWS: [&str; 1] = ["main"];

/// Ed25519 public key of the licence server (the same bytes the previous native code held).
const LICENSE_PUBKEY: [u8; 32] = [
    115, 7, 50, 136, 83, 85, 196, 64, 12, 17, 85, 146, 164, 44, 145, 184, 176, 39, 125, 70, 12,
    178, 181, 213, 156, 30, 40, 21, 167, 77, 93, 34,
];

/// The back end override for this process: `None` selects the OS credential store, `Some` the
/// process-wide in-memory back end.
///
/// Release builds compile only the keychain. Debug and legacy automation builds compile only the
/// in-memory back end. A `dev-control` build compiles both and `app_paths::is_test_run` chooses per
/// call from the decision made at start: the real keychain unless the process runs in test mode.
fn memory_backend() -> Option<Arc<dyn Backend>> {
    #[cfg(all(vr_stores_keychain, vr_stores_ephemeral))]
    {
        // A unit-test binary always takes the in-memory side, so it can never reach the keychain.
        if cfg!(test) || crate::app_paths::is_test_run() {
            Some(MemoryBackend::process_wide() as Arc<dyn Backend>)
        } else {
            None
        }
    }
    #[cfg(all(vr_stores_keychain, not(vr_stores_ephemeral)))]
    {
        None
    }
    #[cfg(all(not(vr_stores_keychain), vr_stores_ephemeral))]
    {
        Some(MemoryBackend::process_wide() as Arc<dyn Backend>)
    }
    #[cfg(not(any(vr_stores_keychain, vr_stores_ephemeral)))]
    {
        None
    }
}

/// The credential store for one frozen ViewRight service name. Windows items keep the
/// `{account}.{service}` target the previous `keyring` backend wrote, so existing entries read in
/// place. The only app logic here is the ephemeral back end of dev-control and test builds
/// (docs/rightkit-exceptions/M11.md#b4-ephemeral-back-end).
///
/// The store is interactive: the licence client reads under its own lock, so a macOS Keychain
/// prompt is answered there (PRE-RELEASE GATE: prompt behaviour on unsigned macOS builds).
fn license_store(service: &str) -> Result<Store, String> {
    let namespace = Namespace::new(service)
        .map_err(|error| format!("could not open secure storage for {service}: {error}"))?
        .windows_target(WindowsTarget::KeyringCompat);
    let mut config = Config::new(namespace);
    if let Some(backend) = memory_backend() {
        config = config.backend(backend);
    }
    Ok(Store::open(config).interactive())
}

/// The device identity of this install: ViewRight's frozen keychain slot, whose legacy
/// `{"id":...}` value shape `native_license_adapter` upgrades in place. Import authenticates a
/// stored token against this exact bare id, so it must never change shape or be regenerated.
struct ViewRightDevice {
    id: OnceLock<String>,
}

impl ViewRightDevice {
    fn new() -> Self {
        Self { id: OnceLock::new() }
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

/// The updater endpoint and public key from `tauri.conf.json` (`plugins.updater`), the same values
/// the retired renderer updater used. Native configuration only; never IPC.
fn updater_settings(app: &tauri::AppHandle) -> Result<(Url, String), String> {
    let updater = app
        .config()
        .plugins
        .0
        .get("updater")
        .ok_or_else(|| "tauri.conf.json has no plugins.updater section".to_string())?;
    settings_from(updater)
}

fn settings_from(updater: &serde_json::Value) -> Result<(Url, String), String> {
    let endpoint = updater
        .get("endpoints")
        .and_then(|value| value.as_array())
        .and_then(|list| list.first())
        .and_then(|value| value.as_str())
        .ok_or_else(|| "plugins.updater.endpoints has no entry".to_string())?;
    let endpoint = Url::parse(endpoint)
        .map_err(|error| format!("plugins.updater.endpoints[0] is not a URL: {error}"))?;
    let public_key = updater
        .get("pubkey")
        .and_then(|value| value.as_str())
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| "plugins.updater.pubkey is missing".to_string())?
        .to_string();
    Ok((endpoint, public_key))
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
    UpdateAuthConfig::new(
        CHECK_HOSTS.iter().map(|host| (*host).to_string()).collect(),
        ARTIFACT_HOSTS.iter().map(|host| (*host).to_string()).collect(),
        ARTIFACT_PATH_PREFIX,
    )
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
    let (endpoint, public_key) = updater_settings(app)?;
    let hosts = UpdateHostPolicy::new(CHECK_HOSTS, ARTIFACT_HOSTS)
        .map_err(|error| format!("update host policy refused: {error:?}"))?;
    let authority = LicenseAuthority::new(UpdateAuthProvider::new(&client, update_auth_config()?));
    // tauri_plugin_updater is registered before `setup` runs (lib.rs `run`), as the transport needs.
    let transport = TauriUpdateTransport::new(
        app.clone(),
        TauriUpdateConfig {
            endpoint,
            public_key,
            timeout: UPDATE_TIMEOUT,
        },
    )
    .map_err(|error| format!("update transport could not start: {error:?}"))?;
    let update = UpdateHost::new(UpdatePolicy::new(hosts), authority, transport)
        .map_err(|error| format!("update host refused: {error:?}"))?;
    Ok((client, update))
}

/// Upgrade a record written by the retired renderer flow into the client's envelope, once per
/// install. Off the startup path: it may read the keychain. A failure is logged and leaves the
/// record readable in place (a bare record parses as active); the next client write upgrades it.
fn import_legacy(client: LicenseClient) {
    let spawned = std::thread::Builder::new()
        .name("viewright-license-import".into())
        .spawn(move || {
            let source = match license_store(RECORD_SERVICE) {
                Ok(store) => LegacySource {
                    store,
                    account: RECORD_ACCOUNT.to_string(),
                },
                Err(error) => {
                    crate::logs::record_detail(
                        "license_import_unavailable",
                        rightkit_logs::Level::Warn,
                        error,
                    );
                    return;
                }
            };
            if let Err(error) = client.import_legacy(&source) {
                crate::logs::record_detail(
                    "license_import_failed",
                    rightkit_logs::Level::Warn,
                    format!("{error:?}"),
                );
            }
        });
    if let Err(error) = spawned {
        crate::logs::record_detail(
            "license_import_unavailable",
            rightkit_logs::Level::Warn,
            error.to_string(),
        );
    }
}

/// Register the licence and update services on the one `HostServices` builder: main window only.
/// A failure to configure is logged and leaves both unregistered, so their commands answer the
/// typed `unsupported` error and the app still runs as a free install.
pub fn register(builder: HostServicesBuilder, app: &tauri::AppHandle) -> HostServicesBuilder {
    match build(app) {
        Ok((client, update)) => {
            import_legacy(client.clone());
            builder
                .license_client(ServiceTrust::for_labels(WINDOWS), client)
                .update(ServiceTrust::for_labels(WINDOWS), update)
        }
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
    fn updater_settings_come_from_tauri_conf() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json");
        let (endpoint, public_key) = settings_from(&conf["plugins"]["updater"]).expect("settings");
        assert_eq!(endpoint.host_str(), Some(CHECK_HOSTS[0]));
        assert_eq!(endpoint.scheme(), "https");
        assert!(!public_key.is_empty());
        assert!(settings_from(&serde_json::json!({})).is_err());
    }

    #[test]
    fn update_hosts_and_authorizer_configure() {
        assert!(UpdateHostPolicy::new(CHECK_HOSTS, ARTIFACT_HOSTS).is_ok());
        assert!(update_auth_config().is_ok());
    }

    /// Only builds with the in-memory back end may run this: it must never reach the OS store.
    #[cfg(vr_stores_ephemeral)]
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
