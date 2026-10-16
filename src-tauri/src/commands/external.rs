use tauri::State;

use super::common::authorize_existing_for_read;
use crate::error::{broker_error, ViewRightError};
use crate::path_broker::PathBroker;

#[cfg(target_os = "macos")]
const MACOS_INSPECTOR_FRONTEND_SETUP: &str = r#"(() => {
  const inspector = globalThis.WI;
  if (!inspector) return false;
  if (inspector.domManager?.inspectModeEnabled)
    inspector.domManager.inspectModeEnabled = false;
  if (inspector._inspectModeKeyboardShortcut)
    inspector._inspectModeKeyboardShortcut.disabled = true;
  if (inspector._inspectModeTabBarButton) {
    inspector._inspectModeTabBarButton.activated = false;
    inspector._inspectModeTabBarButton.enabled = false;
    inspector._inspectModeTabBarButton.hidden = true;
  }
  inspector._updateTabBarDividers?.();
  inspector.showElementsTab?.();
  return true;
})()"#;

#[cfg(target_os = "macos")]
static MACOS_CONFIGURED_INSPECTOR_FRONTEND: std::sync::atomic::AtomicUsize =
    std::sync::atomic::AtomicUsize::new(0);

#[cfg(target_os = "macos")]
fn find_macos_inspector_frontend(
    view: objc2::rc::Retained<objc2_app_kit::NSView>,
) -> Option<objc2::rc::Retained<objc2_web_kit::WKWebView>> {
    use objc2_web_kit::WKWebView;

    if let Ok(webview) = view.clone().downcast::<WKWebView>() {
        let is_inspector = unsafe { webview.URL() }
            .and_then(|url| url.absoluteString())
            .is_some_and(|url| url.to_string().starts_with("inspector-resource:"));
        if is_inspector {
            return Some(webview);
        }
    }

    for child in view.subviews().to_vec() {
        if let Some(frontend) = find_macos_inspector_frontend(child) {
            return Some(frontend);
        }
    }
    None
}
#[cfg(target_os = "macos")]
fn macos_inspector_frontend() -> Option<objc2::rc::Retained<objc2_web_kit::WKWebView>> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::NSApplication;

    // This is reachable from `configure_macos_inspector`, which the recurring dispatch guard
    // below invokes from inside a nounwind ObjC dispatch context — a panic there aborts the
    // whole process. Degrade to `None` instead of `.expect()`-ing off-main-thread access.
    let mtm = MainThreadMarker::new()?;
    let application = NSApplication::sharedApplication(mtm);
    for window in application.windows().to_vec() {
        if let Some(content_view) = window.contentView() {
            if let Some(frontend) = find_macos_inspector_frontend(content_view) {
                return Some(frontend);
            }
        }
    }
    None
}

#[cfg(target_os = "macos")]
unsafe fn configure_macos_inspector(inspector: &objc2::runtime::AnyObject) {
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2_foundation::{NSError, NSString};
    use std::sync::atomic::Ordering;

    let selection_active: bool = objc2::msg_send![inspector, isElementSelectionActive];
    if selection_active {
        let (): () = objc2::msg_send![inspector, toggleElementSelection];
    }

    if MACOS_CONFIGURED_INSPECTOR_FRONTEND.load(Ordering::Relaxed) != 0 {
        return;
    }

    if let Some(frontend) = macos_inspector_frontend() {
        if frontend.isLoading() {
            return;
        }
        let frontend_ptr = Retained::as_ptr(&frontend) as usize;
        let script = NSString::from_str(MACOS_INSPECTOR_FRONTEND_SETUP);
        let completion: RcBlock<dyn Fn(*mut AnyObject, *mut NSError)> =
            RcBlock::new(move |value: *mut AnyObject, error: *mut NSError| {
                if error.is_null() && !value.is_null() {
                    let configured: bool = unsafe { objc2::msg_send![&*value, boolValue] };
                    if configured {
                        MACOS_CONFIGURED_INSPECTOR_FRONTEND.store(frontend_ptr, Ordering::Relaxed);
                    }
                }
            });
        frontend.evaluateJavaScript_completionHandler(&script, Some(&completion));
    }
}

#[cfg(target_os = "macos")]
fn schedule_macos_inspector_guard(inspector_ptr: usize, delay: std::time::Duration) {
    use dispatch2::{DispatchQueue, DispatchTime};
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;

    // `try_from` only fails when `delay` is absurdly large (overflows the dispatch time's i64
    // nanosecond delta); fall back to firing immediately rather than aborting.
    let when = DispatchTime::try_from(delay).unwrap_or(DispatchTime::NOW);
    // Everything inside this closure runs on `DispatchQueue::main()` in a nounwind ObjC dispatch
    // context: a Rust panic there (from `.expect()`/`.unwrap()`) aborts the whole process instead
    // of unwinding, so every fallible step below must degrade gracefully rather than panic.
    let _ = DispatchQueue::main().after(when, move || unsafe {
        let Some(inspector) = Retained::from_raw(inspector_ptr as *mut AnyObject) else {
            // Pointer is null/torn down: nothing left to guard, stop the reschedule chain.
            return;
        };
        let visible: bool = objc2::msg_send![&inspector, isVisible];
        if visible {
            configure_macos_inspector(&inspector);
        } else {
            MACOS_CONFIGURED_INSPECTOR_FRONTEND.store(0, std::sync::atomic::Ordering::Relaxed);
        }
        let next_ptr = Retained::into_raw(inspector) as usize;
        schedule_macos_inspector_guard(
            next_ptr,
            if visible
                && MACOS_CONFIGURED_INSPECTOR_FRONTEND.load(std::sync::atomic::Ordering::Relaxed)
                    == 0
            {
                std::time::Duration::from_millis(50)
            } else {
                std::time::Duration::from_millis(250)
            },
        );
    });
}

#[cfg(target_os = "macos")]
fn install_macos_inspector_guard(window: &tauri::WebviewWindow) {
    let _ = window.with_webview(|platform| unsafe {
        use objc2::rc::Retained;
        use objc2::runtime::AnyObject;

        let webview = &*(platform.inner() as *mut AnyObject);
        let inspector: Retained<AnyObject> = objc2::msg_send![webview, _inspector];
        let inspector_ptr = Retained::into_raw(inspector) as usize;
        schedule_macos_inspector_guard(inspector_ptr, std::time::Duration::from_millis(50));
    });
}

#[cfg(target_os = "macos")]
fn set_macos_devtools_shortcuts(window: &tauri::WebviewWindow, enabled: bool) {
    let _ = window.with_webview(move |platform| unsafe {
        use objc2::rc::Retained;
        use objc2::runtime::AnyObject;
        use objc2_foundation::{ns_string, NSNumber};

        let webview = &*(platform.inner() as *mut AnyObject);
        let configuration: Retained<AnyObject> = objc2::msg_send![webview, configuration];
        let preferences: Retained<AnyObject> = objc2::msg_send![&configuration, preferences];
        // Wry enables this private preference together with inspection support. On macOS it also
        // installs WebKit's global Cmd+Option+I handler, bypassing ViewRight's iframe-only routing.
        // Keep WKWebView inspectable, but require ViewRight's explicit HTML-frame bridge to open it.
        let value = NSNumber::numberWithBool(enabled);
        let (): () = objc2::msg_send![
            &preferences,
            setValue: Some(&*value),
            forKey: ns_string!("developerExtrasEnabled")
        ];
    });
}

#[cfg(target_os = "macos")]
pub fn disable_automatic_devtools_shortcuts(window: &tauri::WebviewWindow) {
    set_macos_devtools_shortcuts(window, false);
    install_macos_inspector_guard(window);
}

/// WKWebView owns Cmd+Option+I before JavaScript can cancel it. Enable that native accelerator only
/// while an HTML preview iframe owns focus; all other document surfaces keep it disabled.
#[tauri::command]
pub fn set_devtools_shortcut_scope(window: tauri::WebviewWindow, enabled: bool) {
    #[cfg(target_os = "macos")]
    set_macos_devtools_shortcuts(&window, enabled);

    #[cfg(not(target_os = "macos"))]
    let _ = (window, enabled);
}

/// Open native WebView devtools. Preview frames own invocation; ViewRight's parent document consumes
/// inspect shortcuts without calling this command. `WebviewWindow::open_devtools` is gated by tauri's
/// own `devtools` feature, which we
/// enable in Cargo.toml — so it's available in ALL builds (debug AND release) and needs no cfg here.
/// (The earlier `#[cfg(feature = "devtools")]` was wrong: it referenced viewright's crate features,
/// not tauri's, so it was always false in release and silently compiled a no-op — F12 did nothing.)
#[tauri::command]
pub fn open_devtools(window: tauri::WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        // WKInspector owns the whole Tauri WebView, so its native picker can select ViewRight's shell.
        // A process-lifetime guard keeps that picker unavailable; iframe right-click Inspect Element
        // remains frame-targeted and selects the exact preview node.
        let _ = window.with_webview(|platform| unsafe {
            use objc2::rc::Retained;
            use objc2::runtime::AnyObject;

            let webview = &*(platform.inner() as *mut AnyObject);
            let inspector: Retained<AnyObject> = objc2::msg_send![webview, _inspector];
            let (): () = objc2::msg_send![&inspector, show];
            configure_macos_inspector(&inspector);
        });
    }

    #[cfg(not(target_os = "macos"))]
    window.open_devtools();
}

fn external_scheme_allowed(url: &str) -> bool {
    let lower = url.trim_start().to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")
}

#[tauri::command]
pub fn open_external(url: String) -> Result<(), ViewRightError> {
    let trimmed = url.trim_start();
    if external_scheme_allowed(trimmed) {
        opener::open(trimmed).map_err(|e| ViewRightError::Other(e.to_string()))
    } else {
        Err(ViewRightError::Other(
            "blocked: only http(s)/mailto links open externally".into(),
        ))
    }
}

const EDITABLE_IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "bmp", "webp", "tif", "tiff"];

/// Only brokered image files may reach the OS opener; a granted non-image (script, app bundle,
/// shortcut) must never be launched through "edit image".
fn is_editable_image_path(path: &str) -> bool {
    std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| EDITABLE_IMAGE_EXTENSIONS.iter().any(|x| e.eq_ignore_ascii_case(x)))
        .unwrap_or(false)
}

/// Paint inside the Windows system folder, resolved from the OS known-folder API rather than the
/// process-controlled `SystemRoot` environment variable.
#[cfg(target_os = "windows")]
fn system_mspaint_path() -> Option<std::path::PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{FOLDERID_System, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let pwstr = SHGetKnownFolderPath(&FOLDERID_System, KF_FLAG_DEFAULT, None).ok()?;
        let dir = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.0 as *const _));
        let exe = std::path::PathBuf::from(dir?).join("mspaint.exe");
        exe.is_file().then_some(exe)
    }
}

#[tauri::command]
pub fn edit_image_external(path: String, broker: State<PathBroker>) -> Result<(), ViewRightError> {
    let path = authorize_existing_for_read(&path, &broker).map_err(broker_error)?;
    if !is_editable_image_path(&path) {
        return Err(ViewRightError::Other(
            "blocked: only image files open in an external editor".into(),
        ));
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(mspaint) = system_mspaint_path() {
            if std::process::Command::new(&mspaint).arg(&path).spawn().is_ok() {
                return Ok(());
            }
        }
        opener::open(&path).map_err(|e| ViewRightError::Other(e.to_string()))
    }
    #[cfg(not(target_os = "windows"))]
    {
        opener::open(&path).map_err(|e| ViewRightError::Other(e.to_string()))
    }
}

#[cfg(test)]
mod edit_image_scope_tests {
    use super::is_editable_image_path;

    #[test]
    fn opener_scope_is_images_only() {
        assert!(is_editable_image_path("/a/b/pic.PNG"));
        assert!(is_editable_image_path("C:\\x\\p.jpeg"));
        assert!(!is_editable_image_path("/a/run.command"));
        assert!(!is_editable_image_path("C:\\x\\evil.exe"));
        assert!(!is_editable_image_path("/a/noext"));
        assert!(!is_editable_image_path("/a/pic.png.app"));
    }
}

#[tauri::command]
pub fn reveal_in_file_explorer(
    path: String,
    broker: State<PathBroker>,
) -> Result<(), ViewRightError> {
    let path = authorize_existing_for_read(&path, &broker).map_err(broker_error)?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{path}"))
            .spawn()
            .map(|_| ())
            .map_err(|e| ViewRightError::Other(e.to_string()))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let path = std::path::PathBuf::from(path);
        #[cfg(target_os = "macos")]
        {
            if std::process::Command::new("/usr/bin/open")
                .arg("-R")
                .arg(&path)
                .spawn()
                .is_ok()
            {
                return Ok(());
            }
        }
        let folder = path
            .parent()
            .ok_or_else(|| ViewRightError::FileNotFound("file has no parent folder".into()))?;
        opener::open(folder).map_err(|e| ViewRightError::Other(e.to_string()))
    }
}
