//! macOS window buttons (close / minimise / zoom).
//!
//! ViewRight no longer moves them. Until the titlebar-tabs redesign (4d7e0008, 2026-10-04) a collapsed
//! sidebar shifted them 50 pt right of the rail's divider; since then the tab strip keeps clear of
//! them with a lead spacer and the buttons stay at the macOS default spot. What remains here is the
//! QA-only read that lets a real-app scenario assert exactly that.

/// QA-only read of the three standard window buttons' frames (close, minimise, zoom), for the
/// `viewright.traffic_lights` control command: `rightkit_tauri_shell::frameless::button_frames`
/// serialised in the shape the scenarios always read. It never moves a button, orders the window
/// in or activates the app. Compiled only into debug `qa-native` builds and `dev-control` builds
/// (reachable only when the control plugin is registered, which needs test mode on).
#[cfg(all(vr_control_plugin, target_os = "macos"))]
pub fn qa_button_frames(app: &tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;

    let window = app
        .get_webview_window("main")
        .ok_or("main window not created yet")?;
    rightkit_tauri_shell::frameless::button_frames(&window)
        .map(|frames| frames.to_json())
        .map_err(|e| e.message().to_string())
}
