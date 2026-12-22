//! Real-app QA that a web link inside an opened HTML document does not navigate the ViewRight window
//! (#391). Launches the `qa-native` ViewRight hidden with a real `.html` file and drives it through
//! the UI only.
//!
//! * `html_web_link_does_not_navigate_app_window`: the Interactive page has a link to an http address
//!   on a closed loopback port (no real website is contacted). The page's own click listener writes
//!   LINK-SEEN-391 into the page, so the check proves the click reached the link. Find must then see
//!   that marker, the document must still be the active tab, the page bytes must be unchanged, and no
//!   alert may appear. Clicking the link may hand the address to the desktop's default browser.
//!
//! Not covered here (see the report): the installed Web-URL live preview (#343) needs a served page,
//! and no existing journey starts a local server; the shell lifecycle and JS hardening of the
//! external-URL window are not observable through the driver.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! legal-gate handling with the other native journeys (`common/mod.rs`).

mod common;

use std::path::{Path, PathBuf};
use std::time::Duration;

use common::*;
use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

const FAIL: Fail = Fail {
    label: "web_url",
    state_js: Some(
        "return document.querySelector('[data-vr-tab-path][aria-selected=\"true\"]')?.getAttribute('data-vr-tab-path') ?? null",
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
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";

/// The link sits at a fixed place in the frame (position fixed, 40px/120px, 200x40), so its centre is
/// at (140, 140) inside the frame. The marker is assembled at run time so the source never holds it.
const LINK_HTML: &str = r#"<!doctype html><html><head><title>Web link</title></head><body><main><h1>Web link page</h1><p id="out">waiting</p><a id="ext" href="http://127.0.0.1:9/vr-qa-probe" style="position:fixed;left:40px;top:120px;display:block;width:200px;height:40px">External probe link</a></main>
<script>
document.getElementById('ext').addEventListener('click', function () {
  document.getElementById('out').textContent = 'LINK-' + 'SEEN-391';
});
</script></body></html>"#;

/// Writes `docs/ext.html`, opens it and waits for the default Interactive preview frame.
fn start(sc: &Scenario) -> (QaWorkspace, PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let page = docs.join("ext.html");
    std::fs::write(&page, LINK_HTML).expect("write ext.html");
    let ctl = qa_launch(&FAIL, &ws, sc, &page);
    ctl.wait_eval(
        &active_tab_ends_with("/docs/ext.html"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "ext.html tab selected", &e.0));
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

/// JS (function body) returning the parent-viewport centre of the link inside the Interactive frame,
/// or null while the frame is missing or too small to hold it. The frame is opaque-origin, so its
/// inner element cannot be queried; the link's fixed position is used instead.
fn interactive_link_point_js() -> String {
    format!(
        "return (() => {{ const f = document.querySelector({frame}); if (!f) return null; \
         const fr = f.getBoundingClientRect(); if (fr.width < 260 || fr.height < 180) return null; \
         const x = fr.left + 140, y = fr.top + 140; \
         if (y < 0 || y > innerHeight) return null; return [x, y]; }})()",
        frame = json!(INTERACTIVE_FRAME),
    )
}

fn assert_file_unchanged(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    expected: &str,
) {
    let bytes = std::fs::read(path).expect("re-read ext.html");
    if bytes != expected.as_bytes() {
        fail(
            ctl,
            ws,
            sc,
            "ext.html unchanged on disk",
            &format!("{bytes:?}"),
        );
    }
}

/// Opens the Find bar with its shortcut. Returns at once when the bar is already open.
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

/// #391: a web link in an opened HTML document does not navigate the app window.
fn web_link_does_not_navigate(h: &Harness) {
    h.scenario(
        "html preview: a web link does not navigate the ViewRight window",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start(sc);
            open_find(&ctl, &ws, sc);
            // Each attempt clicks the link, then re-runs Find for the marker the page writes on click.
            let marker_found = format!(
                "return /^Match 1 of [1-9][0-9]*$/.test(document.querySelector('{FIND} [role=\"status\"]')?.textContent ?? '')"
            );
            ctl.eval(&qa_set_input_js(FIND_INPUT, "LINK-SEEN-391"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type the marker", &e.0));
            let mut clicked = false;
            for _ in 0..3 {
                let point = ctl
                    .wait_eval(&interactive_link_point_js(), Duration::from_secs(20))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "locate the link in the frame", &e.0));
                ctl.click(
                    point[0].as_f64().unwrap_or(0.0),
                    point[1].as_f64().unwrap_or(0.0),
                    "left",
                    1,
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click the web link", &e.0));
                ctl.eval(&qa_set_input_js(FIND_INPUT, "LINK-SEEN-391"))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "re-run the marker search", &e.0));
                if ctl.wait_eval(&marker_found, Duration::from_secs(8)).is_ok() {
                    clicked = true;
                    break;
                }
            }
            if !clicked {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the click reached the web link",
                    "LINK-SEEN-391 never appeared after three clicks",
                );
            }
            // The page is still the document in the window: its own text is found, the tab is active.
            open_find(&ctl, &ws, sc);
            find_status(&ctl, &ws, sc, "Web link page", None);
            if ctl.eval(&active_tab_ends_with("/docs/ext.html")).unwrap_or_default() != json!(true) {
                fail(&ctl, &ws, sc, "ext.html still the active tab", "active tab changed");
            }
            let alerts = ctl
                .eval("return document.querySelectorAll('[role=\"alert\"]').length")
                .unwrap_or_default();
            if alerts != json!(0) {
                fail(&ctl, &ws, sc, "no alert after the web link", &format!("{alerts}"));
            }
            assert_file_unchanged(&ctl, &ws, sc, &page, LINK_HTML);
            close_find(&ctl, &ws, sc);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_web_link_does_not_navigate_app_window() {
    common::run_journey(web_link_does_not_navigate);
}
