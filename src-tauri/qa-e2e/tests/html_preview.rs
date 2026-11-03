//! Real-app QA of the HTML preview, replacing the deleted browser-style `qa-html-consolidation` and
//! `qa-html-interactive` journeys: launches the `qa-native` ViewRight hidden with a real `.html`
//! file and drives it through the real UI only.
//!
//! * `html_modes_render_run_scripts_only_when_interactive`: the Interactive frame renders and runs
//!   the page script, the scripts switch moves to the Safe (scriptless) frame, which renders the
//!   same page without running it, and the switch moves back. Page content is proven through the
//!   Find bar (the Interactive frame has an opaque origin, so the parent cannot read it) and, for
//!   the same-origin Safe frame, through its document text.
//! * `html_find_works_in_both_modes`: Find reports matches and "No matches" in both modes.
//! * `html_local_link_opens_in_app`: a real click on a link to a sibling `.html` file (Safe mode)
//!   shows the linked page inside ViewRight.
//!
//! DROPPED from the old journeys (they need an injected host or an observer the installed app does
//! not have): exact-byte save assertions through `window.__viewrightQaText`; the CDP observer of the
//! opaque Interactive frame (live CSS update, authored viewport meta, inline-handler click count,
//! meta-refresh and parent-isolation probes, remote `http` script, development-server notice);
//! runtime-only block refusal toast and the block-edit planner journeys; clicking a link inside the
//! Interactive frame (its DOM cannot be read, so the navigation cannot be observed).
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "html_preview",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), interactive: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]'), safe: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="HTML preview"]'), scripts: document.querySelector('button[role="switch"][aria-label^="Scripts o"]')?.getAttribute('aria-checked') ?? null, status: document.querySelector('[role="search"][aria-label="Find in document"] [role="status"]')?.textContent ?? null, alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const INTERACTIVE_FRAME: &str =
    "[data-vr-pane-state=\"active\"] iframe[title=\"Interactive HTML preview\"]";
const SAFE_FRAME: &str = "[data-vr-pane-state=\"active\"] iframe[title=\"HTML preview\"]";
/// The HTML scripts switch (`DocActionBar.tsx` ScriptsSwitch). `DocStatsPill` has another
/// `role="switch"`, so the label prefix keeps this one unambiguous.
const SCRIPTS_SWITCH: &str = "button[role=\"switch\"][aria-label^=\"Scripts o\"]";
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";

const PAGE_HTML: &str = "<!doctype html><html><head><title>Page one</title></head><body>\
<main><h1>Journey page one</h1><p>Static paragraph alpha</p>\
<p id=\"out\">script not run</p><a href=\"other.html\">Go to the other page</a></main>\
<script>document.getElementById('out').textContent='script ran '+'marker';</script>\
</body></html>";
const OTHER_HTML: &str = "<!doctype html><html><head><title>Page two</title></head><body>\
<main><h1>Journey page two</h1><p>Second page body</p></main></body></html>";

/// Launches with `docs/page.html` (and its sibling `docs/other.html`) and waits for the default
/// Interactive preview frame.
fn start(sc: &Scenario) -> (QaWorkspace, PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let page = docs.join("page.html");
    std::fs::write(&page, PAGE_HTML).expect("write page.html");
    std::fs::write(docs.join("other.html"), OTHER_HTML).expect("write other.html");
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

/// JS (function body) that is truthy once the Safe frame's own text contains `text`. The Safe frame
/// is same-origin (`sandbox="allow-same-origin"`), so its document is readable.
fn safe_has(text: &str) -> String {
    format!(
        "return (() => {{ try {{ return (document.querySelector({frame})?.contentDocument?.body?.innerText ?? '').includes({text}); }} catch (e) {{ return false; }} }})()",
        frame = json!(SAFE_FRAME),
        text = json!(text),
    )
}

/// Moves the scripts switch to `interactive` (true = Interactive/scripts on) with a real click and
/// waits for the matching frame to replace the other one.
fn set_interactive(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, interactive: bool) {
    let want = if interactive { "true" } else { "false" };
    let checked = format!(
        "return document.querySelector({})?.getAttribute('aria-checked') === '{want}'",
        json!(SCRIPTS_SWITCH)
    );
    if ctl.eval(&checked).unwrap_or_default() != json!(true) {
        ctl.click_until(SCRIPTS_SWITCH, &checked, 3, Duration::from_secs(8))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "scripts switch click", &e.0));
    }
    let (shown, hidden) = if interactive {
        (INTERACTIVE_FRAME, SAFE_FRAME)
    } else {
        (SAFE_FRAME, INTERACTIVE_FRAME)
    };
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({}) && !document.querySelector({})",
            json!(shown),
            json!(hidden)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            &format!(
                "{} frame replaces the other",
                if interactive { "Interactive" } else { "Safe" }
            ),
            &e.0,
        )
    });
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

/// Types `query` into the open Find bar and waits until its status line satisfies `expect`
/// (`Some(text)` = exactly that text, `None` = "Match 1 of N").
fn find_status(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, query: &str, expect: Option<&str>) {
    let done = ctl
        .eval(&qa_set_input_js(FIND_INPUT, query))
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("type {query:?}"), &e.0));
    if done != json!(true) {
        fail(ctl, ws, sc, "Find input present", "input not found");
    }
    let status = format!(
        "document.querySelector({})?.textContent ?? ''",
        json!(format!("{FIND} [role=\"status\"]"))
    );
    let js = match expect {
        Some(text) => format!("return ({status}) === {}", json!(text)),
        None => format!("return /^Match 1 of [1-9][0-9]*$/.test({status})"),
    };
    ctl.wait_eval(&js, Duration::from_secs(30))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                &format!(
                    "Find status for {query:?} is {}",
                    expect.unwrap_or("Match 1 of N")
                ),
                &e.0,
            )
        });
}

fn close_find(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let gone = format!("return !document.querySelector({})", json!(FIND));
    for _ in 0..3 {
        let _ = ctl.key("escape");
        if ctl.wait_eval(&gone, Duration::from_secs(5)).is_ok() {
            return;
        }
    }
    fail(ctl, ws, sc, "Escape closes the Find bar", "bar still open");
}

fn assert_file_unchanged(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    expected: &str,
) {
    let bytes = std::fs::read(path).expect("re-read page.html");
    if bytes != expected.as_bytes() {
        fail(
            ctl,
            ws,
            sc,
            "page.html unchanged on disk",
            &format!("{bytes:?}"),
        );
    }
}

fn modes(h: &Harness) {
    h.scenario(
        "html preview: Interactive runs the page script, Safe does not, the switch toggles both ways",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start(sc);

            // a. Interactive: the switch reads ON and the page script's text is what Find sees.
            let on = format!(
                "return document.querySelector({})?.getAttribute('aria-checked') === 'true'",
                json!(SCRIPTS_SWITCH)
            );
            ctl.wait_eval(&on, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "switch reads Interactive on open", &e.0));
            open_find(&ctl, &ws, sc);
            find_status(&ctl, &ws, sc, "script ran marker", None);
            // The text the script replaced is gone, so this is not a static page.
            find_status(&ctl, &ws, sc, "script not run", Some("No matches"));
            close_find(&ctl, &ws, sc);

            // b. Safe: scriptless frame, same page, the script did not run.
            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Static paragraph alpha"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame renders the page", &e.0));
            ctl.wait_eval(&safe_has("script not run"), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame keeps the unscripted text", &e.0));
            if ctl.eval(&safe_has("script ran marker")).unwrap_or_default() == json!(true) {
                fail(&ctl, &ws, sc, "Safe frame must not run page scripts", "marker present");
            }

            // c. Back to Interactive: the script runs again in a fresh frame.
            set_interactive(&ctl, &ws, sc, true);
            open_find(&ctl, &ws, sc);
            find_status(&ctl, &ws, sc, "script ran marker", None);

            assert_file_unchanged(&ctl, &ws, sc, &page, PAGE_HTML);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn find(h: &Harness) {
    h.scenario(
        "html preview: Find reports matches and no matches in Interactive and Safe",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start(sc);

            open_find(&ctl, &ws, sc);
            find_status(
                &ctl,
                &ws,
                sc,
                "Static paragraph alpha",
                Some("Match 1 of 1"),
            );
            find_status(&ctl, &ws, sc, "no-such-text-zzz", Some("No matches"));
            close_find(&ctl, &ws, sc);

            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Static paragraph alpha"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame renders the page", &e.0));
            open_find(&ctl, &ws, sc);
            find_status(
                &ctl,
                &ws,
                sc,
                "Static paragraph alpha",
                Some("Match 1 of 1"),
            );
            find_status(&ctl, &ws, sc, "no-such-text-zzz", Some("No matches"));

            assert_file_unchanged(&ctl, &ws, sc, &page, PAGE_HTML);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn link(h: &Harness) {
    h.scenario(
        "html preview: a link to another local html file opens inside ViewRight",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _page, mut ctl) = start(sc);
            // Safe mode: its frame is same-origin, so the link's real position can be read and
            // then clicked with a real pointer.
            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Journey page one"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame shows page one", &e.0));
            let point_js = format!(
                "return (() => {{ try {{ const f = document.querySelector({frame}); \
                 const a = f?.contentDocument?.querySelector('a'); if (!a) return null; \
                 const fr = f.getBoundingClientRect(); const r = a.getBoundingClientRect(); \
                 if (r.width <= 0 || r.height <= 0) return null; \
                 return [fr.left + r.left + r.width / 2, fr.top + r.top + r.height / 2]; }} \
                 catch (e) {{ return null; }} }})()",
                frame = json!(SAFE_FRAME),
            );
            let landed = safe_has("Journey page two");
            let mut opened = false;
            for _ in 0..3 {
                let point = ctl
                    .wait_eval(&point_js, Duration::from_secs(20))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "locate the link in the frame", &e.0));
                ctl.click(
                    point[0].as_f64().unwrap_or(0.0),
                    point[1].as_f64().unwrap_or(0.0),
                    "left",
                    1,
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click the link", &e.0));
                if ctl.wait_eval(&landed, Duration::from_secs(8)).is_ok() {
                    opened = true;
                    break;
                }
            }
            if !opened {
                fail(&ctl, &ws, sc, "linked page shown in the preview", "three clicks, no navigation");
            }
            // The page one content is gone, not stacked under the new page.
            if ctl.eval(&safe_has("Journey page one")).unwrap_or_default() == json!(true) {
                fail(&ctl, &ws, sc, "page one replaced by page two", "page one text still shown");
            }
            let alerts = ctl
                .eval("return document.querySelectorAll('[role=\"alert\"]').length")
                .unwrap_or_default();
            if alerts != json!(0) {
                fail(&ctl, &ws, sc, "no alert after the link opens", &format!("{alerts}"));
            }
            let tabs = ctl
                .eval("return [...document.querySelectorAll('[data-vr-tab-path]')].map((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/'))")
                .unwrap_or_default();
            sc.note(format!("tabs after link navigation: {tabs}"));
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_modes_render_run_scripts_only_when_interactive() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    modes(&h);
}

#[test]
fn html_find_works_in_both_modes() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    find(&h);
}

#[test]
fn html_local_link_opens_in_app() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    link(&h);
}
