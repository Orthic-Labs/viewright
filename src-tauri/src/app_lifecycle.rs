use std::path::PathBuf;

use tauri::{AppHandle, Emitter, Manager};

use crate::commands;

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
        // Wake first, then reveal: after 45s minimized the renderer is TrySuspend()ed, and the
        // open request emitted below cannot run until it resumes. Waiting for Focused(true) to
        // reach the event loop puts that wake behind the window animation.
        crate::webview_idle::resume_labeled(app, win.label());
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
    commands::route_open_paths(app, paths.into_iter().map(PathBuf::from).collect());
}

#[cfg(target_os = "macos")]
fn requested_file_paths_from_urls(urls: Vec<tauri::Url>) -> Vec<PathBuf> {
    urls.into_iter()
        .filter_map(|url| url.to_file_path().ok())
        .collect()
}

/// Finder, `open -a`, and macOS document handoff use an Apple open-document event, not argv.
#[cfg(target_os = "macos")]
pub fn on_opened_urls(app: &AppHandle, urls: Vec<tauri::Url>) {
    commands::route_open_paths(app, requested_file_paths_from_urls(urls));
}

#[cfg(test)]
mod tests {
    use super::requested_file_paths;

    #[cfg(target_os = "macos")]
    use super::requested_file_paths_from_urls;
    #[cfg(target_os = "macos")]
    use std::path::PathBuf;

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

    #[cfg(target_os = "macos")]
    #[test]
    fn keeps_file_urls_and_ignores_non_file_urls_from_macos_opened_event() {
        let urls = vec![
            tauri::Url::from_file_path("/tmp/one.md").unwrap(),
            tauri::Url::parse("https://example.com/not-a-file").unwrap(),
            tauri::Url::from_file_path("/tmp/two.pdf").unwrap(),
        ];

        assert_eq!(
            requested_file_paths_from_urls(urls),
            vec![PathBuf::from("/tmp/one.md"), PathBuf::from("/tmp/two.pdf")]
        );
    }
}
