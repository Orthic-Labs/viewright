use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tauri::Manager;

const SUSPEND_AFTER: Duration = Duration::from_secs(45);

#[derive(Default)]
pub struct WebviewIdleState {
    generation: AtomicU64,
}

impl WebviewIdleState {
    fn bump(&self) -> u64 {
        self.generation.fetch_add(1, Ordering::SeqCst) + 1
    }

    fn current(&self) -> u64 {
        self.generation.load(Ordering::SeqCst)
    }
}

/// Schedule a WebView2 suspension only after the window has stayed minimized/hidden for a short idle
/// window. Rust-side work keeps running; this only quiets the renderer when the UI is genuinely away.
pub fn schedule_if_idle(window: &tauri::Window, state: &tauri::State<'_, WebviewIdleState>) {
    let minimized = window.is_minimized().unwrap_or(false);
    let visible = window.is_visible().unwrap_or(true);
    if !minimized && visible {
        // A normal resize (including maximize) can emit hundreds of events. Calling WebView2
        // Resume for each one starves its bounds/compositor updates and leaves the old webview size
        // painted inside the enlarged native window for seconds. Focused(true) owns the actual
        // restore resume; visible resize only needs to cancel any pending idle-suspend generation.
        state.bump();
        return;
    }

    let generation = state.bump();
    let app = window.app_handle().clone();
    let label = window.label().to_string();
    std::thread::spawn(move || {
        std::thread::sleep(SUSPEND_AFTER);
        let app_for_main = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(app_state) = app_for_main.try_state::<WebviewIdleState>() {
                if app_state.current() != generation {
                    return;
                }
            }
            let Some(webview) = app_for_main.get_webview_window(&label) else {
                return;
            };
            if webview.is_minimized().unwrap_or(false) || !webview.is_visible().unwrap_or(true) {
                suspend_now(&webview);
            }
        });
    });
}

/// Cancel pending suspend timers and resume the renderer if WebView2 had accepted a suspension.
pub fn resume(window: &tauri::Window, state: &tauri::State<'_, WebviewIdleState>) {
    state.bump();
    if let Some(webview) = window.app_handle().get_webview_window(window.label()) {
        resume_now(&webview);
    }
}

/// Resume by window label, for callers holding only an `AppHandle`. The second-instance path uses
/// this to wake a suspended renderer BEFORE it shows the window and emits the open request —
/// otherwise the open waits on the `Focused(true)` event to round-trip through the event loop and
/// trigger the resume. Idempotent: resuming a running WebView2 is a no-op.
pub fn resume_labeled(app: &tauri::AppHandle, label: &str) {
    if let Some(state) = app.try_state::<WebviewIdleState>() {
        state.bump();
    }
    if let Some(webview) = app.get_webview_window(label) {
        resume_now(&webview);
    }
}

#[cfg(target_os = "windows")]
fn suspend_now(window: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
    use webview2_com::TrySuspendCompletedHandler;
    use windows::core::Interface;

    let _ = window.with_webview(|webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        let Ok(wv3) = core.cast::<ICoreWebView2_3>() else {
            return;
        };
        let handler = TrySuspendCompletedHandler::create(Box::new(move |error, suspended| {
            if error.is_err() {
                eprintln!("ViewRight: WebView2 TrySuspend failed: {error:?}");
            } else if !suspended {
                eprintln!("ViewRight: WebView2 declined idle suspension");
            }
            Ok(())
        }));
        let _ = wv3.TrySuspend(&handler);
    });
}

#[cfg(not(target_os = "windows"))]
fn suspend_now(_window: &tauri::WebviewWindow) {}

#[cfg(target_os = "windows")]
fn resume_now(window: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
    use windows::core::Interface;

    let _ = window.with_webview(|webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        if let Ok(wv3) = core.cast::<ICoreWebView2_3>() {
            let _ = wv3.Resume();
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn resume_now(_window: &tauri::WebviewWindow) {}
