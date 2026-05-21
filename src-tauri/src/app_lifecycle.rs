use tauri::{AppHandle, Emitter, Manager};

/// Single-instance handler: a second launch focuses the existing window and, if a file path
/// was passed on the command line, asks the webview to open it.
pub fn on_second_instance(app: &AppHandle, argv: Vec<String>, _cwd: String) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_focus();
        let _ = win.unminimize();
    }
    if let Some(path) = argv.into_iter().skip(1).find(|a| !a.starts_with('-')) {
        let _ = app.emit("open-file", path);
    }
}
