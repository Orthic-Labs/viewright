//! Native macOS PDFKit reader: the Tauri adapter over `rightkit_pdf::host::PdfHost`.
//!
//! `rightkit-pdf` (feature `host`) owns the PDFKit view lifecycle: one view per window, the
//! suspended-view cache, find, print, key monitor and the resource-event outbox. This file owns only
//! what the app knows and the crate does not: the window label (read from the `WebviewWindow`,
//! never from a request), the path broker, the native webview pointers, the app's link and key
//! policy, event names, and the sweep timer. The command names and JSON shapes are unchanged.

#[cfg(not(target_os = "macos"))]
use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use tauri::Manager;
use tauri::{State, WebviewWindow};

use crate::path_broker::PathBroker;

#[cfg(target_os = "macos")]
use rightkit_pdf::host::{
    AuthorizedPdfPath, FindRequest, HostConfig, HostError, HostHooks, HostKey, HostResourceEvent,
    NativeParent, OpenRequest, PdfHost, PdfPassword, UpdateRequest,
};
#[cfg(target_os = "macos")]
pub use rightkit_pdf::host::{
    HostFindResult as NativePdfFindResult, HostFrame as NativePdfFrame, HostState as NativePdfState,
    HostViewMeta as NativePdfViewMeta,
};

/// Non-macOS builds keep the same wire shapes so the invoke contract is identical on every host.
#[cfg(not(target_os = "macos"))]
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfFrame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[cfg(not(target_os = "macos"))]
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfViewMeta {
    pub page: Option<u32>,
    pub scale: Option<f64>,
    pub fit: Option<String>,
    pub rotation: Option<i32>,
}

#[cfg(not(target_os = "macos"))]
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfOutlineItem {
    pub title: String,
    pub page: Option<u32>,
    pub children: Vec<NativePdfOutlineItem>,
}

#[cfg(not(target_os = "macos"))]
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfState {
    pub owner: String,
    pub page: u32,
    pub num_pages: u32,
    pub scale: f64,
    pub fit: Option<String>,
    pub rotation: i32,
    pub panel: Option<String>,
    pub locked: bool,
    pub has_outline: bool,
    pub outline: Vec<NativePdfOutlineItem>,
}

#[cfg(not(target_os = "macos"))]
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfFindResult {
    pub count: usize,
    pub active_index: i32,
}

/// Register the process's one PDFKit host as Tauri state. Call once, from `setup`.
pub fn init(app: &tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    macos::init(app);
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

/// Release any native host owned by `label` during window-destroy cleanup.
pub fn cleanup_window(app: &tauri::AppHandle, label: &str) {
    #[cfg(target_os = "macos")]
    macos::cleanup_window(app, label);
    #[cfg(not(target_os = "macos"))]
    let _ = (app, label);
}

#[tauri::command]
#[cfg(target_os = "macos")]
#[allow(clippy::too_many_arguments)]
pub fn native_pdf_open(
    window: WebviewWindow,
    broker: State<'_, PathBroker>,
    pdf: State<'_, macos::NativePdf>,
    owner: String,
    path: String,
    frame: NativePdfFrame,
    reader_rgb: Option<[u8; 3]>,
    initial_view: Option<NativePdfViewMeta>,
    password: Option<String>,
) -> Result<NativePdfState, String> {
    let authorized = crate::commands::common::authorize_existing_for_read(&path, &broker)?;
    let path = AuthorizedPdfPath::from_authorized(&authorized).map_err(|e| e.to_string())?;
    let started = std::time::Instant::now();
    let request = OpenRequest {
        owner,
        path,
        frame,
        reader_rgb,
        initial_view,
        password: password.map(PdfPassword::new),
    };
    let label = window.label().to_string();
    let state = macos::with_parent(&window, pdf.host(), move |host, parent| {
        host.open(&label, parent, request)
    })?;
    macos::after_open(&window, &pdf, &state, started);
    Ok(state)
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
// Mirrors the macOS command signature so the invoke contract is identical on every host.
#[allow(clippy::too_many_arguments)]
pub fn native_pdf_open(
    _window: WebviewWindow,
    _broker: State<'_, PathBroker>,
    _owner: String,
    _path: String,
    _frame: NativePdfFrame,
    _reader_rgb: Option<[u8; 3]>,
    _initial_view: Option<NativePdfViewMeta>,
    _password: Option<String>,
) -> Result<NativePdfState, String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[tauri::command]
#[cfg(target_os = "macos")]
#[allow(clippy::too_many_arguments)] // Flat IPC fields match Tauri command arguments.
pub fn native_pdf_update(
    window: WebviewWindow,
    pdf: State<'_, macos::NativePdf>,
    owner: String,
    frame: Option<NativePdfFrame>,
    reader_rgb: Option<[u8; 3]>,
    page: Option<u32>,
    scale: Option<f64>,
    fit: Option<String>,
    rotation: Option<i32>,
    panel: Option<String>,
    visible: Option<bool>,
) -> Result<NativePdfState, String> {
    let request = UpdateRequest {
        frame,
        reader_rgb,
        page,
        scale,
        fit,
        rotation,
        panel,
        visible,
    };
    let label = window.label().to_string();
    let state = macos::with_parent(&window, pdf.host(), move |host, parent| {
        host.update(&label, parent, &owner, &request)
    })?;
    macos::emit_state(&window, &state);
    Ok(state)
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
#[allow(clippy::too_many_arguments)] // Flat IPC fields match Tauri command arguments.
pub fn native_pdf_update(
    _window: WebviewWindow,
    _owner: String,
    _frame: Option<NativePdfFrame>,
    _reader_rgb: Option<[u8; 3]>,
    _page: Option<u32>,
    _scale: Option<f64>,
    _fit: Option<String>,
    _rotation: Option<i32>,
    _panel: Option<String>,
    _visible: Option<bool>,
) -> Result<NativePdfState, String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[tauri::command]
#[cfg(target_os = "macos")]
pub fn native_pdf_state(
    window: WebviewWindow,
    pdf: State<'_, macos::NativePdf>,
    owner: String,
) -> Result<NativePdfState, String> {
    let label = window.label().to_string();
    macos::on_main(&window, pdf.host(), move |host| host.state(&label, &owner))
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
pub fn native_pdf_state(_window: WebviewWindow, _owner: String) -> Result<NativePdfState, String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[tauri::command]
#[cfg(target_os = "macos")]
pub fn native_pdf_close(
    window: WebviewWindow,
    pdf: State<'_, macos::NativePdf>,
    owner: String,
    path: Option<String>,
    reason: Option<String>,
) -> Result<(), String> {
    let label = window.label().to_string();
    let reason = reason.unwrap_or_else(|| "terminal-close".to_string());
    // An empty owner is an app-level path close (a tab was removed); the host treats it as no owner.
    let (log_owner, log_path, log_reason) = (owner.clone(), path.clone(), reason.clone());
    macos::on_main(&window, pdf.host(), move |host| {
        host.close(&label, Some(&owner), path.as_deref(), &reason)
    })?;
    crate::logs::record_detail(
        "pdf:native-close",
        rightkit_logs::Level::Info,
        format!(
            "owner={log_owner} path={} reason={log_reason}",
            log_path.as_deref().unwrap_or("")
        ),
    );
    macos::emit_pending(window.app_handle(), &pdf);
    Ok(())
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
pub fn native_pdf_close(
    _window: WebviewWindow,
    _owner: String,
    _path: Option<String>,
    _reason: Option<String>,
) -> Result<(), String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[tauri::command]
#[cfg(target_os = "macos")]
pub fn native_pdf_suspend(
    window: WebviewWindow,
    pdf: State<'_, macos::NativePdf>,
    owner: String,
    path: String,
) -> Result<(), String> {
    let label = window.label().to_string();
    macos::on_main(&window, pdf.host(), move |host| {
        host.suspend(&label, &owner, &path)
    })?;
    macos::emit_pending(window.app_handle(), &pdf);
    macos::schedule_sweep(window.app_handle(), &pdf);
    Ok(())
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
pub fn native_pdf_suspend(
    _window: WebviewWindow,
    _owner: String,
    _path: String,
) -> Result<(), String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[tauri::command]
#[cfg(target_os = "macos")]
#[allow(clippy::too_many_arguments)] // Flat IPC fields match Tauri command arguments.
pub fn native_pdf_find(
    window: WebviewWindow,
    pdf: State<'_, macos::NativePdf>,
    owner: String,
    query: Option<String>,
    match_case: Option<bool>,
    whole_word: Option<bool>,
    direction: Option<i32>,
    index: Option<usize>,
    clear: Option<bool>,
) -> Result<NativePdfFindResult, String> {
    let request = FindRequest {
        query,
        match_case,
        whole_word,
        direction,
        index,
        clear,
    };
    let label = window.label().to_string();
    macos::on_main(&window, pdf.host(), move |host| {
        host.find(&label, &owner, &request)
    })
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
#[allow(clippy::too_many_arguments)] // Flat IPC fields match Tauri command arguments.
pub fn native_pdf_find(
    _window: WebviewWindow,
    _owner: String,
    _query: Option<String>,
    _match_case: Option<bool>,
    _whole_word: Option<bool>,
    _direction: Option<i32>,
    _index: Option<usize>,
    _clear: Option<bool>,
) -> Result<NativePdfFindResult, String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[tauri::command]
#[cfg(target_os = "macos")]
pub fn native_pdf_print(
    window: WebviewWindow,
    pdf: State<'_, macos::NativePdf>,
    owner: String,
) -> Result<bool, String> {
    let label = window.label().to_string();
    macos::on_main(&window, pdf.host(), move |host| host.print(&label, &owner))
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
pub fn native_pdf_print(_window: WebviewWindow, _owner: String) -> Result<bool, String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{mpsc, Arc};
    use std::time::{Duration, Instant};
    use tauri::{Emitter, Manager};

    /// Tauri-managed state: the process's one PDFKit host and the sweep-timer guard.
    pub struct NativePdf {
        host: Arc<PdfHost>,
        sweep_pending: Arc<AtomicBool>,
    }

    impl NativePdf {
        pub fn host(&self) -> Arc<PdfHost> {
            Arc::clone(&self.host)
        }
    }

    fn on_main_thread() -> bool {
        objc2::MainThreadMarker::new().is_some()
    }

    /// App-owned keys: shortcuts the page handles, which the PDF view must not swallow. Same set as
    /// the former in-app key monitor.
    fn claims_key(key: &HostKey) -> bool {
        let lower = key.key.to_ascii_lowercase();
        (key.meta_key
            && matches!(
                lower.as_str(),
                "n" | "o"
                    | "f"
                    | "h"
                    | "w"
                    | "p"
                    | "s"
                    | "r"
                    | "e"
                    | "0"
                    | "1"
                    | "2"
                    | "3"
                    | "4"
                    | "5"
                    | "6"
                    | "7"
                    | "8"
                    | "9"
                    | "t"
            ))
            || (key.ctrl_key && key.key == "Tab")
            || (key.meta_key && matches!(key.key.as_str(), "+" | "-" | "="))
            || (key.alt_key && lower == "z")
            || matches!(key.key.as_str(), "F3" | "F5" | "F12" | "Escape")
            || (key.shift_key && key.key == "/")
    }

    pub fn init(app: &tauri::AppHandle) {
        let key_app = app.clone();
        let hooks = HostHooks::default()
            .with_open_link(|url| {
                let opened = rightkit_tauri_shell::opener::open_checked(
                    &rightkit_tauri_shell::opener::SystemOpener,
                    url,
                )
                .is_ok();
                if !opened {
                    crate::logs::record("pdf:native-link-blocked", rightkit_logs::Level::Warn);
                }
                opened
            })
            .with_key_claim(claims_key, move |label, key| {
                let _ = key_app.emit_to(label, "viewright:native-pdf-key", key);
            });
        let host = PdfHost::new(HostConfig::default(), hooks).unwrap_or_else(|error: HostError| {
            crate::logs::record_detail(
                "pdf:native-host-unavailable",
                rightkit_logs::Level::Error,
                error.to_string(),
            );
            PdfHost::unsupported()
        });
        app.manage(NativePdf {
            host: Arc::new(host),
            sweep_pending: Arc::new(AtomicBool::new(false)),
        });
    }

    /// Run a host call on the AppKit main thread (the host fails closed anywhere else).
    pub fn on_main<T: Send + 'static>(
        window: &WebviewWindow,
        host: Arc<PdfHost>,
        op: impl FnOnce(&PdfHost) -> Result<T, HostError> + Send + 'static,
    ) -> Result<T, String> {
        if on_main_thread() {
            return op(&host).map_err(|e| e.to_string());
        }
        let (sender, receiver) = mpsc::sync_channel(1);
        window
            .run_on_main_thread(move || {
                let _ = sender.send(op(&host).map_err(|e| e.to_string()));
            })
            .map_err(|error| format!("dispatch PDFKit operation: {error}"))?;
        receiver
            .recv()
            .map_err(|_| "PDFKit main-thread operation was interrupted".to_string())?
    }

    /// Run a host call that needs the webview as parent, inside Tauri's `with_webview` callback.
    pub fn with_parent<T: Send + 'static>(
        window: &WebviewWindow,
        host: Arc<PdfHost>,
        op: impl FnOnce(&PdfHost, &NativeParent) -> Result<T, HostError> + Send + 'static,
    ) -> Result<T, String> {
        let (sender, receiver) = mpsc::sync_channel(1);
        window
            .with_webview(move |platform| {
                let result = (|| {
                    // SAFETY: both pointers come from Tauri's callback on the AppKit main thread; the
                    // parent is used for this one call and dropped before the callback returns.
                    let parent = unsafe {
                        NativeParent::from_wkwebview(platform.inner(), platform.ns_window())
                    }
                    .map_err(|e| e.to_string())?;
                    op(&host, &parent).map_err(|e| e.to_string())
                })();
                let _ = sender.send(result);
            })
            .map_err(|error| format!("dispatch native PDF view: {error}"))?;
        receiver
            .recv()
            .map_err(|_| "native PDF operation was interrupted".to_string())?
    }

    pub fn emit_state(window: &WebviewWindow, state: &NativePdfState) {
        let _ = window.emit("viewright:native-pdf-state", state);
    }

    /// Log and emit drained resource events. Runs outside any `with_webview` callback.
    fn emit_events(app: &tauri::AppHandle, events: Vec<HostResourceEvent>) {
        for event in events {
            crate::logs::record_detail(
                "pdf:native-resource",
                rightkit_logs::Level::Info,
                format!(
                    "owner={} path={} identity={} generation={} phase={} reason={} active_count={} parked_count={} released_count={}",
                    event.owner,
                    event.path,
                    event.identity.as_deref().unwrap_or("unknown"),
                    event.generation,
                    format!("{:?}", event.phase).to_lowercase(),
                    event.reason,
                    event.active_count,
                    event.parked_count,
                    event.released_count,
                ),
            );
            let target = event.window.clone();
            let _ = app.emit_to(target, "viewright:native-pdf-resource", event);
        }
    }

    pub fn emit_pending(app: &tauri::AppHandle, pdf: &NativePdf) {
        emit_events(app, pdf.host.drain_events());
    }

    pub fn after_open(
        window: &WebviewWindow,
        pdf: &NativePdf,
        state: &NativePdfState,
        started: Instant,
    ) {
        let events = pdf.host.drain_events();
        if let Some(active) = events.iter().rev().find(|e| {
            e.owner == state.owner && matches!(e.reason.as_str(), "open" | "resume")
        }) {
            crate::logs::record_detail(
                "pdf:native-open",
                rightkit_logs::Level::Info,
                format!(
                    "open_ms={:.2} reused={} owner={} path={} identity={} generation={}",
                    started.elapsed().as_secs_f64() * 1000.0,
                    active.reason == "resume",
                    active.owner,
                    active.path,
                    active.identity.as_deref().unwrap_or("unknown"),
                    active.generation,
                ),
            );
        }
        emit_events(window.app_handle(), events);
        emit_state(window, state);
        schedule_sweep(window.app_handle(), pdf);
    }

    /// The crate runs no timer: release suspended views once they age out, even while the app is idle.
    pub fn schedule_sweep(app: &tauri::AppHandle, pdf: &NativePdf) {
        schedule(app.clone(), pdf.host(), Arc::clone(&pdf.sweep_pending));
    }

    fn schedule(app: tauri::AppHandle, host: Arc<PdfHost>, pending: Arc<AtomicBool>) {
        let Some(delay) = host.next_sweep_in() else {
            return;
        };
        if pending.swap(true, Ordering::SeqCst) {
            return;
        }
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(delay + Duration::from_millis(50)).await;
            let (done, finished) = tokio::sync::oneshot::channel();
            let sweep_host = Arc::clone(&host);
            let dispatched = app.run_on_main_thread(move || {
                sweep_host.sweep();
                let _ = done.send(());
            });
            if dispatched.is_ok() {
                let _ = finished.await;
            }
            pending.store(false, Ordering::SeqCst);
            emit_events(&app, host.drain_events());
            schedule(app, host, pending);
        });
    }

    pub fn cleanup_window(app: &tauri::AppHandle, label: &str) {
        let Some(pdf) = app.try_state::<NativePdf>() else {
            return;
        };
        let host = pdf.host();
        let label = label.to_string();
        let event_app = app.clone();
        let work = move || {
            host.release_window(&label);
            let events = host.drain_events();
            // Defer emission past the window-event callback; the old code did the same.
            tauri::async_runtime::spawn(async move { emit_events(&event_app, events) });
        };
        if on_main_thread() {
            work();
        } else if let Err(error) = app.run_on_main_thread(work) {
            crate::logs::record_detail(
                "pdf:native-cleanup-failed",
                rightkit_logs::Level::Error,
                error.to_string(),
            );
        }
    }
}
