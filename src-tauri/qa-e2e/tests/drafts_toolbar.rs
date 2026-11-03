//! Real-app QA of unsaved-edit handling and the document toolbar's popovers, replacing the deleted
//! browser-style `qa-drafts-native-e2e` and `qa-toolbar-popovers` journeys: launches the `qa-native`
//! ViewRight hidden with a real file and drives it through the real UI only. Auto save is off by
//! default, so an edit stays unsaved until the user saves it.
//!
//! * `dirty_markdown_tab_asks_before_closing`: an edit marks the tab dirty without touching the
//!   file; closing asks "Save changes?"; Cancel keeps the tab and its edit; "Don't save" closes it
//!   and the file on disk is still the original.
//! * `close_prompt_save_writes_the_file`: "Save" in the same prompt writes the edit to disk and
//!   closes the tab.
//! * `unsaved_text_edit_is_restored_after_relaunch`: an unsaved edit to a text file is kept as a
//!   draft and shown again, still dirty, after the app is stopped and started again, while the file
//!   on disk stays the original.
//! * `toolbar_popovers_open_in_the_viewport_and_close_with_escape`: every enabled popover trigger
//!   of the document bar opens a panel that is fully inside the viewport and Escape closes it.
//!
//! DROPPED from the old journeys (they ran against the fake native host, which fed quit requests,
//! watcher events, write conflicts and deferred writes into the app): the window-close "Unsaved
//! changes" quit dialog (a real quit request cannot be sent to a hidden window), Save All and
//! Quit-without-saving ordering, block-draft stale/disk-conflict statuses, deferred and failing
//! writes, PDF and image commit-on-quit, and the compact 390px shell and per-format layout sweeps.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "drafts_toolbar",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), dirty: !!document.querySelector('[data-vr-tab-dirty-indicator]'), dialog: document.querySelector('[role="alertdialog"]')?.getAttribute('aria-label') ?? null, popover: !!document.querySelector('[role="menu"], #vr-aa-popover'), drafts: Object.keys(localStorage).filter(k => k.startsWith('vr.filedraft.')), cmLines: document.querySelectorAll('[data-vr-pane-state="active"] .cm-line').length, alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

/// The journeys of this file share one app/QA home, so they run one at a time.
static SERIAL: Mutex<()> = Mutex::new(());

fn serial() -> MutexGuard<'static, ()> {
    SERIAL.lock().unwrap_or_else(|e| e.into_inner())
}

const DIRTY: &str = "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";
/// CodeMirror source editor of the active pane (`TxtEditor.tsx` hosts it for .txt and Markdown source).
const CM_CONTENT: &str = "[data-vr-pane-state=\"active\"] .cm-content";
/// The editor's text, one line per `.cm-line`, as a JS expression.
const CM_TEXT: &str = "[...document.querySelectorAll('[data-vr-pane-state=\"active\"] .cm-content .cm-line')].map((e) => e.textContent).join('\\n')";
const SOURCE_TOGGLE: &str = "button[aria-label=\"Show raw Markdown source\"]";
/// The close prompt (`CloseConfirm` in `src/app/chrome.tsx`): Cancel, Don't save, Save.
const CLOSE_PROMPT: &str = "[role=\"alertdialog\"][aria-label=\"Save changes?\"]";
const POPOVER: &str = "[role=\"menu\"], #vr-aa-popover";
const DOC_BAR_POPOVERS: &str = "[data-vr-doc-bar] button[aria-haspopup]:not(:disabled)";

const MD_ORIGINAL: &str = "# Title\n\nfirst paragraph\n";
const MD_MARKER: &str = "VRQA-draft-4b1e07";
const TXT_ORIGINAL: &str = "plain note text\n";
const TXT_MARKER: &str = "VRQA-restore-9d2c55";

/// Writes `docs/<name>` with `source`, launches with it open and returns once its tab is selected.
fn start(sc: &Scenario, name: &str, source: &str) -> (QaWorkspace, std::path::PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let path = docs.join(name);
    std::fs::write(&path, source).expect("write fixture");
    let ctl = qa_launch(&FAIL, &ws, sc, &path);
    ctl.wait_eval(
        &active_tab_ends_with(&format!("/docs/{name}")),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("{name} tab selected"), &e.0));
    (ws, path, ctl)
}

/// Switches the Markdown tab to the raw source editor (`DocActionBar.tsx` aria-label).
fn show_markdown_source(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.click_until(
        SOURCE_TOGGLE,
        &format!(
            "return document.querySelector({})?.getAttribute('aria-pressed') === 'true'",
            json!(SOURCE_TOGGLE)
        ),
        3,
        Duration::from_secs(8),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "Show raw Markdown source", &e.0));
}

/// Puts the caret at the very end of the active CodeMirror document by setting the DOM selection (a
/// synthetic Cmd/Ctrl+End is a menu key equivalent in a hidden webview), then types `marker` with
/// real key events and waits for the editor to show it.
fn type_marker_at_end(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, marker: &str) {
    ctl.wait_eval(
        &format!("return !!document.querySelector('{CM_CONTENT}')"),
        Duration::from_secs(30),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "source editor mounted", &e.0));
    let caret = format!(
        "return (() => {{ const c = document.querySelector('{CM_CONTENT}'); if (!c) return false; c.focus(); \
         const lines = c.querySelectorAll('.cm-line'); const last = lines[lines.length - 1]; if (!last) return false; \
         const r = document.createRange(); r.selectNodeContents(last); \
         if (last.textContent === '') r.setStart(last, 0); r.collapse(last.textContent === ''); \
         const s = getSelection(); s.removeAllRanges(); s.addRange(r); \
         return document.activeElement === c && c.contains(s.anchorNode); }})()"
    );
    ctl.wait_eval(&caret, Duration::from_secs(15))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "caret at end of document", &e.0));
    ctl.type_text(marker)
        .unwrap_or_else(|e| fail(ctl, ws, sc, "type marker", &e.0));
    ctl.wait_eval(
        &format!("return ({CM_TEXT}).includes({})", json!(marker)),
        Duration::from_secs(15),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "editor shows the marker", &e.0));
}

/// Fails unless the file on disk is exactly `expected`.
fn assert_on_disk(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    path: &Path,
    expected: &str,
) {
    let bytes = std::fs::read(path).expect("read fixture from disk");
    let text = String::from_utf8_lossy(&bytes).replace("\r\n", "\n");
    if text != expected {
        fail(
            ctl,
            ws,
            sc,
            what,
            &format!("expected {expected:?}, found {text:?}"),
        );
    }
}

/// Presses Ctrl/Cmd+W until the close prompt shows (the first key into a hidden webview can be
/// spent on activating the surface).
fn request_close(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let shown = format!("return !!document.querySelector({})", json!(CLOSE_PROMPT));
    for _ in 0..3 {
        ctl.key(&format!("{MOD}+w"))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "close tab shortcut", &e.0));
        if ctl.wait_eval(&shown, Duration::from_secs(6)).is_ok() {
            return;
        }
    }
    fail(
        ctl,
        ws,
        sc,
        "dirty tab asks before closing",
        "no prompt after three shortcuts",
    );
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

fn dirty_close(h: &Harness) {
    h.scenario(
        "a dirty markdown tab asks before closing; cancel keeps the edit, don't save discards it",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, path, mut ctl) = start(sc, "draft.md", MD_ORIGINAL);
            show_markdown_source(&ctl, &ws, sc);
            ctl.wait_eval(
                &format!("return ({CM_TEXT}).includes('first paragraph')"),
                Duration::from_secs(30),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "source editor shows the file", &e.0));
            // Clean before the edit, dirty after it, and the file is untouched (auto save is off).
            if ctl.eval(&format!("return {DIRTY}")).unwrap_or_default() == json!(true) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "tab starts clean",
                    "dirty indicator on a fresh open",
                );
            }
            type_marker_at_end(&ctl, &ws, sc, MD_MARKER);
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "edit marks the tab dirty", &e.0));
            std::thread::sleep(Duration::from_secs(2));
            assert_on_disk(
                &ctl,
                &ws,
                sc,
                "the edit is not written to disk",
                &path,
                MD_ORIGINAL,
            );

            // Cancel: the prompt goes, the tab, its dirty state and its edit stay.
            request_close(&ctl, &ws, sc);
            qa_click_button_text(&FAIL, &ctl, &ws, sc, CLOSE_PROMPT, "Cancel");
            ctl.wait_eval(
                &format!("return !document.querySelector({})", json!(CLOSE_PROMPT)),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Cancel dismisses the prompt", &e.0));
            ctl.wait_eval(
                &active_tab_ends_with("/docs/draft.md"),
                Duration::from_secs(10),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Cancel keeps the tab", &e.0));
            ctl.wait_eval(
                &format!(
                    "return {DIRTY} && ({CM_TEXT}).includes({})",
                    json!(MD_MARKER)
                ),
                Duration::from_secs(10),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Cancel keeps the dirty edit", &e.0));
            assert_on_disk(
                &ctl,
                &ws,
                sc,
                "Cancel leaves the file alone",
                &path,
                MD_ORIGINAL,
            );

            // Don't save: the tab closes and the file is still the original.
            request_close(&ctl, &ws, sc);
            qa_click_button_text(&FAIL, &ctl, &ws, sc, CLOSE_PROMPT, "Don't save");
            wait_no_tab(&ctl, &ws, sc, "Don't save closes the tab", "/docs/draft.md");
            ctl.wait_eval(
                &format!("return !document.querySelector({})", json!(CLOSE_PROMPT)),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "prompt gone after Don't save", &e.0));
            assert_on_disk(
                &ctl,
                &ws,
                sc,
                "Don't save leaves the file alone",
                &path,
                MD_ORIGINAL,
            );
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn save_close(h: &Harness) {
    h.scenario(
        "the close prompt's Save writes the edit to disk and closes the tab",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, path, mut ctl) = start(sc, "draft.md", MD_ORIGINAL);
            show_markdown_source(&ctl, &ws, sc);
            ctl.wait_eval(
                &format!("return ({CM_TEXT}).includes('first paragraph')"),
                Duration::from_secs(30),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "source editor shows the file", &e.0));
            type_marker_at_end(&ctl, &ws, sc, MD_MARKER);
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "edit marks the tab dirty", &e.0));

            request_close(&ctl, &ws, sc);
            qa_click_button_text(&FAIL, &ctl, &ws, sc, CLOSE_PROMPT, "Save");
            wait_no_tab(&ctl, &ws, sc, "Save closes the tab", "/docs/draft.md");

            // The file gains the marker and nothing else changes.
            let deadline = Instant::now() + Duration::from_secs(60);
            let saved = loop {
                if let Ok(text) = std::fs::read_to_string(&path) {
                    if text.contains(MD_MARKER) {
                        break text.replace("\r\n", "\n");
                    }
                }
                if Instant::now() > deadline {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "Save writes the marker to disk",
                        "never appeared in 60s",
                    );
                }
                std::thread::sleep(Duration::from_millis(250));
            };
            let rest = saved.replacen(MD_MARKER, "", 1);
            if rest != MD_ORIGINAL {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "only the marker was added",
                    &format!("expected {MD_ORIGINAL:?} without the marker, got {rest:?}"),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn restore(h: &Harness) {
    h.scenario(
        "an unsaved text edit is kept as a draft and restored, still dirty, after a relaunch",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, path, mut ctl) = start(sc, "note.txt", TXT_ORIGINAL);
            ctl.wait_eval(
                &format!("return ({CM_TEXT}).includes('plain note text')"),
                Duration::from_secs(30),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "note.txt text displayed", &e.0));
            type_marker_at_end(&ctl, &ws, sc, TXT_MARKER);
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "edit marks the tab dirty", &e.0));
            // The draft is written after a short debounce; wait until it holds the edit.
            let stored = format!(
                "return Object.keys(localStorage).some((k) => k.startsWith('vr.filedraft.') && k.replace(/\\\\/g, '/').endsWith('/docs/note.txt') && (JSON.parse(localStorage.getItem(k) || '{{}}').text || '').includes({}))",
                json!(TXT_MARKER)
            );
            ctl.wait_eval(&stored, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "draft stored for note.txt", &e.0));
            // Give the webview time to flush its storage to disk before the process is stopped.
            std::thread::sleep(Duration::from_secs(3));
            assert_on_disk(&ctl, &ws, sc, "the edit is not written to disk", &path, TXT_ORIGINAL);
            let _ = ctl.stop();

            // Relaunch on the same QA home with the same file.
            ctl = qa_launch(&FAIL, &ws, sc, &path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/note.txt"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "note.txt tab selected after relaunch", &e.0));
            ctl.wait_eval(
                &format!("return ({CM_TEXT}).includes({})", json!(TXT_MARKER)),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the unsaved edit is shown again", &e.0));
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the restored edit is still dirty", &e.0));
            assert_on_disk(&ctl, &ws, sc, "relaunch leaves the file alone", &path, TXT_ORIGINAL);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

/// JS (function body) returning the document bar trigger's viewport centre, scrolled into view, or
/// null while it is missing or hidden.
fn trigger_point_js(name: &str) -> String {
    format!(
        "return (() => {{ const b = [...document.querySelectorAll({sel})].find((x) => x.getAttribute('aria-label') === {name}); \
         if (!b) return null; b.scrollIntoView({{block: 'nearest', inline: 'nearest'}}); \
         const r = b.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null; \
         return [r.left + r.width / 2, r.top + r.height / 2]; }})()",
        sel = json!(DOC_BAR_POPOVERS),
        name = json!(name),
    )
}

fn popovers(h: &Harness) {
    h.scenario(
        "toolbar popovers open inside the viewport and close with Escape",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _path, mut ctl) = start(sc, "draft.md", MD_ORIGINAL);
            ctl.wait_eval(
                "return !!document.querySelector('[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc')",
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "markdown live surface mounted", &e.0));
            let names = ctl
                .wait_eval(
                    &format!(
                        "return (() => {{ const n = [...document.querySelectorAll({})].map((b) => b.getAttribute('aria-label')).filter(Boolean); return n.length ? [...new Set(n)] : null; }})()",
                        json!(DOC_BAR_POPOVERS)
                    ),
                    Duration::from_secs(30),
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "document bar has popover triggers", &e.0));
            let names: Vec<String> = names
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
                .unwrap_or_default();
            // An empty list would make this journey pass without testing anything.
            if names.is_empty() || !names.iter().any(|n| n == "Text size") {
                fail(&ctl, &ws, sc, "popover triggers found", &format!("{names:?}"));
            }
            sc.note(format!("popover triggers: {names:?}"));

            let open = format!("return !!document.querySelector({})", json!(POPOVER));
            let closed = format!("return !document.querySelector({})", json!(POPOVER));
            for name in &names {
                // Open with a real click, at most three times (the first can be spent on activation).
                let mut shown = false;
                for _ in 0..3 {
                    if ctl.eval(&open).unwrap_or_default() == json!(true) {
                        shown = true;
                        break;
                    }
                    let point = ctl
                        .wait_eval(&trigger_point_js(name), Duration::from_secs(20))
                        .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("locate {name}"), &e.0));
                    ctl.click(
                        point[0].as_f64().unwrap_or(0.0),
                        point[1].as_f64().unwrap_or(0.0),
                        "left",
                        1,
                    )
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("click {name}"), &e.0));
                    if ctl.wait_eval(&open, Duration::from_secs(6)).is_ok() {
                        shown = true;
                        break;
                    }
                }
                if !shown {
                    fail(&ctl, &ws, sc, &format!("{name} opens a popover"), "none after three clicks");
                }
                // The entrance animation settles before the bounds are read.
                std::thread::sleep(Duration::from_millis(400));
                let bounds = ctl
                    .eval(&format!(
                        "const r = document.querySelector({}).getBoundingClientRect(); \
                         return {{left: r.left, top: r.top, right: r.right, bottom: r.bottom, \
                         inside: r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 \
                         && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1}}",
                        json!(POPOVER)
                    ))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("{name}: read bounds"), &e.0));
                if bounds["inside"] != json!(true) {
                    fail(&ctl, &ws, sc, &format!("{name}: popover inside the viewport"), &format!("{bounds}"));
                }
                // Escape closes it (pressed again if the first key was spent on activation).
                let mut dismissed = false;
                for _ in 0..3 {
                    let _ = ctl.key("escape");
                    if ctl.wait_eval(&closed, Duration::from_secs(5)).is_ok() {
                        dismissed = true;
                        break;
                    }
                }
                if !dismissed {
                    fail(&ctl, &ws, sc, &format!("{name}: Escape closes the popover"), "still open");
                }
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn dirty_markdown_tab_asks_before_closing() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    dirty_close(&h);
}

#[test]
fn close_prompt_save_writes_the_file() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    save_close(&h);
}

#[test]
fn unsaved_text_edit_is_restored_after_relaunch() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    restore(&h);
}

#[test]
fn toolbar_popovers_open_in_the_viewport_and_close_with_escape() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    popovers(&h);
}
