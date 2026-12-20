use tauri::AppHandle;
use tauri::Emitter;

/// Single-instance handler: a second launch focuses the existing window, or, for the installer's
/// `--prepare-setup` launch, asks the renderer to run setup recovery and does not show the window.
///
/// File paths on the second launch's argv never reach this function. The shell routes them first
/// (`rightkit_tauri_shell::open_paths::deliver_argv`, also when the app supplies this callback):
/// only existing regular files, relative paths joined to the second launch's cwd, queued until the
/// renderer calls `rk_shell_open_paths_ready`, then brokered and emitted as
/// `rightkit-shell://open-paths`.
pub fn on_second_instance(app: &AppHandle, argv: &[String], _cwd: &str) {
    let prepare_setup = argv.iter().skip(1).any(|arg| arg == "--prepare-setup");
    if prepare_setup {
        let _ = app.emit("prepare-setup", ());
        return;
    }
    // The shell has already delivered argv. A hidden session must stay in the background.
    if rightkit_control::owner_session().is_some_and(|session| session.hidden) {
        return;
    }
    rightkit_tauri_shell::windows::reveal_with(
        app,
        Some("main"),
        rightkit_tauri_shell::lifecycle::RevealSource::SecondInstance,
    );
}

/// Finder, `open -a`, and macOS document handoff use an Apple open-document event, not argv. The
/// shell's own run-event hook queues the `file://` URLs for the renderer (open-paths) and reveals
/// the window; this handler only adds what the shell does not do: make the process frontmost.
/// Open-document events arrive through AppKit while ViewRight may be hidden or minimized, and
/// `set_focus` alone does not reliably make a background macOS application frontmost.
///
/// The shell's open-URL hub drops duplicate deliveries and calls this handler for every URL fed by
/// `open_url::handle_run_event` (lib.rs run loop). Register it before `app.run` so no cold-start
/// event is buffered unseen.
#[cfg(target_os = "macos")]
pub fn register_open_url_handler(_app: &AppHandle) {
    rightkit_tauri_shell::open_url::on_open_url(move |_urls| {
        activate_macos_foreground();
    });
}

/// Make the process frontmost: AppKit's regular activation policy plus an activation that ignores
/// other applications. Runs on the main thread only (a no-op elsewhere).
#[cfg(target_os = "macos")]
fn activate_macos_foreground() {
    if let Some(mtm) = objc2::MainThreadMarker::new() {
        let application = objc2_app_kit::NSApplication::sharedApplication(mtm);
        application.setActivationPolicy(objc2_app_kit::NSApplicationActivationPolicy::Regular);
        #[allow(deprecated)]
        application.activateIgnoringOtherApps(true);
    }
}
