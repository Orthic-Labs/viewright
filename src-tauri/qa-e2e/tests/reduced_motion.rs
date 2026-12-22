//! Real-app QA of the in-app Motion setting (bogusyogi/viewright#355): launches the `qa-native`
//! ViewRight hidden with a Markdown file, sets Settings > Editor > Motion to "reduced" and then to
//! "full", and checks the computed transition duration of one named element (`.vr-chrome`, the app
//! chrome that the global reduced-motion reset in document-workspace styles/index.css shortens). The
//! setting must reach the document root as `data-motion`, must survive a real app restart (the
//! persisted `vr.settings.v1` document is read back after `ctl.stop()` and a fresh launch), and the
//! Markdown file on disk must not change.
//!
//! The "full" state overrides an OS reduced-motion preference; this host is checked with the OS
//! setting as it is, so "full" proves the override only when the OS preference is set to reduce.
//!
//! Same launch, evidence and Windows workarounds as tests/markdown_reading.rs and
//! tests/distraction_free.rs; read tests/pdf_edit.rs's header for how to run it (`VIEWRIGHT_QA_BIN`,
//! from the user's login session).
//!
//! UNVERIFIED (not yet run): the Settings segmented-control option buttons are assumed to be
//! `<button>` elements with the text "reduced" and "full" inside `[role="dialog"]`, and the Editor
//! tab a `<button>` with the text "Editor" (markdown_reading.rs clicks its Typography tab the same way).

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "reduced_motion",
    state_js: Some(
        r#"return JSON.stringify({motion: document.documentElement.getAttribute('data-motion'), stored: localStorage.getItem('vr.settings.v1'), chrome: document.querySelector('.vr-chrome') ? getComputedStyle(document.querySelector('.vr-chrome')).transitionDuration : null, dialog: !!document.querySelector('[role="dialog"]'), doc: !!document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
const SETTINGS: &str = "[role=\"dialog\"]";
/// The element whose computed transition duration is compared (the app chrome, transition 200ms).
const NAMED: &str = ".vr-chrome";
const MD_SOURCE: &str = "# Motion title\n\nparagraph for the reduced motion journey\n";

/// The persisted settings document (`vr.settings.v1`) as a JS expression; a value here has been committed.
const STORED: &str = "JSON.parse(localStorage.getItem('vr.settings.v1') || '{}')";

/// JS (function body): truthy when every transition duration of `NAMED` is under 1ms (reduced).
fn reduced_js() -> String {
    format!(
        "return (() => {{ const el = document.querySelector('{NAMED}'); if (!el) return false; \
         return getComputedStyle(el).transitionDuration.split(',').every((s) => {{ const v = s.trim(); \
         return (v.endsWith('ms') ? Number.parseFloat(v) : Number.parseFloat(v) * 1000) < 1; }}); }})()"
    )
}

/// JS (function body): truthy when some transition duration of `NAMED` is at least 100ms (its own timing).
fn full_js() -> String {
    format!(
        "return (() => {{ const el = document.querySelector('{NAMED}'); if (!el) return false; \
         return getComputedStyle(el).transitionDuration.split(',').some((s) => {{ const v = s.trim(); \
         return (v.endsWith('ms') ? Number.parseFloat(v) : Number.parseFloat(v) * 1000) >= 100; }}); }})()"
    )
}

/// Waits for the launched Markdown file to be the selected tab with its live surface mounted.
fn wait_markdown_open(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.wait_eval(
        &active_tab_ends_with("/docs/motion.md"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "motion.md tab selected", &e.0));
    ctl.wait_eval(
        &format!("return !!document.querySelector('{DOC}')"),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "markdown live surface mounted", &e.0));
}

/// Opens Settings on the Editor section (where the Motion control lives).
fn open_editor(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.click_selector("button[aria-label=\"Settings\"]")
        .unwrap_or_else(|e| fail(ctl, ws, sc, "open Settings", &e.0));
    ctl.wait_eval(
        &format!("return !!document.querySelector('{SETTINGS}')"),
        Duration::from_secs(20),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "settings dialog", &e.0));
    qa_click_button_text(&FAIL, ctl, ws, sc, SETTINGS, "Editor");
}

/// Picks one Motion option ("reduced", "full" or "system") and waits for it to be committed and applied.
fn choose_motion(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, option: &str, value: &str) {
    qa_click_button_text(&FAIL, ctl, ws, sc, SETTINGS, option);
    let committed =
        format!("return (() => {{ const s = {STORED}; return s.motion === '{value}'; }})()");
    ctl.wait_eval(&committed, Duration::from_secs(30))
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("motion {value} committed"), &e.0));
    let applied =
        format!("return document.documentElement.getAttribute('data-motion') === '{value}';");
    ctl.wait_eval(&applied, Duration::from_secs(10))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                &format!("data-motion {value} on the root"),
                &e.0,
            )
        });
}

fn close_settings(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.click_selector("button[aria-label=\"Close settings\"]")
        .unwrap_or_else(|e| fail(ctl, ws, sc, "close Settings", &e.0));
    ctl.wait_eval(
        &format!("return !document.querySelector('{SETTINGS}')"),
        Duration::from_secs(20),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "settings dialog closed", &e.0));
}

fn reduced_motion(h: &Harness) {
    h.scenario(
        "the Motion setting reduces and restores the computed transition of the app chrome, survives a restart, the file untouched",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let md_path = docs.join("motion.md");
            std::fs::write(&md_path, MD_SOURCE.as_bytes()).expect("write motion.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &md_path);
            wait_markdown_open(&ctl, &ws, sc);

            // a. Baseline with no stored choice: the chrome keeps its own transition timing.
            ctl.wait_eval(&full_js(), Duration::from_secs(20))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "baseline chrome transition at its own timing", &e.0));

            // b. "reduced" forces the transition down, whatever the OS says.
            open_editor(&ctl, &ws, sc);
            choose_motion(&ctl, &ws, sc, "reduced", "reduce");
            close_settings(&ctl, &ws, sc);
            ctl.wait_eval(&reduced_js(), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "reduced: chrome transition under 1ms", &e.0));

            // c. "full" restores the chrome's own transition timing.
            open_editor(&ctl, &ws, sc);
            choose_motion(&ctl, &ws, sc, "full", "full");
            close_settings(&ctl, &ws, sc);
            ctl.wait_eval(&full_js(), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "full: chrome transition at its own timing", &e.0));

            // d. Back to "reduced", then restart: the stored choice must survive the relaunch.
            open_editor(&ctl, &ws, sc);
            choose_motion(&ctl, &ws, sc, "reduced", "reduce");
            close_settings(&ctl, &ws, sc);
            let _ = ctl.stop();

            ctl = qa_launch(&FAIL, &ws, sc, &md_path);
            wait_markdown_open(&ctl, &ws, sc);
            let restored = format!(
                "return (() => {{ const s = {STORED}; return s.motion === 'reduce' && document.documentElement.getAttribute('data-motion') === 'reduce'; }})()"
            );
            ctl.wait_eval(&restored, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "reduce choice survives the restart", &e.0));
            ctl.wait_eval(&reduced_js(), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "after restart: chrome transition under 1ms", &e.0));

            let bytes = std::fs::read(Path::new(&md_path)).expect("re-read motion.md");
            if bytes != MD_SOURCE.as_bytes() {
                fail(&ctl, &ws, sc, "motion.md bytes unchanged", &format!("{} bytes on disk differ", bytes.len()));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn reduced_motion_setting_applies_and_persists() {
    viewright_qa::run_journey(reduced_motion);
}
