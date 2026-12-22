//! Real-app QA of HTML containers that hold a locked part (issue #72) and of the Source hand-off for a
//! modified rich draft (issue #365). It launches the `qa-native` ViewRight hidden with a real `.html`
//! file and switches to the Safe (scriptless) frame.
//!   * locked container: the `<div id="box">` holds its own text, a locked custom element
//!     (`<my-widget>`, kept as raw bytes) and a sibling paragraph. Double-clicking the container's own
//!     text opens the rich draft for the container. Typing there edits the container's text, and the
//!     FILE ON DISK must still hold the locked element's original bytes exactly once, with the text
//!     before and after the container unchanged.
//!   * Source hand-off (#365): typed text in the rich draft, then More > Edit source. The Source drawer
//!     must show the typed text and the draft must be closed.
//!
//! Same launch, evidence and Windows workarounds as tests/html_undo_redo.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session). The frame helpers
//! below are copies of tests/html_undo_redo.rs's, because they are not in tests/common.
//!
//! UNVERIFIED (not yet run): the double click on the container's text opens the draft for the
//! container (earlier attempts on a locked-island container never mounted the editor, which is what
//! this journey tests); the Source drawer is the `.cm-content` inside the active document pane; the
//! More menu is in the parent document.

#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "html_locked_parts",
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

const LOCKED_HTML: &str = "<!doctype html><html><head><title>Locked journey</title></head><body>\
<main><h1>Locked journey</h1><div id=\"box\">Box lead<my-widget id=\"locked\" data-keep=\"1\">Locked <b>raw</b> bytes</my-widget><p id=\"sibling\">Sibling paragraph</p></div><p>Tail paragraph</p></main></body></html>";
const LOCKED_BYTES: &str =
    "<my-widget id=\"locked\" data-keep=\"1\">Locked <b>raw</b> bytes</my-widget>";
const BOX_OPEN: &str = "<div id=\"box\">";
const CONTAINER_TEXT: &str = "Box";
const TYPED_CONTAINER_TEXT: &str = "VRQA-72-edit";

const SOURCE_HTML: &str = "<!doctype html><html><head><title>Source journey</title></head><body>\
<main><h1>Source journey</h1><p id=\"target\">Source target paragraph</p></main></body></html>";
const TYPED_SOURCE_TEXT: &str = "VRQA-365-kept";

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

/// JS (function body): truthy once the open rich draft's text contains `text`.
fn draft_has_js(text: &str) -> String {
    format!(
        "return (() => {{ try {{ return (document.querySelector({frame})?.contentDocument?.querySelector('.ProseMirror')?.textContent ?? '').includes({text}); }} catch (e) {{ return false; }} }})()",
        frame = json!(SAFE_FRAME),
        text = json!(text),
    )
}

/// JS (function body): truthy once the active pane's Source drawer (CodeMirror) text contains `text`.
fn source_has_js(text: &str) -> String {
    format!(
        "return (document.querySelector('[data-vr-pane-state=\"active\"] .cm-content')?.textContent ?? '').includes({text})",
        text = json!(text),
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

/// JS (function body): the parent-viewport centre of the first text in the Safe frame that contains
/// `needle` (the text itself, not its element), or null. Used to double-click a container's own text.
fn frame_text_point_js(needle: &str) -> String {
    format!(
        "return (() => {{ try {{ const f = document.querySelector({frame}); const doc = f?.contentDocument; if (!doc) return null; \
         const walker = doc.createTreeWalker(doc.body, 4); let node; \
         while ((node = walker.nextNode())) {{ \
           const i = node.textContent.indexOf({needle}); if (i < 0) continue; \
           const range = doc.createRange(); range.setStart(node, i); range.setEnd(node, i + {needle}.length); \
           const r = range.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null; \
           const fr = f.getBoundingClientRect(); return [fr.left + r.left + r.width / 2, fr.top + r.top + r.height / 2]; }} \
         return null; }} catch (e) {{ return null; }} }})()",
        frame = json!(SAFE_FRAME),
        needle = json!(needle),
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

fn fresh_page(sc: &Scenario, html: &str) -> (QaWorkspace, PathBuf) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let page = docs.join("page.html");
    std::fs::write(&page, html.as_bytes()).expect("write page.html");
    (ws, page)
}

/// Launches the app on `page` and waits for the page tab and its Interactive preview frame.
fn launch(sc: &Scenario, ws: &QaWorkspace, page: &Path) -> Control {
    let ctl = qa_launch(&FAIL, ws, sc, page);
    ctl.wait_eval(
        &active_tab_ends_with("/docs/page.html"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, ws, sc, "page.html tab selected", &e.0));
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({})",
            json!(INTERACTIVE_FRAME)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(&ctl, ws, sc, "Interactive preview frame mounted", &e.0));
    ctl
}

/// Moves the scripts switch to Safe (scripts off) with a real click and waits until `text` shows in the
/// Safe frame.
fn set_safe(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, text: &str) {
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
    ctl.wait_eval(&safe_has(text), Duration::from_secs(60))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "Safe frame shows the page text", &e.0));
}

/// Double-clicks the point `point_js` finds until the rich draft opens.
fn open_draft(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, point_js: &str) {
    for _ in 0..3 {
        let point = ctl
            .wait_eval(point_js, Duration::from_secs(20))
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("locate {what}"), &e.0));
        ctl.click(
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
            "left",
            2,
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("double click {what}"), &e.0));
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
        &format!("no editor for {what} after three double clicks"),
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

/// Commits the open draft with Done (when one is open), saves with the app's shortcut and returns the
/// file text once `ready` accepts it (60 s deadline).
fn commit_and_save(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    what: &str,
    ready: impl Fn(&str) -> bool,
) -> String {
    if ctl.eval(&draft_open_js()).unwrap_or_default() == json!(true) {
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
    }
    ctl.key(&format!("{MOD}+s"))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "save shortcut", &e.0));
    let deadline = Instant::now() + Duration::from_secs(60);
    loop {
        let text = std::fs::read_to_string(path).unwrap_or_default();
        if ready(text.as_str()) {
            return text;
        }
        if Instant::now() > deadline {
            fail(ctl, ws, sc, what, &format!("actual file:\n{text}"));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn locked_container_keeps_its_locked_part(h: &Harness) {
    h.scenario(
        "html container with a locked part opens for editing; the locked bytes survive a sibling edit",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page) = fresh_page(sc, LOCKED_HTML);
            let mut ctl = launch(sc, &ws, &page);
            set_safe(&ctl, &ws, sc, "Sibling paragraph");

            // Double-click the container's own text (its first word), not the sibling paragraph.
            open_draft(&ctl, &ws, sc, "the container text", &frame_text_point_js(CONTAINER_TEXT));
            ctl.wait_eval(&draft_has_js("Sibling paragraph"), Duration::from_secs(15))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the container opens with its sibling paragraph in the draft", &e.0));

            ctl.type_text(TYPED_CONTAINER_TEXT)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type into the container draft", &e.0));
            ctl.wait_eval(&draft_has_js(TYPED_CONTAINER_TEXT), Duration::from_secs(15))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the draft shows the typed text", &e.0));

            let saved = commit_and_save(&ctl, &ws, sc, &page, "saved page shows the typed text", |t| {
                t.contains(TYPED_CONTAINER_TEXT)
            });

            if saved.matches(LOCKED_BYTES).count() != 1 {
                fail(&ctl, &ws, sc, "the locked part is byte-identical after editing its sibling", &saved);
            }
            let head = LOCKED_HTML.split(BOX_OPEN).next().unwrap_or("");
            let tail = LOCKED_HTML.rsplit("</div>").next().unwrap_or("");
            if !saved.starts_with(head) || !saved.ends_with(tail) {
                fail(&ctl, &ws, sc, "the text before and after the container is unchanged", &saved);
            }
            if !saved.contains("Sibling paragraph") {
                fail(&ctl, &ws, sc, "the sibling paragraph is kept", &saved);
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn source_keeps_the_typed_draft(h: &Harness) {
    h.scenario(
        "html typed draft survives More > Edit source: the Source drawer shows the typed text",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page) = fresh_page(sc, SOURCE_HTML);
            let mut ctl = launch(sc, &ws, &page);
            set_safe(&ctl, &ws, sc, "Source target paragraph");
            open_draft(&ctl, &ws, sc, "the paragraph", &frame_point_js("#target"));
            ctl.type_text(TYPED_SOURCE_TEXT)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type into the draft", &e.0));
            ctl.wait_eval(&draft_has_js(TYPED_SOURCE_TEXT), Duration::from_secs(15))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the draft shows the typed text", &e.0));

            click_any_until(
                &ctl,
                &ws,
                sc,
                "More menu",
                "button[aria-label=\"More\"][aria-haspopup=\"menu\"]",
                "return !!document.querySelector('[role=\"menu\"][aria-label=\"More\"]')",
            );
            qa_click_button_text(
                &FAIL,
                &ctl,
                &ws,
                sc,
                "[role=\"menu\"][aria-label=\"More\"]",
                "Edit source",
            );

            ctl.wait_eval(&source_has_js(TYPED_SOURCE_TEXT), Duration::from_secs(30))
                .unwrap_or_else(|e| {
                    let state = ctl
                        .eval(&draft_has_js(TYPED_SOURCE_TEXT))
                        .unwrap_or_default();
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "the Source drawer shows the typed text",
                        &format!("{}\ndraft still has the text: {state}", e.0),
                    )
                });
            if ctl.eval(&draft_open_js()).unwrap_or_default() != json!(false) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the rich draft is closed when Source opens",
                    "the draft is still open",
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_locked_container_opens_and_keeps_its_locked_part() {
    viewright_qa::run_journey(locked_container_keeps_its_locked_part);
}

#[test]
fn html_typed_draft_survives_edit_source() {
    viewright_qa::run_journey(source_keeps_the_typed_draft);
}
