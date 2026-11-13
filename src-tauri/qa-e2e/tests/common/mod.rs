//! Helpers shared by the native journeys (shell, pdf_edit, formats, upgrade). The page error
//! recorder, failure evidence file, log tail, selector click-until-state and the first-run legal
//! gate are rightkit-qa's (`Control::record_page_errors`, `failure_evidence`, `log_tail`,
//! `click_until`, `pass_legal_gate`); the scroll-and-suffix `click_until` free function stays here.
//!
//! The journeys run on the owner's real ViewRight data under a snapshot: `rightkit-qa.toml`
//! `[snapshot]` names what is copied and put back, and [`harness`] arms it (`Harness::with_snapshot`).
#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_qa::config::QaConfig;
use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::{self, QaWorkspace};
use serde_json::{json, Value};

pub const ACTIVE_TAB: &str = "[data-vr-tab-path][aria-selected=\"true\"]";

/// The journeys' `rightkit-qa.toml` (next to this crate's manifest).
pub fn qa_config() -> QaConfig {
    QaConfig::load(&Path::new(env!("CARGO_MANIFEST_DIR")).join("rightkit-qa.toml"))
        .expect("load rightkit-qa.toml")
}

/// The harness every journey test runs under, armed with the `[snapshot]` of `rightkit-qa.toml`:
/// the app's real data folders and credential items are copied now and restored and verified when
/// the last clone of the harness drops. Panics (instead of launching) when the snapshot cannot be
/// taken, for example while ViewRight is running.
pub fn harness() -> Harness {
    let config = qa_config();
    Harness::new("viewright", env!("CARGO_MANIFEST_DIR"))
        .expect("rightkit-qa harness")
        .with_snapshot(config.require_snapshot().expect("[snapshot] in rightkit-qa.toml"))
}

pub fn app_binary() -> PathBuf {
    if let Some(p) = std::env::var_os("VIEWRIGHT_QA_BIN") {
        return PathBuf::from(p);
    }
    // `rustright cargo` owns the target directory; the test executable sits in `<target>/release/deps`.
    let exe = std::env::current_exe().expect("current test executable");
    let release = exe
        .parent()
        .and_then(Path::parent)
        .expect("target/release directory")
        .to_path_buf();
    release.join(if cfg!(windows) {
        "viewright.exe"
    } else {
        "viewright"
    })
}

pub fn fresh_workspace(sc: &Scenario, label: &str) -> QaWorkspace {
    // The workspace is the run's scratch directory (fixtures, evidence); the app does not get it as
    // its home or data folder. `workspace::create` returns plain drive paths on Windows.
    workspace::create(&sc.scratch(label), None, "viewright").expect("qa workspace")
}

/// Screenshots are audit evidence only. Set VIEWRIGHT_QA_VISUAL=1 (`pnpm qa:native:visual`) to take them.
pub fn visual_enabled() -> bool {
    std::env::var("VIEWRIGHT_QA_VISUAL")
        .map(|v| v == "1")
        .unwrap_or(false)
}

/// How one journey reports a failure: its name and an optional JS function body whose JSON
/// string result is printed as the page state.
pub struct Fail {
    pub label: &'static str,
    pub state_js: Option<&'static str>,
}

impl Fail {
    /// Fails the scenario with the page's recent errors and the app log tail; a screenshot only when visual.
    pub fn fail(
        &self,
        ctl: &Control,
        _ws: &QaWorkspace,
        sc: &Scenario,
        what: &str,
        detail: &str,
    ) -> ! {
        // 0.7.1 writes `<dir>/FAIL-failure.json` (url, page errors, log tail, screenshot path) and
        // returns its path; the PNG is only written in a visual run.
        let evidence = match ctl.failure_evidence(sc.dir(), "FAIL", visual_enabled()) {
            Ok(path) => {
                let shot = sc.dir().join("FAIL-failure.png");
                if shot.is_file() {
                    sc.keep("failure", &shot);
                }
                std::fs::read_to_string(&path)
                    .unwrap_or_else(|e| format!("unreadable {}: {e}", path.display()))
            }
            Err(e) => format!("failure evidence unavailable: {}", e.0),
        };
        let state = match self.state_js {
            Some(js) => format!(
                "\nstate: {}",
                ctl.eval(js).map(|v| v.to_string()).unwrap_or_default()
            ),
            None => String::new(),
        };
        panic!(
            "{} scenario failed at: {what}\n{detail}{state}\n{}",
            self.label, evidence
        );
    }
}

/// Completes the first-run legal gate through the real UI when it shows (`Control::pass_legal_gate`;
/// the owner's real data usually holds the acceptance already, and then there is no gate). The app
/// counts as mounted once its content plane shows.
pub fn accept_legal_gate(f: &Fail, ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.wait_eval(
        "return !!document.querySelector('[data-vr-content-plane]') || !!document.querySelector('.rk-legal-gate')",
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| f.fail(ctl, ws, sc, "app mount", &e.0));
    ctl.pass_legal_gate("individual", Duration::from_secs(5))
        .unwrap_or_else(|e| f.fail(ctl, ws, sc, "pass the legal gate", &e.0));
    ctl.wait_eval(
        "return !!document.querySelector('[data-vr-content-plane]') && !document.querySelector('.rk-legal-gate')",
        Duration::from_secs(30),
    )
    .unwrap_or_else(|e| f.fail(ctl, ws, sc, "workspace after legal gate", &e.0));
}

/// JS (a function body) that is truthy once the active tab's path, with separators normalised to `/`,
/// ends with `suffix`. Paths differ in separator and drive prefix across platforms, so only a suffix
/// is ever compared.
pub fn active_tab_ends_with(suffix: &str) -> String {
    format!(
        "return (document.querySelector('{ACTIVE_TAB}')?.getAttribute('data-vr-tab-path') ?? '').replace(/\\\\/g, '/').endsWith({})",
        json!(suffix)
    )
}

/// JS (a function body) returning the viewport centre of the first `selector` match whose
/// `attr` value, separators normalised to `/`, ends with `suffix`. The match is scrolled into view
/// first; it returns null while the element is missing or not fully inside the viewport.
pub fn point_of_js(selector: &str, attr: &str, suffix: &str) -> String {
    format!(
        "return (() => {{ const el = [...document.querySelectorAll({sel})].find((n) => (n.getAttribute({attr}) ?? '').replace(/\\\\/g, '/').endsWith({suffix})); \
         if (!el) return null; el.scrollIntoView({{block: 'center', inline: 'nearest'}}); const r = el.getBoundingClientRect(); \
         if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight) return null; return [r.left + r.width / 2, r.top + r.height / 2]; }})()",
        sel = json!(selector),
        attr = json!(attr),
        suffix = json!(suffix),
    )
}

/// Clicks the element `point_js` finds and waits until `done_js` is truthy. The first click into a
/// hidden WebView2 can be spent on activating the surface, and a row can shift while the sidebar is
/// still scrolling to the revealed file, so the point is re-read and the click repeated (never more
/// than three real clicks) until the state is reached.
pub fn click_until(
    f: &Fail,
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    point_js: &str,
    done_js: &str,
) {
    for _ in 0..3 {
        if ctl.eval(done_js).unwrap_or(Value::Null) == json!(true) {
            return;
        }
        let point = ctl
            .wait_eval(point_js, Duration::from_secs(20))
            .unwrap_or_else(|e| f.fail(ctl, ws, sc, &format!("locate {what}"), &e.0));
        let (x, y) = (
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
        );
        ctl.click(x, y, "left", 1)
            .unwrap_or_else(|e| f.fail(ctl, ws, sc, &format!("click {what}"), &e.0));
        if ctl.wait_eval(done_js, Duration::from_secs(8)).is_ok() {
            return;
        }
    }
    f.fail(ctl, ws, sc, what, "state never reached after three clicks");
}
