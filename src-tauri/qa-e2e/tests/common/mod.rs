//! Helpers shared by the native journeys (shell, pdf_edit, formats, upgrade). The page error
//! recorder, failure evidence, log tail & selector clicks use rightkit-qa. VR supplies
//! its workspace-ready check & scroll-and-suffix helper (docs/rightkit-exceptions/M20.md).
#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_qa::control::{self, Control, LaunchSpec, Mode};
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::lock::{self, LockOptions};
use rightkit_qa::workspace::{self, QaWorkspace};
use serde_json::{json, Value};

pub const ACTIVE_TAB: &str = "[data-vr-tab-path][aria-selected=\"true\"]";

/// Installed journeys share one app profile. Keep ownership until the harness has dropped.
pub fn run_journey(run: fn(&Harness)) {
    let lock_path = std::env::temp_dir().join("viewright-native-e2e.lock");
    let options = LockOptions {
        timeout: Duration::from_secs(60 * 60),
        ..LockOptions::default()
    };
    let _owner = lock::acquire(&lock_path, "viewright", &options)
        .expect("acquire ViewRight installed-journey lock");
    let harness =
        Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    run(&harness);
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
    // workspace::create also creates the Windows known-folder profile directories.
    // `workspace::create` already returns plain drive paths on Windows (rightkit-qa `workspace.rs`
    // `util::plain_path`), so no local rewrite is needed.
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

/// Return when the workspace is ready. A current receipt opens it directly.
pub fn accept_legal_gate(f: &Fail, ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let mounted = ctl
        .wait_eval(
            "if (document.querySelector('.rk-legal-gate')) return 'gate'; \
             return document.querySelector('[data-vr-content-plane]') ? 'workspace' : null;",
            Duration::from_secs(60),
        )
        .unwrap_or_else(|e| f.fail(ctl, ws, sc, "app mount", &e.0));
    match mounted.as_str() {
        Some("workspace") => return,
        Some("gate") => {}
        _ => f.fail(ctl, ws, sc, "app mount", "unexpected mount state"),
    }
    for selector in [
        ".rk-legal-gate input[type=\"radio\"][value=\"individual\"]",
        ".rk-legal-gate input[type=\"checkbox\"]",
    ] {
        // The first click into a hidden WebView2 can be spent on activating the surface.
        let checked = format!("return document.querySelector('{selector}')?.checked === true");
        ctl.click_until(selector, &checked, 3, Duration::from_secs(2))
            .unwrap_or_else(|e| f.fail(ctl, ws, sc, selector, &e.0));
    }
    let agree = ".rk-legal-gate__agree:enabled";
    ctl.wait_eval(
        &format!("return !!document.querySelector('{agree}')"),
        Duration::from_secs(10),
    )
    .unwrap_or_else(|e| f.fail(ctl, ws, sc, "legal acceptance enabled", &e.0));
    ctl.click_selector(agree)
        .unwrap_or_else(|e| f.fail(ctl, ws, sc, "submit legal acceptance", &e.0));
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

/// Launches the qa-native build hidden at 1440x900 with `open` queued through the QA-only open key
/// and the QA home as the app's Home, records page errors and completes the legal gate. Returns the
/// control session with the app mounted and the workspace shown.
pub fn qa_launch(f: &Fail, ws: &QaWorkspace, sc: &Scenario, open: &Path) -> Control {
    let ctl = launch_before_legal_gate(ws, sc, Some(open), 900);
    accept_legal_gate(f, &ctl, ws, sc);
    ctl
}

/// PDF diagnostics also sample the mounted window before assent.
pub fn launch_before_legal_gate(
    ws: &QaWorkspace,
    sc: &Scenario,
    open: Option<&Path>,
    viewport_height: u32,
) -> Control {
    let mut env = vec![(
        "RIGHTKIT_VIEWRIGHT_QA_HOME".into(),
        ws.home.to_string_lossy().into_owned(),
    )];
    if let Some(path) = open {
        env.push((
            "RIGHTKIT_VIEWRIGHT_QA_OPEN".into(),
            path.to_string_lossy().into_owned(),
        ));
    }
    let spec = LaunchSpec {
        focus: false,
        binary: app_binary(),
        mode: Mode::Hidden,
        env,
        startup_timeout: Duration::from_secs(120),
        label: "ViewRight".into(),
    };
    let ctl =
        control::launch(&spec, ws, sc.tracker()).expect("launch viewright (qa-native build?)");
    let _ = ctl.record_page_errors();
    if std::env::var_os("VIEWRIGHT_QA_NO_VIEWPORT").is_none() {
        let _ = ctl.set_viewport(1440, viewport_height);
    }
    ctl
}

/// Clicks the first enabled `button` inside `scope` whose trimmed text is `text` and returns once
/// the click was delivered (the caller waits for the resulting state).
pub fn qa_click_button_text(
    f: &Fail,
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    scope: &str,
    text: &str,
) {
    let js = format!(
        "return (() => {{ const b = [...document.querySelectorAll({scope} + ' button')].find((x) => x.textContent.trim() === {text} && !x.disabled); \
         if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()",
        scope = json!(scope),
        text = json!(text),
    );
    let point = ctl
        .wait_eval(&js, Duration::from_secs(20))
        .unwrap_or_else(|e| f.fail(ctl, ws, sc, &format!("locate button {text}"), &e.0));
    ctl.click(
        point[0].as_f64().unwrap_or(0.0),
        point[1].as_f64().unwrap_or(0.0),
        "left",
        1,
    )
    .unwrap_or_else(|e| f.fail(ctl, ws, sc, &format!("click button {text}"), &e.0));
}

/// JS (a function body) that sets an `<input>`'s value through the native setter and fires the
/// `input` event, so React's onChange runs exactly as for a user edit. Returns true when the input exists.
pub fn qa_set_input_js(selector: &str, value: &str) -> String {
    format!(
        "return (() => {{ const el = document.querySelector({sel}); if (!el) return false; \
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, {val}); \
         el.dispatchEvent(new Event('input', {{bubbles: true}})); return true; }})()",
        sel = json!(selector),
        val = json!(value),
    )
}
