//! The app's local service for `viewright-cli` and `right-ctl`: one command, `open`. It answers
//! only programs of the signed-in user, returns no file content and no path, and refuses while the
//! legal terms are unaccepted (docs/contracts/cli-contract.md C3, C7).

use rightkit_agent_tools::file_open::{checked_open_path, Wording};
use rightkit_agent_tools::{serve_commands, AppProfile, CommandPolicy};
use rightkit_daemon::{Allowlist, Hosted, ServiceConfig, ServiceError, Suite};
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

const APP: &str = "viewright";
const CALLERS: [&str; 2] = ["right-ctl", "viewright-cli"];

/// The service's messages; a caller reads the refusal text as the command's answer.
const SERVICE_WORDING: Wording<'static> = Wording {
    name_one_file: "name one file",
    file_missing: "that file does not exist",
    not_a_file: "that path is not a file",
    not_unicode: "the path is not valid Unicode",
    unsupported: "ViewRight does not open this format",
    app_not_found: "ViewRight was not found beside this program",
    app_not_started: "ViewRight could not be started",
};

/// Held for the app's lifetime; dropping it ends the service.
struct CommandHost {
    _service: Mutex<Hosted>,
}

fn open(app: &AppHandle, path: &str) -> Result<Value, ServiceError> {
    let accepted =
        crate::legal_host::accepted().map_err(|error| ServiceError::new("internal", error))?;
    if !accepted {
        return Err(ServiceError::new(
            "locked",
            "open ViewRight and accept its terms first",
        ));
    }
    let path = checked_open_path(
        path,
        rightkit_docs::files::is_openable_format,
        &SERVICE_WORDING,
    )?;
    rightkit_tauri_shell::open_paths::deliver(app, vec![path]);
    Ok(json!({ "accepted": true }))
}

/// Serve the commands. A service that cannot start is logged; the app itself is unaffected.
pub fn start(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        let profile =
            AppProfile::for_app(APP).with_commands(CommandPolicy::Only(vec!["open".into()]));
        let allowlist = CALLERS.iter().fold(Allowlist::new(), |list, caller| {
            list.allow(caller, ["health", "command"])
        });
        let config = ServiceConfig::new(
            &profile.service,
            "viewright-app",
            50,
            env!("CARGO_PKG_VERSION"),
            allowlist,
        );
        let opener = handle.clone();
        let hosted = Suite::resolve()
            .map_err(|error| error.to_string())
            .and_then(|suite| {
                serve_commands(&suite, &profile, config, move |_caller, _name, path| {
                    open(&opener, path)
                })
                .map_err(|error| error.to_string())
            });
        match hosted {
            Ok(hosted) => {
                handle.manage(CommandHost {
                    _service: Mutex::new(hosted),
                });
            }
            Err(error) => crate::logs::record_detail(
                "command_service_not_started",
                rightkit_logs::Level::Warn,
                error,
            ),
        }
    });
}
