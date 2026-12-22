//! Real-app QA of undo, redo and copy for HTML block edits (issue #347) beyond the text, block type and
//! attribute edits that tests/html_undo_redo.rs already covers. It launches the `qa-native` ViewRight
//! hidden with a real `.html` file, switches to the Safe (scriptless) frame and makes one block edit
//! through the real block toolbar, then commits with Done and saves with the app's own shortcut:
//!   * insert: "+ Insert" > Heading after the paragraph,
//!   * move: "Move block down" on the paragraph,
//!   * delete: More > Delete block on the paragraph,
//!   * restyle: Block type > <blockquote> on the paragraph.
//!
//! After each edit it checks the FILE ON DISK: Cmd/Ctrl+Z returns the exact original bytes, Cmd/Ctrl+Shift+Z
//! returns the exact edited bytes, and a second Cmd/Ctrl+Z returns the original bytes again. The insert
//! journey also checks the Cmd/Ctrl+Y redo chord. The copy journey selects the paragraph in the open
//! draft, presses Cmd/Ctrl+C and checks the system clipboard.
//!
//! Same launch, evidence and Windows workarounds as tests/html_undo_redo.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session). The frame helpers
//! below are copies of tests/html_undo_redo.rs's, because they are not in tests/common.
//!
//! UNVERIFIED (not yet run; the same unverified points as tests/html_undo_redo.rs apply): a double
//! click in the Safe frame opens the rich draft with the block toolbar in the parent document; the undo
//! chord is handled by the parent window while focus sits on the status bar; the "Move block down"
//! Done check relies on the toolbar's disabled state updating after the move; the copy journey writes
//! to the system clipboard (pbcopy/pbpaste on macOS, Set-Clipboard/Get-Clipboard on Windows).

#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "html_rich_undo",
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

const ORIGINAL_TARGET_TEXT: &str = "Undo target paragraph";
const ORIGINAL_PARAGRAPH: &str = "<p id=\"target\">Undo target paragraph</p>";
const CLIPBOARD_SENTINEL: &str = "VRQA-347-clipboard-sentinel";

const PAGE_HTML: &str = "<!doctype html><html><head><title>Undo journey</title></head><body>\
<main><h1 id=\"heading\">Undo heading</h1><p id=\"target\">Undo target paragraph</p><p id=\"tail\">Tail paragraph</p></main></body></html>";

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

/// JS (function body): a point on the status bar (outside the frame), so keys go to the app window.
fn status_bar_point_js() -> String {
    "return (() => { const r = document.querySelector('[data-vr-doc-status-bar]')?.getBoundingClientRect(); \
     if (!r || r.width <= 0 || r.height <= 0) return null; return [r.left + 24, r.top + r.height / 2]; })()"
        .to_string()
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
    ctl.wait_eval(&safe_has(ORIGINAL_TARGET_TEXT), Duration::from_secs(60))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "Safe frame shows the paragraph", &e.0));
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

/// Polls the file until `ready` accepts its text (60 s deadline); returns the text.
fn wait_file(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    what: &str,
    expected: &str,
    ready: impl Fn(&str) -> bool,
) -> String {
    let deadline = Instant::now() + Duration::from_secs(60);
    loop {
        let text = std::fs::read_to_string(path).unwrap_or_default();
        if ready(text.as_str()) {
            return text;
        }
        if Instant::now() > deadline {
            fail(
                ctl,
                ws,
                sc,
                what,
                &format!("expected: {expected}\nactual file:\n{text}"),
            );
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// Commits the open draft with Done (when one is open), saves with the app's shortcut and returns the
/// file text once `ready` accepts it.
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
    wait_file(
        ctl,
        ws,
        sc,
        path,
        what,
        "the saved file to pass the check named above",
        ready,
    )
}

/// Saves with the app's shortcut and waits until the file is exactly `expected`.
fn save_until_equals(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    expected: &str,
    what: &str,
) {
    ctl.key(&format!("{MOD}+s"))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "save shortcut", &e.0));
    wait_file(ctl, ws, sc, path, what, expected, |t| t == expected);
}

/// The point of the status bar, where a click gives the app window keyboard focus.
fn status_point(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) -> (f64, f64) {
    let p = ctl
        .wait_eval(&status_bar_point_js(), Duration::from_secs(10))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "locate the status bar", &e.0));
    (p[0].as_f64().unwrap_or(0.0), p[1].as_f64().unwrap_or(0.0))
}

/// Focuses the app window on the status bar and presses `chord`.
fn press(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, focus: (f64, f64), chord: &str) {
    ctl.click(focus.0, focus.1, "left", 1)
        .unwrap_or_else(|e| fail(ctl, ws, sc, "focus the app window", &e.0));
    ctl.key(chord)
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("press {chord}"), &e.0));
}

/// Undo must restore the exact original file; a redo must restore the exact edited file `applied`;
/// a second undo must restore the original file again. Each state is saved and read back from disk.
fn undo_redo_exact(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    focus: (f64, f64),
    applied: &str,
    what: &str,
) {
    press(ctl, ws, sc, focus, &format!("{MOD}+z"));
    save_until_equals(
        ctl,
        ws,
        sc,
        path,
        PAGE_HTML,
        &format!("undo restores the original file after {what}"),
    );
    press(ctl, ws, sc, focus, &format!("{MOD}+shift+z"));
    save_until_equals(
        ctl,
        ws,
        sc,
        path,
        applied,
        &format!("redo restores the edit after {what}"),
    );
    press(ctl, ws, sc, focus, &format!("{MOD}+z"));
    save_until_equals(
        ctl,
        ws,
        sc,
        path,
        PAGE_HTML,
        &format!("second undo restores the original after {what}"),
    );
}

/// Byte offset of `needle` in `text`, if present.
fn at(text: &str, needle: &str) -> Option<usize> {
    text.find(needle)
}

#[cfg(target_os = "macos")]
fn set_clipboard(value: &str) {
    use std::io::Write;
    let mut child = std::process::Command::new("pbcopy")
        .stdin(std::process::Stdio::piped())
        .spawn()
        .expect("start pbcopy");
    child
        .stdin
        .take()
        .expect("pbcopy stdin")
        .write_all(value.as_bytes())
        .expect("write pbcopy");
    assert!(
        child.wait().expect("wait pbcopy").success(),
        "pbcopy failed"
    );
}

#[cfg(target_os = "macos")]
fn read_clipboard() -> String {
    let out = std::process::Command::new("pbpaste")
        .output()
        .expect("run pbpaste");
    String::from_utf8_lossy(&out.stdout).into_owned()
}

#[cfg(windows)]
fn powershell(script: &str) -> std::process::Output {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(0x0800_0000)
        .output()
        .expect("run powershell")
}

#[cfg(windows)]
fn set_clipboard(value: &str) {
    let out = powershell(&format!("Set-Clipboard -Value '{value}'"));
    assert!(out.status.success(), "Set-Clipboard failed");
}

#[cfg(windows)]
fn read_clipboard() -> String {
    String::from_utf8_lossy(&powershell("Get-Clipboard -Raw").stdout).into_owned()
}

fn insert_block_undo_redo(h: &Harness) {
    h.scenario(
        "html block Insert block adds a heading; undo, redo and Ctrl/Cmd+Y reach the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page) = fresh_page(sc, PAGE_HTML);
            let mut ctl = launch(sc, &ws, &page);
            set_safe(&ctl, &ws, sc);
            open_draft(&ctl, &ws, sc, "the paragraph", &frame_point_js("#target"));
            click_any_until(
                &ctl,
                &ws,
                sc,
                "+ Insert menu",
                "button[aria-label=\"+ Insert\"][aria-haspopup=\"menu\"]",
                "return !!document.querySelector('[role=\"menu\"][aria-label=\"+ Insert\"]')",
            );
            qa_click_button_text(
                &FAIL,
                &ctl,
                &ws,
                sc,
                "[role=\"menu\"][aria-label=\"+ Insert\"]",
                "Heading",
            );
            let applied = commit_and_save(
                &ctl,
                &ws,
                sc,
                &page,
                "saved page has one new h2 and keeps the paragraph",
                |t| t.matches("<h2").count() == 1 && t.contains(ORIGINAL_PARAGRAPH),
            );

            let focus = status_point(&ctl, &ws, sc);
            undo_redo_exact(&ctl, &ws, sc, &page, focus, &applied, "the block insert");

            // Ctrl+Y (Cmd+Y on macOS) redo, after one more undo.
            press(&ctl, &ws, sc, focus, &format!("{MOD}+z"));
            save_until_equals(
                &ctl,
                &ws,
                sc,
                &page,
                PAGE_HTML,
                "undo before the Y redo restores the original",
            );
            press(&ctl, &ws, sc, focus, &format!("{MOD}+y"));
            save_until_equals(
                &ctl,
                &ws,
                sc,
                &page,
                &applied,
                "Y redo restores the block insert",
            );
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn move_block_undo_redo(h: &Harness) {
    h.scenario(
        "html block Move block down reorders the file; undo and redo reach the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page) = fresh_page(sc, PAGE_HTML);
            let mut ctl = launch(sc, &ws, &page);
            set_safe(&ctl, &ws, sc);
            open_draft(&ctl, &ws, sc, "the paragraph", &frame_point_js("#target"));
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Move block down",
                "button[aria-label=\"Move block down\"]",
                "return document.querySelector('button[aria-label=\"Move block down\"]')?.disabled === true",
            );
            let applied = commit_and_save(&ctl, &ws, sc, &page, "saved page has the paragraph after the tail paragraph", |t| {
                matches!((at(t, "Tail paragraph"), at(t, ORIGINAL_TARGET_TEXT)), (Some(tail), Some(target)) if tail < target)
            });

            let focus = status_point(&ctl, &ws, sc);
            undo_redo_exact(&ctl, &ws, sc, &page, focus, &applied, "the block move");
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn delete_block_undo_redo(h: &Harness) {
    h.scenario(
        "html block Delete block removes the paragraph from the file; undo and redo restore it",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page) = fresh_page(sc, PAGE_HTML);
            let mut ctl = launch(sc, &ws, &page);
            set_safe(&ctl, &ws, sc);
            open_draft(&ctl, &ws, sc, "the paragraph", &frame_point_js("#target"));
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
                "Delete block",
            );
            let applied = commit_and_save(
                &ctl,
                &ws,
                sc,
                &page,
                "saved page lost the paragraph and kept the rest",
                |t| {
                    !t.contains(ORIGINAL_TARGET_TEXT)
                        && t.contains("Undo heading")
                        && t.contains("Tail paragraph")
                },
            );

            let focus = status_point(&ctl, &ws, sc);
            undo_redo_exact(&ctl, &ws, sc, &page, focus, &applied, "the block delete");
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn restyle_block_undo_redo(h: &Harness) {
    h.scenario(
        "html block Block type to blockquote restyles the file; undo and redo reach the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page) = fresh_page(sc, PAGE_HTML);
            let mut ctl = launch(sc, &ws, &page);
            set_safe(&ctl, &ws, sc);
            open_draft(&ctl, &ws, sc, "the paragraph", &frame_point_js("#target"));
            click_any_until(
                &ctl,
                &ws,
                sc,
                "Block type menu",
                "button[aria-label=\"Block type\"][aria-haspopup=\"menu\"]",
                "return !!document.querySelector('[role=\"menu\"][aria-label=\"Block type\"]')",
            );
            qa_click_button_text(
                &FAIL,
                &ctl,
                &ws,
                sc,
                "[role=\"menu\"][aria-label=\"Block type\"]",
                "<blockquote>",
            );
            let applied = commit_and_save(
                &ctl,
                &ws,
                sc,
                &page,
                "saved page has the blockquote and not the paragraph",
                |t| t.contains("<blockquote") && !t.contains(ORIGINAL_PARAGRAPH),
            );

            let focus = status_point(&ctl, &ws, sc);
            undo_redo_exact(&ctl, &ws, sc, &page, focus, &applied, "the block restyle");
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn copy_still_copies(h: &Harness) {
    h.scenario(
        "html block draft Copy puts the selected paragraph on the clipboard",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page) = fresh_page(sc, PAGE_HTML);
            let mut ctl = launch(sc, &ws, &page);
            set_safe(&ctl, &ws, sc);
            set_clipboard(CLIPBOARD_SENTINEL);
            open_draft(&ctl, &ws, sc, "the paragraph", &frame_point_js("#target"));
            ctl.wait_eval(&draft_has_js(ORIGINAL_TARGET_TEXT), Duration::from_secs(15))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the draft shows the paragraph", &e.0));

            // Triple-click selects the whole paragraph inside the draft.
            let point = ctl
                .wait_eval(&frame_point_js(".ProseMirror p"), Duration::from_secs(20))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "locate the draft paragraph", &e.0));
            ctl.click(
                point[0].as_f64().unwrap_or(0.0),
                point[1].as_f64().unwrap_or(0.0),
                "left",
                3,
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "select the draft paragraph", &e.0));
            ctl.key(&format!("{MOD}+c"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "press copy", &e.0));

            let deadline = Instant::now() + Duration::from_secs(15);
            loop {
                let clip = read_clipboard();
                if clip.contains(ORIGINAL_TARGET_TEXT) {
                    break;
                }
                if Instant::now() > deadline {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "copy puts the selected paragraph on the clipboard",
                        &format!("expected: {ORIGINAL_TARGET_TEXT}\nactual clipboard: {clip}"),
                    );
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_block_insert_undo_redo_and_y_redo_reach_the_file() {
    viewright_qa::run_journey(insert_block_undo_redo);
}

#[test]
fn html_block_move_undo_redo_reaches_the_file() {
    viewright_qa::run_journey(move_block_undo_redo);
}

#[test]
fn html_block_delete_undo_redo_reaches_the_file() {
    viewright_qa::run_journey(delete_block_undo_redo);
}

#[test]
fn html_block_restyle_undo_redo_reaches_the_file() {
    viewright_qa::run_journey(restyle_block_undo_redo);
}

#[test]
#[ignore = "replaces the real clipboard; run it by name on a machine nobody is using"]
fn html_block_draft_copy_still_copies() {
    viewright_qa::run_journey(copy_still_copies);
}
