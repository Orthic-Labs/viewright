//! Real-app QA of distraction-free reading (issue #354): launches the `qa-native` ViewRight hidden
//! with a Markdown file, checks that the sidebar, the toolbar, the tab strip and the document bar are
//! in the page, presses the app's distraction-free shortcut and checks that they are gone while the
//! document text stays, then leaves with Escape and checks that they are back. The file on disk must
//! not change.
//!
//! Same launch, evidence and Windows workarounds as tests/markdown_caret.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session).
//!
//! UNVERIFIED (no existing journey uses them): the chord `cmd+shift+f` / `ctrl+shift+f` as a
//! `ctl.key` string, and the `aside` element as the sidebar root (sidebar_tabs.rs uses `aside` for
//! the tree rows).

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "distraction_free",
    state_js: Some(
        r#"return JSON.stringify({sidebar: document.querySelectorAll('aside').length, toolbar: document.querySelectorAll('.vr-chrome').length, tabs: document.querySelectorAll('[role="tablist"]').length, docBar: document.querySelectorAll('[data-vr-doc-bar]').length, statusBar: document.querySelectorAll('[data-vr-doc-status-bar]').length, doc: !!document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
const BODY: &str = "Body paragraph for distraction-free mode.";
const SOURCE: &str = "# Focus journey\n\nBody paragraph for distraction-free mode.\n";

/// JS (function body): truthy when every chrome element is in the page (`shown`) or none of the
/// sidebar, toolbar, tab strip and document bar is (`!shown`), while the document is still mounted.
fn chrome_js(shown: bool) -> String {
    let want = if shown { "> 0" } else { "=== 0" };
    format!(
        "return (() => {{ const c = [document.querySelectorAll('aside').length, document.querySelectorAll('.vr-chrome').length, \
         document.querySelectorAll('[role=\"tablist\"]').length, document.querySelectorAll('[data-vr-doc-bar]').length, \
         document.querySelectorAll('[data-vr-doc-status-bar]').length]; \
         return c.every((n) => n {want}) && !!document.querySelector('{DOC}')?.textContent.includes({body}); }})()",
        body = json!(BODY),
    )
}

/// Presses `key` until `done` is truthy, at most three times (the first key into a hidden webview can
/// be spent on activating the surface).
fn press_until(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, key: &str, done: &str) {
    for _ in 0..3 {
        ctl.key(key)
            .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
        if ctl.wait_eval(done, Duration::from_secs(6)).is_ok() {
            return;
        }
    }
    fail(ctl, ws, sc, what, "state never reached after three presses");
}

fn distraction_free(h: &Harness) {
    h.scenario(
        "distraction-free mode hides the sidebar, toolbar, tabs and document bar, then restores them, the file untouched",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let a_path = docs.join("a.md");
            std::fs::write(&a_path, SOURCE.as_bytes()).expect("write a.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &a_path);
            ctl.wait_eval(&active_tab_ends_with("/docs/a.md"), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "a.md tab selected", &e.0));
            ctl.wait_eval(&chrome_js(true), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "sidebar, toolbar, tabs and document bar shown before the mode", &e.0));

            let hide = format!("{MOD}+shift+f");
            press_until(&ctl, &ws, sc, "distraction-free shortcut hides the chrome", &hide, &chrome_js(false));
            ctl.wait_eval(&chrome_js(false), Duration::from_secs(5))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "chrome stays hidden with the document text shown", &e.0));

            press_until(&ctl, &ws, sc, "Escape restores the chrome", "escape", &chrome_js(true));
            ctl.wait_eval(&chrome_js(true), Duration::from_secs(5))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "chrome restored with the document text shown", &e.0));

            let bytes = std::fs::read(Path::new(&a_path)).expect("re-read a.md");
            if bytes != SOURCE.as_bytes() {
                fail(&ctl, &ws, sc, "a.md bytes unchanged", &format!("{} bytes on disk differ", bytes.len()));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn distraction_free_hides_and_restores_chrome() {
    viewright_qa::run_journey(distraction_free);
}
