//! Real-app QA of the image viewer's keyboard focus, brightness edit, Save, reopen and dirty close
//! (issues #356, #228, #172 and the image part of #246).
//!
//! * `image_controls_show_a_focus_ring_by_keyboard`: Tab from the page's top reaches the image viewer,
//!   then every enabled control in its capsule and stage is walked in Tab order, and each one holds
//!   keyboard focus with the copper ring (`box-shadow` `var(--copper)`, document-workspace
//!   `styles/index.css`) computed on it. Undo and Redo are disabled before an edit, so they are
//!   asserted disabled here.
//! * `image_tool_panels_show_a_focus_ring_by_keyboard`: Crop, Add text and Export size are opened
//!   with Enter on their capsule buttons, and every enabled control of each panel is walked the same way.
//! * `image_brightness_save_and_reopen`: dragging the brightness slider raises its value and marks the
//!   image dirty; Save (Cmd/Ctrl+S) writes the file in place; the saved PNG is still 16x8 and every pixel
//!   is the original brightened only (no channel darkened, alpha kept, the red gradient keeps its
//!   direction); reopening shows the saved file and leaves its bytes alone.
//! * `image_dirty_close_asks_before_discarding`: an edited image asks "Save changes?" on close; Cancel
//!   keeps the tab and its edit; "Don't save" closes it and the file stays byte-identical.
//!
//! NOT DRIVEN: Save As (`save_file_dialog` opens a native save dialog, and rightkit-qa 0.10.29 has no
//! file-dialog API) and the Paint handoff (`Edit image externally…` starts another application). Both
//! stay open on the issues until a driver can answer native dialogs or open external apps.
//!
//! Waiting uses the driver's condition waits. Tab presses are checked against the page's own focus
//! state (`focusin` counter and `document.activeElement`), not against fixed delays.
//!
//! Same launch, evidence and Windows workarounds as tests/image_viewer.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::{json, Value};

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "image_save_focus",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), dirty: !!document.querySelector('[data-vr-tab-dirty-indicator]'), dialog: document.querySelector('[role="alertdialog"]')?.getAttribute('aria-label') ?? null, focused: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName ?? null, alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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
/// Command modifier used by the app's shortcuts: Cmd on macOS, Ctrl on Windows.
const MOD: &str = if cfg!(windows) { "ctrl" } else { "cmd" };

const IMAGE: &str = "[data-vr-pane-state=\"active\"] img.rk-iv-img";
const DIRTY: &str = "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";
const CLOSE_PROMPT: &str = "[role=\"alertdialog\"][aria-label=\"Save changes?\"]";
const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];

const WIDTH: u32 = 16;
const HEIGHT: u32 = 8;

/// Every control of the capsule and the stage that is enabled before any edit (Undo and Redo are
/// disabled until an edit, so they are not in this list). Labels come from `TBtn` (`aria-label` is the
/// `title`) in `media-ui/src/image/ImageViewerToolbar.tsx`, the zoom select's `aria-label`, and the
/// stage's `rk-iv-stage` class (`ImageViewerStage.tsx`).
const CAPSULE_CONTROLS: &[&str] = &[
    "Fit to window",
    "Actual size",
    "Crop",
    "Adjust",
    "Add text",
    "Export size",
    "Reset edits and view",
    "Zoom out",
    "Zoom percent",
    "Zoom in",
    "Rotate left",
    "Rotate right",
    "Flip horizontal",
    "Flip vertical",
    "image stage",
];

/// The image viewer's tab stops in DOM order: enabled, tabbable, rendered controls inside its host,
/// each with a readable label. Panels come before the capsule in the DOM, as they do on screen.
const ITEMS_JS: &str = "const host = document.querySelector('[data-vr-image-host]'); \
    const items = host ? [...host.querySelectorAll('button, select, input, textarea, [tabindex]')].filter((el) => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0) : []; \
    const labelOf = (el) => { const lab = el.closest('label'); const name = lab ? lab.querySelector('.rk-iv-slider-label') : null; return el.getAttribute('aria-label') || el.getAttribute('title') || (name ? name.textContent.trim() : '') || (el.classList.contains('rk-iv-stage') ? 'image stage' : '') || (lab ? lab.textContent.trim() : '') || el.tagName.toLowerCase(); };";

/// The `focusin` counter: installed once in the page, it moves whenever keyboard focus moves.
const FOCUS_PROBE: &str = "if (window.__vrqaFocusSeq === undefined) { window.__vrqaFocusSeq = 0; document.addEventListener('focusin', () => { window.__vrqaFocusSeq += 1; }, true); } return window.__vrqaFocusSeq;";

/// True when the focused control shows the keyboard focus ring: `:focus-visible`, and a box-shadow in
/// `--copper` (#0c6aa5 = 12, 106, 165) with a 2px spread. The stage uses an inset ring of the same shape.
const RING_JS: &str = "return (() => { const el = document.activeElement; if (!el || !el.matches(':focus-visible')) return false; const shadow = getComputedStyle(el).boxShadow; return shadow.includes('12, 106, 165') && shadow.includes('2px'); })();";

const UNDO_REDO_DISABLED: &str = "return (() => { const u = document.querySelector('[data-vr-image-host] button[aria-label=\"Undo last edit\"]'); const r = document.querySelector('[data-vr-image-host] button[aria-label=\"Redo edit\"]'); return !!u && u.disabled && !!r && r.disabled; })();";

const UNDO_ENABLED: &str = "return (() => { const b = document.querySelector('[data-vr-image-host] button[aria-label=\"Undo last edit\"]'); return !!b && !b.disabled; })();";

/// JS (function body) that finds the Adjust panel's brightness slider label and then runs `body`.
fn brightness_js(body: &str) -> String {
    format!(
        "return (() => {{ const lab = [...document.querySelectorAll('[data-vr-image-host] label.rk-iv-slider')].find((l) => (l.querySelector('.rk-iv-slider-label')?.textContent ?? '').trim() === 'brightness'); {body} }})();"
    )
}

/// Same CRC-32 and stored-deflate PNG writer as tests/image_viewer.rs (no fixture or image crate).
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

/// The generated image's pixel at (x, y): red grows with x, green with y, blue is fixed.
fn original_pixel(x: i64, y: i64) -> [i64; 3] {
    [x * 16, y * 32, 160]
}

/// A valid WIDTH x HEIGHT RGB PNG with the gradient from `original_pixel`.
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
            let [r, g, b] = original_pixel(i64::from(x), i64::from(y));
            raw.extend_from_slice(&[r as u8, g as u8, b as u8]);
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
    let mut out = PNG_SIGNATURE.to_vec();
    chunk(&mut out, b"IHDR", &ihdr);
    chunk(&mut out, b"IDAT", &zlib);
    chunk(&mut out, b"IEND", &[]);
    out
}

/// Standard base64 (RFC 4648) so the saved bytes can be passed to the page as a data URL.
fn base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = u32::from(chunk[0]);
        let b1 = u32::from(*chunk.get(1).unwrap_or(&0));
        let b2 = u32::from(*chunk.get(2).unwrap_or(&0));
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

/// Writes `docs/pic.png` with `bytes`, launches with it open and returns once it is decoded in the
/// active pane. The stage is not clicked: keyboard focus must come from Tab alone.
fn start(sc: &Scenario, bytes: &[u8]) -> (QaWorkspace, PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let path = docs.join("pic.png");
    std::fs::write(&path, bytes).expect("write pic.png");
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
    (ws, path, ctl)
}

/// The current Tab-order state: the labels of the viewer's tab stops and the index of the focused one
/// (-1 when focus is outside the viewer).
fn tab_state(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str) -> Value {
    let js = format!(
        "return (() => {{ {items} return {{labels: items.map(labelOf), active: items.indexOf(document.activeElement)}}; }})();",
        items = ITEMS_JS
    );
    ctl.eval(&js)
        .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0))
}

fn labels_of(state: &Value) -> Vec<String> {
    state["labels"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|v| v.as_str().unwrap_or_default().to_string())
                .collect()
        })
        .unwrap_or_default()
}

fn active_index(state: &Value) -> i64 {
    state["active"].as_i64().unwrap_or(-1)
}

fn focus_seq(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str) -> i64 {
    ctl.eval(FOCUS_PROBE)
        .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0))
        .as_i64()
        .unwrap_or(0)
}

/// Sends one Tab or Shift+Tab and waits for the page to report a focus move. A wait that times out
/// is not an error here: the caller reads where focus is and fails if it did not move as needed.
fn press_tab(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, key: &str) {
    let before = focus_seq(ctl, ws, sc, what);
    ctl.key(key)
        .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
    let _ = ctl.wait_eval(
        &format!("return (window.__vrqaFocusSeq || 0) > {before}"),
        Duration::from_secs(2),
    );
}

/// Tab (or Shift+Tab) until the control at `target` holds focus, within `max_steps` presses.
fn focus_item(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    label: &str,
    target: usize,
    max_steps: usize,
) {
    for _ in 0..max_steps {
        let active = active_index(&tab_state(ctl, ws, sc, label));
        if active == target as i64 {
            return;
        }
        let key = if active > target as i64 {
            "shift+tab"
        } else {
            "tab"
        };
        press_tab(ctl, ws, sc, label, key);
    }
    fail(
        ctl,
        ws,
        sc,
        label,
        "Tab never moved keyboard focus to this control",
    );
}

/// Presses Tab from the top of the page until focus enters the image viewer.
fn reach_viewer(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.eval("if (document.activeElement && document.activeElement !== document.body) { document.activeElement.blur(); } return true;")
        .unwrap_or_else(|e| fail(ctl, ws, sc, "clear focus before Tab", &e.0));
    for _ in 0..120 {
        if active_index(&tab_state(ctl, ws, sc, "reach the image viewer")) >= 0 {
            return;
        }
        press_tab(ctl, ws, sc, "reach the image viewer by Tab", "tab");
    }
    fail(
        ctl,
        ws,
        sc,
        "reach the image viewer by Tab",
        "focus never entered the image viewer in 120 Tab presses",
    );
}

/// Walks every tab stop of the viewer in order by keyboard and checks the focus ring on each one.
/// Returns the labels walked.
fn walk(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str) -> Vec<String> {
    let labels = labels_of(&tab_state(ctl, ws, sc, what));
    if labels.is_empty() {
        fail(ctl, ws, sc, what, "the image viewer has no tab stops");
    }
    for (i, label) in labels.iter().enumerate() {
        focus_item(ctl, ws, sc, label, i, labels.len() + 8);
        ctl.wait_eval(RING_JS, Duration::from_secs(3))
            .unwrap_or_else(|e| {
                fail(
                    ctl,
                    ws,
                    sc,
                    &format!("{what}: focus ring on {label}"),
                    &format!("no copper focus ring: {}", e.0),
                )
            });
    }
    labels
}

fn require(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    labels: &[String],
    wanted: &[&str],
) {
    for w in wanted {
        if !labels.iter().any(|l| l.as_str() == *w) {
            fail(
                ctl,
                ws,
                sc,
                what,
                &format!("no control labelled {w:?} among {labels:?}"),
            );
        }
    }
}

/// Opens a capsule tool with Enter on its button (keyboard activation) and waits until it reads pressed.
fn open_tool(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, label: &str) {
    let labels = labels_of(&tab_state(ctl, ws, sc, label));
    // The capsule comes after any open tool panel in the DOM, so the last match is the capsule's button.
    let target = labels
        .iter()
        .rposition(|l| l.as_str() == label)
        .unwrap_or_else(|| {
            fail(
                ctl,
                ws,
                sc,
                label,
                &format!("no capsule control {label:?} among {labels:?}"),
            )
        });
    focus_item(ctl, ws, sc, label, target, labels.len() + 8);
    ctl.key("enter")
        .unwrap_or_else(|e| fail(ctl, ws, sc, label, &e.0));
    let pressed = format!(
        "return (() => {{ const b = [...document.querySelectorAll('[data-vr-image-host] button')].filter((x) => x.getAttribute('aria-label') === {}).pop(); return !!b && b.getAttribute('aria-pressed') === 'true'; }})()",
        json!(label)
    );
    ctl.wait_eval(&pressed, Duration::from_secs(10))
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("{label} tool opens"), &e.0));
}

/// Drags the brightness slider from its middle to 90% of its track with real pointer events and waits
/// until the slider reads above its default of 100.
fn drag_brightness(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let track = ctl
        .wait_eval(
            &brightness_js(
                "const input = lab ? lab.querySelector('input[type=\"range\"]') : null; \
                 if (!input) return null; const r = input.getBoundingClientRect(); \
                 if (r.width <= 0 || r.height <= 0) return null; \
                 return [r.left + r.width * 0.5, r.top + r.height / 2, r.left + r.width * 0.9];",
            ),
            Duration::from_secs(20),
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, "brightness slider is on screen", &e.0));
    let y = track[1].as_f64().unwrap_or(0.0);
    let from = (track[0].as_f64().unwrap_or(0.0), y);
    let to = (track[2].as_f64().unwrap_or(0.0), y);
    ctl.drag(from, to, 12)
        .unwrap_or_else(|e| fail(ctl, ws, sc, "drag the brightness slider", &e.0));
    ctl.wait_eval(
        &brightness_js(
            "const n = Number(lab ? lab.querySelector('.rk-iv-slider-value')?.textContent.trim() : NaN); \
             return Number.isFinite(n) && n > 100 ? n : null;",
        ),
        Duration::from_secs(10),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "the drag raises brightness above 100", &e.0));
}

/// Opens Adjust, drags brightness and waits for the edit to mark the image dirty and enable Undo.
fn brightness_edit(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    open_tool(ctl, ws, sc, "Adjust");
    drag_brightness(ctl, ws, sc);
    ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(30))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                "the brightness drag marks the image dirty",
                &e.0,
            )
        });
    ctl.wait_eval(UNDO_ENABLED, Duration::from_secs(10))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "the brightness drag enables Undo", &e.0));
}

/// Saves in place with the platform shortcut and waits until the file on disk holds a new PNG and the
/// dirty mark clears. Returns the bytes written.
fn save_in_place(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    original: &[u8],
) -> Vec<u8> {
    ctl.key(&format!("{MOD}+s"))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "Save shortcut", &e.0));
    let deadline = Instant::now() + Duration::from_secs(60);
    let saved = loop {
        if let Ok(bytes) = std::fs::read(path) {
            if bytes != original && bytes.starts_with(&PNG_SIGNATURE) {
                break bytes;
            }
        }
        if Instant::now() > deadline {
            fail(
                ctl,
                ws,
                sc,
                "Save writes the edited png in place",
                "the file on disk is unchanged 60s after Save",
            );
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    ctl.wait_eval(&format!("return !({DIRTY})"), Duration::from_secs(30))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "Save clears the dirty mark", &e.0));
    saved
}

/// Loads `bytes` as a data URL in the page and returns its width, height and RGBA values.
fn decode_pixels(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    bytes: &[u8],
) -> (i64, i64, Vec<i64>) {
    let src = format!("data:image/png;base64,{}", base64(bytes));
    ctl.eval(&format!(
        "window.__vrqaPixelProbe = new Image(); window.__vrqaPixelProbe.src = {}; return true;",
        json!(src)
    ))
    .unwrap_or_else(|e| fail(ctl, ws, sc, "load the saved png for pixel reading", &e.0));
    ctl.wait_eval(
        "return !!window.__vrqaPixelProbe && window.__vrqaPixelProbe.complete && window.__vrqaPixelProbe.naturalWidth > 0;",
        Duration::from_secs(20),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "the saved png decodes", &e.0));
    let v = ctl
        .eval(
            "return (() => { const i = window.__vrqaPixelProbe; const c = document.createElement('canvas'); \
             c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); \
             g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; \
             return {w: c.width, h: c.height, px: Array.from(d)}; })()",
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, "read the saved png's pixels", &e.0));
    let w = v["w"].as_i64().unwrap_or(0);
    let h = v["h"].as_i64().unwrap_or(0);
    let px: Vec<i64> = v["px"]
        .as_array()
        .map(|a| a.iter().map(|n| n.as_i64().unwrap_or(-1)).collect())
        .unwrap_or_default();
    (w, h, px)
}

/// The saved image must be the original with brightness raised and nothing else: same size, opaque,
/// no channel darker than the original (one level of rounding allowed), at least one channel visibly
/// brighter, and the red gradient still rising left to right (no flip or crop).
fn check_brightened_only(w: i64, h: i64, px: &[i64]) -> Result<(), String> {
    if (w, h) != (i64::from(WIDTH), i64::from(HEIGHT)) {
        return Err(format!("painted {w} x {h}, expected {WIDTH} x {HEIGHT}"));
    }
    if px.len() != (w * h * 4) as usize {
        return Err(format!("{} channel values for {w} x {h}", px.len()));
    }
    let mut brighter = false;
    for y in 0..h {
        for x in 0..w {
            let i = ((y * w + x) * 4) as usize;
            let orig = original_pixel(x, y);
            if px[i + 3] != 255 {
                return Err(format!("alpha {} at {x},{y}", px[i + 3]));
            }
            for c in 0..3usize {
                let v = px[i + c];
                if v < orig[c] - 1 {
                    return Err(format!(
                        "channel {c} darkened at {x},{y}: {v} < {}",
                        orig[c]
                    ));
                }
                if v >= orig[c] + 8 {
                    brighter = true;
                }
            }
            if x > 0 {
                let prev = px[((y * w + x - 1) * 4) as usize];
                if px[i] + 1 < prev {
                    return Err(format!("red gradient reversed at {x},{y}"));
                }
            }
        }
    }
    if !brighter {
        return Err("no channel is brighter than the original".into());
    }
    Ok(())
}

fn wait_no_tab(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, suffix: &str) {
    ctl.wait_eval(
        &format!(
            "return ![...document.querySelectorAll('[data-vr-tab-path]')].some((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/').endsWith({}))",
            json!(suffix)
        ),
        Duration::from_secs(30),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
}

fn controls(h: &Harness) {
    h.scenario(
        "every image viewer control is reached by Tab and shows the copper focus ring",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _path, mut ctl) = start(sc, &png());
            reach_viewer(&ctl, &ws, sc);
            let labels = walk(&ctl, &ws, sc, "image viewer controls");
            require(
                &ctl,
                &ws,
                sc,
                "image viewer controls",
                &labels,
                CAPSULE_CONTROLS,
            );
            let disabled = ctl
                .eval(UNDO_REDO_DISABLED)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read Undo and Redo", &e.0));
            if disabled != json!(true) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "Undo and Redo are disabled before any edit",
                    &format!("{disabled}"),
                );
            }
            open_tool(&ctl, &ws, sc, "Adjust");
            let panel = walk(&ctl, &ws, sc, "adjust panel");
            require(
                &ctl,
                &ws,
                sc,
                "adjust panel",
                &panel,
                &["brightness", "contrast"],
            );
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn tool_panels(h: &Harness) {
    h.scenario(
        "the crop, text and export size panels show the copper focus ring on every enabled control",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _path, mut ctl) = start(sc, &png());
            reach_viewer(&ctl, &ws, sc);
            open_tool(&ctl, &ws, sc, "Crop");
            let crop = walk(&ctl, &ws, sc, "crop panel");
            require(
                &ctl,
                &ws,
                sc,
                "crop panel",
                &crop,
                &["Apply crop", "Cancel crop", "Clear crop"],
            );
            open_tool(&ctl, &ws, sc, "Add text");
            walk(&ctl, &ws, sc, "text panel");
            open_tool(&ctl, &ws, sc, "Export size");
            walk(&ctl, &ws, sc, "export size panel");
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn save_reopen(h: &Harness) {
    h.scenario(
        "a brightness drag saves in place, only the brightness changes, and reopening shows the saved file",
        "fast",
        &[PLATFORM],
        |sc| {
            let original = png();
            let (ws, path, mut ctl) = start(sc, &original);
            reach_viewer(&ctl, &ws, sc);
            brightness_edit(&ctl, &ws, sc);
            let labels = walk(&ctl, &ws, sc, "edited image viewer controls");
            require(&ctl, &ws, sc, "edited image viewer controls", &labels, &["Undo last edit"]);

            let saved = save_in_place(&ctl, &ws, sc, &path, &original);
            if !saved.starts_with(&PNG_SIGNATURE) {
                fail(&ctl, &ws, sc, "saved file is a png", "signature mismatch");
            }
            let (w, h, px) = decode_pixels(&ctl, &ws, sc, &saved);
            check_brightened_only(w, h, &px).unwrap_or_else(|e| {
                fail(&ctl, &ws, sc, "the saved png is the original brightened only", &e)
            });
            let _ = ctl.stop();

            // Reopen the same file on the same QA home.
            ctl = qa_launch(&FAIL, &ws, sc, &path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/pic.png"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "pic.png tab selected after reopen", &e.0));
            ctl.wait_eval(
                &format!(
                    "return (() => {{ const i = document.querySelector({}); return !!i && i.complete && i.naturalWidth > 0; }})()",
                    json!(IMAGE)
                ),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "reopened image decoded", &e.0));
            let size = ctl
                .eval(&format!(
                    "const i = document.querySelector({}); return [i.naturalWidth, i.naturalHeight];",
                    json!(IMAGE)
                ))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read the reopened size", &e.0));
            if size != json!([WIDTH, HEIGHT]) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "reopened image is the saved 16x8 file",
                    &format!("{size}"),
                );
            }
            let dirty = ctl
                .eval(&format!("return {DIRTY}"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read dirty after reopen", &e.0));
            if dirty != json!(false) {
                fail(&ctl, &ws, sc, "reopened image is clean", &format!("{dirty}"));
            }
            let on_disk = std::fs::read(&path)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read the file after reopen", &e.to_string()));
            if on_disk != saved {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "reopen leaves the saved file alone",
                    "the bytes on disk changed",
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn dirty_close(h: &Harness) {
    h.scenario(
        "an edited image asks Save changes? on close: Cancel keeps the edit, Don't save leaves the file unchanged",
        "fast",
        &[PLATFORM],
        |sc| {
            let original = png();
            let (ws, path, mut ctl) = start(sc, &original);
            reach_viewer(&ctl, &ws, sc);
            brightness_edit(&ctl, &ws, sc);

            ctl.key(&format!("{MOD}+w"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Close shortcut on the edited image", &e.0));
            ctl.wait_eval(
                &format!("return !!document.querySelector({})", json!(CLOSE_PROMPT)),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "close asks Save changes?", &e.0));

            qa_click_button_text(&FAIL, &ctl, &ws, sc, CLOSE_PROMPT, "Cancel");
            ctl.wait_eval(
                &format!("return !document.querySelector({})", json!(CLOSE_PROMPT)),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Cancel dismisses the prompt", &e.0));
            ctl.wait_eval(&active_tab_ends_with("/docs/pic.png"), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Cancel keeps the image tab", &e.0));
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Cancel keeps the edit (still dirty)", &e.0));

            ctl.key(&format!("{MOD}+w"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Close shortcut again", &e.0));
            ctl.wait_eval(
                &format!("return !!document.querySelector({})", json!(CLOSE_PROMPT)),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "close asks Save changes? again", &e.0));
            qa_click_button_text(&FAIL, &ctl, &ws, sc, CLOSE_PROMPT, "Don't save");
            wait_no_tab(&ctl, &ws, sc, "Don't save closes the image tab", "/docs/pic.png");

            let on_disk = std::fs::read(&path)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read the file after Don't save", &e.to_string()));
            if on_disk != original {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "Don't save leaves the file unchanged",
                    "the bytes on disk changed",
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn image_controls_show_a_focus_ring_by_keyboard() {
    viewright_qa::run_journey(controls);
}

#[test]
fn image_tool_panels_show_a_focus_ring_by_keyboard() {
    viewright_qa::run_journey(tool_panels);
}

#[test]
fn image_brightness_save_and_reopen() {
    viewright_qa::run_journey(save_reopen);
}

#[test]
fn image_dirty_close_asks_before_discarding() {
    viewright_qa::run_journey(dirty_close);
}
