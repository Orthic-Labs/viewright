//! Apple Vision text recognition — the macOS OCR backend.
//!
//! Ported from ScrapeRight's `vision.rs`, which measured it (2026-07-18, macOS
//! 26.5, Apple silicon, 8 dense two-column pages, ground truth = the PDF text
//! layer) at 0.054-0.072 CER and 0.8-1.0 s/page — roughly 10x lower character
//! error and 8-16x faster than the PP-OCRv6 ONNX pipeline, while running on the
//! ANE that ONNX cannot reach on macOS. That evidence is why ViewRight ships
//! this and no bundled model.
//!
//! Pure FFI, no bundled binary and no subprocess: RgbImage -> CGImage ->
//! VNImageRequestHandler -> VNRecognizeTextRequest (accurate, revision 3,
//! language correction on).
//!
//! Divergence from ScrapeRight: each observation's `boundingBox` and top
//! candidate `confidence` are carried out as [`OcrLine`] instead of being
//! discarded in favour of newline-joined text. Vision's rect is normalized with
//! a **lower-left** origin; [`to_top_left`] flips it into ViewRight's top-left
//! convention.

use std::ffi::c_void;
use std::ptr::NonNull;
use std::sync::OnceLock;

use image::RgbImage;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::AllocAnyThread;
use objc2_core_foundation::{CFRetained, CGRect};
use objc2_core_graphics::{
    CGBitmapInfo, CGColorRenderingIntent, CGColorSpace, CGDataProvider, CGImage,
};
use objc2_foundation::{NSArray, NSDictionary, NSString};
use objc2_vision::{
    VNImageRequestHandler, VNRecognizeTextRequest, VNRecognizeTextRequestRevision3, VNRequest,
    VNRequestTextRecognitionLevel,
};

use crate::{OcrLine, OcrRect};

/// Recognize text in an RGB image via Apple Vision.
///
/// An empty result is disambiguated before it is returned as success — see
/// [`vision_is_healthy`]. Vision reports "I could not run" and "this image has
/// no text" identically (measured 2026-07-20 in ScrapeRight: a service-starved
/// Vision and a blank white page BOTH yield `Some(results)` with `count == 0`,
/// and `performRequests` does not error), so without the self-check a broken
/// Vision is indistinguishable from a blank page and the user is told a
/// perfectly good scan contains no text.
pub fn recognize(img: &RgbImage) -> Result<Vec<OcrLine>, String> {
    let lines = recognize_lines(img)?;
    if lines.is_empty() && !vision_is_healthy() {
        return Err(format!(
            "{} Vision returned no observations and then failed its built-in \
             self-check, so text recognition is not working on this machine \
             (this is not a blank page). Common causes: the process is \
             sandboxed away from Vision's XPC service, or the OCR model \
             assets are unavailable.",
            crate::MACOS_VISION_UNAVAILABLE
        ));
    }
    Ok(lines)
}

/// Is Vision actually able to recognize text on this machine?
///
/// Asks Vision something whose answer is already known: a small embedded PNG of
/// known text. A healthy Vision returns at least one observation for it; a
/// Vision that cannot run returns none, which is exactly the ambiguity this
/// resolves.
///
/// Cached for the process lifetime and only consulted when a real result came
/// back empty, so a genuinely blank page pays the check once and is still
/// correctly reported as empty.
///
/// A canary that cannot be decoded returns `true` (assume healthy): failing to
/// read our own embedded asset is a build defect and must not masquerade as
/// "the user's Vision is broken".
fn vision_is_healthy() -> bool {
    static HEALTHY: OnceLock<bool> = OnceLock::new();
    *HEALTHY.get_or_init(|| match decode_canary() {
        Some(canary) => matches!(recognize_lines(&canary), Ok(lines) if !lines.is_empty()),
        None => true,
    })
}

/// Decode the embedded canary PNG, or `None` if the asset is unusable.
fn decode_canary() -> Option<RgbImage> {
    let bytes = include_bytes!("assets/vision_canary.png");
    image::load_from_memory(bytes).ok().map(|i| i.into_rgb8())
}

/// Flip Vision's normalized lower-left rect into a normalized top-left rect.
///
/// Vision's origin is the bottom-left of the image and y grows upward, so the
/// top edge of a box is `1 - (origin.y + height)`. Split out and `pub(crate)`
/// so the geometry can be unit-tested without a live Vision call.
pub(crate) fn to_top_left(b: CGRect) -> OcrRect {
    OcrRect {
        x: b.origin.x as f32,
        y: 1.0 - (b.origin.y + b.size.height) as f32,
        width: b.size.width as f32,
        height: b.size.height as f32,
    }
}

/// The raw recognition call: every observation's top candidate, in Vision's own
/// order. Split out from [`recognize`] so the health check can use it without
/// recursing back into the health check.
fn recognize_lines(img: &RgbImage) -> Result<Vec<OcrLine>, String> {
    let cg = cg_image_from_rgb(img)?;

    unsafe {
        // Empty options dictionary; the image is already device-RGB with no EXIF
        // orientation to honour.
        let options: Retained<NSDictionary<NSString, AnyObject>> = NSDictionary::new();
        let handler = VNImageRequestHandler::initWithCGImage_options(
            VNImageRequestHandler::alloc(),
            &cg,
            &options,
        );

        let request = VNRecognizeTextRequest::init(VNRecognizeTextRequest::alloc());
        // Accurate over fast: the whole point is quality, and Vision is fast enough.
        request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
        request.setUsesLanguageCorrection(true);
        // Pin revision 3 so an OS update cannot silently change the engine under a
        // shipped app.
        request.setRevision(VNRecognizeTextRequestRevision3);
        // Language DETECTION, not an explicit recognitionLanguages list. Vision's
        // default is English-only, under which a CJK page returns ZERO observations
        // — silent total failure, not garbage. An explicit list is priority-ordered
        // and applies uniformly to every image, so a CJK-first list makes Vision
        // emit full-width punctuation for ASCII text (`(` -> `（`). Auto-detection
        // picks per image and is the only setting that gets both right
        // (measured 2026-07-18, ScrapeRight vision.rs).
        request.setAutomaticallyDetectsLanguage(true);

        // Upcast VNRecognizeTextRequest -> VNRequest (safe class-hierarchy cast).
        let requests =
            NSArray::from_retained_slice(&[Retained::cast_unchecked::<VNRequest>(request.clone())]);
        // Vision has no engine-construction step to fail at, so a failed
        // performRequests is the closest analogue to the Windows "no language pack"
        // case: the backend could not recognize at all.
        handler.performRequests_error(&requests).map_err(|e| {
            format!(
                "{} Vision performRequests failed: {e}",
                crate::MACOS_VISION_UNAVAILABLE
            )
        })?;

        let Some(results) = request.results() else {
            return Ok(Vec::new());
        };

        let mut lines: Vec<OcrLine> = Vec::with_capacity(results.len());
        for obs in results.iter() {
            // One top candidate per observation, matching the benchmark harness.
            let candidates = obs.topCandidates(1);
            if let Some(text) = candidates.iter().next() {
                lines.push(OcrLine {
                    text: text.string().to_string(),
                    rect: to_top_left(obs.boundingBox()),
                    confidence: Some(text.confidence()),
                });
            }
        }
        Ok(lines)
    }
}

/// Build a device-RGB `CGImage` from an 8-bit RGB image.
///
/// The pixel buffer is copied into a `Box<[u8]>` handed to Core Graphics with a
/// release callback that frees it, so the CGImage owns its bytes for its whole
/// lifetime — Vision may read them after this function returns.
fn cg_image_from_rgb(img: &RgbImage) -> Result<CFRetained<CGImage>, String> {
    let (w, h) = (img.width() as usize, img.height() as usize);
    if w == 0 || h == 0 {
        return Err("empty image".into());
    }

    // Own the bytes for the CGImage's lifetime.
    let bytes: Box<[u8]> = img.as_raw().clone().into_boxed_slice();
    let len = bytes.len();
    let ptr = Box::into_raw(bytes) as *mut c_void;

    // Frees the boxed pixel buffer once Core Graphics is done with the image.
    unsafe extern "C-unwind" fn release(_info: *mut c_void, data: NonNull<c_void>, size: usize) {
        let slice = std::ptr::slice_from_raw_parts_mut(data.as_ptr() as *mut u8, size);
        drop(Box::from_raw(slice));
    }

    unsafe {
        let provider = CGDataProvider::with_data(std::ptr::null_mut(), ptr, len, Some(release))
            .ok_or_else(|| {
                // with_data adopts the buffer only on success; on failure reclaim it
                // here so the Box is not leaked.
                let slice = std::ptr::slice_from_raw_parts_mut(ptr as *mut u8, len);
                drop(Box::from_raw(slice));
                "CGDataProvider creation failed".to_string()
            })?;

        let space = CGColorSpace::new_device_rgb().ok_or("device RGB color space failed")?;

        // 3 bytes/pixel, no alpha — CGImageAlphaInfo::None (0). Default byte order.
        let bitmap_info = CGBitmapInfo(0);

        let cg = CGImage::new(
            w,
            h,
            8,     // bits per component
            24,    // bits per pixel (RGB, no alpha)
            w * 3, // bytes per row
            Some(&space),
            bitmap_info,
            Some(&provider),
            std::ptr::null(),
            false,
            CGColorRenderingIntent::RenderingIntentDefault,
        )
        .ok_or("CGImageCreate failed")?;

        Ok(cg)
    }
}
