//! macOS-only: reposition the native traffic-light buttons (close / minimize / zoom) horizontally.
//!
//! ViewRight's window uses an overlay title bar (see tauri.macos.conf.json), so the native lights sit
//! at the window's top-left. When the sidebar is EXPANDED they stay at the macOS-default corner spot;
//! when it COLLAPSES to the thin rail, the rail's full-height divider line would otherwise bisect them,
//! so we shift them right of that line. The default positions are captured once (the first time we
//! apply) and every later position is computed as `default + offset`, so toggling back to expanded
//! restores the exact corner placement. macOS re-lays-out the buttons on resize/refocus (e.g. after
//! fullscreen), so `reapply` is called from those window events to keep the offset stuck.

use tauri::{State, WebviewWindow};

#[derive(Default)]
pub struct TrafficLightState {
    #[cfg(target_os = "macos")]
    inner: macos::Inner,
}

/// Tell the native window whether the sidebar is collapsed, so the traffic lights can be inset past the
/// rail's divider line (collapsed) or returned to the corner (expanded). No-op off macOS.
#[tauri::command]
pub fn set_window_collapsed(
    collapsed: bool,
    window: WebviewWindow,
    state: State<'_, TrafficLightState>,
) {
    #[cfg(target_os = "macos")]
    macos::apply(&window, collapsed, &state.inner);
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (collapsed, window, state);
    }
}

/// Re-assert the last-applied traffic-light position (macOS clears it on resize/fullscreen). No-op off
/// macOS or before the first `set_window_collapsed`.
#[cfg(target_os = "macos")]
pub fn reapply(window: &WebviewWindow, state: &TrafficLightState) {
    macos::reapply(window, &state.inner);
}

#[cfg(target_os = "macos")]
mod macos {
    use objc2_app_kit::{NSWindow, NSWindowButton};
    use objc2_foundation::NSPoint;
    use std::sync::Mutex;
    use tauri::WebviewWindow;

    /// Horizontal shift (px) applied to every traffic-light button when collapsed. The thin rail is
    /// 48px wide; shifting by this keeps the cluster clear to the right of the rail's border line.
    const COLLAPSED_INSET_X: f64 = 50.0;

    const KINDS: [NSWindowButton; 3] = [
        NSWindowButton::CloseButton,
        NSWindowButton::MiniaturizeButton,
        NSWindowButton::ZoomButton,
    ];

    #[derive(Default)]
    pub struct Inner {
        /// Captured macOS-default origins of the three buttons (close, min, zoom). `None` until first
        /// applied — captured exactly once, while the buttons are still at their untouched positions.
        defaults: Mutex<Option<[NSPoint; 3]>>,
        collapsed: Mutex<bool>,
    }

    fn ns_window(window: &WebviewWindow) -> Option<&NSWindow> {
        let ptr = window.ns_window().ok()?;
        if ptr.is_null() {
            return None;
        }
        // SAFETY: Tauri hands us a live NSWindow pointer for this webview window; it outlives this call.
        Some(unsafe { &*(ptr as *const NSWindow) })
    }

    pub fn apply(window: &WebviewWindow, collapsed: bool, inner: &Inner) {
        let Some(win) = ns_window(window) else { return };

        let mut buttons = Vec::with_capacity(3);
        for kind in KINDS {
            match win.standardWindowButton(kind) {
                Some(button) => buttons.push(button),
                None => return,
            }
        }

        {
            // `defaults`/`collapsed` are plain data (no invariant spans a lock hold beyond this
            // block), so a poisoned lock (a prior panicked holder) is safe to recover from rather
            // than cascade into an abort — matches the pattern in persistence.rs::Db::conn.
            let mut defaults = inner
                .defaults
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if defaults.is_none() {
                let mut origins = [NSPoint { x: 0.0, y: 0.0 }; 3];
                for (i, button) in buttons.iter().enumerate() {
                    origins[i] = button.frame().origin;
                }
                *defaults = Some(origins);
            }
        }
        let base = match *inner
            .defaults
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
        {
            Some(origins) => origins,
            // Just captured above in this same call; only unreachable if that capture itself failed
            // silently, which it cannot (constructs and stores unconditionally).
            None => return,
        };

        let dx = if collapsed { COLLAPSED_INSET_X } else { 0.0 };
        for (i, button) in buttons.iter().enumerate() {
            let origin = NSPoint {
                x: base[i].x + dx,
                y: base[i].y,
            };
            // Only the X origin changes; the macOS-chosen vertical centering is preserved.
            button.setFrameOrigin(origin);
        }

        *inner
            .collapsed
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = collapsed;
    }

    pub fn reapply(window: &WebviewWindow, inner: &Inner) {
        // Only re-assert once we've captured defaults (i.e. applied at least once).
        let has_defaults = inner
            .defaults
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .is_some();
        if has_defaults {
            let collapsed = *inner
                .collapsed
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            apply(window, collapsed, inner);
        }
    }
}
