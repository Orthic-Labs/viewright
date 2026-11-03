//! Real-app QA of the image viewer, replacing the deleted browser-style `qa-image-viewer` journey:
//! launches the `qa-native` ViewRight hidden with a PNG generated here (a non-square 16x8 image, so
//! a rotation is visible as a swap of its painted width and height) and drives the viewer's own
//! toolbar with real clicks.
//!
//! * `image_viewer_shows_the_png`: the viewer mounts, the image decodes at the file's real size and
//!   is painted inside the stage.
//! * `image_zoom_controls_change_the_painted_size`: Actual size, Zoom in, Fit and Zoom out change
//!   the painted size as the controls say (zoom in grows it, fit never upscales past the image).
//! * `image_rotate_controls_turn_the_image`: Rotate right/left turn the stage (painted width and
//!   height swap at 90 degrees) and rotating back returns it to 0 degrees.
//!
//! The viewer is `@rightkit/media-ui` (`node_modules/@rightkit/media-ui/dist/image`), so its
//! selectors come from that package's rendered markup, not from `src`.
//!
//! DROPPED: Save As through the real dialog. rightkit-qa 0.10.0's `Control` drives the page and
//! synthetic input only; it has no native file-dialog API, so the dialog cannot be answered. The
//! old journey also drove the zoom select by typing digits into a focused `<select>`; that is a
//! native control keystroke path that is not reproduced here (zoom is asserted through the buttons).
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "image_viewer",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), img: (() => { const i = document.querySelector('[data-vr-pane-state="active"] img.rk-iv-img'); if (!i) return null; const r = i.getBoundingClientRect(); return {complete: i.complete, natural: [i.naturalWidth, i.naturalHeight], painted: [r.width, r.height]}; })(), transform: document.querySelector('[data-vr-pane-state="active"] .rk-iv-canvas-box')?.style.transform ?? null, zoom: document.querySelector('select[aria-label="Zoom percent"]')?.value ?? null, alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
    ),
};

fn fail(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, detail: &str) -> ! {
    FAIL.fail(ctl, ws, sc, what, detail)
}

const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};

/// The journeys of this file share one app/QA home, so they run one at a time.
static SERIAL: Mutex<()> = Mutex::new(());

fn serial() -> MutexGuard<'static, ()> {
    SERIAL.lock().unwrap_or_else(|e| e.into_inner())
}

// UNVERIFIED: the selectors below are not in `src`; they come from the vendored
// `@rightkit/media-ui` image viewer (dist/image/ImageViewerStage.js, ImageViewerToolbar.js, toolbar.js).
const IMAGE: &str = "[data-vr-pane-state=\"active\"] img.rk-iv-img";
const STAGE: &str = "[data-vr-pane-state=\"active\"] [data-rk-image-stage]";
const CANVAS_BOX: &str = "[data-vr-pane-state=\"active\"] .rk-iv-canvas-box";
const ZOOM_SELECT: &str = "select[aria-label=\"Zoom percent\"]";
const ZOOM_IN: &str = "button[aria-label=\"Zoom in\"]";
const ZOOM_OUT: &str = "button[aria-label=\"Zoom out\"]";
const ACTUAL: &str = "button[aria-label=\"Actual size\"]";
const FIT: &str = "button[aria-label=\"Fit to window\"]";
const ROTATE_RIGHT: &str = "button[aria-label=\"Rotate right\"]";
const ROTATE_LEFT: &str = "button[aria-label=\"Rotate left\"]";

const WIDTH: u32 = 16;
const HEIGHT: u32 = 8;

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &b in bytes {
        crc ^= u32::from(b);
        for _ in 0..8 {
            crc = if crc & 1 == 1 {
                (crc >> 1) ^ 0xedb8_8320
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

/// A valid WIDTH x HEIGHT RGB PNG (stored deflate block, no compression) with a diagonal gradient,
/// so no fixture or image crate is needed.
fn png() -> Vec<u8> {
    fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        let mut body = kind.to_vec();
        body.extend_from_slice(data);
        out.extend_from_slice(&body);
        out.extend_from_slice(&crc32(&body).to_be_bytes());
    }
    let mut raw = Vec::new();
    for y in 0..HEIGHT {
        raw.push(0u8); // filter type: none
        for x in 0..WIDTH {
            raw.extend_from_slice(&[(x * 16) as u8, (y * 32) as u8, 160]);
        }
    }
    let (mut a, mut b) = (1u32, 0u32);
    for &byte in &raw {
        a = (a + u32::from(byte)) % 65521;
        b = (b + a) % 65521;
    }
    let mut zlib = vec![0x78, 0x01, 0x01];
    zlib.extend_from_slice(&(raw.len() as u16).to_le_bytes());
    zlib.extend_from_slice(&(!(raw.len() as u16)).to_le_bytes());
    zlib.extend_from_slice(&raw);
    zlib.extend_from_slice(&((b << 16) | a).to_be_bytes());
    let mut ihdr = Vec::new();
    ihdr.extend_from_slice(&WIDTH.to_be_bytes());
    ihdr.extend_from_slice(&HEIGHT.to_be_bytes());
    ihdr.extend_from_slice(&[8, 2, 0, 0, 0]); // 8 bit, truecolor, deflate, no filter, no interlace
    let mut out = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    chunk(&mut out, b"IHDR", &ihdr);
    chunk(&mut out, b"IDAT", &zlib);
    chunk(&mut out, b"IEND", &[]);
    out
}

/// Launches with `docs/pic.png`, waits until the image is decoded in the active pane and warms the
/// stage up with one click (the first click into a hidden WebView2 can be spent on activating the
/// surface, and a rotate must not be repeated, so the toolbar buttons get a single click each).
fn start(sc: &Scenario) -> (QaWorkspace, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let path = docs.join("pic.png");
    std::fs::write(&path, png()).expect("write pic.png");
    let ctl = qa_launch(&FAIL, &ws, sc, &path);
    ctl.wait_eval(
        &active_tab_ends_with("/docs/pic.png"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "pic.png tab selected", &e.0));
    ctl.wait_eval(
        &format!(
            "return (() => {{ const i = document.querySelector({}); return !!i && i.complete && i.naturalWidth > 0; }})()",
            json!(IMAGE)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "pic.png decoded in the active pane", &e.0));
    ctl.click_selector(STAGE)
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "warm up the stage", &e.0));
    (ws, ctl)
}

/// The image's painted `[width, height]` in CSS px (transforms included).
fn painted(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) -> (f64, f64) {
    let v = ctl
        .eval(&format!(
            "const r = document.querySelector({}).getBoundingClientRect(); return [r.width, r.height]",
            json!(IMAGE)
        ))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "read the painted size", &e.0));
    (v[0].as_f64().unwrap_or(0.0), v[1].as_f64().unwrap_or(0.0))
}

/// Clicks `button` once with a real click (the toolbar acts on mouse down).
fn press(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, button: &str) {
    ctl.click_selector(button)
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("click {button}"), &e.0));
}

/// Waits until the painted width satisfies `cond` (a JS expression over `w`, the painted width) and
/// returns the painted size then.
fn wait_width(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    cond: &str,
) -> (f64, f64) {
    let js = format!(
        "return (() => {{ const w = document.querySelector({}).getBoundingClientRect().width; return {cond}; }})()",
        json!(IMAGE)
    );
    ctl.wait_eval(&js, Duration::from_secs(20))
        .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
    painted(ctl, ws, sc)
}

/// The `rotate(...)` angle in degrees of the stage's inline transform.
fn rotation(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) -> f64 {
    ctl.eval(&format!(
        "const m = /rotate\\((-?[0-9.]+)deg\\)/.exec(document.querySelector({})?.style.transform ?? ''); return m ? Number(m[1]) : null",
        json!(CANVAS_BOX)
    ))
    .unwrap_or_else(|e| fail(ctl, ws, sc, "read the stage rotation", &e.0))
    .as_f64()
    .unwrap_or(f64::NAN)
}

fn near(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1.0
}

fn shows(h: &Harness) {
    h.scenario(
        "image viewer decodes the png at its real size and paints it inside the stage",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, mut ctl) = start(sc);
            let natural = ctl
                .eval(&format!(
                    "const i = document.querySelector({}); return [i.naturalWidth, i.naturalHeight]",
                    json!(IMAGE)
                ))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read the natural size", &e.0));
            if natural != json!([WIDTH, HEIGHT]) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "natural size is the generated file's",
                    &format!("expected [{WIDTH}, {HEIGHT}], got {natural}"),
                );
            }
            let inside = ctl
                .eval(&format!(
                    "const i = document.querySelector({img}).getBoundingClientRect(); \
                     const s = document.querySelector({stage}).getBoundingClientRect(); \
                     return i.width > 0 && i.height > 0 && i.left >= s.left - 1 && i.right <= s.right + 1 \
                     && i.top >= s.top - 1 && i.bottom <= s.bottom + 1",
                    img = json!(IMAGE),
                    stage = json!(STAGE),
                ))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "image inside the stage", &e.0));
            if inside != json!(true) {
                fail(&ctl, &ws, sc, "image is painted inside the stage", "outside or empty");
            }
            let alerts = ctl
                .eval("return document.querySelectorAll('[role=\"alert\"]').length")
                .unwrap_or_default();
            if alerts != json!(0) {
                fail(&ctl, &ws, sc, "no alert after opening", &format!("{alerts}"));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn zoom(h: &Harness) {
    h.scenario(
        "image zoom controls change the painted size and fit never upscales",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, mut ctl) = start(sc);

            // Actual size: the select reads 100 and the painted width is the image's own.
            press(&ctl, &ws, sc, ACTUAL);
            ctl.wait_eval(
                &format!(
                    "return document.querySelector({})?.value === '100'",
                    json!(ZOOM_SELECT)
                ),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "Actual size sets the zoom select to 100",
                    &e.0,
                )
            });
            let (actual_w, _) = wait_width(
                &ctl,
                &ws,
                sc,
                "Actual size paints the natural width",
                &format!("Math.abs(w - {WIDTH}) <= 1"),
            );

            // Zoom in twice: strictly larger, and the select moved off 100.
            press(&ctl, &ws, sc, ZOOM_IN);
            let (once_w, _) = wait_width(
                &ctl,
                &ws,
                sc,
                "Zoom in enlarges the image",
                &format!("w > {actual_w} + 1"),
            );
            press(&ctl, &ws, sc, ZOOM_IN);
            let (twice_w, _) = wait_width(
                &ctl,
                &ws,
                sc,
                "a second Zoom in enlarges it again",
                &format!("w > {once_w} + 1"),
            );
            let select = ctl
                .eval(&format!(
                    "return document.querySelector({})?.value ?? null",
                    json!(ZOOM_SELECT)
                ))
                .unwrap_or_default();
            if select == json!("100") {
                fail(&ctl, &ws, sc, "zoom select follows Zoom in", "still 100");
            }

            // Fit from the zoomed-in state: it comes back to at most the natural size and the Fit
            // button reads pressed.
            press(&ctl, &ws, sc, FIT);
            let (fit_w, fit_h) = wait_width(
                &ctl,
                &ws,
                sc,
                "Fit shrinks the zoomed image back",
                &format!("w < {twice_w} - 1"),
            );
            if fit_w > f64::from(WIDTH) + 0.5 || fit_h > f64::from(HEIGHT) + 0.5 {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "Fit never upscales past the image",
                    &format!("painted {fit_w} x {fit_h}"),
                );
            }
            let pressed = ctl
                .eval(&format!(
                    "return document.querySelector({})?.getAttribute('aria-pressed')",
                    json!(FIT)
                ))
                .unwrap_or_default();
            if pressed != json!("true") {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "Fit button reads pressed",
                    &format!("{pressed}"),
                );
            }

            // Zoom out from fit: strictly smaller than the fitted image.
            press(&ctl, &ws, sc, ZOOM_OUT);
            wait_width(
                &ctl,
                &ws,
                sc,
                "Zoom out shrinks the image",
                &format!("w < {fit_w} - 1"),
            );
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn rotate(h: &Harness) {
    h.scenario(
        "image rotate controls turn the stage and rotating back returns it",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, mut ctl) = start(sc);
            // Actual size, so a rotation keeps the zoom and the painted box is the image's.
            press(&ctl, &ws, sc, ACTUAL);
            let (w0, h0) = wait_width(
                &ctl,
                &ws,
                sc,
                "Actual size paints the natural width",
                &format!("Math.abs(w - {WIDTH}) <= 1"),
            );
            if !near(w0, f64::from(WIDTH)) || !near(h0, f64::from(HEIGHT)) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "unrotated image is landscape",
                    &format!("{w0} x {h0}"),
                );
            }

            // Right: 90 degrees, width and height swap.
            press(&ctl, &ws, sc, ROTATE_RIGHT);
            let (w1, h1) = wait_width(
                &ctl,
                &ws,
                sc,
                "Rotate right swaps the painted size",
                &format!("Math.abs(w - {HEIGHT}) <= 1"),
            );
            let angle = rotation(&ctl, &ws, sc);
            if angle != 90.0 || !near(h1, f64::from(WIDTH)) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "one Rotate right is 90 degrees",
                    &format!("angle {angle}, painted {w1} x {h1}"),
                );
            }

            // Right again: 180 degrees, landscape again.
            press(&ctl, &ws, sc, ROTATE_RIGHT);
            wait_width(
                &ctl,
                &ws,
                sc,
                "a second Rotate right is landscape again",
                &format!("Math.abs(w - {WIDTH}) <= 1"),
            );
            let angle = rotation(&ctl, &ws, sc);
            if angle != 180.0 {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "two Rotate right is 180 degrees",
                    &format!("{angle}"),
                );
            }

            // Left from 180: back to 90, portrait.
            press(&ctl, &ws, sc, ROTATE_LEFT);
            wait_width(
                &ctl,
                &ws,
                sc,
                "Rotate left from 180 is portrait",
                &format!("Math.abs(w - {HEIGHT}) <= 1"),
            );
            let angle = rotation(&ctl, &ws, sc);
            if angle != 90.0 {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "Rotate left from 180 is 90 degrees",
                    &format!("{angle}"),
                );
            }

            // Left again: back to 0 degrees and landscape. (The Reset button is not used: with
            // edits present it raises a native `window.confirm` that a hidden journey cannot answer.)
            press(&ctl, &ws, sc, ROTATE_LEFT);
            let (wr, hr) = wait_width(
                &ctl,
                &ws,
                sc,
                "Rotate left from 90 is landscape",
                &format!("Math.abs(w - {WIDTH}) <= 1"),
            );
            let angle = rotation(&ctl, &ws, sc);
            if angle != 0.0 || !near(hr, f64::from(HEIGHT)) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "Rotate left from 90 is 0 degrees",
                    &format!("angle {angle}, painted {wr} x {hr}"),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn image_viewer_shows_the_png() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    shows(&h);
}

#[test]
fn image_zoom_controls_change_the_painted_size() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    zoom(&h);
}

#[test]
fn image_rotate_controls_turn_the_image() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    rotate(&h);
}
