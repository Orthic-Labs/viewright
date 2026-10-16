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

#[cfg(not(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
)))]
fn requested_file_paths(argv: &[String]) -> Vec<&str> {
    argv.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .map(String::as_str)
        .collect()
}

fn reveal_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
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
    reveal_main_window(app);
    let paths = requested_file_paths(&argv);
    if paths.is_empty() {
        return;
    }
    commands::route_open_paths(app, paths.into_iter().map(PathBuf::from).collect());
}

/// Finder, `open -a`, and macOS document handoff use an Apple open-document event, not argv.
/// The shell's open-URL hub receives them (`open_url::handle_run_event`, fed from the run loop in
/// lib.rs), drops duplicate deliveries, and calls this handler. Register it before `app.run` so no
/// cold-start event is buffered unseen.
#[cfg(target_os = "macos")]
pub fn register_open_url_handler(app: &AppHandle) {
    let app = app.clone();
    rightkit_tauri_shell::open_url::on_open_url(move |urls| {
        // Open-document events arrive through AppKit while ViewRight may be hidden or minimized.
        // Activate the process before focusing its window; set_focus alone does not reliably make a
        // background macOS application frontmost.
        crate::pdf_bench::activate_macos_foreground();
        reveal_main_window(&app);
        let paths: Vec<PathBuf> = urls
            .iter()
            .filter_map(|url| tauri::Url::parse(url).ok())
            .filter_map(|url| url.to_file_path().ok())
            .collect();
        commands::route_open_paths(&app, paths);
    });
}
