//! OS-native OCR for ViewRight. Apple Vision on macOS, Windows.Media.Ocr on Windows.
//!
//! Ported from ScrapeRight's `scraperight-ocr` (2026-08-30) with two deliberate
//! divergences:
//!
//!   1. **No PP-OCRv6 fallback.** See the note in `Cargo.toml`.
//!   2. **Geometry, not flat text.** ScrapeRight joins observations into a
//!      `String` because it feeds text extraction. ViewRight overlays a
//!      selectable text layer on a rendered PDF page, so every line carries a
//!      rect and the caller positions it.
//!
//! # Coordinates
//!
//! [`OcrRect`] is **normalized (0..1) with a top-left origin**, matching CSS,
//! canvas, and pdf.js viewport space. Both backends are converted into it:
//! Apple Vision reports normalized **lower-left** rects (flipped here), and
//! Windows reports **pixel** rects in top-left space (divided by the bitmap
//! dimensions here, which also undoes any oversize downscale for free, since a
//! normalized rect is scale-invariant).

use image::RgbImage;
use serde::{Deserialize, Serialize};

#[cfg(target_os = "macos")]
pub mod vision;
#[cfg(windows)]
pub mod win_native;

// ---------------------------------------------------------------------------
// Machine-keyable error prefixes
// ---------------------------------------------------------------------------
//
// Backend failures carry a stable `<prefix>: <human detail>` shape so the UI
// can tell "this machine cannot OCR at all" (actionable, tell the user) from
// "this image failed" (a bug that must stay visible). Match with
// `is_backend_unavailable`, never a hardcoded literal at the call site.

/// Prefix for a Windows backend that cannot recognize at all (no language pack).
pub const WINDOWS_OCR_UNAVAILABLE: &str = "windows-ocr-unavailable:";

/// Prefix for an Apple Vision request that could not be performed.
pub const MACOS_VISION_UNAVAILABLE: &str = "macos-vision-unavailable:";

/// Prefix for a platform with no native OCR backend at all (Linux dev builds).
pub const OCR_UNSUPPORTED_PLATFORM: &str = "ocr-unsupported-platform:";

/// Does this error mean the native backend is unusable on this machine, as
/// opposed to a per-image failure? The UI shows the former as an explanatory
/// message and the latter as an error.
pub fn is_backend_unavailable(err: &str) -> bool {
    err.starts_with(WINDOWS_OCR_UNAVAILABLE)
        || err.starts_with(MACOS_VISION_UNAVAILABLE)
        || err.starts_with(OCR_UNSUPPORTED_PLATFORM)
}

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

/// A normalized rectangle: 0..1 of the source image, **origin top-left**.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrRect {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

/// One recognized line of text with its position on the page.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLine {
    pub text: String,
    pub rect: OcrRect,
    /// 0..1 where the backend reports it. Apple Vision does; Windows'
    /// `OcrLine`/`OcrWord` expose no confidence at all, so it is `None` there.
    /// Callers must not treat `None` as low confidence.
    pub confidence: Option<f32>,
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/// Recognize every line of text in an 8-bit RGB image.
///
/// Lines come back in the backend's own reading order. `Ok(vec![])` means the
/// image genuinely has no text; `Err` means recognition could not run (check
/// [`is_backend_unavailable`] to tell a broken machine from a broken image).
pub fn recognize(img: &RgbImage) -> Result<Vec<OcrLine>, String> {
    #[cfg(target_os = "macos")]
    {
        vision::recognize(img)
    }
    #[cfg(windows)]
    {
        win_native::recognize(img)
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = img;
        Err(format!(
            "{OCR_UNSUPPORTED_PLATFORM} no native OCR backend on this platform"
        ))
    }
}

/// Largest image this crate will decode, in pixels.
///
/// A 300-dpi US-Letter page is ~8.4 MP and a 300-dpi A0 sheet is ~35 MP, so 40 MP
/// clears any real document page while refusing the decompression bomb case: a
/// PNG header can claim enormous dimensions in a handful of bytes, and decoding
/// one at 3 bytes/pixel would commit gigabytes inside the app process. The limit
/// is enforced on the header, before any pixel buffer is allocated.
pub const MAX_PIXELS: u64 = 40_000_000;

/// Decode an encoded image (PNG/JPEG) and recognize it.
///
/// This is the shape the Tauri command uses: the frontend rasterizes a PDF page
/// with pdf.js and posts the PNG bytes.
///
/// The [`MAX_PIXELS`] guard lives here rather than in the command layer because
/// this crate already owns image decoding — the caller would otherwise need its
/// own copy of the `image` dependency just to read a header it is about to hand
/// straight back.
pub fn recognize_encoded(bytes: &[u8]) -> Result<Vec<OcrLine>, String> {
    let img = decode_encoded(bytes)?;
    recognize(&img)
}

/// Decode an encoded image with the shared pixel guard, then make exactly one native recognition
/// call. macOS callers that need blank-page health classification must run a separate canary in a
/// fresh worker process; calling [`recognize_encoded`] here would perform that canary in-process.
pub fn recognize_encoded_once(bytes: &[u8]) -> Result<Vec<OcrLine>, String> {
    let img = decode_encoded(bytes)?;
    recognize_once(&img)
}

fn decode_encoded(bytes: &[u8]) -> Result<RgbImage, String> {
    let reader = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| format!("Cannot read image header: {e}"))?;
    let (w, h) = reader
        .into_dimensions()
        .map_err(|e| format!("Cannot read image dimensions: {e}"))?;
    let pixels = u64::from(w) * u64::from(h);
    if pixels > MAX_PIXELS {
        return Err(format!(
            "Image is {w}x{h} ({pixels} pixels), over the {MAX_PIXELS}-pixel limit"
        ));
    }

    let image = image::load_from_memory(bytes).map_err(|e| format!("Cannot decode image: {e}"))?;
    Ok(image.into_rgb8())
}

fn recognize_once(img: &RgbImage) -> Result<Vec<OcrLine>, String> {
    #[cfg(target_os = "macos")]
    {
        vision::recognize_once(img)
    }
    #[cfg(windows)]
    {
        win_native::recognize(img)
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = img;
        Err(format!(
            "{OCR_UNSUPPORTED_PLATFORM} no native OCR backend on this platform"
        ))
    }
}

/// Embedded text canary sent to an isolated worker for a separate health check.
pub fn canary_encoded() -> &'static [u8] {
    include_bytes!("assets/vision_canary.png")
}

/// Is the native OCR backend usable in this process?
///
/// Probes the real backend on a small blank image rather than guessing at
/// capability. Windows: false when no OCR language pack is installed. macOS:
/// false only on a framework-level problem.
///
/// Mac uses one canary request per process; app callers supervise fresh workers.
/// Windows uses a 16x16 blank image rather than an invalid 1x1 image.
pub fn is_available() -> bool {
    probe_available().unwrap_or(false)
}

/// Probe the backend once and classify the outcome three ways:
/// `Ok(true)` recognized the probe image; `Ok(false)` the backend reported
/// itself unavailable — a stable verdict (no Windows language pack, broken
/// Vision install, unsupported platform) safe to cache for the process;
/// `Err` means the probe itself failed operationally, which is transient —
/// callers must retry rather than cache it as `false`.
pub fn probe_available() -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        match recognize_encoded_once(canary_encoded()) {
            Ok(lines) if !lines.is_empty() => Ok(true),
            Ok(_) => Err("Vision canary returned no observations".to_string()),
            Err(err) if is_backend_unavailable(&err) => Ok(false),
            Err(err) => Err(err),
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let img = RgbImage::from_pixel(16, 16, image::Rgb([255, 255, 255]));
        match recognize(&img) {
            Ok(_) => Ok(true),
            Err(err) if is_backend_unavailable(&err) => Ok(false),
            Err(err) => Err(err),
        }
    }
}

#[cfg(test)]
mod tests;
