//! The Windows print-preview child window and the payload it prints.
//!
//! "Print" on Windows renders the document's print-only host in this separate window and then asks
//! WebView2 for its print preview (`rk_shell_print`, the shell's print), so the preview shows the
//! whole document and none of the app UI. The shell opens the window (`windows::open` with a
//! `WindowSpec`: parent, hidden start, resizable, shadow, taskbar); this file keeps the parts it
//! has no counterpart for: the payload hand-off (`take_print_preview_payload`) and the modal
//! behaviour (parent disabled while the preview is open, re-enabled and refocused when it closes).
//! See `docs/rightkit-exceptions/M1.md` (`b2-print-preview-window`).

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintPreviewPayload {
    html: String,
    shadow_html: Option<String>,
    #[serde(default)]
    wait_for_markdown_images: bool,
}

static PRINT_PREVIEW_PAYLOAD: std::sync::OnceLock<std::sync::Mutex<Option<PrintPreviewPayload>>> =
    std::sync::OnceLock::new();

fn payload_slot() -> &'static std::sync::Mutex<Option<PrintPreviewPayload>> {
    PRINT_PREVIEW_PAYLOAD.get_or_init(|| std::sync::Mutex::new(None))
}

#[tauri::command]
pub async fn open_print_preview_window(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    payload: PrintPreviewPayload,
) -> Result<bool, String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, window, payload);
        Ok(false)
    }

    #[cfg(target_os = "windows")]
    {
        let (sender, mut receiver) = tauri::async_runtime::channel(1);
        let app_for_window = app.clone();
        app.run_on_main_thread(move || {
            let result = create_windows_print_preview(app_for_window, window, payload);
            crate::logs::note_failure("print_preview_result_lost", sender.blocking_send(result));
        })
        .map_err(|error| error.to_string())?;

        receiver
            .recv()
            .await
            .ok_or_else(|| "Print preview window creation was interrupted".to_string())?
    }
}

#[cfg(target_os = "windows")]
fn create_windows_print_preview(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    payload: PrintPreviewPayload,
) -> Result<bool, String> {
    use crate::logs::note_failure;
    use rightkit_tauri_shell::windows::WindowSpec;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    };
    use tauri::{Manager, WindowEvent};

    const LABEL: &str = "print-preview";

    if let Some(existing) = app.get_webview_window(LABEL) {
        existing.destroy().map_err(|error| error.to_string())?;
    }

    *payload_slot().lock().map_err(|error| error.to_string())? = Some(payload);
    let clear_payload = || {
        if let Ok(mut slot) = payload_slot().lock() {
            *slot = None;
        }
    };

    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let parent_size = window
        .inner_size()
        .map_err(|error| error.to_string())?
        .to_logical::<f64>(scale);

    // Owned by `window` (stays above it, closes with it) and hidden until the preview page has
    // loaded and shows itself.
    let opened = rightkit_tauri_shell::windows::open(
        &app,
        &WindowSpec {
            label: LABEL.to_string(),
            title: Some("ViewRight Print".to_string()),
            path: Some("index.html?viewright-print-preview=1".to_string()),
            width: Some((parent_size.width - 96.0).max(1.0)),
            height: Some((parent_size.height - 112.0).max(1.0)),
            center: Some(true),
            decorations: Some(true),
            resizable: Some(true),
            skip_taskbar: Some(true),
            shadow: Some(true),
            visible: Some(false),
            parent: Some(window.label().to_string()),
            ..WindowSpec::default()
        },
    );
    let preview = match opened.map(|label| app.get_webview_window(&label)) {
        Ok(Some(preview)) => preview,
        Ok(None) => {
            clear_payload();
            return Err("Print preview window was not created".to_string());
        }
        Err(error) => {
            clear_payload();
            return Err(error);
        }
    };

    let restored = Arc::new(AtomicBool::new(false));
    let restored_for_event = restored.clone();
    let parent_for_event = window.clone();
    preview.on_window_event(move |event| {
        if matches!(
            event,
            WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
        ) && !restored_for_event.swap(true, Ordering::SeqCst)
        {
            note_failure(
                "print_parent_not_enabled",
                parent_for_event.set_enabled(true),
            );
            note_failure("print_parent_not_focused", parent_for_event.set_focus());
        }
    });

    if let Err(error) = window.set_enabled(false) {
        note_failure("print_preview_not_closed", preview.destroy());
        clear_payload();
        return Err(error.to_string());
    }

    Ok(true)
}

#[tauri::command]
pub fn take_print_preview_payload() -> Result<PrintPreviewPayload, String> {
    payload_slot()
        .lock()
        .map_err(|error| error.to_string())?
        .take()
        .ok_or_else(|| "Print preview payload is unavailable".to_string())
}
