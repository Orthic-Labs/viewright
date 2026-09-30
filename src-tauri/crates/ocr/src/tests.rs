//! Crate-local tests.
//!
//! Geometry conversions are pure and tested on every platform. The canary test
//! exercises a real Vision call and is macOS-only.

use super::*;

#[test]
fn backend_unavailable_prefixes_are_classified() {
    assert!(is_backend_unavailable(&format!(
        "{WINDOWS_OCR_UNAVAILABLE} no OCR language pack installed"
    )));
    assert!(is_backend_unavailable(&format!(
        "{MACOS_VISION_UNAVAILABLE} Vision performRequests failed"
    )));
    // A per-image fault is NOT an unavailable backend: it must stay visible as an
    // error rather than being reported to the user as "your machine cannot OCR".
    assert!(!is_backend_unavailable("empty image"));
    assert!(!is_backend_unavailable("Cannot decode image: bad png"));
}

/// The pixel cap must reject on the HEADER, without allocating the pixel buffer —
/// that is the whole point of the guard. A tiny file whose IHDR declares enormous
/// dimensions would otherwise commit gigabytes.
///
/// The fixture needs IDAT and IEND as well as IHDR: a header-only file makes the
/// decoder fail with "unexpected end of file" BEFORE it reports dimensions, which
/// would pass a naive `is_err()` assertion while never exercising the cap at all.
#[test]
fn oversized_image_is_rejected_before_decode() {
    // 60000x60000 = 3.6e9 pixels, far over MAX_PIXELS. The image data is deliberately
    // nonsense: the guard must fire on the declared size before decode is attempted.
    let png = crafted_png(60_000, 60_000);
    let err = recognize_encoded(&png).expect_err("oversized image must be rejected");
    assert!(err.contains("pixel limit"), "unexpected error: {err}");
    // A size rejection is NOT a broken backend: it must not be classified as one,
    // or the UI would tell the user their machine cannot recognize text.
    assert!(!is_backend_unavailable(&err));
}

/// A page-sized image passes the cap and reaches the decoder — proving the guard
/// rejects on size rather than rejecting every crafted file.
#[test]
fn ordinary_page_size_passes_the_pixel_cap() {
    // 2550x3300 = 8.4 MP, a 300-dpi US-Letter page.
    let png = crafted_png(2550, 3300);
    let err = recognize_encoded(&png).expect_err("nonsense pixel data still fails to decode");
    assert!(
        !err.contains("pixel limit"),
        "a letter-sized page must not hit the cap: {err}"
    );
}

/// A minimal well-formed-enough PNG: signature + IHDR declaring `w`x`h` + an empty
/// IDAT + IEND. Enough structure for the header reader to report dimensions.
#[cfg(test)]
fn crafted_png(w: u32, h: u32) -> Vec<u8> {
    fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
        let mut typed = kind.to_vec();
        typed.extend_from_slice(data);
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        out.extend_from_slice(&typed);
        out.extend_from_slice(&crc32(&typed).to_be_bytes());
    }

    let mut png: Vec<u8> = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    let mut ihdr = Vec::new();
    ihdr.extend_from_slice(&w.to_be_bytes());
    ihdr.extend_from_slice(&h.to_be_bytes());
    ihdr.extend_from_slice(&[8, 2, 0, 0, 0]); // 8-bit truecolour, no interlace
    chunk(&mut png, b"IHDR", &ihdr);
    chunk(
        &mut png,
        b"IDAT",
        &[0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01],
    );
    chunk(&mut png, b"IEND", &[]);
    png
}

/// Minimal CRC-32 (IEEE) so the crafted IHDR chunk is well-formed.
#[cfg(test)]
fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &byte in data {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xedb8_8320 & mask);
        }
    }
    !crc
}

#[test]
fn undecodable_bytes_are_a_page_error_not_a_backend_error() {
    let err = recognize_encoded(b"not an image at all").expect_err("must reject");
    assert!(!is_backend_unavailable(&err), "got: {err}");
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use image::RgbImage;
    use objc2_core_foundation::{CGPoint, CGRect, CGSize};

    fn rect(x: f64, y: f64, w: f64, h: f64) -> CGRect {
        CGRect {
            origin: CGPoint { x, y },
            size: CGSize {
                width: w,
                height: h,
            },
        }
    }

    #[test]
    fn vision_lower_left_rect_flips_to_top_left() {
        // A band across the BOTTOM of the page in Vision's space (origin.y = 0.1)
        // must land near the BOTTOM in top-left space (y = 1 - (0.1 + 0.2) = 0.7).
        let r = vision::to_top_left(rect(0.25, 0.1, 0.5, 0.2));
        assert!((r.x - 0.25).abs() < 1e-6, "x preserved, got {}", r.x);
        assert!((r.y - 0.7).abs() < 1e-6, "y flipped, got {}", r.y);
        assert!((r.width - 0.5).abs() < 1e-6);
        assert!((r.height - 0.2).abs() < 1e-6);
    }

    #[test]
    fn vision_full_page_rect_is_identity() {
        let r = vision::to_top_left(rect(0.0, 0.0, 1.0, 1.0));
        assert_eq!((r.x, r.y, r.width, r.height), (0.0, 0.0, 1.0, 1.0));
    }

    #[test]
    fn vision_overscanned_rect_clips_without_shifting_visible_edges() {
        let r = vision::to_top_left(rect(-0.000605933, -0.02, 0.5928785, 1.04));
        assert_eq!((r.x, r.y, r.height), (0.0, 0.0, 1.0));
        assert!((r.width - 0.5922726).abs() < 1e-6);
    }

    #[test]
    fn large_page_is_downscaled_before_vision() {
        let page = RgbImage::new(2480, 3506);
        let prepared = vision::prepare_for_vision(&page);
        assert_eq!(prepared.dimensions(), (1273, 1800));
        assert!(prepared.width() <= vision::MAX_VISION_DIMENSION);
        assert!(prepared.height() <= vision::MAX_VISION_DIMENSION);
    }

    #[test]
    fn document_sized_page_keeps_native_pixels() {
        let page = RgbImage::new(1240, 1753);
        let prepared = vision::prepare_for_vision(&page);
        assert!(std::ptr::eq(prepared.as_ref(), &page));
    }

    /// The canary asset must decode AND be readable by Vision. This is the
    /// health check's own ground truth: if this fails, `vision_health` can no
    /// longer tell a broken Vision from a blank page.
    #[test]
    fn canary_asset_is_recognized() {
        if run_native_test_in_fresh_process("tests::macos::canary_asset_is_recognized") {
            return;
        }
        let bytes = include_bytes!("assets/vision_canary.png");
        let img = image::load_from_memory(bytes)
            .expect("canary PNG must decode")
            .into_rgb8();
        let lines = recognize(&img).expect("Vision must recognize the canary");
        assert!(!lines.is_empty(), "canary produced no lines");
        for line in &lines {
            let r = line.rect;
            assert!(
                r.x >= -0.01 && r.y >= -0.01 && r.width > 0.0 && r.height > 0.0,
                "rect out of range: {r:?}"
            );
            assert!(
                r.x + r.width <= 1.01 && r.y + r.height <= 1.01,
                "rect exceeds image: {r:?}"
            );
            assert!(
                line.confidence.is_some_and(|c| (0.0..=1.0).contains(&c)),
                "Vision must report confidence in 0..1, got {:?}",
                line.confidence
            );
        }
    }

    #[test]
    fn native_backend_is_available() {
        if run_native_test_in_fresh_process("tests::macos::native_backend_is_available") {
            return;
        }
        assert!(is_available(), "Vision must be usable on a supported macOS");
    }

    // Keep real Vision calls in fresh processes, matching Mac app ownership. Running
    // both in libtest's shared process recreates its retained-compute-operation fault.
    fn run_native_test_in_fresh_process(name: &str) -> bool {
        const CHILD: &str = "VIEWRIGHT_NATIVE_OCR_TEST_CHILD";
        if std::env::var(CHILD).as_deref() == Ok(name) {
            return false;
        }
        static NATIVE_TEST: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _permit = NATIVE_TEST
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let mut child =
            std::process::Command::new(std::env::current_exe().expect("test executable"))
                .args([name, "--exact", "--nocapture", "--test-threads=1"])
                .env(CHILD, name)
                .spawn()
                .expect("start isolated native test");
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(90);
        let status = loop {
            if let Some(status) = child.try_wait().expect("poll isolated native test") {
                break status;
            }
            if std::time::Instant::now() >= deadline {
                let _ = child.kill();
                let _ = child.wait();
                panic!("isolated native test exceeded 90s: {name}");
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        };
        assert!(status.success(), "isolated native test failed: {name}");
        true
    }

    // ---- performRequests error classification -------------------------------
    //
    // The adapter contract: only a VNErrorDomain capability code may carry the
    // `macos-vision-unavailable:` prefix (a cacheable "no OCR" verdict). Every
    // other error — transient Vision faults, request/input complaints, foreign
    // domains like XPC — must stay retryable or a one-off failure would be
    // remembered as "this machine has no OCR".

    use objc2_vision::{VNErrorCode, VNErrorDomain};

    fn vision_domain() -> String {
        // SAFETY: VNErrorDomain is a framework-provided immutable string constant.
        unsafe { VNErrorDomain }
            .expect("VNErrorDomain constant")
            .to_string()
    }

    fn class_of(code: VNErrorCode) -> vision::RequestErrorClass {
        vision::classify_request_error(&vision_domain(), code)
    }

    #[test]
    fn capability_errors_classify_as_unavailable() {
        for code in [
            VNErrorCode::NotImplemented,
            VNErrorCode::InvalidModel,
            VNErrorCode::UnsupportedRevision,
            VNErrorCode::DataUnavailable,
            VNErrorCode::UnsupportedRequest,
            VNErrorCode::UnsupportedComputeStage,
            VNErrorCode::UnsupportedComputeDevice,
        ] {
            assert_eq!(
                class_of(code),
                vision::RequestErrorClass::Unavailable,
                "capability code {code:?} must classify as Unavailable"
            );
        }
    }

    #[test]
    fn transient_vision_errors_stay_retryable() {
        for code in [
            VNErrorCode::RequestCancelled,
            VNErrorCode::OperationFailed,
            VNErrorCode::IOError,
            VNErrorCode::InternalError,
            VNErrorCode::OutOfMemory,
            VNErrorCode::UnknownError,
            VNErrorCode::InvalidOperation,
            VNErrorCode::InvalidImage,
            VNErrorCode::InvalidArgument,
            VNErrorCode::Timeout,
            VNErrorCode::TuriCoreErrorCode,
        ] {
            assert_eq!(
                class_of(code),
                vision::RequestErrorClass::Transient,
                "transient code {code:?} must NOT be remembered as unavailable"
            );
        }
    }

    #[test]
    fn foreign_error_domains_stay_retryable() {
        // XPC/Cocoa errors are how a sandboxed or restarting Vision service
        // presents — possibly persistent, possibly not, so unknown means retry.
        for domain in [
            "NSXPCConnectionErrorDomain",
            "NSCocoaErrorDomain",
            "com.apple.something.unknown",
        ] {
            assert_eq!(
                vision::classify_request_error(domain, VNErrorCode::UnsupportedRevision),
                vision::RequestErrorClass::Transient,
                "even a capability CODE in a foreign domain {domain} must not be \
                 treated as a Vision capability verdict"
            );
        }
    }

    // ---- health-check tri-state + failure-is-never-cached -------------------

    fn one_line(_: &image::RgbImage) -> Result<Vec<OcrLine>, String> {
        Ok(vec![OcrLine {
            text: "canary".to_string(),
            rect: OcrRect {
                x: 0.1,
                y: 0.1,
                width: 0.5,
                height: 0.1,
            },
            confidence: Some(0.99),
        }])
    }

    #[test]
    fn health_check_classifies_canary_outcomes() {
        use vision::HealthCheck;
        assert_eq!(vision::check_health(one_line), HealthCheck::Healthy);
        // Empty canary output: Vision ran but observed nothing — ambiguous, not
        // a definitive "no OCR" verdict.
        assert_eq!(vision::check_health(|_| Ok(vec![])), HealthCheck::Transient);
        // Capability-class failure: definitive, cacheable.
        assert_eq!(
            vision::check_health(|_| Err(format!(
                "{MACOS_VISION_UNAVAILABLE} revision unsupported"
            ))),
            HealthCheck::Unavailable
        );
        // Transient failure: recoverable — must not classify as unavailable.
        assert_eq!(
            vision::check_health(|_| Err("Vision performRequests failed: XPC hiccup".into())),
            HealthCheck::Transient
        );
    }

    #[test]
    fn failed_health_check_is_never_cached() {
        use std::sync::OnceLock;
        use vision::HealthCheck;
        static SLOT: OnceLock<()> = OnceLock::new();
        // A transient failure returns Transient AND leaves the slot empty, so
        // the very next check re-probes rather than remembering the failure.
        assert_eq!(
            vision::cached_health(&SLOT, |_| Ok(vec![])),
            HealthCheck::Transient
        );
        assert_eq!(
            vision::cached_health(&SLOT, one_line),
            HealthCheck::Healthy,
            "a failed check must not poison the next probe"
        );
        // Once healthy, the verdict IS cached — a blank page must not re-probe.
        assert_eq!(
            vision::cached_health(&SLOT, |_| Ok(vec![])),
            HealthCheck::Healthy,
            "proven-healthy stays cached so blank pages amortize the check"
        );
    }
}

#[cfg(windows)]
mod windows_tests {
    use super::*;

    #[test]
    fn word_rects_union_and_normalize() {
        // Two words on one line in a 200x100 bitmap: (10,20 30x10) and (50,18 40x14).
        // Union = left 10, top 18, right 90, bottom 32.
        let r = win_native::union_normalized(
            [(10.0, 20.0, 30.0, 10.0), (50.0, 18.0, 40.0, 14.0)],
            200.0,
            100.0,
        )
        .expect("two words must produce a rect");
        assert!((r.x - 0.05).abs() < 1e-6, "x got {}", r.x);
        assert!((r.y - 0.18).abs() < 1e-6, "y got {}", r.y);
        assert!((r.width - 0.4).abs() < 1e-6, "width got {}", r.width);
        assert!((r.height - 0.14).abs() < 1e-6, "height got {}", r.height);
    }

    /// Normalized rects are scale-invariant, which is what lets the oversize
    /// downscale in `recognize_with` need no separate un-scaling step.
    #[test]
    fn normalization_is_scale_invariant() {
        let full = win_native::union_normalized([(100.0, 200.0, 300.0, 100.0)], 2000.0, 1000.0)
            .expect("rect");
        let half = win_native::union_normalized([(50.0, 100.0, 150.0, 50.0)], 1000.0, 500.0)
            .expect("rect");
        assert!((full.x - half.x).abs() < 1e-6);
        assert!((full.y - half.y).abs() < 1e-6);
        assert!((full.width - half.width).abs() < 1e-6);
        assert!((full.height - half.height).abs() < 1e-6);
    }

    #[test]
    fn line_without_word_rects_has_no_rect() {
        assert!(win_native::union_normalized([], 100.0, 100.0).is_none());
    }

    /// Live-backend acceptance for the probe's tri-state contract: a supported
    /// host with an OCR language pack must probe `Ok(true)`. A missing pack
    /// would surface as `Ok(false)` — a stable verdict — while any operational
    /// failure surfaces as `Err` and stays retryable. The macOS counterpart is
    /// `native_backend_is_available`.
    #[test]
    fn native_backend_probes_available() {
        assert_eq!(
            probe_available(),
            Ok(true),
            "Windows.Media.Ocr must be usable on a supported Windows host"
        );
    }
}
