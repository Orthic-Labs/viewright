//! App-facing entry points over the published `rightkit-ocr` native backend (Apple Vision on macOS,
//! Windows.Media.Ocr on Windows). `rightkit-ocr` owns decoding, the pixel guard, the canary and the
//! backend calls; this module only maps the non-macOS entry points ViewRight calls onto it. macOS
//! recognition runs in the `rightkit_ocr::worker` child via `ocr_worker`; command policy stays in
//! `commands::ocr`.

#[cfg(not(target_os = "macos"))]
use image::{Rgb, RgbImage};
#[cfg(not(target_os = "macos"))]
use rightkit_ocr::OcrLine;

/// Decode an encoded page and recognize it in this process. Non-macOS only: macOS runs every page
/// through the isolated worker.
#[cfg(not(target_os = "macos"))]
pub(crate) fn recognize_encoded(bytes: &[u8]) -> Result<Vec<OcrLine>, String> {
    let img = rightkit_ocr::decode_encoded(bytes)?;
    native_recognize(&img)
}

/// Is the native backend usable in this process? A blank 16x16 probe, not 1x1: Vision and
/// Windows.Media.Ocr reject images under 2 px on a side. `Ok(false)` is a stable capability verdict
/// (for example, no Windows OCR language pack) and `Err` is a transient probe failure to retry.
#[cfg(not(target_os = "macos"))]
pub(crate) fn probe_available() -> Result<bool, String> {
    let img = RgbImage::from_pixel(16, 16, Rgb([255, 255, 255]));
    match native_recognize(&img) {
        Ok(_) => Ok(true),
        Err(err) if rightkit_ocr::is_backend_unavailable(&err) => Ok(false),
        Err(err) => Err(err),
    }
}

#[cfg(all(not(target_os = "macos"), windows))]
fn native_recognize(img: &RgbImage) -> Result<Vec<OcrLine>, String> {
    rightkit_ocr::win_native::recognize(img)
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
fn native_recognize(img: &RgbImage) -> Result<Vec<OcrLine>, String> {
    let _ = img;
    Err(format!(
        "{} no native OCR backend on this platform",
        rightkit_ocr::OCR_UNSUPPORTED_PLATFORM
    ))
}
