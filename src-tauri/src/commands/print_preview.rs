//! The Windows print-preview child window and the payload it prints.
//!
//! "Print" on Windows renders the document's print-only host in this separate window and then asks
//! WebView2 for its print preview (`rk_shell_print`, the shell's print), so the preview shows the
//! whole document and none of the app UI. The shell opens the window (`windows::open` with a
//! `WindowSpec`: parent, modal, hidden start, resizable, shadow, taskbar, one-shot payload) and
//! the preview page takes the payload with `rk_shell_take_payload`; the shell also disables the
//! parent while the preview is open and re-enables and refocuses it when it is destroyed.
//! See `docs/rightkit-exceptions/M1.md` (`b2-print-preview-window`).

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintPreviewPayload {
    html: String,
    shadow_html: Option<String>,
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
    use rightkit_tauri_shell::windows::WindowSpec;
    use tauri::Manager;

    const LABEL: &str = "print-preview";

    if let Some(existing) = app.get_webview_window(LABEL) {
        let _ = existing.destroy();
    }

    let payload = serde_json::to_value(&payload).map_err(|error| error.to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let parent_size = window
        .inner_size()
        .map_err(|error| error.to_string())?
        .to_logical::<f64>(scale);

    // Owned by `window` (stays above it, closes with it), modal to it, and hidden until the
    // preview page has loaded and shows itself.
    rightkit_tauri_shell::windows::open(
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
            modal: Some(true),
            payload: Some(payload),
            ..WindowSpec::default()
        },
    )
    .map(|_| true)
}
