//! Real-app QA of undo and redo for HTML block edits (issue #347): launches the `qa-native` ViewRight
//! hidden with a real `.html` file, switches to the Safe (scriptless) frame, and makes three edits
//! through the real UI, each saved with the app's own shortcut:
//!   1. a text edit in the paragraph (double-click opens the rich draft, then Done),
//!   2. a block type edit (`<p>` to `<h2>`, from the draft's Block type menu),
//!   3. an attribute edit (`data-note`, from the draft's More > Properties panel).
//!
//! After each edit it presses Cmd/Ctrl+Z, saves and checks the FILE ON DISK for the original markup,
//! then Cmd/Ctrl+Shift+Z and checks the edit is back, then Cmd/Ctrl+Z again to return to the original.
//! The heading and the rest of the file must stay byte for byte.
//!
//! Same launch, evidence and Windows workarounds as tests/html_preview.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session). The frame helpers
//! below are copies of tests/html_preview.rs's, because they are not in tests/common.
//!
//! UNVERIFIED (no existing journey uses them; each is marked in the source): the double click opens
//! the rich draft (as in html_preview.rs's #366 journey, also unverified); the undo chord is handled
//! by the parent window while focus sits on the app's status bar (the Safe frame cannot forward keys);
//! the Properties inputs `Attribute name` and `Attribute value` render either in the parent document
//! or in the Safe frame document, so each lookup tries both.

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "html_undo_redo",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), safe: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="HTML preview"]'), draft: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="HTML preview"]')?.contentDocument?.querySelector('.ProseMirror'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const INTERACTIVE_FRAME: &str =
    "[data-vr-pane-state=\"active\"] iframe[title=\"Interactive HTML preview\"]";
const SAFE_FRAME: &str = "[data-vr-pane-state=\"active\"] iframe[title=\"HTML preview\"]";
const SCRIPTS_SWITCH: &str = "button[role=\"switch\"][aria-label^=\"Scripts o\"]";

const TEXT_EDIT: &str = "VRQA-347-text";
const ATTR_EDIT: &str = "data-note=\"vrqa-347-attr\"";
const ORIGINAL_PARAGRAPH: &str = "<p id=\"target\">Undo target paragraph</p>";
const ORIGINAL_HEADING: &str = "<h1 id=\"heading\">Undo heading</h1>";

const PAGE_HTML: &str = "<!doctype html><html><head><title>Undo journey</title></head><body>\
<main><h1 id=\"heading\">Undo heading</h1><p id=\"target\">Undo target paragraph</p></main></body></html>";

/// JS (function body): truthy once the Safe frame's own text contains `text`.
fn safe_has(text: &str) -> String {
    format!(
        "return (() => {{ try {{ return (document.querySelector({frame})?.contentDocument?.body?.innerText ?? '').includes({text}); }} catch (e) {{ return false; }} }})()",
        frame = json!(SAFE_FRAME),
        text = json!(text),
    )
}

/// JS (function body): truthy while the Safe frame has an open rich draft (`.ProseMirror`).
fn draft_open_js() -> String {
    format!(
        "return !!document.querySelector({})?.contentDocument?.querySelector('.ProseMirror')",
        json!(SAFE_FRAME)
    )
}

/// JS (function body): the parent-viewport centre of `selector` in the Safe frame, or null.
fn frame_point_js(selector: &str) -> String {
    format!(
        "return (() => {{ try {{ const f = document.querySelector({frame}); \
         const el = f?.contentDocument?.querySelector({sel}); if (!el) return null; \
         const fr = f.getBoundingClientRect(); const r = el.getBoundingClientRect(); \
         if (r.width <= 0 || r.height <= 0) return null; \
         return [fr.left + r.left + r.width / 2, fr.top + r.top + r.height / 2]; }} \
         catch (e) {{ return null; }} }})()",
        frame = json!(SAFE_FRAME),
        sel = json!(selector),
    )
}

/// JS (function body): the parent-viewport centre of `selector`, looked up in the parent document
/// first and then in the Safe frame document, or null.
fn any_point_js(selector: &str) -> String {
    format!(
        "return (() => {{ try {{ const el = document.querySelector({sel}); \
         if (el) {{ const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }} \
         const f = document.querySelector({frame}); const inner = f?.contentDocument?.querySelector({sel}); if (!inner) return null; \
         const fr = f.getBoundingClientRect(); const r = inner.getBoundingClientRect(); \
         return [fr.left + r.left + r.width / 2, fr.top + r.top + r.height / 2]; }} \
         catch (e) {{ return null; }} }})()",
        sel = json!(selector),
        frame = json!(SAFE_FRAME),
    )
}

/// JS (function body): truthy while `selector` exists in the parent document or the Safe frame.
fn any_exists_js(selector: &str) -> String {
    format!(
        "return (() => {{ try {{ return !!document.querySelector({sel}) || !!document.querySelector({frame})?.contentDocument?.querySelector({sel}); }} catch (e) {{ return false; }} }})()",
        sel = json!(selector),
        frame = json!(SAFE_FRAME),
    )
}

/// JS (function body): sets the value of the `selector` input (parent document first, then the Safe
/// frame) through the native setter and fires `input`, so React's onChange runs as for a user edit.
fn set_any_input_js(selector: &str, value: &str) -> String {
    format!(
        "return (() => {{ try {{ const el = document.querySelector({sel}) ?? document.querySelector({frame})?.contentDocument?.querySelector({sel}); \
         if (!el) return false; const w = el.ownerDocument.defaultView; \
         Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(el, {val}); \
         el.dispatchEvent(new w.Event('input', {{bubbles: true}})); return true; }} catch (e) {{ return false; }} }})()",
        sel = json!(selector),
        frame = json!(SAFE_FRAME),
        val = json!(value),
    )
}

/// JS (function body): a point on the status bar (outside the frame), so keys go to the app window.
fn status_bar_point_js() -> String {
    "return (() => { const r = document.querySelector('[data-vr-doc-status-bar]')?.getBoundingClientRect(); \
     if (!r || r.width <= 0 || r.height <= 0) return null; return [r.left + 24, r.top + r.height / 2]; })()"
        .to_string()
}

/// Moves the scripts switch to Safe (scripts off) with a real click and waits for the Safe frame.
fn set_safe(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let off = "return document.querySelector('button[role=\"switch\"][aria-label^=\"Scripts o\"]')?.getAttribute('aria-checked') === 'false'";
    if ctl.eval(off).unwrap_or_default() != json!(true) {
        ctl.click_until(SCRIPTS_SWITCH, off, 3, Duration::from_secs(8))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "scripts switch click", &e.0));
    }
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({}) && !document.querySelector({})",
            json!(SAFE_FRAME),
            json!(INTERACTIVE_FRAME)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            "Safe frame replaces the Interactive frame",
            &e.0,
        )
    });
    ctl.wait_eval(&safe_has("Undo target paragraph"), Duration::from_secs(60))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "Safe frame shows the paragraph", &e.0));
}

/// Double-clicks the paragraph in the Safe frame until the rich draft opens.
fn open_draft(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    for _ in 0..3 {
        let point = ctl
            .wait_eval(&frame_point_js("#target"), Duration::from_secs(20))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "locate the paragraph", &e.0));
        ctl.click(
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
            "left",
            2,
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, "double click the paragraph", &e.0));
        if ctl
            .wait_eval(&draft_open_js(), Duration::from_secs(8))
            .is_ok()
        {
            return;
        }
    }
    fail(
        ctl,
        ws,
        sc,
        "rich draft opens",
        "no editor after three double clicks",
    );
}

/// Clicks the element `selector` (parent document or Safe frame) until `done` is truthy.
fn click_any_until(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    selector: &str,
    done: &str,
) {
    for _ in 0..3 {
        let point = ctl
            .wait_eval(&any_point_js(selector), Duration::from_secs(20))
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("locate {what}"), &e.0));
        ctl.click(
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
            "left",
            1,
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("click {what}"), &e.0));
        if ctl.wait_eval(done, Duration::from_secs(8)).is_ok() {
            return;
        }
    }
    fail(ctl, ws, sc, what, "state never reached after three clicks");
}

/// Commits the open draft with the Done control and saves with the app's shortcut.
fn done_and_save(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, path: &Path, needle: &str) {
    click_any_until(
        ctl,
        ws,
        sc,
        "Done",
        "button[aria-label=\"Done\"]",
        &format!(
            "return !({})",
            draft_open_js().trim_start_matches("return ")
        ),
    );
    save_until(ctl, ws, sc, path, needle, true);
}

/// Saves with the app's shortcut and waits until the file holds (`present`) or lacks `needle`.
fn save_until(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    needle: &str,
    present: bool,
) {
    ctl.key(&format!("{MOD}+s"))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "save shortcut", &e.0));
    let deadline = std::time::Instant::now() + Duration::from_secs(60);
    loop {
        let text = std::fs::read_to_string(path).unwrap_or_default();
        if text.contains(needle) == present {
            return;
        }
        if std::time::Instant::now() > deadline {
            fail(
                ctl,
                ws,
                sc,
                &format!(
                    "file {} {needle:?} after save",
                    if present { "holds" } else { "lacks" }
                ),
                &text,
            );
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// Undo, check the original markup on disk; redo, check the edit on disk; undo again, check the
/// original markup on disk. `applied` is a needle only the edited file holds.
fn undo_redo_cycle(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    what: &str,
    applied: &str,
) {
    let focus = ctl
        .wait_eval(&status_bar_point_js(), Duration::from_secs(10))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "locate the status bar", &e.0));
    let step = |ctl: &Control, chord: &str| {
        ctl.click(
            focus[0].as_f64().unwrap_or(0.0),
            focus[1].as_f64().unwrap_or(0.0),
            "left",
            1,
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, "focus the app window", &e.0));
        ctl.key(chord)
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("press {chord}"), &e.0));
    };
    step(ctl, &format!("{MOD}+z"));
    save_until(ctl, ws, sc, path, applied, false);
    let undone = std::fs::read_to_string(path).unwrap_or_default();
    if !undone.contains(ORIGINAL_PARAGRAPH) || !undone.contains(ORIGINAL_HEADING) {
        fail(
            ctl,
            ws,
            sc,
            &format!("undo restores the original markup after {what}"),
            &undone,
        );
    }

    step(ctl, &format!("{MOD}+shift+z"));
    save_until(ctl, ws, sc, path, applied, true);

    step(ctl, &format!("{MOD}+z"));
    save_until(ctl, ws, sc, path, applied, false);
    let back = std::fs::read_to_string(path).unwrap_or_default();
    if !back.contains(ORIGINAL_PARAGRAPH) {
        fail(
            ctl,
            ws,
            sc,
            &format!("second undo returns to the original after {what}"),
            &back,
        );
    }
}

fn html_undo_redo(h: &Harness) {
    h.scenario(
        "html block text, block type and attribute edits: undo and redo reach the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let page = docs.join("page.html");
            std::fs::write(&page, PAGE_HTML.as_bytes()).expect("write page.html");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &page);
            ctl.wait_eval(&active_tab_ends_with("/docs/page.html"), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page.html tab selected", &e.0));
            ctl.wait_eval(
                &format!("return !!document.querySelector({})", json!(INTERACTIVE_FRAME)),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Interactive preview frame mounted", &e.0));
            set_safe(&ctl, &ws, sc);

            // 1. Text edit in the paragraph.
            open_draft(&ctl, &ws, sc);
            ctl.type_text(TEXT_EDIT)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type into the draft", &e.0));
            ctl.wait_eval(
                &format!(
                    "return (document.querySelector({})?.contentDocument?.querySelector('.ProseMirror')?.textContent ?? '').includes({})",
                    json!(SAFE_FRAME),
                    json!(TEXT_EDIT)
                ),
                Duration::from_secs(15),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the draft shows the typed text", &e.0));
            done_and_save(&ctl, &ws, sc, &page, TEXT_EDIT);
            undo_redo_cycle(&ctl, &ws, sc, &page, "the text edit", TEXT_EDIT);

            // 2. Block type edit: <p> to <h2>.
            open_draft(&ctl, &ws, sc);
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Block type menu",
                "button[aria-label=\"Block type\"][aria-haspopup=\"menu\"]",
                "return !!document.querySelector('[role=\"menu\"][aria-label=\"Block type\"]')",
            );
            qa_click_button_text(&FAIL, &ctl, &ws, sc, "[role=\"menu\"][aria-label=\"Block type\"]", "<h2>");
            done_and_save(&ctl, &ws, sc, &page, "</h2>");
            undo_redo_cycle(&ctl, &ws, sc, &page, "the block type edit", "</h2>");

            // 3. Attribute edit: data-note on the paragraph, through More > Properties.
            open_draft(&ctl, &ws, sc);
            click_any_until(
                &ctl,
                &ws,
                sc,
                "More menu",
                "button[aria-label=\"More\"][aria-haspopup=\"menu\"]",
                "return !!document.querySelector('[role=\"menu\"][aria-label=\"More\"]')",
            );
            qa_click_button_text(&FAIL, &ctl, &ws, sc, "[role=\"menu\"][aria-label=\"More\"]", "Properties");
            ctl.wait_eval(&any_exists_js("[aria-label=\"Attribute name\"]"), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Properties panel opens", &e.0));
            ctl.wait_eval(&set_any_input_js("[aria-label=\"Attribute name\"]", "data-note"), Duration::from_secs(5))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type the attribute name", &e.0));
            ctl.wait_eval(&set_any_input_js("[aria-label=\"Attribute value\"]", "vrqa-347-attr"), Duration::from_secs(5))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type the attribute value", &e.0));
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Apply properties",
                "button[aria-label=\"Apply properties\"]",
                &format!("return !({})", any_exists_js("[aria-label=\"Attribute name\"]").trim_start_matches("return ")),
            );
            done_and_save(&ctl, &ws, sc, &page, ATTR_EDIT);
            undo_redo_cycle(&ctl, &ws, sc, &page, "the attribute edit", ATTR_EDIT);

            // The file keeps everything else byte for byte: the heading and the page frame.
            let text = std::fs::read_to_string(&page).expect("re-read page.html");
            let prefix = PAGE_HTML.split("<p id=").next().unwrap_or_default();
            if !text.starts_with(prefix) || !text.ends_with("</main></body></html>") {
                fail(&ctl, &ws, sc, "page.html keeps its heading and frame byte for byte", &text);
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_block_edits_undo_and_redo_reach_the_file() {
    viewright_qa::run_journey(html_undo_redo);
}
