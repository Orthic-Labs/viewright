use crate::error::ViewRightError;

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn print_current_webview(window: tauri::WebviewWindow) -> Result<(), ViewRightError> {
    window
        .with_webview(|webview| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                ICoreWebView2_16, COREWEBVIEW2_PRINT_DIALOG_KIND_SYSTEM,
            };
            use windows::core::Interface;

            let result = webview.controller().CoreWebView2().and_then(|core| {
                let printable: ICoreWebView2_16 = core.cast()?;
                printable.ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_SYSTEM)
            });
            if let Err(error) = result {
                eprintln!("ViewRight: WebView2 system print dialog failed: {error:?}");
            }
        })
        .map_err(|e| ViewRightError::Other(e.to_string()))
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn print_current_webview(window: tauri::WebviewWindow) -> Result<(), ViewRightError> {
    window
        .print()
        .map_err(|e| ViewRightError::Other(e.to_string()))
}
