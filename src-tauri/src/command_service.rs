//! The app's local service for `viewright-cli` and `right-ctl`: one command, `open`. It answers
//! only programs of the signed-in user, returns no file content and no path, and refuses while the
//! legal terms are unaccepted (docs/contracts/cli-contract.md C3, C7). The service itself is
//! `rightkit-agent-tools` `file_open`; this file holds ViewRight's names, wording and gate.

use rightkit_agent_tools::file_open::{OpenService, Wording};
use rightkit_daemon::Hosted;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

const SERVICE: OpenService = OpenService {
    app: "viewright",
    version: env!("CARGO_PKG_VERSION"),
    callers: &["right-ctl", "viewright-cli"],
    locked: "open ViewRight and accept its terms first",
    // A caller reads the refusal text as the command's answer.
    wording: Wording {
        name_one_file: "name one file",
        file_missing: "that file does not exist",
        not_a_file: "that path is not a file",
        not_unicode: "the path is not valid Unicode",
        unsupported: "ViewRight does not open this format",
        app_not_found: "ViewRight was not found beside this program",
        app_not_started: "ViewRight could not be started",
    },
};

/// Held for the app's lifetime; dropping it ends the service.
struct CommandHost {
    _service: Mutex<Hosted>,
}

/// Serve the commands. A service that cannot start is logged; the app itself is unaffected.
pub fn start(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        let opener = handle.clone();
        let hosted = SERVICE.serve(
            crate::legal_host::accepted,
            rightkit_docs::files::is_openable_format,
            move |path| rightkit_tauri_shell::open_paths::deliver(&opener, vec![path]),
        );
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
