#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintPreviewPayload {
    html: String,
    shadow_html: Option<String>,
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
            let _ = sender.blocking_send(result);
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
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    };
    use tauri::{Manager, WindowEvent};

    if let Some(existing) = app.get_webview_window("print-preview") {
        let _ = existing.destroy();
    }

    *payload_slot().lock().map_err(|error| error.to_string())? = Some(payload);

    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let parent_size = window
        .inner_size()
        .map_err(|error| error.to_string())?
        .to_logical::<f64>(scale);
    let width = (parent_size.width - 96.0).max(1.0);
    let height = (parent_size.height - 112.0).max(1.0);

    // The shared shell builder carries the window policy (popup handling, frameless chrome,
    // hidden until shown); the native builder methods below add the print-preview specifics. The
    // window is owned by `window` (stays above it, closes with it) and stays hidden until the
    // preview page has loaded and shows itself.
    let builder = rightkit_tauri_shell::windows::builder(
        &app,
        "print-preview",
        tauri::WebviewUrl::App("index.html?viewright-print-preview=1".into()),
    )
    .title("ViewRight Print")
    .inner_size(width, height)
    .center()
    .decorations(true)
    .resizable(true)
    .skip_taskbar(true)
    .shadow(true)
    .visible(false)
    .parent(&window)
    .map_err(|error| error.to_string())?;

    let preview = match builder.build() {
        Ok(preview) => preview,
        Err(error) => {
            *payload_slot()
                .lock()
                .map_err(|lock_error| lock_error.to_string())? = None;
            return Err(error.to_string());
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
            let _ = parent_for_event.set_enabled(true);
            let _ = parent_for_event.set_focus();
        }
    });

    if let Err(error) = window.set_enabled(false) {
        let _ = preview.destroy();
        *payload_slot()
            .lock()
            .map_err(|lock_error| lock_error.to_string())? = None;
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
