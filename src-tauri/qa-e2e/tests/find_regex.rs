//! Real-app QA of regular-expression Find in the interactive HTML preview (the sandboxed frame runs
//! the find itself through the shared find engine, bogusyogi/viewright#91): launches the `qa-native`
//! ViewRight hidden with an HTML file, opens the Find bar, and asserts through the bar's status line
//! that the Regex toggle finds matches for `Loc[a-z]+ HTML`, that the same text in literal mode finds
//! none, and that an unbalanced pattern reports "Invalid regular expression".
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "find_regex",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), frame: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]'), bar: !!document.querySelector('[role="search"][aria-label="Find in document"]'), status: document.querySelector('[role="search"][aria-label="Find in document"] [role="status"]')?.textContent ?? null, query: document.querySelector('[aria-label="Find text"]')?.value ?? null, regex: document.querySelector('button[aria-label="Regex"]')?.getAttribute('aria-pressed') ?? null})"#,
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

const FRAME: &str = "[data-vr-pane-state=\"active\"] iframe[title=\"Interactive HTML preview\"]";
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";
const REGEX_TOGGLE: &str = "button[aria-label=\"Regex\"]";
const HTML_SOURCE: &str = "<!doctype html><title>t</title><main><h1>Local HTML page</h1><p>Another Local HTML paragraph</p></main>";
const PATTERN: &str = "Loc[a-z]+ HTML";

/// JS (a function body) that is truthy once the Find bar's status line is exactly `status`.
fn status_is(status: &str) -> String {
    format!(
        "return document.querySelector('{FIND} [role=\"status\"]')?.textContent === {}",
        json!(status)
    )
}

fn find_regex(h: &Harness) {
    h.scenario(
        "regex find in the interactive HTML preview: on matches, off finds none, invalid is reported",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let html_path = docs.join("page.html");
            std::fs::write(&html_path, HTML_SOURCE).expect("write page.html");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &html_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/page.html"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page.html tab selected", &e.0));
            ctl.wait_eval(
                &format!("return !!document.querySelector({})", json!(FRAME)),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "interactive HTML preview frame mounted",
                    &e.0,
                )
            });

            // Open the Find bar with the app's own shortcut; the first key into a hidden webview can be
            // spent on activating the surface, so press again once if the bar did not open.
            let bar_open = format!("return !!document.querySelector({})", json!(FIND));
            let mut opened = false;
            for _ in 0..3 {
                ctl.key(&format!("{MOD}+f"))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Find shortcut", &e.0));
                if ctl.wait_eval(&bar_open, Duration::from_secs(6)).is_ok() {
                    opened = true;
                    break;
                }
            }
            if !opened {
                fail(&ctl, &ws, sc, "Find bar opens", "never opened after three shortcuts");
            }

            let set_query = |q: &str, what: &str| {
                let done = ctl
                    .eval(&qa_set_input_js(FIND_INPUT, q))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("type {what}"), &e.0));
                if done != json!(true) {
                    fail(&ctl, &ws, sc, &format!("Find input present for {what}"), "input not found");
                }
            };
            let regex_pressed = |on: bool| {
                format!(
                    "return document.querySelector({})?.getAttribute('aria-pressed') === {}",
                    json!(REGEX_TOGGLE),
                    json!(if on { "true" } else { "false" })
                )
            };
            let toggle_regex = |on: bool| {
                ctl.click_until(REGEX_TOGGLE, &regex_pressed(on), 3, Duration::from_secs(8))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("Regex toggle to {on}"), &e.0));
            };
            let matches_found = "return /^Match 1 of [0-9]+$/.test(document.querySelector('[role=\"search\"][aria-label=\"Find in document\"] [role=\"status\"]')?.textContent ?? '')";

            // a. Regex on: the pattern finds the text in the frame.
            toggle_regex(true);
            set_query(PATTERN, "the regex pattern");
            ctl.wait_eval(matches_found, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "regex on finds matches in the frame", &e.0));

            // b. Regex off: the same characters are searched literally and match nothing.
            toggle_regex(false);
            ctl.wait_eval(&status_is("No matches"), Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "regex off finds nothing for the same pattern", &e.0));

            // c. Regex on again: matches return for the same query.
            toggle_regex(true);
            ctl.wait_eval(matches_found, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "regex on again finds matches", &e.0));

            // d. An unbalanced pattern is reported, not silently treated as no match.
            set_query("(Local", "the invalid pattern");
            ctl.wait_eval(&status_is("Invalid regular expression"), Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "invalid pattern reports Invalid regular expression", &e.0));

            // e. The HTML file is never modified by finding.
            let bytes = std::fs::read(&html_path).expect("re-read page.html");
            if bytes != HTML_SOURCE.as_bytes() {
                fail(&ctl, &ws, sc, "page.html unchanged on disk", &format!("{bytes:?}"));
            }

            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn regex_find_works_in_the_interactive_html_preview() {
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    find_regex(&h);
}
