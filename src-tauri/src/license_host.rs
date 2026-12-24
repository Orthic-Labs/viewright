//! ViewRight's native licence and update host: its product values for the shared suite assembly.
//!
//! `rightkit-license` owns the licence lifecycle (activate, refresh, deactivate, record store,
//! anti-rollback clock) and `rightkit-tauri-shell` owns the `rightkit_license_*` /
//! `rightkit_update_*` commands, their caller gate, the update state machine and the assembly of
//! both services (`host::license_suite`). This module supplies only what the packages cannot know
//! (docs/rightkit-exceptions/README.md): the app key, the keychain slots, the window and the data
//! folder.
//!
//! The update hosts, the artifact path, the updater feed and the release-status URL are not
//! written here: `rightkit_license::suite_api` owns them (the Right Suite API contract) and reads
//! them for `APP_KEY`.
//!
//! Tokens, keys and the updater endpoint never cross IPC: the renderer asks and is told.

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_license::LicenseRequirement;
use rightkit_tauri_shell::host::license_suite::SuiteLicense;
use rightkit_tauri_shell::host::HostServicesBuilder;

/// The licence record keeps the item ViewRight has always used: service `cc.viewright.updates`,
/// account `activation`.
const RECORD_SERVICE: &str = "cc.viewright.updates";
const RECORD_ACCOUNT: &str = "activation";
const DEVICE_SERVICE: &str = "cc.viewright.device";
const DEVICE_ACCOUNT: &str = "device-id";
const CLOCK_SERVICE: &str = "cc.viewright.license-clock";
const CLOCK_ACCOUNT: &str = "highest-seen-unix";

const APP_KEY: &str = "viewright";

/// One timeout for the update transport. The hosts it may talk to come from the Right Suite API
/// contract for `APP_KEY` (the check host receives the activation token as Bearer; the artifact
/// host receives the signed token for a private update or nothing for a public patch, and only
/// under the contract's `/viewright` prefix).
/// PRE-RELEASE GATE: the private artifact host and path are unverified against a real paid
/// update (docs/rightkit-exceptions/README.md#licence-pre-release-gates).
/// PRE-RELEASE GATE: prompt behaviour of the licence's Keychain reads on unsigned macOS builds.
const UPDATE_TIMEOUT: Duration = Duration::from_secs(30);
/// The only window that manages the licence or the update flow.
const WINDOWS: [&str; 1] = ["main"];

fn suite() -> SuiteLicense {
    SuiteLicense {
        app_key: APP_KEY,
        record_service: RECORD_SERVICE,
        record_account: RECORD_ACCOUNT,
        device_service: DEVICE_SERVICE,
        device_account: DEVICE_ACCOUNT,
        clock_service: CLOCK_SERVICE,
        clock_account: CLOCK_ACCOUNT,
        update_timeout: UPDATE_TIMEOUT,
        // Pro is enforced on every private check, download and install admission; activation and
        // refresh accept any signed token and the UI reads `view.tier`.
        requirement: LicenseRequirement::pro(),
    }
}

/// The app root, beside the database; the licence directory lives in it.
fn data_root() -> Result<PathBuf, String> {
    let db = crate::app_paths::db_path().map_err(|error| error.to_string())?;
    db.parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| "the app root has no parent folder".to_string())
}

/// Register the licence and update services on the one `HostServices` builder: main window only.
/// A failure to configure is logged and leaves both unregistered, so the app still runs as a free
/// install. `tauri_plugin_updater` is registered before `setup` runs (lib.rs `run`).
pub fn register(builder: HostServicesBuilder, app: &tauri::AppHandle) -> HostServicesBuilder {
    suite().register(builder, app, data_root(), &WINDOWS, |error| {
        crate::logs::record_detail(
            "license_host_unavailable",
            rightkit_logs::Level::Error,
            error,
        );
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_update_check_asks_for_viewright_on_this_platform_over_https() {
        let suite = suite();
        let auth = suite.update_auth().expect("authorizer");
        // Private updates stay a Pro entitlement.
        assert!(format!("{auth:?}").contains(r#"tier: Some("pro")"#));
        assert!(suite.transport_config().is_ok());
        let status = suite
            .update_policy()
            .expect("policy")
            .release_status_url
            .expect("release status url");
        assert_eq!(status.scheme(), "https");
        assert!(status.path().ends_with("/viewright/releases/status.json"));
        let platform = if cfg!(target_os = "macos") {
            "darwin"
        } else if cfg!(target_os = "linux") {
            "linux"
        } else {
            "windows"
        };
        assert_eq!(
            status.query(),
            Some(format!("platform={platform}").as_str())
        );
    }
}
