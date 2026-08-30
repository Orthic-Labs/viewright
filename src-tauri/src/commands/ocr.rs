//! Tauri commands for recognizing rendered PDF pages with the native OCR crate.
//!
//! The page image travels as raw IPC bytes so the frontend does not pay the JSON number-array
//! cost. This layer owns the encoded-payload boundary; `viewright-ocr` owns image decoding and
//! its pixel-count guard.

/// Keep an encoded page bounded before it enters the decoder. This limits IPC memory pressure;
/// the decoder separately enforces `viewright_ocr::MAX_PIXELS` after inspecting the image header.
const MAX_OCR_PAGE_BYTES: usize = 32 * 1024 * 1024;

fn copy_ocr_body(body: &tauri::ipc::InvokeBody) -> Result<Vec<u8>, String> {
    match body {
        tauri::ipc::InvokeBody::Raw(bytes) => {
            if bytes.len() > MAX_OCR_PAGE_BYTES {
                return Err(format!(
                    "OCR page image exceeds the 32 MiB limit ({} bytes)",
                    bytes.len()
                ));
            }
            Ok(bytes.clone())
        }
        tauri::ipc::InvokeBody::Json(_) => {
            Err("OCR page image must be sent as raw IPC bytes, not JSON".to_string())
        }
    }
}

fn format_ocr_error(error: String) -> String {
    // The native-backend prefixes are machine-keyable UI state. Keep those errors byte-for-byte
    // intact; only ordinary image/recognition failures benefit from command-level context.
    if viewright_ocr::is_backend_unavailable(&error) {
        error
    } else {
        format!("OCR recognition failed: {error}")
    }
}

/// Recognize a rendered PDF page PNG without blocking the IPC/UI thread: Vision and
/// Windows.Media.Ocr are synchronous native calls that can take hundreds of milliseconds.
///
/// The body must be raw bytes rather than a JSON `Vec<u8>`, and backend-unavailable errors retain
/// their crate-defined prefixes so the frontend can distinguish capability from page failures.
#[tauri::command]
pub async fn ocr_page(
    request: tauri::ipc::Request<'_>,
) -> Result<Vec<viewright_ocr::OcrLine>, String> {
    let bytes = copy_ocr_body(request.body())?;
    tauri::async_runtime::spawn_blocking(move || {
        viewright_ocr::recognize_encoded(&bytes).map_err(format_ocr_error)
    })
    .await
    .map_err(|error| format!("OCR recognition worker failed: {error}"))?
}

/// Report whether this machine has a usable native OCR backend before the frontend offers OCR.
#[tauri::command]
pub fn ocr_available() -> bool {
    viewright_ocr::is_available()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_encoded_pages_over_the_ipc_byte_cap() {
        let body = tauri::ipc::InvokeBody::Raw(vec![0; MAX_OCR_PAGE_BYTES + 1]);
        let error = copy_ocr_body(&body).unwrap_err();
        assert!(error.contains("32 MiB limit"));
    }

    #[test]
    fn rejects_json_pages_instead_of_treating_them_as_image_bytes() {
        let body = tauri::ipc::InvokeBody::Json(serde_json::json!([137, 80, 78, 71]));
        let error = copy_ocr_body(&body).unwrap_err();
        assert_eq!(
            error,
            "OCR page image must be sent as raw IPC bytes, not JSON"
        );
    }

    #[test]
    fn preserves_backend_unavailable_errors_unmodified() {
        let error = format!(
            "{} language pack is missing",
            viewright_ocr::WINDOWS_OCR_UNAVAILABLE
        );
        assert_eq!(format_ocr_error(error.clone()), error);
    }
}
