//! Tauri commands for recognizing rendered PDF pages.
//!
//! The page image travels as raw IPC bytes so the frontend does not pay the JSON number-array
//! cost. `rightkit_ocr::page` owns the size limit, the single page slot, the bounded waits, the
//! shared availability probe and the isolated macOS worker protocol.

use std::sync::LazyLock;

use rightkit_ocr::page::PageOcr;

static OCR: LazyLock<PageOcr> = LazyLock::new(page_ocr);

/// Vision runs in a fresh child per page; its parent-side lifecycle goes to the diagnostics log.
#[cfg(target_os = "macos")]
fn page_ocr() -> PageOcr {
    PageOcr::isolated(
        crate::OCR_WORKER_ARG,
        Some(std::sync::Arc::new(|detail: &str| {
            crate::logs::record_detail("ocr_worker", rightkit_logs::Level::Info, detail)
        })),
    )
}

#[cfg(not(target_os = "macos"))]
fn page_ocr() -> PageOcr {
    PageOcr::in_process()
}

/// Recognize a rendered PDF page PNG.
#[tauri::command]
pub async fn ocr_page(
    request: tauri::ipc::Request<'_>,
) -> Result<Vec<rightkit_ocr::OcrLine>, String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => OCR.recognize(bytes).await,
        tauri::ipc::InvokeBody::Json(_) => {
            Err("OCR page image must be sent as raw IPC bytes, not JSON".to_string())
        }
    }
}

/// Report whether this machine has a usable native OCR backend before the frontend offers OCR.
/// `Err` is transient, so the bridge retries on the next call.
#[tauri::command]
pub async fn ocr_available() -> Result<bool, String> {
    OCR.available().await
}
