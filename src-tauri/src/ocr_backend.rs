//! App-facing entry points over the published `rightkit-ocr` native backend (Apple Vision on macOS,
//! Windows.Media.Ocr on Windows). `rightkit-ocr` owns decoding, the pixel guard, the canary and the
//! backend calls; this module only maps the non-macOS entry points ViewRight calls onto it. macOS
//! recognition runs in the `rightkit_ocr::worker` child via `ocr_worker`; command policy stays in
//! `commands::ocr`.

#[cfg(not(target_os = "macos"))]
use rightkit_ocr::{BackendPreference, Ocr, OcrError, OcrLine, OcrOptions};

/// The native-only, in-process router. Isolation stays `InProcess`: macOS is the only platform
/// that runs through the isolated worker.
#[cfg(not(target_os = "macos"))]
fn native_ocr() -> Ocr {
    Ocr::new(OcrOptions::new(BackendPreference::Native))
}

/// Decode an encoded page and recognize it in this process. Non-macOS only: macOS runs every page
/// through the isolated worker. The error text is the backend's own message, without the
/// `OcrError` display prefix, so the machine-keyable backend-unavailable prefixes arrive intact.
#[cfg(not(target_os = "macos"))]
pub(crate) fn recognize_encoded(bytes: &[u8]) -> Result<Vec<OcrLine>, String> {
    native_ocr()
        .recognize_encoded(bytes)
        .map(|result| result.lines)
        .map_err(|error| match error {
            OcrError::Runtime(message) | OcrError::BackendUnavailable(message) => message,
            other => other.to_string(),
        })
}

/// Is the native backend usable in this process? `Ok(false)` is a stable capability verdict
/// (for example, no Windows OCR language pack) and `Err` is a transient probe failure to retry.
#[cfg(not(target_os = "macos"))]
pub(crate) fn probe_available() -> Result<bool, String> {
    native_ocr().probe_native()
}
