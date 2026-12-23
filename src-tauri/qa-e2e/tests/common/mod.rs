//! Helpers shared by the native journeys (shell, pdf_edit, formats, upgrade). The page error
//! recorder, failure evidence, log tail & selector clicks use rightkit-qa. VR supplies
//! its workspace-ready check & scroll-and-suffix helper (docs/rightkit-exceptions/README.md#qa-helpers).

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_qa::control::{self, Control, LaunchSpec, Mode};
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::lock::{self, LockOptions};
use rightkit_qa::workspace::{self, QaWorkspace};
use serde_json::json;

// The journey helpers (failure wrapper, point clicks, file polls, clipboard, ZIP fixture) live in
// rightkit-qa::journey; re-exported here so the journeys name them as before.
pub use rightkit_qa::journey::{
    assert_file_unchanged, click_until, point_of_js, read_clipboard, stored_zip, wait_file,
    write_clipboard, Fail, FileGoal,
};

/// The env var that turns failure screenshots on (`1`). Screenshots are audit evidence only.
pub const VISUAL_ENV: &str = "VIEWRIGHT_QA_VISUAL";

/// The app's Safe frame: the HTML preview iframe in the active pane.
pub const SAFE_FRAME: &str = "[data-vr-pane-state=\"active\"] iframe[title=\"HTML preview\"]";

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

fn app_binary() -> PathBuf {
    let binary = PathBuf::from(
        std::env::var_os("VIEWRIGHT_QA_BIN")
            .expect("set VIEWRIGHT_QA_BIN to the installed ViewRight executable"),
    );
    assert!(
        binary.is_absolute() && binary.is_file(),
        "VIEWRIGHT_QA_BIN must name an existing absolute executable path: {}",
        binary.display()
    );
    binary
}

pub fn fresh_workspace(sc: &Scenario, label: &str) -> QaWorkspace {
    // workspace::create also creates the Windows known-folder profile directories.
    // `workspace::create` already returns plain drive paths on Windows (rightkit-qa `workspace.rs`
    // `util::plain_path`), so no local rewrite is needed.
    workspace::create(&sc.scratch(label), None, "viewright").expect("qa workspace")
}

/// Screenshots are audit evidence only. Set VIEWRIGHT_QA_VISUAL=1 (`pnpm qa:native:visual`) to take them.
pub fn visual_enabled() -> bool {
    std::env::var(VISUAL_ENV).map(|v| v == "1").unwrap_or(false)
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

/// A document opens for reading. Presses Edit, unless it is already being edited, and waits for the
/// button to read Done. Every journey that changes a document calls this first.
pub fn start_editing(f: &Fail, ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let editing = "return !!document.querySelector('[data-vr-edit-toggle=\"done\"]')";
    if ctl.eval(editing).unwrap_or_default() == json!(true) {
        return;
    }
    ctl.click_until(
        "[data-vr-edit-toggle=\"edit\"]",
        editing,
        3,
        Duration::from_secs(8),
    )
    .unwrap_or_else(|e| f.fail(ctl, ws, sc, "Edit starts editing", &e.0));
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

/// The page scripts of rightkit-qa::journey for the app's Safe frame.
pub fn frame_point_js(selector: &str) -> String {
    rightkit_qa::journey::frame_point_js(SAFE_FRAME, selector)
}

pub fn any_point_js(selector: &str) -> String {
    rightkit_qa::journey::any_point_js(SAFE_FRAME, selector)
}

pub fn any_exists_js(selector: &str) -> String {
    rightkit_qa::journey::any_exists_js(SAFE_FRAME, selector)
}

pub fn set_any_input_js(selector: &str, value: &str) -> String {
    rightkit_qa::journey::set_any_input_js(SAFE_FRAME, selector, value)
}

/// Clicks the point of `selector` in the Safe frame, or in the parent document, until `done` is
/// truthy (three clicks at most).
pub fn click_any_until(
    f: &Fail,
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    selector: &str,
    done: &str,
) {
    let target = rightkit_qa::journey::FrameElement {
        frame: SAFE_FRAME,
        selector,
    };
    rightkit_qa::journey::click_any_until(f, ctl, ws, sc, what, target, done);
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
