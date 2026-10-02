use std::path::PathBuf;

use tauri::AppHandle;
#[cfg(not(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
)))]
use tauri::Emitter;
#[cfg(any(
    target_os = "macos",
    not(any(
        feature = "qa-native",
        feature = "bench-native",
        feature = "dev-native"
    ))
))]
use tauri::Manager;

use crate::commands;

#[cfg(any(
    test,
    not(any(
        feature = "qa-native",
        feature = "bench-native",
        feature = "dev-native"
    ))
))]
fn requested_file_paths(argv: &[String]) -> Vec<&str> {
    argv.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .map(String::as_str)
        .collect()
}

/// Single-instance handler: a second launch focuses the existing window and, if a file path
/// was passed on the command line, asks the webview to open it.
#[cfg(not(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
)))]
pub fn on_second_instance(app: &AppHandle, argv: Vec<String>, _cwd: String) {
    let prepare_setup = argv.iter().skip(1).any(|arg| arg == "--prepare-setup");
    if prepare_setup {
        let _ = app.emit("prepare-setup", ());
        return;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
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

#[cfg(target_os = "macos")]
fn restore_main_window(app: &AppHandle) {
    // Open-document events arrive through AppKit while ViewRight may be hidden or minimized.
    // Activate the process before focusing its window; set_focus alone does not reliably make a
    // background macOS application frontmost.
    crate::pdf_bench::activate_macos_foreground();
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

/// Finder, `open -a`, and macOS document handoff use an Apple open-document event, not argv.
#[cfg(target_os = "macos")]
pub fn on_opened_urls(app: &AppHandle, urls: Vec<tauri::Url>) {
    restore_main_window(app);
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

    #[cfg(target_os = "macos")]
    #[test]
    fn opened_urls_restore_foreground_before_routing_paths() {
        let source = include_str!("app_lifecycle.rs");
        let opened = source
            .find("pub fn on_opened_urls")
            .expect("macOS open-document handler should exist");
        let body = &source[opened..];
        let restore = body
            .find("restore_main_window(app);")
            .expect("open-document handler should restore the main window");
        let route = body
            .find("commands::route_open_paths")
            .expect("open-document handler should route paths");
        assert!(restore < route);
    }
}
