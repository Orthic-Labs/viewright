use crate::error::ViewRightError;

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn print_current_webview(window: tauri::WebviewWindow) -> Result<(), ViewRightError> {
    window
        .with_webview(|webview| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                ICoreWebView2_16, COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER,
            };
            use windows::core::Interface;

            let result = webview.controller().CoreWebView2().and_then(|core| {
                let printable: ICoreWebView2_16 = core.cast()?;
                // Use WebView2's in-app preview rather than Windows' system dialog, which cannot
                // preview WebView2 content. Print CSS owns header suppression and page layout.
                printable.ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER)
            });
            if let Err(error) = result {
                eprintln!("ViewRight: WebView2 browser print preview failed: {error:?}");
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
