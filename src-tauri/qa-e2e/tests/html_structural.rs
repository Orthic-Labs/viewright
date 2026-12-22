//! Real-app QA of HTML structural operations keeping the rest of the file (issue #196): launches the
//! `qa-native` ViewRight hidden with a real `.html` file, switches to the Safe (scriptless) frame and
//! runs one structural operation through the real block draft UI, then Done and the app's own save:
//!   * table add-column: Column > Insert table column on a cell,
//!   * list insert: Item > Insert list item on a list item,
//!   * image replace: Replace image on an image, with a new `src` typed into the Image URL prompt.
//!
//! Each check reads the FILE ON DISK. Everything outside the edited element must match the original
//! bytes: the text before the element's opening tag and the text after its closing tag, and in the
//! image case the whole file except the `src` value.
//!
//! Same launch, evidence and Windows workarounds as tests/html_preview.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session). The frame helpers
//! are copies of tests/html_preview.rs's, because they are not in tests/common.
//!
//! UNVERIFIED (no existing journey uses them): a double click on a table cell, list item or image in
//! the Safe frame opens the rich draft with its toolbar in the parent document; the `Column`, `Item`
//! and `Replace image` menus and prompts are found by the aria labels in
//! `documents/html/HtmlBlockEditToolbar.tsx`, `HtmlRichEditToolbar.tsx` and `HtmlSafeBlockEditor.tsx`.

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "html_structural",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), safe: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="HTML preview"]'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const TABLE_HTML: &str = "<!doctype html><html><head><title>Table journey</title></head><body>\
<main><h1>Structure journey</h1><table><tr><th>Name</th><th>Qty</th></tr>\
<tr><td id=\"cell\">apple</td><td>1</td></tr></table><p>Tail paragraph</p></main></body></html>";
const LIST_HTML: &str = "<!doctype html><html><head><title>List journey</title></head><body>\
<main><h1>List journey</h1><ul><li id=\"first\">Alpha item</li><li>Beta item</li></ul>\
<p>Tail paragraph</p></main></body></html>";
const IMAGE_HTML: &str = "<!doctype html><html><head><title>Image journey</title></head><body>\
<main><h1>Image journey</h1><p>Lead</p><p><img id=\"pic\" src=\"old.png\" alt=\"pic\"></p><p>Tail paragraph</p></main></body></html>";
/// A valid 1x1 PNG, the same bytes tests/html_preview.rs writes.
const PIC_PNG: [u8; 70] = [
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
    0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0xF8, 0xFF, 0xFF, 0xFF,
    0x7F, 0x00, 0x09, 0xFB, 0x03, 0xFD, 0x2A, 0x86, 0xE3, 0x8A, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
    0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
];

/// JS (function body): truthy while the Safe frame has an open rich draft (`.ProseMirror`).
fn draft_open_js() -> String {
    format!(
        "return !!document.querySelector({})?.contentDocument?.querySelector('.ProseMirror')",
        json!(SAFE_FRAME)
    )
}

/// JS (function body): truthy once the Safe frame's own text contains `text`.
fn safe_has(text: &str) -> String {
    format!(
        "return (() => {{ try {{ return (document.querySelector({frame})?.contentDocument?.body?.innerText ?? '').includes({text}); }} catch (e) {{ return false; }} }})()",
        frame = json!(SAFE_FRAME),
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

/// JS (function body): truthy while `selector` exists in the parent document or the Safe frame.
fn any_exists_js(selector: &str) -> String {
    format!(
        "return (() => {{ try {{ return !!document.querySelector({sel}) || !!document.querySelector({frame})?.contentDocument?.querySelector({sel}); }} catch (e) {{ return false; }} }})()",
        sel = json!(selector),
        frame = json!(SAFE_FRAME),
    )
}

/// Moves the scripts switch to Safe (scripts off) with a real click and waits for the Safe frame.
fn set_safe(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, page: &str) {
    let off = "return document.querySelector('button[role=\"switch\"][aria-label^=\"Scripts o\"]')?.getAttribute('aria-checked') === 'false'";
    if ctl.eval(off).unwrap_or_default() != json!(true) {
        ctl.click_until(SCRIPTS_SWITCH, off, 3, Duration::from_secs(8))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "scripts switch click", &e.0));
    }
    ctl.wait_eval(&safe_has(page), Duration::from_secs(60))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "Safe frame shows the page", &e.0));
}

/// Double-clicks `selector` in the Safe frame until the rich draft opens.
fn open_draft(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, selector: &str) {
    for _ in 0..3 {
        let point = ctl
            .wait_eval(&frame_point_js(selector), Duration::from_secs(20))
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("locate {selector}"), &e.0));
        ctl.click(
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
            "left",
            2,
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("double click {selector}"), &e.0));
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
        &format!("no editor for {selector} after three double clicks"),
    );
}

/// Clicks `selector` (parent document or Safe frame) until `done` is truthy.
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

/// Commits the open draft with Done, then saves with the app's own shortcut and returns the file
/// text once `ready` accepts it.
fn done_and_save(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    what: &str,
    ready: impl Fn(&str) -> bool,
) -> String {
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
    ctl.key(&format!("{MOD}+s"))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "save shortcut", &e.0));
    let deadline = std::time::Instant::now() + Duration::from_secs(60);
    loop {
        let text = std::fs::read_to_string(path).unwrap_or_default();
        if ready(text.as_str()) {
            return text;
        }
        if std::time::Instant::now() > deadline {
            fail(ctl, ws, sc, what, &text);
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn launch(sc: &Scenario, files: &[(&str, &[u8])]) -> (QaWorkspace, std::path::PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    for (name, bytes) in files {
        std::fs::write(docs.join(name), bytes).expect("write fixture");
    }
    let page = docs.join("page.html");
    let ctl = qa_launch(&FAIL, &ws, sc, &page);
    ctl.wait_eval(
        &active_tab_ends_with("/docs/page.html"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page.html tab selected", &e.0));
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({})",
            json!(INTERACTIVE_FRAME)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Interactive preview frame mounted", &e.0));
    (ws, page, ctl)
}

/// Splits `html` around the element `tag` (its opening tag up to its closing tag): the text before
/// the opening tag and the text after the closing tag.
fn outside_of(html: &str, tag: &str) -> (String, String) {
    let open = html
        .find(&format!("<{tag}"))
        .expect("opening tag in fixture");
    let close = html
        .find(&format!("</{tag}>"))
        .expect("closing tag in fixture")
        + tag.len()
        + 3;
    (html[..open].to_string(), html[close..].to_string())
}

fn table_add_column(h: &Harness) {
    h.scenario(
        "html table Insert table column adds one cell per row and keeps the rest of the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = launch(sc, &[("page.html", TABLE_HTML.as_bytes())]);
            set_safe(&ctl, &ws, sc, "Structure journey");
            open_draft(&ctl, &ws, sc, "#cell");
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Column menu",
                "button[aria-label=\"Column\"][aria-haspopup=\"menu\"]",
                "return !!document.querySelector('[role=\"menu\"][aria-label=\"Column\"]')",
            );
            qa_click_button_text(
                &FAIL,
                &ctl,
                &ws,
                sc,
                "[role=\"menu\"][aria-label=\"Column\"]",
                "Insert table column",
            );
            let saved = done_and_save(
                &ctl,
                &ws,
                sc,
                &page,
                "saved table has one more cell per row",
                |t| t.matches("<td").count() + t.matches("<th").count() == 6,
            );

            let (before, after) = outside_of(TABLE_HTML, "table");
            if !saved.starts_with(&before) || !saved.ends_with(&after) {
                fail(&ctl, &ws, sc, "text outside the table is unchanged", &saved);
            }
            if saved.matches("<tr").count() != 2
                || !saved.contains("apple")
                || !saved.contains("Tail paragraph")
            {
                fail(&ctl, &ws, sc, "two rows and the cell text are kept", &saved);
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn list_insert(h: &Harness) {
    h.scenario(
        "html list Insert list item adds one item and keeps the rest of the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = launch(sc, &[("page.html", LIST_HTML.as_bytes())]);
            set_safe(&ctl, &ws, sc, "List journey");
            open_draft(&ctl, &ws, sc, "#first");
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Item menu",
                "button[aria-label=\"Item\"][aria-haspopup=\"menu\"]",
                "return !!document.querySelector('[role=\"menu\"][aria-label=\"Item\"]')",
            );
            qa_click_button_text(
                &FAIL,
                &ctl,
                &ws,
                sc,
                "[role=\"menu\"][aria-label=\"Item\"]",
                "Insert list item",
            );
            let saved = done_and_save(&ctl, &ws, sc, &page, "saved list has three items", |t| {
                t.matches("<li").count() == 3
            });

            let (before, after) = outside_of(LIST_HTML, "ul");
            if !saved.starts_with(&before) || !saved.ends_with(&after) {
                fail(&ctl, &ws, sc, "text outside the list is unchanged", &saved);
            }
            match (saved.find("Alpha item"), saved.find("Beta item")) {
                (Some(a), Some(b)) if a < b => {}
                _ => fail(
                    &ctl,
                    &ws,
                    sc,
                    "the two original items are kept in order",
                    &saved,
                ),
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn image_replace(h: &Harness) {
    h.scenario(
        "html image Replace image changes only the src value on disk",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = launch(
                sc,
                &[
                    ("page.html", IMAGE_HTML.as_bytes()),
                    ("old.png", &PIC_PNG[..]),
                    ("new.png", &PIC_PNG[..]),
                ],
            );
            set_safe(&ctl, &ws, sc, "Image journey");
            open_draft(&ctl, &ws, sc, "#pic");
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Replace image",
                "button[aria-label=\"Replace image\"]",
                &format!(
                    "return !!({})",
                    any_exists_js("[aria-label=\"Image URL\"]").trim_start_matches("return ")
                ),
            );
            ctl.wait_eval(
                &set_any_input_js("[aria-label=\"Image URL\"]", "new.png"),
                Duration::from_secs(5),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type the new image URL", &e.0));
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Apply prompt",
                "button[aria-label=\"Apply prompt\"]",
                &format!(
                    "return !({})",
                    any_exists_js("[aria-label=\"Image URL\"]").trim_start_matches("return ")
                ),
            );
            let expected = IMAGE_HTML.replace("src=\"old.png\"", "src=\"new.png\"");
            let saved = done_and_save(
                &ctl,
                &ws,
                sc,
                &page,
                "saved page is the original with the new src",
                |t| t == expected.as_str(),
            );
            if saved != expected {
                fail(&ctl, &ws, sc, "only the src value changed on disk", &saved);
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_table_add_column_keeps_the_rest_of_the_file() {
    viewright_qa::run_journey(table_add_column);
}

#[test]
fn html_list_insert_keeps_the_rest_of_the_file() {
    viewright_qa::run_journey(list_insert);
}

#[test]
fn html_image_replace_changes_only_the_src() {
    viewright_qa::run_journey(image_replace);
}
