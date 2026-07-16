use tauri::{AppHandle, Emitter, Manager};

use crate::path_broker::PathBroker;

fn requested_file_paths(argv: &[String]) -> Vec<&str> {
    argv.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .map(String::as_str)
        .collect()
}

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
    let paths = requested_file_paths(&argv);
    if paths.is_empty() {
        return;
    }
    let Some(broker) = app.try_state::<PathBroker>() else {
        return;
    };
    for path in paths {
        let Ok(path) = broker.grant_existing_file_path(path) else {
            continue;
        };
        let _ = app.emit("open-file", path);
    }
}

#[cfg(test)]
mod tests {
    use super::requested_file_paths;

    #[test]
    fn keeps_every_file_argument_from_multi_file_open_with() {
        let argv = [
            "ViewRight.exe".to_string(),
            r"D:\docs\one.md".to_string(),
            "--ignored-switch".to_string(),
            r"D:\docs\two.pdf".to_string(),
            r"D:\docs\three.docx".to_string(),
        ];

        assert_eq!(
            requested_file_paths(&argv),
            vec![r"D:\docs\one.md", r"D:\docs\two.pdf", r"D:\docs\three.docx"]
        );
    }
}
