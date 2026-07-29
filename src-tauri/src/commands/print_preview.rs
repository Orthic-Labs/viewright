#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintPreviewPayload {
    html: String,
    shadow_html: Option<String>,
    bounds: Option<PrintPreviewBounds>,
}

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PrintPreviewBounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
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
        return Ok(false);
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
    use tauri::Manager;

    if let Some(existing) = app.get_webview_window("print-preview") {
        let _ = existing.destroy();
    }

    let requested_bounds = payload.bounds.clone();
    *payload_slot().lock().map_err(|error| error.to_string())? = Some(payload);

    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let parent_origin = window.inner_position().map_err(|error| error.to_string())?;
    let parent_size = window
        .inner_size()
        .map_err(|error| error.to_string())?
        .to_logical::<f64>(scale);
    let bounds = requested_bounds.unwrap_or(PrintPreviewBounds {
        x: 0.0,
        y: 0.0,
        width: parent_size.width,
        height: parent_size.height,
    });
    let x = bounds.x.clamp(0.0, (parent_size.width - 1.0).max(0.0));
    let y = bounds.y.clamp(0.0, (parent_size.height - 1.0).max(0.0));
    let width = bounds.width.clamp(1.0, (parent_size.width - x).max(1.0));
    let height = bounds.height.clamp(1.0, (parent_size.height - y).max(1.0));
    let screen_x = parent_origin.x as f64 / scale + x;
    let screen_y = parent_origin.y as f64 / scale + y;

    let builder = tauri::WebviewWindowBuilder::new(
        &app,
        "print-preview",
        tauri::WebviewUrl::App("index.html?viewright-print-preview=1".into()),
    )
    .title("ViewRight Print")
    .position(screen_x, screen_y)
    .inner_size(width, height)
    .decorations(false)
    .resizable(false)
    .skip_taskbar(true)
    .shadow(false)
    .visible(false)
    .parent(&window)
    .map_err(|error| error.to_string())?;

    if let Err(error) = builder.build() {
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
