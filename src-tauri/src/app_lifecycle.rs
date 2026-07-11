use tauri::{AppHandle, Emitter, Manager};

use crate::path_broker::PathBroker;

/// Single-instance handler: a second launch focuses the existing window and, if a file path
/// was passed on the command line, asks the webview to open it.
pub fn on_second_instance(app: &AppHandle, argv: Vec<String>, _cwd: String) {
    let prepare_setup = argv.iter().skip(1).any(|arg| arg == "--prepare-setup");
    let restore_setup = argv.iter().skip(1).any(|arg| arg == "--restore-setup");
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
    if prepare_setup {
        let _ = app.emit("prepare-setup", ());
        return;
    }
    if restore_setup {
        let _ = app.emit("restore-setup", ());
        return;
    }
    if let Some(path) = argv.into_iter().skip(1).find(|a| !a.starts_with('-')) {
        let Some(broker) = app.try_state::<PathBroker>() else {
            return;
        };
        let Ok(path) = broker.grant_existing_file_path(path) else {
            return;
        };
        let _ = app.emit("open-file", path);
    }
}
