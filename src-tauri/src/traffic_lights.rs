//! macOS-only: reposition the native traffic-light buttons (close / minimize / zoom) horizontally.
//!
//! ViewRight's window uses an overlay title bar (see tauri.macos.conf.json), so the native lights sit
//! at the window's top-left. When the sidebar is EXPANDED they stay at the macOS-default corner spot;
//! when it COLLAPSES to the thin rail, the rail's full-height divider line would otherwise bisect them,
//! so we shift them right of that line. The offset mechanics (capture the default positions once,
//! apply `default + offset`, re-assert after AppKit resets them on resize / fullscreen) are
//! `rightkit_shell::frameless::TrafficLights`; `lib.rs` manages one and forwards window events to it.
//! What stays here is ViewRight's command and its collapsed-rail inset.

use rightkit_shell::frameless::TrafficLights;
use tauri::{State, WebviewWindow};

/// Horizontal shift (px) applied to every traffic-light button when collapsed. The thin rail is
/// 48px wide; shifting by this keeps the cluster clear to the right of the rail's border line.
const COLLAPSED_INSET_X: f64 = 50.0;

/// Tell the native window whether the sidebar is collapsed, so the traffic lights can be inset past the
/// rail's divider line (collapsed) or returned to the corner (expanded). No-op off macOS.
#[tauri::command]
pub fn set_window_collapsed(
    collapsed: bool,
    window: WebviewWindow,
    lights: State<'_, TrafficLights>,
) {
    let dx = if collapsed { COLLAPSED_INSET_X } else { 0.0 };
    // Only the X origin changes; the macOS-chosen vertical centering is preserved.
    lights.set_offset(&window, dx, 0.0);
}
