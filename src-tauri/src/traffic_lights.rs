//! macOS window buttons (close / minimise / zoom).
//!
//! ViewRight no longer moves them. Until the titlebar-tabs redesign (4d7e0008, 2026-10-04) a collapsed
//! sidebar shifted them 50 pt right of the rail's divider; since then the tab strip keeps clear of
//! them with a lead spacer and the buttons stay at the macOS default spot. What remains here is the
//! QA-only read that lets a real-app scenario assert exactly that.

/// QA-only read of the three standard window buttons' frames (close, minimise, zoom), for the
/// `viewright.traffic_lights` control command. It never moves a button, orders the window in or
/// activates the app. Compiled only into debug `qa-native` builds and `dev-control` builds (reachable only when the
/// control plugin is registered, which needs test mode on).
#[cfg(all(vr_control_plugin, target_os = "macos"))]
pub fn qa_button_frames(app: &tauri::AppHandle) -> Result<String, String> {
    use std::sync::mpsc;
    use std::time::Duration;
    use tauri::Manager;

    extern "C" {
        /// libSystem: 1 on the process main thread, 0 elsewhere.
        fn pthread_main_np() -> std::os::raw::c_int;
    }

    // AppKit views are read on the main thread only.
    fn read(window: &tauri::WebviewWindow) -> Result<String, String> {
        use objc2_app_kit::{NSWindow, NSWindowButton};
        let ptr = window
            .ns_window()
            .map_err(|e| format!("no NSWindow: {e}"))?;
        if ptr.is_null() {
            return Err("NSWindow pointer is null".into());
        }
        // SAFETY: Tauri returns the live NSWindow of this window; used synchronously on the main thread.
        let win = unsafe { &*(ptr as *const NSWindow) };
        let mut buttons = Vec::with_capacity(3);
        for (name, kind) in [
            ("close", NSWindowButton::CloseButton),
            ("miniaturize", NSWindowButton::MiniaturizeButton),
            ("zoom", NSWindowButton::ZoomButton),
        ] {
            let button = win
                .standardWindowButton(kind)
                .ok_or_else(|| format!("window has no {name} button"))?;
            let frame = button.frame();
            buttons.push(serde_json::json!({
                "x": frame.origin.x,
                "y": frame.origin.y,
                "width": frame.size.width,
                "height": frame.size.height,
                "hidden": button.isHidden(),
            }));
        }
        Ok(serde_json::json!({ "buttons": buttons, "windowVisible": win.isVisible() }).to_string())
    }

    let window = app
        .get_webview_window("main")
        .ok_or("main window not created yet")?;
    if unsafe { pthread_main_np() } == 1 {
        return read(&window);
    }
    let (tx, rx) = mpsc::channel();
    let target = window.clone();
    app.run_on_main_thread(move || {
        let _ = tx.send(read(&target));
    })
    .map_err(|e| format!("main thread unavailable: {e}"))?;
    rx.recv_timeout(Duration::from_secs(5))
        .map_err(|_| "main thread did not answer within 5 s".to_string())?
}
