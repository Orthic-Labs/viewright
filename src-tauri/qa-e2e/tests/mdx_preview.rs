//! Real-app QA of the MDX preview, replacing the deleted browser-style `qa-mdx-consolidation`
//! journey: launches the `qa-native` ViewRight hidden with a real `.mdx` file and drives it through
//! the real UI only.
//!
//! * `mdx_preview_renders_expression_and_component`: the compiled preview frame mounts, an exported
//!   expression and a locally defined component are rendered (their text exists only after MDX
//!   compiled and ran them), and the frame is the opaque-origin sandbox.
//! * `mdx_find_steps_through_matches`: Find counts matches in the preview, steps to the next one
//!   and reports "No matches".
//! * `mdx_syntax_error_shows_the_error_card`: a file that does not compile shows the error card
//!   naming the document, with the file left unchanged on disk.
//!
//! The preview frame has an opaque origin (`sandbox="allow-scripts allow-modals"`), so its text is
//! observed through the Find bar, never through the frame's document.
//!
//! DROPPED from the old journey (needs an injected host or a CDP observer of the opaque frame):
//! exact-byte source assertions through `window.__viewrightQaText`; the `--vr-*` theme custom
//! properties inside the frame; the native click on a JSX `<button>` inside the frame (the frame's
//! DOM cannot be read to find or observe it); the source/preview switch edit loop and its
//! debounced recompile (source edits are covered by the Markdown/text journeys).
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "mdx_preview",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), frame: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="MDX preview"]'), errorCard: document.querySelector('[data-vr-mdx-error-card]')?.textContent?.slice(0, 200) ?? null, status: document.querySelector('[role="search"][aria-label="Find in document"] [role="status"]')?.textContent ?? null, alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const FRAME: &str = "[data-vr-pane-state=\"active\"] iframe[title=\"MDX preview\"]";
const ERROR_CARD: &str = "[data-vr-mdx-error-card]";
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";
const NEXT_MATCH: &str = "button[aria-label=\"Next match\"]";

/// `answer` is "Computed-42" only if MDX evaluated the expression; `Badge` renders its children
/// only if the exported component was compiled. Neither string appears in the source as written.
const DECK_MDX: &str = "export const answer = 'Computed-' + (6 * 7);\n\n\
export const Badge = ({ children }) => <mark>{children}</mark>;\n\n\
# MDX journey heading\n\n\
First paragraph with a needle in it.\n\n\
Second paragraph with another needle.\n\n\
{answer}\n\n\
<Badge>Component-ok</Badge>\n";
/// An unclosed element: the MDX compiler refuses it.
const BROKEN_MDX: &str = "# Broken document\n\n<div>never closed\n";

/// Writes `docs/<name>` with `source`, launches with it open and returns once its tab is selected.
fn start(sc: &Scenario, name: &str, source: &str) -> (QaWorkspace, PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let path = docs.join(name);
    std::fs::write(&path, source).expect("write mdx fixture");
    let ctl = qa_launch(&FAIL, &ws, sc, &path);
    ctl.wait_eval(
        &active_tab_ends_with(&format!("/docs/{name}")),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("{name} tab selected"), &e.0));
    (ws, path, ctl)
}

fn wait_frame(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.wait_eval(
        &format!("return !!document.querySelector({})", json!(FRAME)),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "MDX preview frame mounted", &e.0));
}

fn error_card_count(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) -> u64 {
    ctl.eval(&format!(
        "return document.querySelectorAll({}).length",
        json!(ERROR_CARD)
    ))
    .unwrap_or_else(|e| fail(ctl, ws, sc, "read MDX error cards", &e.0))
    .as_u64()
    .unwrap_or(u64::MAX)
}

/// Opens the Find bar with the app's own shortcut (the first key into a hidden webview can be spent
/// on activating the surface, so it presses again, at most three times) unless it is already open.
fn open_find(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let bar_open = format!("return !!document.querySelector({})", json!(FIND));
    for _ in 0..3 {
        if ctl.eval(&bar_open).unwrap_or_default() == json!(true) {
            return;
        }
        ctl.key(&format!("{MOD}+f"))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "Find shortcut", &e.0));
        if ctl.wait_eval(&bar_open, Duration::from_secs(6)).is_ok() {
            return;
        }
    }
    fail(
        ctl,
        ws,
        sc,
        "Find bar opens",
        "never opened after three shortcuts",
    );
}

/// JS (function body) truthy once the Find bar's status line is exactly `status`.
fn status_is(status: &str) -> String {
    format!(
        "return document.querySelector({})?.textContent === {}",
        json!(format!("{FIND} [role=\"status\"]")),
        json!(status)
    )
}

/// Types `query` into the open Find bar and waits for the status line to read `expect`.
fn find_expect(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, query: &str, expect: &str) {
    // The status line keeps the previous query's text until the new search runs; reset it to a
    // known "No matches" first so a stale "Match 1 of 1" cannot satisfy this check.
    if expect != "No matches" {
        let reset = ctl
            .eval(&qa_set_input_js(FIND_INPUT, "zz-no-such-text-zz"))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "reset the Find query", &e.0));
        if reset != json!(true) {
            fail(ctl, ws, sc, "Find input present", "input not found");
        }
        ctl.wait_eval(&status_is("No matches"), Duration::from_secs(30))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "Find status resets to No matches", &e.0));
    }
    let done = ctl
        .eval(&qa_set_input_js(FIND_INPUT, query))
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("type {query:?}"), &e.0));
    if done != json!(true) {
        fail(ctl, ws, sc, "Find input present", "input not found");
    }
    ctl.wait_eval(&status_is(expect), Duration::from_secs(30))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                &format!("Find status for {query:?} is {expect:?}"),
                &e.0,
            )
        });
}

fn render(h: &Harness) {
    h.scenario(
        "mdx preview renders an exported expression and a local component in the sandbox frame",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, path, mut ctl) = start(sc, "deck.mdx", DECK_MDX);
            wait_frame(&ctl, &ws, sc);

            // The frame is the opaque-origin sandbox: scripts yes, same-origin never.
            let sandbox = ctl
                .eval(&format!(
                    "return (document.querySelector({})?.getAttribute('sandbox') ?? '').split(/\\s+/).filter(Boolean)",
                    json!(FRAME)
                ))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read frame sandbox", &e.0));
            let flags: Vec<&str> = sandbox
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.as_str()).collect())
                .unwrap_or_default();
            if !flags.contains(&"allow-scripts") || flags.contains(&"allow-same-origin") {
                fail(&ctl, &ws, sc, "MDX frame sandbox is opaque", &format!("{flags:?}"));
            }

            open_find(&ctl, &ws, sc);
            // The rendered text exists only after compile + run.
            find_expect(&ctl, &ws, sc, "Computed-42", "Match 1 of 1");
            find_expect(&ctl, &ws, sc, "Component-ok", "Match 1 of 1");
            find_expect(&ctl, &ws, sc, "MDX journey heading", "Match 1 of 1");
            // The source of the expression is not shown as text.
            find_expect(&ctl, &ws, sc, "6 * 7", "No matches");

            if error_card_count(&ctl, &ws, sc) != 0 {
                fail(&ctl, &ws, sc, "no MDX error card for a valid file", "card showing");
            }
            let bytes = std::fs::read(&path).expect("re-read deck.mdx");
            if bytes != DECK_MDX.as_bytes() {
                fail(&ctl, &ws, sc, "deck.mdx unchanged on disk", &format!("{bytes:?}"));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn find(h: &Harness) {
    h.scenario(
        "mdx preview find counts matches, steps to the next and reports no matches",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _path, mut ctl) = start(sc, "deck.mdx", DECK_MDX);
            wait_frame(&ctl, &ws, sc);
            open_find(&ctl, &ws, sc);

            find_expect(&ctl, &ws, sc, "needle", "Match 1 of 2");
            ctl.click_until(
                NEXT_MATCH,
                &status_is("Match 2 of 2"),
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Next match steps to 2 of 2", &e.0));
            find_expect(&ctl, &ws, sc, "no-such-text-zzz", "No matches");
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn syntax_error(h: &Harness) {
    h.scenario(
        "mdx preview shows the error card for a file that does not compile",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, path, mut ctl) = start(sc, "broken.mdx", BROKEN_MDX);
            let card_text = format!(
                "return document.querySelector({})?.textContent ?? ''",
                json!(ERROR_CARD)
            );
            let text = ctl
                .wait_eval(&card_text, Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "MDX error card appears", &e.0));
            let text = text.as_str().unwrap_or_default();
            // The card names the document it is about.
            if !text.contains("broken.mdx") {
                fail(&ctl, &ws, sc, "error card names broken.mdx", text);
            }
            sc.note(format!("error card: {text}"));
            let bytes = std::fs::read(&path).expect("re-read broken.mdx");
            if bytes != BROKEN_MDX.as_bytes() {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "broken.mdx unchanged on disk",
                    &format!("{bytes:?}"),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn mdx_preview_renders_expression_and_component() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    render(&h);
}

#[test]
fn mdx_find_steps_through_matches() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    find(&h);
}

#[test]
fn mdx_syntax_error_shows_the_error_card() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    syntax_error(&h);
}
