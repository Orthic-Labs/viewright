//! ViewRight's commands for the Windows print preview. The shell owns the modal child window and the
//! one-shot payload (`rightkit_tauri_shell::print`); this names the window and its page.

use rightkit_tauri_shell::print::{
    open_print_preview, take_print_preview, PrintPreviewPayload, PrintPreviewWindow,
};
use tauri::Manager;

#[tauri::command]
pub async fn open_print_preview_window(
    window: tauri::WebviewWindow,
    payload: PrintPreviewPayload,
) -> Result<bool, String> {
    let preview = PrintPreviewWindow {
        title: "ViewRight Print".into(),
        path: "index.html?viewright-print-preview=1".into(),
        ..PrintPreviewWindow::default()
    };
    open_print_preview(window, preview, payload).await
}

#[tauri::command]
pub fn take_print_preview_payload(
    window: tauri::WebviewWindow,
) -> Result<PrintPreviewPayload, String> {
    take_print_preview(window.app_handle(), window.label())
}
