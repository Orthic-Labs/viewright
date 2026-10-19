#[cfg(any(
    target_os = "macos",
    not(any(
        feature = "qa-native",
        feature = "bench-native",
        feature = "dev-native"
    ))
))]
use std::path::PathBuf;

#[cfg(any(
    target_os = "macos",
    not(any(
        feature = "qa-native",
        feature = "bench-native",
        feature = "dev-native"
    ))
))]
use crate::commands;
use tauri::AppHandle;
#[cfg(not(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
)))]
use tauri::Emitter;

/// Single-instance handler: a second launch focuses the existing window and, if file paths were
/// passed on the command line, asks the webview to open them.
///
/// The shell hands over the raw argv and cwd (0.4.0 has no `open_paths` filter, so
/// [`file_paths_from_argv`] below is ViewRight's own). Paths are routed through
/// `commands::route_open_paths`: queued for `commands::initial_open_paths` until the renderer is
/// ready, then granted in Rust and sent as `open-file`.
#[cfg(not(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
)))]
pub fn on_second_instance(app: &AppHandle, argv: &[String], cwd: &str) {
    let prepare_setup = argv.iter().skip(1).any(|arg| arg == "--prepare-setup");
    if prepare_setup {
        let _ = app.emit("prepare-setup", ());
        return;
    }
    rightkit_tauri_shell::windows::reveal_with(
        app,
        Some("main"),
        rightkit_tauri_shell::lifecycle::RevealSource::SecondInstance,
    );
    commands::route_open_paths(app, file_paths_from_argv(argv, cwd));
}

/// File paths on a second launch's argv: skips argv[0], flags, URLs (those go to the open-URL hub)
/// and anything with a control character; a relative path is joined to the second launch's cwd.
#[cfg(not(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
)))]
fn file_paths_from_argv(argv: &[String], cwd: &str) -> Vec<PathBuf> {
    argv.iter()
        .skip(1)
        .map(String::as_str)
        .filter(|arg| {
            !arg.is_empty()
                && !arg.starts_with('-')
                && !arg.chars().any(char::is_control)
                && !rightkit_tauri_shell::open_url::is_url(arg)
        })
        .map(|arg| {
            let path = PathBuf::from(arg);
            if path.is_relative() && !cwd.is_empty() {
                PathBuf::from(cwd).join(path)
            } else {
                path
            }
        })
        .collect()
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
        rightkit_tauri_shell::windows::reveal_with(
            &app,
            Some("main"),
            rightkit_tauri_shell::lifecycle::RevealSource::Opened,
        );
        let paths: Vec<PathBuf> = urls
            .iter()
            .filter_map(|url| tauri::Url::parse(url).ok())
            .filter_map(|url| url.to_file_path().ok())
            .collect();
        commands::route_open_paths(&app, paths);
    });
}
