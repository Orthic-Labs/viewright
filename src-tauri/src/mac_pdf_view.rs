//! Native macOS PDFKit reader host.
//!
//! The public command surface is portable so `commands` can register it once. The AppKit/PDFKit
//! implementation is macOS-only and keeps all framework objects on AppKit's main thread. The
//! process-wide table contains owning raw pointers only; each pointer is reconstructed, used, and
//! returned on that thread. This avoids sending `MainThreadOnly` objc2 objects through Tauri's
//! command executor.

use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use tauri::Emitter;
use tauri::{State, WebviewWindow};

use crate::path_broker::PathBroker;

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfFrame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfViewMeta {
    pub page: Option<u32>,
    pub scale: Option<f64>,
    pub fit: Option<String>,
    pub rotation: Option<i32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfOutlineItem {
    pub title: String,
    pub page: Option<u32>,
    pub children: Vec<NativePdfOutlineItem>,
}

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

#[cfg(target_os = "macos")]
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfResourceEvent {
    pub owner: String,
    pub path: String,
    pub identity: Option<String>,
    pub generation: u64,
    pub phase: String,
    pub reason: String,
    pub active_count: usize,
    pub parked_count: usize,
    pub released_count: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfFindResult {
    pub count: usize,
    pub active_index: i32,
}

#[cfg(target_os = "macos")]
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePdfKey {
    pub owner: String,
    pub key: String,
    pub code: String,
    pub meta_key: bool,
    pub ctrl_key: bool,
    pub alt_key: bool,
    pub shift_key: bool,
}

/// Release any native host owned by `label` during window-destroy cleanup.
pub fn cleanup_window(app: &tauri::AppHandle, label: &str) {
    #[cfg(target_os = "macos")]
    macos::cleanup_window(app.clone(), label.to_string());
    #[cfg(not(target_os = "macos"))]
    let _ = (app, label);
}

#[tauri::command]
#[cfg(target_os = "macos")]
#[allow(clippy::too_many_arguments)]
pub fn native_pdf_open(
    window: WebviewWindow,
    broker: State<'_, PathBroker>,
    owner: String,
    path: String,
    frame: NativePdfFrame,
    reader_rgb: Option<[u8; 3]>,
    initial_view: Option<NativePdfViewMeta>,
    password: Option<String>,
) -> Result<NativePdfState, String> {
    let authorized = crate::commands::common::authorize_existing_for_read(&path, &broker)?;
    let event_window = window.clone();
    let state = macos::open(
        window,
        owner,
        authorized,
        frame,
        reader_rgb,
        initial_view,
        password,
    )?;
    let _ = event_window.emit("viewright:native-pdf-state", &state);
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
    let event_window = window.clone();
    let state = macos::update(
        window, owner, frame, reader_rgb, page, scale, fit, rotation, panel, visible,
    )?;
    let _ = event_window.emit("viewright:native-pdf-state", &state);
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
pub fn native_pdf_state(window: WebviewWindow, owner: String) -> Result<NativePdfState, String> {
    macos::state(window, owner)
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
    owner: String,
    path: Option<String>,
    reason: Option<String>,
) -> Result<(), String> {
    macos::close(window, owner, path, reason)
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
    owner: String,
    path: String,
) -> Result<(), String> {
    macos::suspend(window, owner, path)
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
    owner: String,
    query: Option<String>,
    match_case: Option<bool>,
    whole_word: Option<bool>,
    direction: Option<i32>,
    index: Option<usize>,
    clear: Option<bool>,
) -> Result<NativePdfFindResult, String> {
    macos::find(
        window, owner, query, match_case, whole_word, direction, index, clear,
    )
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
pub fn native_pdf_print(window: WebviewWindow, owner: String) -> Result<bool, String> {
    macos::print(window, owner)
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
pub fn native_pdf_print(_window: WebviewWindow, _owner: String) -> Result<bool, String> {
    Err("native PDFKit reader is only available on macOS".into())
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use block2::RcBlock;
    use dispatch2::{DispatchQueue, DispatchTime};
    use objc2::{
        define_class, msg_send, rc::Retained, AnyThread, MainThreadMarker, MainThreadOnly, Message,
    };
    use objc2_app_kit::{NSColor, NSEvent, NSEventMask, NSEventModifierFlags, NSPrintInfo, NSView};
    use objc2_foundation::{
        NSArray, NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString,
        NSStringCompareOptions, NSURL,
    };
    use objc2_pdf_kit::{
        PDFActionNamed, PDFActionNamedName, PDFDisplayBox, PDFDisplayDirection, PDFDisplayMode,
        PDFDocument, PDFOutline, PDFSelection, PDFThumbnailView, PDFView, PDFViewDelegate,
    };
    use sha2::{Digest, Sha256};
    use std::collections::HashMap;
    use std::io::{BufReader, Read};
    use std::ptr::NonNull;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{mpsc, Mutex, OnceLock};
    use std::time::{Duration, Instant};
    use tauri::{Emitter, Manager};

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "ViewRightPdfReaderDelegate"]
        struct ReaderDelegate;
        unsafe impl NSObjectProtocol for ReaderDelegate {}
        unsafe impl PDFViewDelegate for ReaderDelegate {
            #[unsafe(method(PDFViewWillClickOnLink:withURL:))]
            unsafe fn click_link(&self, _sender: &PDFView, url: &NSURL) {
                if let Some(url) = url.absoluteString() {
                    if crate::commands::open_external(url.to_string()).is_err() {
                        crate::logs::record("pdf:native-link-blocked", rightkit_logs::Level::Warn);
                    }
                }
            }
        }
    );

    #[derive(Debug)]
    struct Host {
        owner: String,
        path: String,
        identity: Option<String>,
        generation: u64,
        view: usize,
        document: usize,
        thumbnail: usize,
        monitor: usize,
        fit: Option<String>,
        rotation: i32,
        panel: Option<String>,
        find_query: Option<String>,
        find_match_case: bool,
        find_whole_word: bool,
        find_index: Option<usize>,
        base_rotations: Option<Vec<i32>>,
        webview: usize,
        delegate: usize,
        outline: Vec<NativePdfOutlineItem>,
    }

    #[derive(Clone, Copy)]
    struct WebViewGeometry {
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        webview: usize,
        parent: usize,
    }

    impl WebViewGeometry {
        fn frame(self) -> NSRect {
            NSRect::new(
                NSPoint::new(self.x, self.y),
                NSSize::new(self.width, self.height),
            )
        }
    }

    static HOSTS: OnceLock<Mutex<HashMap<String, Host>>> = OnceLock::new();

    fn hosts() -> &'static Mutex<HashMap<String, Host>> {
        HOSTS.get_or_init(|| Mutex::new(HashMap::new()))
    }

    fn lock_hosts() -> std::sync::MutexGuard<'static, HashMap<String, Host>> {
        hosts()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Suspended reader views are retained briefly for tab reactivation. Reuse is allowed only
    /// when a streaming SHA-256 captured at open still matches disk; count + 30-second age bounds
    /// prevent unbounded retention. Native process memory remains an external measurement.
    struct Parked {
        label: String,
        owner: String,
        path: String,
        identity: Option<String>,
        generation: u64,
        panel: Option<String>,
        parked_at: Instant,
        view: usize,
        document: usize,
        delegate: usize,
        webview: usize,
        base_rotations: Option<Vec<i32>>,
    }

    // Count + age are observable policy bounds. No byte estimate is invented for PDFKit's
    // decoded pages; native process memory remains a separate acceptance measurement.
    const PARKED_READER_LIMIT: usize = 8;
    const PARKED_READER_MAX_AGE: Duration = Duration::from_secs(30);

    static PARKED: OnceLock<Mutex<Vec<Parked>>> = OnceLock::new();
    static NEXT_GENERATION: AtomicU64 = AtomicU64::new(1);
    static RELEASED_COUNT: AtomicU64 = AtomicU64::new(0);

    fn lock_parked() -> std::sync::MutexGuard<'static, Vec<Parked>> {
        PARKED
            .get_or_init(|| Mutex::new(Vec::new()))
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn content_identity(path: &str) -> Option<String> {
        let file = std::fs::File::open(path).ok()?;
        let mut reader = BufReader::with_capacity(64 * 1024, file);
        let mut hasher = Sha256::new();
        let mut buffer = [0u8; 64 * 1024];
        loop {
            let read = reader.read(&mut buffer).ok()?;
            if read == 0 {
                break;
            }
            hasher.update(&buffer[..read]);
        }
        let digest = hasher.finalize();
        let hex = digest
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>();
        Some(format!("sha256:{hex}"))
    }

    fn resource_counts() -> (usize, usize, u64) {
        (
            lock_hosts().len(),
            lock_parked().len(),
            RELEASED_COUNT.load(Ordering::Relaxed),
        )
    }

    #[allow(clippy::too_many_arguments)] // Flat lifecycle fields shared by active & parked owners.
    fn emit_resource(
        app: &tauri::AppHandle,
        label: &str,
        owner: String,
        path: String,
        identity: Option<String>,
        generation: u64,
        phase: &str,
        reason: &str,
    ) {
        let (active_count, parked_count, released_count) = resource_counts();
        let event = NativePdfResourceEvent {
            owner,
            path,
            identity,
            generation,
            phase: phase.to_string(),
            reason: reason.to_string(),
            active_count,
            parked_count,
            released_count,
        };
        // `open` runs inside Tauri's `with_webview` callback. Defer emission until callback
        // returns because emit_to may need the same webview/runtime lock.
        let app = app.clone();
        let target = label.to_string();
        let _ = DispatchQueue::main().after(DispatchTime::NOW, move || {
            crate::logs::record_detail(
                "pdf:native-resource",
                rightkit_logs::Level::Info,
                format!(
                    "owner={} path={} identity={} generation={} phase={} reason={} active_count={} parked_count={} released_count={}",
                    event.owner,
                    event.path,
                    event.identity.as_deref().unwrap_or("unknown"),
                    event.generation,
                    event.phase,
                    event.reason,
                    event.active_count,
                    event.parked_count,
                    event.released_count,
                ),
            );
            let _ = app.emit_to(&target, "viewright:native-pdf-resource", event);
        });
    }

    fn schedule_parked_expiry(app: tauri::AppHandle) {
        let when = DispatchTime::try_from(PARKED_READER_MAX_AGE).unwrap_or(DispatchTime::NOW);
        let _ = DispatchQueue::main().after(when, move || {
            let expired = {
                let mut parked = lock_parked();
                let (expired, kept): (Vec<_>, Vec<_>) = parked
                    .drain(..)
                    .partition(|entry| entry.parked_at.elapsed() > PARKED_READER_MAX_AGE);
                *parked = kept;
                expired
            };
            for entry in expired {
                let label = entry.label.clone();
                let owner = entry.owner.clone();
                let path = entry.path.clone();
                let identity = entry.identity.clone();
                let generation = entry.generation;
                unsafe { release_parked(entry) };
                emit_resource(
                    &app,
                    &label,
                    owner,
                    path,
                    identity,
                    generation,
                    "released",
                    "age-expired",
                );
            }
        });
    }

    unsafe fn release_parked(parked: Parked) {
        if let Some(view) = take::<PDFView>(parked.view) {
            view.setDelegate(None);
            view.setDocument(None);
            view.removeFromSuperview();
        }
        let _ = take::<PDFDocument>(parked.document);
        let _ = take::<ReaderDelegate>(parked.delegate);
        let _ = take::<NSView>(parked.webview);
        RELEASED_COUNT.fetch_add(1, Ordering::Relaxed);
    }

    /// Hide a suspended reader and keep it briefly for reuse. Encrypted documents are always
    /// released so a reopen never bypasses the password prompt.
    unsafe fn park_host(app: &tauri::AppHandle, label: String, host: Host, reason: &str) {
        let event_label = label.clone();
        let event_owner = host.owner.clone();
        let event_path = host.path.clone();
        let event_identity = host.identity.clone();
        let event_generation = host.generation;
        let encrypted = borrow::<PDFDocument>(host.document)
            .map(|document| document.isEncrypted())
            .unwrap_or(true);
        if encrypted || host.identity.is_none() {
            release_host(host, true);
            emit_resource(
                app,
                &event_label,
                event_owner,
                event_path,
                event_identity,
                event_generation,
                "released",
                if encrypted {
                    "encrypted"
                } else {
                    "identity-unavailable"
                },
            );
            return;
        }
        if host.monitor != 0 {
            if let Some(monitor) = take::<objc2::runtime::AnyObject>(host.monitor) {
                NSEvent::removeMonitor(&monitor);
            }
        }
        if host.thumbnail != 0 {
            if let Some(thumbnail) = take::<PDFThumbnailView>(host.thumbnail) {
                thumbnail.setPDFView(None);
                thumbnail.removeFromSuperview();
            }
        }
        if let Some(view) = borrow::<PDFView>(host.view) {
            if let Some(window) = view.window() {
                let focused = window
                    .firstResponder()
                    .and_then(|responder| {
                        responder
                            .downcast_ref::<NSView>()
                            .map(|view| view as *const NSView)
                    })
                    .is_some_and(|responder| (&*responder).isDescendantOf(&view));
                if focused {
                    if let Some(webview) = borrow::<NSView>(host.webview) {
                        window.makeFirstResponder(Some(&webview));
                    }
                }
            }
            view.clearSelection();
            view.setHidden(true);
        }
        let evicted = {
            let mut parked = lock_parked();
            let mut evicted = Vec::new();
            let (expired, kept): (Vec<_>, Vec<_>) = parked
                .drain(..)
                .partition(|entry| entry.parked_at.elapsed() > PARKED_READER_MAX_AGE);
            *parked = kept;
            evicted.extend(expired);
            if let Some(index) = parked
                .iter()
                .position(|entry| entry.label == label && entry.path == host.path)
            {
                evicted.push(parked.remove(index));
            }
            parked.push(Parked {
                label,
                owner: host.owner,
                path: host.path,
                identity: host.identity,
                generation: host.generation,
                panel: host.panel,
                parked_at: Instant::now(),
                view: host.view,
                document: host.document,
                delegate: host.delegate,
                webview: host.webview,
                base_rotations: host.base_rotations,
            });
            let overflow = parked.len().saturating_sub(PARKED_READER_LIMIT);
            evicted.extend(parked.drain(..overflow));
            evicted
        };
        for entry in evicted {
            let label = entry.label.clone();
            let owner = entry.owner.clone();
            let path = entry.path.clone();
            let identity = entry.identity.clone();
            let generation = entry.generation;
            release_parked(entry);
            emit_resource(
                app,
                &label,
                owner,
                path,
                identity,
                generation,
                "released",
                "cache-evicted",
            );
        }
        emit_resource(
            app,
            &event_label,
            event_owner,
            event_path,
            event_identity,
            event_generation,
            "parked",
            reason,
        );
        schedule_parked_expiry(app.clone());
    }

    /// Remove a parked reader for this window/path only when captured content identity is exact.
    unsafe fn take_parked(
        app: &tauri::AppHandle,
        label: &str,
        path: &str,
        current_identity: &Option<String>,
    ) -> Option<Parked> {
        let entry = {
            let mut parked = lock_parked();
            let index = parked
                .iter()
                .position(|entry| entry.label == label && entry.path == path)?;
            parked.remove(index)
        };
        if entry.parked_at.elapsed() <= PARKED_READER_MAX_AGE
            && entry.identity.is_some()
            && entry.identity.as_ref() == current_identity.as_ref()
        {
            Some(entry)
        } else {
            let owner = entry.owner.clone();
            let path = entry.path.clone();
            let identity = entry.identity.clone();
            let generation = entry.generation;
            let reason = if entry.parked_at.elapsed() > PARKED_READER_MAX_AGE {
                "age-expired"
            } else {
                "identity-mismatch"
            };
            release_parked(entry);
            emit_resource(
                app, label, owner, path, identity, generation, "released", reason,
            );
            None
        }
    }

    fn take_parked_path(label: &str, path: Option<&str>, owner: &str) -> Vec<Parked> {
        let mut parked = lock_parked();
        let (removed, kept): (Vec<_>, Vec<_>) = parked.drain(..).partition(|entry| {
            entry.label == label
                && match path {
                    Some(path) => entry.path == path,
                    None => entry.owner == owner,
                }
        });
        *parked = kept;
        removed
    }

    fn take_all_parked(label: &str) -> Vec<Parked> {
        let mut parked = lock_parked();
        let (removed, kept): (Vec<_>, Vec<_>) =
            parked.drain(..).partition(|entry| entry.label == label);
        *parked = kept;
        removed
    }

    fn main_call<T: Send + 'static>(
        window: WebviewWindow,
        operation: impl FnOnce(MainThreadMarker) -> Result<T, String> + Send + 'static,
    ) -> Result<T, String> {
        if let Some(mtm) = MainThreadMarker::new() {
            return operation(mtm);
        }
        let (sender, receiver) = mpsc::sync_channel(1);
        window
            .run_on_main_thread(move || {
                let result = MainThreadMarker::new()
                    .ok_or_else(|| "PDFKit operation is not on AppKit main thread".to_string())
                    .and_then(operation);
                let _ = sender.send(result);
            })
            .map_err(|error| format!("dispatch PDFKit operation: {error}"))?;
        receiver
            .recv()
            .map_err(|_| "PDFKit main-thread operation was interrupted".to_string())?
    }

    unsafe fn take<T: Message>(pointer: usize) -> Option<Retained<T>> {
        Retained::from_raw(pointer as *mut T)
    }

    unsafe fn borrow<T: Message>(pointer: usize) -> Option<Retained<T>> {
        Retained::retain(pointer as *mut T)
    }

    fn put<T: Message>(object: Retained<T>) -> usize {
        Retained::into_raw(object) as usize
    }

    fn with_native_webview<T: Send + 'static>(
        window: &WebviewWindow,
        operation: impl FnOnce(MainThreadMarker, WebViewGeometry) -> Result<T, String> + Send + 'static,
    ) -> Result<T, String> {
        let (sender, receiver) = mpsc::sync_channel(1);
        window
            .with_webview(move |platform| {
                let result = (|| {
                    let mtm = MainThreadMarker::new().ok_or_else(|| {
                        "WKWebView callback is not on AppKit main thread".to_string()
                    })?;
                    let webview = unsafe { &*(platform.inner() as *mut NSView) };
                    let frame = webview.frame();
                    let parent = unsafe { webview.superview() }
                        .ok_or_else(|| "WKWebView superview is unavailable".to_string())?;
                    // Capture & use native references within this one main-thread callback.
                    operation(
                        mtm,
                        WebViewGeometry {
                            x: frame.origin.x,
                            y: frame.origin.y,
                            width: frame.size.width,
                            height: frame.size.height,
                            webview: webview as *const NSView as usize,
                            parent: (&*parent) as *const NSView as usize,
                        },
                    )
                })();
                let _ = sender.send(result);
            })
            .map_err(|error| format!("dispatch native PDF view: {error}"))?;
        receiver
            .recv()
            .map_err(|_| "native PDF operation was interrupted".to_string())?
    }

    unsafe fn release_host(host: Host, restore_focus: bool) {
        if host.monitor != 0 {
            if let Some(monitor) = take::<objc2::runtime::AnyObject>(host.monitor) {
                NSEvent::removeMonitor(&monitor);
            }
        }
        if let Some(view) = take::<PDFView>(host.view) {
            if let Some(window) = view.window().filter(|_| restore_focus) {
                let restore_focus = window
                    .firstResponder()
                    .and_then(|responder| {
                        responder
                            .downcast_ref::<NSView>()
                            .map(|view| view as *const NSView)
                    })
                    .is_some_and(|responder| unsafe { (&*responder).isDescendantOf(&view) });
                if restore_focus {
                    if let Some(webview) = borrow::<NSView>(host.webview) {
                        window.makeFirstResponder(Some(&webview));
                    }
                }
            }
            view.setDelegate(None);
            view.setDocument(None);
            view.removeFromSuperview();
        }
        if host.thumbnail != 0 {
            if let Some(thumbnail) = take::<PDFThumbnailView>(host.thumbnail) {
                thumbnail.setPDFView(None);
                thumbnail.removeFromSuperview();
            }
        }
        let _ = take::<PDFDocument>(host.document);
        let _ = take::<ReaderDelegate>(host.delegate);
        let _ = take::<NSView>(host.webview);
        RELEASED_COUNT.fetch_add(1, Ordering::Relaxed);
    }

    fn release_label(app: &tauri::AppHandle, label: &str) {
        let removed = lock_hosts().remove(label);
        if let Some(host) = removed {
            let owner = host.owner.clone();
            let path = host.path.clone();
            let identity = host.identity.clone();
            let generation = host.generation;
            unsafe { release_host(host, false) };
            emit_resource(
                app,
                label,
                owner,
                path,
                identity,
                generation,
                "released",
                "window-destroyed",
            );
        }
        for parked in take_all_parked(label) {
            let owner = parked.owner.clone();
            let path = parked.path.clone();
            let identity = parked.identity.clone();
            let generation = parked.generation;
            unsafe { release_parked(parked) };
            emit_resource(
                app,
                label,
                owner,
                path,
                identity,
                generation,
                "released",
                "window-destroyed",
            );
        }
    }

    pub fn cleanup_window(app: tauri::AppHandle, label: String) {
        if MainThreadMarker::new().is_some() {
            release_label(&app, &label);
            return;
        }
        let event_app = app.clone();
        if let Err(error) = app.run_on_main_thread(move || release_label(&event_app, &label)) {
            crate::logs::record_detail(
                "pdf:native-cleanup-failed",
                rightkit_logs::Level::Error,
                error.to_string(),
            );
        }
    }

    fn normalized_rotation(rotation: i32) -> i32 {
        let mut value = rotation % 360;
        if value < 0 {
            value += 360;
        }
        if !(45..315).contains(&value) {
            0
        } else if value < 135 {
            90
        } else if value < 225 {
            180
        } else {
            270
        }
    }

    fn apply_user_rotation(
        document: &PDFDocument,
        rotation: i32,
        base_rotations: &mut Option<Vec<i32>>,
    ) {
        if rotation == 0 && base_rotations.is_none() {
            return;
        }
        let count = unsafe { document.pageCount() };
        let bases = base_rotations.get_or_insert_with(|| {
            (0..count)
                .filter_map(|index| unsafe { document.pageAtIndex(index) })
                .map(|page| normalized_rotation(unsafe { page.rotation() } as i32))
                .collect()
        });
        for (index, base) in bases.iter().enumerate() {
            if let Some(page) = unsafe { document.pageAtIndex(index) } {
                // PDFPage rotation is in-memory only; document is never written by this host.
                unsafe { page.setRotation(normalized_rotation(*base + rotation) as isize) };
            }
        }
    }

    fn fit_scale(view: &PDFView, document: &PDFDocument, fit: &str) -> Option<f64> {
        let page = unsafe { view.currentPage() }.or_else(|| unsafe { document.pageAtIndex(0) })?;
        let bounds = unsafe { page.boundsForBox(PDFDisplayBox::CropBox) };
        let (page_width, page_height) =
            if normalized_rotation(unsafe { page.rotation() } as i32) % 180 == 90 {
                (bounds.size.height, bounds.size.width)
            } else {
                (bounds.size.width, bounds.size.height)
            };
        let frame = view.frame();
        if bounds.size.width <= 0.0
            || bounds.size.height <= 0.0
            || frame.size.width <= 0.0
            || frame.size.height <= 0.0
        {
            return None;
        }
        let width_scale = (frame.size.width - 16.0).max(1.0) / page_width;
        let page_scale = width_scale.min((frame.size.height - 16.0).max(1.0) / page_height);
        let scale = if fit == "width" {
            width_scale
        } else {
            page_scale
        };
        Some(scale.clamp(0.25, 5.0))
    }

    fn apply_fit(view: &PDFView, document: &PDFDocument, fit: &str) {
        if let Some(scale) = fit_scale(view, document, fit) {
            unsafe {
                view.setAutoScales(false);
                view.setScaleFactor(scale);
            }
        }
    }

    fn native_frame(frame: NativePdfFrame, webview_frame: NSRect) -> NSRect {
        let width = frame.width.max(1.0);
        let height = frame.height.max(1.0);
        NSRect::new(
            NSPoint::new(
                webview_frame.origin.x + frame.x,
                webview_frame.origin.y + webview_frame.size.height - frame.y - height,
            ),
            NSSize::new(width, height),
        )
    }

    fn clamp_page(page: u32, count: u32) -> u32 {
        if count == 0 {
            1
        } else {
            page.max(1).min(count)
        }
    }

    fn string_value(value: Option<Retained<NSString>>) -> String {
        value.map(|text| text.to_string()).unwrap_or_default()
    }

    fn outline_children(
        outline: &PDFOutline,
        document: &PDFDocument,
        depth: usize,
        remaining: &mut usize,
    ) -> Vec<NativePdfOutlineItem> {
        let mut result = Vec::new();
        if depth >= 32 {
            return result;
        }
        for index in 0..unsafe { outline.numberOfChildren() } {
            if *remaining == 0 {
                break;
            }
            *remaining -= 1;
            let Some(child) = (unsafe { outline.childAtIndex(index) }) else {
                continue;
            };
            let title = string_value(unsafe { child.label() });
            let page = unsafe { child.destination() }
                .and_then(|destination| unsafe { destination.page() })
                .and_then(|page| {
                    let index = unsafe { document.indexForPage(&page) };
                    (index < unsafe { document.pageCount() }).then(|| index as u32 + 1)
                });
            result.push(NativePdfOutlineItem {
                title,
                page,
                children: outline_children(&child, document, depth + 1, remaining),
            });
        }
        result
    }

    fn outline_for(document: &PDFDocument) -> (bool, Vec<NativePdfOutlineItem>) {
        let Some(root) = (unsafe { document.outlineRoot() }) else {
            return (false, Vec::new());
        };
        let children = outline_children(&root, document, 0, &mut 10_000);
        (!children.is_empty(), children)
    }

    /// Preserve widgets & internal links. URL clicks use the app delegate's existing opener policy;
    /// file-launch, script & remote-document actions are blocked in memory.
    fn configure_read_only_annotations(document: &PDFDocument) {
        let count = unsafe { document.pageCount() };
        for index in 0..count {
            let Some(page) = (unsafe { document.pageAtIndex(index) }) else {
                continue;
            };
            for annotation in unsafe { page.annotations() }.to_vec() {
                let kind = string_value(unsafe { annotation.r#type() });
                if kind == "Widget" {
                    unsafe { annotation.setReadOnly(true) };
                }
                if let Some(action) = unsafe { annotation.action() } {
                    let allowed = match unsafe { action.r#type() }.to_string().as_str() {
                        "GoTo" | "URL" | "URI" => true,
                        "Named" => action
                            .downcast_ref::<PDFActionNamed>()
                            .is_some_and(|named| {
                                matches!(
                                    unsafe { named.name() },
                                    PDFActionNamedName::NextPage
                                        | PDFActionNamedName::PreviousPage
                                        | PDFActionNamedName::FirstPage
                                        | PDFActionNamedName::LastPage
                                )
                            }),
                        _ => false,
                    };
                    if !allowed {
                        unsafe { annotation.setAction(None) };
                    }
                }
            }
        }
    }

    fn state_for(host: &Host) -> Result<NativePdfState, String> {
        let view = unsafe { borrow::<PDFView>(host.view) }
            .ok_or_else(|| "native PDFView has already been released".to_string())?;
        let document = unsafe { borrow::<PDFDocument>(host.document) }
            .ok_or_else(|| "native PDFDocument has already been released".to_string())?;
        let count = unsafe { document.pageCount() as u32 };
        let page = unsafe { view.currentPage() }
            .map(|current| unsafe { document.indexForPage(&current) as u32 + 1 })
            .unwrap_or(1);
        let scale = unsafe { view.scaleFactor() };
        Ok(NativePdfState {
            owner: host.owner.clone(),
            page: clamp_page(page, count),
            num_pages: count,
            scale: if scale.is_finite() && scale > 0.0 {
                scale
            } else {
                1.0
            },
            fit: host.fit.clone(),
            rotation: host.rotation,
            panel: host.panel.clone(),
            locked: unsafe { document.isLocked() },
            has_outline: !host.outline.is_empty(),
            outline: host.outline.clone(),
        })
    }

    fn dom_key_code(code: u16) -> String {
        match code {
            0 => "KeyA",
            1 => "KeyS",
            2 => "KeyD",
            3 => "KeyF",
            4 => "KeyH",
            5 => "KeyG",
            6 => "KeyZ",
            7 => "KeyX",
            8 => "KeyC",
            9 => "KeyV",
            11 => "KeyB",
            12 => "KeyQ",
            13 => "KeyW",
            14 => "KeyE",
            15 => "KeyR",
            16 => "KeyY",
            17 => "KeyT",
            18 => "Digit1",
            19 => "Digit2",
            20 => "Digit3",
            21 => "Digit4",
            22 => "Digit6",
            23 => "Digit5",
            24 => "Equal",
            27 => "Minus",
            28 => "Digit8",
            25 => "Digit9",
            26 => "Digit7",
            29 => "Digit0",
            30 => "BracketRight",
            31 => "KeyO",
            32 => "KeyU",
            36 => "Enter",
            48 => "Tab",
            49 => "Space",
            51 => "Backspace",
            53 => "Escape",
            96 => "F5",
            99 => "F3",
            111 => "F12",
            115 => "Home",
            116 => "PageUp",
            117 => "Delete",
            119 => "End",
            121 => "PageDown",
            123 => "ArrowLeft",
            124 => "ArrowRight",
            125 => "ArrowDown",
            126 => "ArrowUp",
            value => return value.to_string(),
        }
        .to_string()
    }

    fn install_key_monitor(
        app: tauri::AppHandle,
        label: String,
        owner: String,
        window_number: isize,
    ) -> usize {
        let block: RcBlock<dyn Fn(NonNull<NSEvent>) -> *mut NSEvent> =
            RcBlock::new(move |event: NonNull<NSEvent>| {
                let Some(mtm) = MainThreadMarker::new() else {
                    return event.as_ptr();
                };
                let event_ref = unsafe { event.as_ref() };
                let Some(event_window) = event_ref.window(mtm) else {
                    return event.as_ptr();
                };
                if event_window.windowNumber() != window_number {
                    return event.as_ptr();
                }
                let flags = event_ref.modifierFlags();
                let meta = flags.contains(NSEventModifierFlags::Command);
                let ctrl = flags.contains(NSEventModifierFlags::Control);
                let alt = flags.contains(NSEventModifierFlags::Option);
                let shift = flags.contains(NSEventModifierFlags::Shift);
                let code = event_ref.keyCode();
                let key = match code {
                    48 => "Tab".to_string(),
                    53 => "Escape".to_string(),
                    99 => "F3".to_string(),
                    96 => "F5".to_string(),
                    111 => "F12".to_string(),
                    _ => event_ref
                        .charactersIgnoringModifiers()
                        .map(|value| value.to_string())
                        .unwrap_or_default(),
                };
                let lower = key.to_ascii_lowercase();
                let app_owned = (meta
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
                    || (ctrl && key == "Tab")
                    || (meta && matches!(key.as_str(), "+" | "-" | "="))
                    || (alt && lower == "z")
                    || matches!(code, 99 | 96 | 111 | 53)
                    || (shift && key == "/");
                if !app_owned {
                    return event.as_ptr();
                }
                let current = {
                    let table = lock_hosts();
                    table.get(&label).is_some_and(|host| {
                        if host.owner != owner {
                            return false;
                        }
                        let view = unsafe { borrow::<PDFView>(host.view) };
                        let responder = event_window.firstResponder();
                        match (view, responder) {
                            (Some(view), Some(responder)) => responder
                                .downcast_ref::<NSView>()
                                .is_some_and(|responder| responder.isDescendantOf(&view)),
                            _ => false,
                        }
                    })
                };
                if current {
                    let payload = NativePdfKey {
                        owner: owner.clone(),
                        key,
                        code: dom_key_code(code),
                        meta_key: meta,
                        ctrl_key: ctrl,
                        alt_key: alt,
                        shift_key: shift,
                    };
                    let _ = app.emit_to(&label, "viewright:native-pdf-key", payload);
                    std::ptr::null_mut()
                } else {
                    event.as_ptr()
                }
            });
        unsafe {
            NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::KeyDown, &block)
                .map(put)
                .unwrap_or(0)
        }
    }

    pub fn open(
        window: WebviewWindow,
        owner: String,
        path: String,
        frame: NativePdfFrame,
        reader_rgb: Option<[u8; 3]>,
        initial_view: Option<NativePdfViewMeta>,
        password: Option<String>,
    ) -> Result<NativePdfState, String> {
        let label = window.label().to_string();
        let app = window.app_handle().clone();
        let identity = content_identity(&path);
        with_native_webview(&window.clone(), move |mtm, geometry| {
            let webview = unsafe { borrow::<NSView>(geometry.webview) }
                .ok_or_else(|| "WKWebView was released".to_string())?;
            let started = std::time::Instant::now();
            let reused = unsafe { take_parked(&app, &label, &path, &identity) };
            let reused_reader = reused.is_some();
            let mut parked_rotations = None;
            let mut parked_panel = None;
            let mut generation = NEXT_GENERATION.fetch_add(1, Ordering::Relaxed);
            let (document, view, delegate) = if let Some(parked) = reused {
                parked_rotations = parked.base_rotations;
                parked_panel = parked.panel;
                generation = parked.generation;
                let _ = unsafe { take::<NSView>(parked.webview) };
                let (Some(document), Some(view), Some(delegate)) = (unsafe {
                    (
                        take::<PDFDocument>(parked.document),
                        take::<PDFView>(parked.view),
                        take::<ReaderDelegate>(parked.delegate),
                    )
                }) else {
                    return Err("parked native PDF reader was incomplete".into());
                };
                (document, view, delegate)
            } else {
                let url = NSURL::fileURLWithPath(&NSString::from_str(&path));
                let document = unsafe { PDFDocument::initWithURL(PDFDocument::alloc(), &url) }
                    .ok_or_else(|| format!("PDFKit could not load {path}"))?;
                if unsafe { document.isLocked() } {
                    if let Some(password) = password.as_deref() {
                        let password = NSString::from_str(password);
                        unsafe { document.unlockWithPassword(&password) };
                    }
                }
                let view = unsafe { PDFView::new(mtm) };
                let delegate: Retained<ReaderDelegate> =
                    unsafe { msg_send![ReaderDelegate::alloc(mtm), init] };
                unsafe {
                    view.setDelegate(Some(objc2::runtime::ProtocolObject::from_ref(&*delegate)))
                };
                unsafe {
                    view.setDocument(Some(&document));
                    view.setDisplayMode(PDFDisplayMode::SinglePageContinuous);
                    view.setDisplayDirection(PDFDisplayDirection::Vertical);
                    view.setAutoScales(true);
                    view.enablePageShadows(false);
                    view.setDisplaysPageBreaks(true);
                }
                configure_read_only_annotations(&document);
                (document, view, delegate)
            };

            let webview_frame = geometry.frame();
            let parent = unsafe { borrow::<NSView>(geometry.parent) }
                .ok_or_else(|| "Tauri WKWebView superview is unavailable".to_string())?;
            let view_frame = native_frame(frame, webview_frame);
            // Set PDFKit's canvas before attaching it to the webview, including reused readers.
            if let Some([red, green, blue]) = reader_rgb {
                let color = NSColor::colorWithSRGBRed_green_blue_alpha(
                    red as f64 / 255.0,
                    green as f64 / 255.0,
                    blue as f64 / 255.0,
                    1.0,
                );
                unsafe { view.setBackgroundColor(&color) };
            }
            view.setFrame(view_frame);
            view.setHidden(false);
            parent.addSubview(&view);

            let mut fit = None;
            let mut rotation = 0;
            let mut base_rotations = parked_rotations;
            if let Some(meta) = initial_view {
                if let Some(page) = meta.page {
                    let count = unsafe { document.pageCount() as u32 };
                    if let Some(page) =
                        unsafe { document.pageAtIndex((clamp_page(page, count) - 1) as usize) }
                    {
                        unsafe { view.goToPage(&page) };
                    }
                }
                if let Some(value) = meta.scale.filter(|value| value.is_finite() && *value > 0.0) {
                    unsafe {
                        view.setAutoScales(false);
                        view.setScaleFactor(value);
                    }
                }
                if let Some(value) = meta.fit {
                    if value == "width" || value == "page" {
                        fit = Some(value);
                        unsafe { view.setAutoScales(true) };
                    }
                }
                rotation = normalized_rotation(meta.rotation.unwrap_or(0));
            }
            // A reused reader may carry an earlier rotation; base rotations restore it to 0 too.
            if rotation != 0 || base_rotations.is_some() {
                apply_user_rotation(&document, rotation, &mut base_rotations);
            }
            if let Some(fit) = fit.as_deref() {
                apply_fit(&view, &document, fit);
            }

            let window_number = window
                .ns_window()
                .ok()
                .filter(|pointer| !pointer.is_null())
                .map(|pointer| unsafe {
                    (&*(pointer as *const objc2_app_kit::NSWindow)).windowNumber()
                })
                .unwrap_or_default();
            let (_, outline) = outline_for(&document);
            let view_ptr = put(view);
            let document_ptr = put(document);
            let monitor =
                install_key_monitor(app.clone(), label.clone(), owner.clone(), window_number);
            let host = Host {
                owner: owner.clone(),
                path: path.clone(),
                identity: identity.clone(),
                generation,
                view: view_ptr,
                document: document_ptr,
                thumbnail: 0,
                monitor,
                fit,
                rotation,
                panel: parked_panel,
                find_query: None,
                find_match_case: false,
                find_whole_word: false,
                find_index: None,
                base_rotations,
                webview: put(webview),
                delegate: put(delegate),
                outline,
            };
            let previous = {
                let mut table = lock_hosts();
                table.insert(label.clone(), host)
            };
            if let Some(previous) = previous {
                let previous_owner = previous.owner.clone();
                let previous_path = previous.path.clone();
                let previous_identity = previous.identity.clone();
                let previous_generation = previous.generation;
                unsafe { release_host(previous, true) };
                emit_resource(
                    &app,
                    &label,
                    previous_owner,
                    previous_path,
                    previous_identity,
                    previous_generation,
                    "released",
                    "open-replaced",
                );
            }
            let table = lock_hosts();
            let host = table
                .get(&label)
                .ok_or_else(|| "native PDF host was not retained".to_string())?;
            let state = state_for(host)?;
            drop(table);
            crate::logs::record_detail(
                "pdf:native-open",
                rightkit_logs::Level::Info,
                format!(
                    "open_ms={:.2} reused={reused_reader} owner={owner} path={path} identity={} generation={generation}",
                    started.elapsed().as_secs_f64() * 1000.0,
                    identity.as_deref().unwrap_or("unknown"),
                ),
            );
            emit_resource(
                &app,
                &label,
                owner,
                path,
                identity,
                generation,
                "active",
                if reused_reader { "resume" } else { "open" },
            );
            Ok(state)
        })
    }

    #[allow(clippy::too_many_arguments)] // Mirrors flat public IPC arguments.
    pub fn update(
        window: WebviewWindow,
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
        let label = window.label().to_string();
        with_native_webview(&window.clone(), move |mtm, geometry| {
            let mut table = lock_hosts();
            let host = table
                .get_mut(&label)
                .ok_or_else(|| "native PDF host is not open".to_string())?;
            if host.owner != owner {
                return Err("stale native PDF owner".into());
            }
            let view = unsafe { borrow::<PDFView>(host.view) }
                .ok_or_else(|| "native PDFView has already been released".to_string())?;
            let document = unsafe { borrow::<PDFDocument>(host.document) }
                .ok_or_else(|| "native PDFDocument has already been released".to_string())?;
            if let Some([red, green, blue]) = reader_rgb {
                let color = NSColor::colorWithSRGBRed_green_blue_alpha(
                    red as f64 / 255.0,
                    green as f64 / 255.0,
                    blue as f64 / 255.0,
                    1.0,
                );
                unsafe { view.setBackgroundColor(&color) };
            }
            let mut supplied_frame = false;
            if let Some(frame) = frame {
                view.setFrame(native_frame(frame, geometry.frame()));
                supplied_frame = true;
            }
            if let Some(page) = page {
                let count = unsafe { document.pageCount() as u32 };
                if let Some(page) =
                    unsafe { document.pageAtIndex((clamp_page(page, count) - 1) as usize) }
                {
                    unsafe { view.goToPage(&page) };
                }
            }
            if supplied_frame {
                if let Some(fit) = host.fit.as_deref() {
                    apply_fit(&view, &document, fit);
                }
            }
            if let Some(value) = scale.filter(|value| value.is_finite() && *value > 0.0) {
                unsafe {
                    view.setAutoScales(false);
                    view.setScaleFactor(value);
                }
                host.fit = None;
            }
            if let Some(value) = fit {
                if value.is_empty() {
                    unsafe { view.setAutoScales(false) };
                    host.fit = None;
                } else if value == "width" || value == "page" {
                    host.fit = Some(value);
                    apply_fit(&view, &document, host.fit.as_deref().unwrap());
                }
            }
            if let Some(rotation) = rotation {
                host.rotation = normalized_rotation(rotation);
                apply_user_rotation(&document, host.rotation, &mut host.base_rotations);
            }
            let previous_panel = host.panel.clone();
            if let Some(panel) = panel {
                host.panel = if panel.is_empty() || panel == "none" {
                    None
                } else if panel == "outline" || panel == "thumbs" {
                    // Outline is rendered by React; thumbs is the only native side panel.
                    Some(panel)
                } else {
                    return Err("unknown native PDF panel".into());
                };
            }
            if host.panel.as_deref() == Some("thumbs") && (host.thumbnail == 0 || supplied_frame) {
                let parent = unsafe { borrow::<NSView>(geometry.parent) }
                    .ok_or_else(|| "PDF thumbnail panel has no native superview".to_string())?;
                if host.thumbnail == 0 {
                    let thumbnail = unsafe { PDFThumbnailView::new(mtm) };
                    unsafe {
                        thumbnail.setPDFView(Some(&view));
                        parent.addSubview(&thumbnail);
                    }
                    host.thumbnail = put(thumbnail);
                }
                let view_frame = view.frame();
                // React already reserves a 176 CSS-pixel rail to the left of the PDF host.
                let thumbnail_frame = NSRect::new(
                    NSPoint::new(view_frame.origin.x - 176.0, view_frame.origin.y),
                    NSSize::new(176.0, view_frame.size.height),
                );
                if let Some(thumbnail) = unsafe { borrow::<PDFThumbnailView>(host.thumbnail) } {
                    thumbnail.setFrame(thumbnail_frame);
                }
            } else if host.panel.is_none() && previous_panel.as_deref() == Some("thumbs") {
                if let Some(thumbnail) = unsafe { take::<PDFThumbnailView>(host.thumbnail) } {
                    unsafe { thumbnail.setPDFView(None) };
                    thumbnail.removeFromSuperview();
                    host.thumbnail = 0;
                }
            }
            if let Some(fit) = host.fit.as_deref() {
                apply_fit(&view, &document, fit);
            }
            if let Some(visible) = visible {
                view.setHidden(!visible);
                if let Some(thumbnail) = unsafe { borrow::<PDFThumbnailView>(host.thumbnail) } {
                    thumbnail.setHidden(!visible);
                }
            }
            let state = state_for(host)?;
            drop(table);
            Ok(state)
        })
    }

    pub fn state(window: WebviewWindow, owner: String) -> Result<NativePdfState, String> {
        let label = window.label().to_string();
        main_call(window, move |_mtm| {
            let table = lock_hosts();
            let host = table
                .get(&label)
                .ok_or_else(|| "native PDF host is not open".to_string())?;
            if host.owner != owner {
                return Err("stale native PDF owner".into());
            }
            state_for(host)
        })
    }

    pub fn suspend(window: WebviewWindow, owner: String, path: String) -> Result<(), String> {
        let label = window.label().to_string();
        let app = window.app_handle().clone();
        main_call(window, move |_mtm| {
            let removed = {
                let mut table = lock_hosts();
                let host = table
                    .get(&label)
                    .ok_or_else(|| "native PDF host is not open".to_string())?;
                if host.owner != owner || host.path != path {
                    return Err("stale native PDF owner".into());
                }
                table.remove(&label)
            };
            if let Some(host) = removed {
                unsafe { park_host(&app, label, host, "suspend") };
            }
            Ok(())
        })
    }

    pub fn close(
        window: WebviewWindow,
        owner: String,
        path: Option<String>,
        reason: Option<String>,
    ) -> Result<(), String> {
        let label = window.label().to_string();
        let app = window.app_handle().clone();
        let reason = reason.unwrap_or_else(|| "terminal-close".to_string());
        main_call(window, move |_mtm| {
            let (removed, active_owner_mismatch) = {
                let mut table = lock_hosts();
                // Empty owner is an app-level path close used after a tab is removed. It may
                // release a matching active host without knowing pane-local React ownership;
                // non-empty owners retain stale-owner protection for handoff/reload races.
                let mismatch =
                    !owner.is_empty() && table.get(&label).is_some_and(|host| host.owner != owner);
                let path_mismatch = path
                    .as_deref()
                    .is_some_and(|path| table.get(&label).is_some_and(|host| host.path != path));
                let removed = if mismatch || path_mismatch {
                    None
                } else {
                    table.remove(&label)
                };
                (removed, mismatch)
            };
            let removed_parked = take_parked_path(&label, path.as_deref(), &owner);
            if active_owner_mismatch && !owner.is_empty() && removed_parked.is_empty() {
                return Err("stale native PDF owner".into());
            }
            if let Some(host) = removed {
                let event_owner = host.owner.clone();
                let event_path = host.path.clone();
                let event_identity = host.identity.clone();
                let event_generation = host.generation;
                unsafe { release_host(host, true) };
                emit_resource(
                    &app,
                    &label,
                    event_owner,
                    event_path,
                    event_identity,
                    event_generation,
                    "released",
                    &reason,
                );
            }
            for parked in removed_parked {
                let event_owner = parked.owner.clone();
                let event_path = parked.path.clone();
                let event_identity = parked.identity.clone();
                let event_generation = parked.generation;
                unsafe { release_parked(parked) };
                emit_resource(
                    &app,
                    &label,
                    event_owner,
                    event_path,
                    event_identity,
                    event_generation,
                    "released",
                    &reason,
                );
            }
            crate::logs::record_detail(
                "pdf:native-close",
                rightkit_logs::Level::Info,
                format!(
                    "owner={owner} path={} reason={reason}",
                    path.as_deref().unwrap_or("")
                ),
            );
            Ok(())
        })
    }

    fn utf16_boundary_is_word(text: &str, location: usize, length: usize) -> bool {
        let mut before = None;
        let mut after = None;
        let mut offset = 0usize;
        for character in text.chars() {
            let end = offset + character.len_utf16();
            if end == location {
                before = Some(character);
            }
            if offset == location + length {
                after = Some(character);
                break;
            }
            offset = end;
        }
        !before.is_some_and(|character| character.is_alphanumeric() || character == '_')
            && !after.is_some_and(|character| character.is_alphanumeric() || character == '_')
    }

    fn selection_is_whole_word(selection: &PDFSelection) -> bool {
        let Some(page) = unsafe { selection.pages() }.firstObject() else {
            return true;
        };
        let Some(text) = (unsafe { page.string() }) else {
            return true;
        };
        let range = unsafe { selection.rangeAtIndex_onPage(0, &page) };
        utf16_boundary_is_word(&text.to_string(), range.location, range.length)
    }

    #[allow(clippy::too_many_arguments)] // Mirrors flat public IPC arguments.
    pub fn find(
        window: WebviewWindow,
        owner: String,
        query: Option<String>,
        match_case: Option<bool>,
        whole_word: Option<bool>,
        direction: Option<i32>,
        index: Option<usize>,
        clear: Option<bool>,
    ) -> Result<NativePdfFindResult, String> {
        let label = window.label().to_string();
        main_call(window, move |_mtm| {
            let mut table = lock_hosts();
            let host = table
                .get_mut(&label)
                .ok_or_else(|| "native PDF host is not open".to_string())?;
            if host.owner != owner {
                return Err("stale native PDF owner".into());
            }
            let view = unsafe { borrow::<PDFView>(host.view) }
                .ok_or_else(|| "native PDFView has already been released".to_string())?;
            let document = unsafe { borrow::<PDFDocument>(host.document) }
                .ok_or_else(|| "native PDFDocument has already been released".to_string())?;
            if clear.unwrap_or(false) || query.as_deref().is_some_and(str::is_empty) {
                unsafe {
                    view.clearSelection();
                    view.setHighlightedSelections(None);
                }
                host.find_query = None;
                host.find_index = None;
                return Ok(NativePdfFindResult {
                    count: 0,
                    active_index: -1,
                });
            }
            if let Some(query) = query.filter(|value| !value.is_empty()) {
                host.find_query = Some(query);
                host.find_match_case = match_case.unwrap_or(false);
                host.find_whole_word = whole_word.unwrap_or(false);
                host.find_index = index;
            }
            let query = host
                .find_query
                .clone()
                .ok_or_else(|| "native PDF find query is empty".to_string())?;
            let options = if host.find_match_case {
                NSStringCompareOptions::LiteralSearch
            } else {
                NSStringCompareOptions::LiteralSearch
                    | NSStringCompareOptions::CaseInsensitiveSearch
            };
            let needle = NSString::from_str(&query);
            let mut hits = Vec::<Retained<PDFSelection>>::new();
            for selection in unsafe { document.findString_withOptions(&needle, options) }.to_vec() {
                if !host.find_whole_word || selection_is_whole_word(&selection) {
                    hits.push(selection);
                }
            }
            let count = hits.len();
            if count == 0 {
                unsafe { view.setHighlightedSelections(None) };
                host.find_index = None;
                return Ok(NativePdfFindResult {
                    count: 0,
                    active_index: -1,
                });
            }
            let active = if let Some(index) = index.or(host.find_index) {
                index.min(count - 1)
            } else if direction.unwrap_or(1) < 0 {
                count - 1
            } else {
                0
            };
            let active = match direction.filter(|value| *value != 0) {
                Some(value) if index.or(host.find_index).is_some() => {
                    if value > 0 {
                        (active + 1) % count
                    } else if active == 0 {
                        count - 1
                    } else {
                        active - 1
                    }
                }
                _ => active,
            };
            host.find_index = Some(active);
            let all = NSArray::from_retained_slice(&hits);
            unsafe {
                view.setHighlightedSelections(Some(&all));
                view.setCurrentSelection(Some(&hits[active]));
                view.goToSelection(&hits[active]);
                view.scrollSelectionToVisible(None);
            }
            Ok(NativePdfFindResult {
                count,
                active_index: active as i32,
            })
        })
    }

    pub fn print(window: WebviewWindow, owner: String) -> Result<bool, String> {
        let label = window.label().to_string();
        main_call(window, move |mtm| {
            let table = lock_hosts();
            let host = table
                .get(&label)
                .ok_or_else(|| "native PDF host is not open".to_string())?;
            if host.owner != owner {
                return Err("stale native PDF owner".into());
            }
            let document = unsafe { borrow::<PDFDocument>(host.document) }
                .ok_or_else(|| "native PDFDocument has already been released".to_string())?;
            drop(table);
            if unsafe { document.isLocked() } || !unsafe { document.allowsPrinting() } {
                return Ok(false);
            }
            let print_info = NSPrintInfo::sharedPrintInfo();
            let operation = unsafe {
                document.printOperationForPrintInfo_scalingMode_autoRotate(
                    Some(&print_info),
                    objc2_pdf_kit::PDFPrintScalingMode::PageScaleToFit,
                    true,
                    mtm,
                )
            }
            .ok_or_else(|| "PDFKit could not create print operation".to_string())?;
            operation.setShowsPrintPanel(true);
            operation.setShowsProgressPanel(true);
            Ok(operation.runOperation())
        })
    }
}
