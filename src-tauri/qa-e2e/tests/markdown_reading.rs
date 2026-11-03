//! Real-app QA of the Markdown reading controls (bogusyogi/viewright#353): launches the `qa-native`
//! ViewRight hidden with a Markdown file, sets the three Markdown reading settings (width, font size,
//! line spacing) through Settings > Typography, and asserts that `--md-measure`, `--md-size` and
//! `--md-leading` reach the document root, that the computed layout of the open tab changes live,
//! that the settings survive a real app restart (the WebView's boot cache is cleared first, so the
//! restart reads the native settings document), that "Follow Typography" clears each override, and
//! that the saved Markdown file's bytes on disk never change.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::{json, Value};

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "markdown_reading",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), vars: ['--md-measure', '--md-size', '--md-leading'].map(n => document.documentElement.style.getPropertyValue(n)), stored: localStorage.getItem('vr.settings.v1'), dialog: !!document.querySelector('[role="dialog"]'), doc: !!document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

/// The live Markdown surface of the selected tab (`MarkdownEditor.tsx`).
const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
const SETTINGS: &str = "[role=\"dialog\"]";
const MD_SOURCE: &str =
    "# Reading title\n\nfirst paragraph of the reading journey\n\nsecond paragraph\n";

/// The persisted settings document (`vr.settings.v1`, `SETTINGS_DOCUMENT_KEY`) as a JS expression. The
/// boot cache is written only after the native commit succeeds, so a value here has been committed.
const STORED: &str = "JSON.parse(localStorage.getItem('vr.settings.v1') || '{}')";

fn root_var(name: &str) -> String {
    format!("document.documentElement.style.getPropertyValue('{name}')")
}

/// Waits for the launched Markdown file to be the selected tab with its live surface mounted.
fn wait_markdown_open(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.wait_eval(
        &active_tab_ends_with("/docs/read.md"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "read.md tab selected", &e.0));
    ctl.wait_eval(
        &format!("return !!document.querySelector('{DOC}')"),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "markdown live surface mounted", &e.0));
}

/// Opens Settings on the Typography section.
fn open_typography(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.click_selector("button[aria-label=\"Settings\"]")
        .unwrap_or_else(|e| fail(ctl, ws, sc, "open Settings", &e.0));
    ctl.wait_eval(
        &format!("return !!document.querySelector('{SETTINGS}')"),
        Duration::from_secs(20),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "settings dialog", &e.0));
    qa_click_button_text(&FAIL, ctl, ws, sc, SETTINGS, "Typography");
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector('{SETTINGS} input[aria-label=\"Markdown font size\"]')"
        ),
        Duration::from_secs(20),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            "Typography section shows the Markdown sliders",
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

/// The active document's layout: computed font size, line height in px, left padding and width.
fn geometry(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str) -> Value {
    ctl.eval(&format!(
        "return (() => {{ const el = document.querySelector('{DOC}'); const s = getComputedStyle(el); \
         return {{size: s.fontSize, lineHeight: Number.parseFloat(s.lineHeight), pad: Number.parseFloat(s.paddingLeft), width: el.getBoundingClientRect().width}}; }})()"
    ))
    .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("read geometry: {what}"), &e.0))
}

fn markdown_reading(h: &Harness) {
    h.scenario(
        "markdown reading width, size and spacing apply live, persist, reset, and never touch the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let md_path = docs.join("read.md");
            std::fs::write(&md_path, MD_SOURCE).expect("write read.md");
            let bytes_before = std::fs::read(&md_path).expect("read read.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &md_path);
            wait_markdown_open(&ctl, &ws, sc);

            // a. Baseline: no override, so no --md-* variable is set.
            for name in ["--md-measure", "--md-size", "--md-leading"] {
                let value = ctl
                    .eval(&format!("return {}", root_var(name)))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("read {name}"), &e.0));
                if value != json!("") {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "no Markdown reading override on a fresh install",
                        &format!("{name} = {value}"),
                    );
                }
            }
            let baseline = geometry(&ctl, &ws, sc, "baseline");

            // b. Size to the maximum (28px), spacing and width to the minimum (1.2, 480px), through the
            // real Settings sliders (the native setter plus an input event is what a drag produces).
            open_typography(&ctl, &ws, sc);
            for (label, value) in [
                ("Markdown font size", "28"),
                ("Markdown line spacing", "1.2"),
                ("Markdown reading width", "480"),
            ] {
                let selector = format!("{SETTINGS} input[aria-label=\"{label}\"]");
                let done = ctl
                    .eval(&qa_set_input_js(&selector, value))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("set {label}"), &e.0));
                if done != json!(true) {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        &format!("{label} slider present"),
                        "input not found",
                    );
                }
            }
            let persisted = format!(
                "return (() => {{ const s = {STORED}; return s.markdownFontSizePx === 28 && Math.abs(s.markdownLineHeight - 1.2) < 0.001 && s.markdownReadingWidthPx === 480; }})()"
            );
            ctl.wait_eval(&persisted, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "reading settings committed", &e.0));
            close_settings(&ctl, &ws, sc);

            // c. The variables and the open tab's computed layout follow, live.
            let live_vars = format!(
                "return {} === '28px' && {} === '480px' && {} === '1.2' && getComputedStyle(document.querySelector('{DOC}')).fontSize === '28px'",
                root_var("--md-size"),
                root_var("--md-measure"),
                root_var("--md-leading"),
            );
            ctl.wait_eval(&live_vars, Duration::from_secs(30))
                .unwrap_or_else(|e| {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "live variables and computed size on the open tab",
                        &e.0,
                    )
                });
            let live = geometry(&ctl, &ws, sc, "live");
            let line_height = live["lineHeight"].as_f64().unwrap_or(0.0);
            if (line_height - 28.0 * 1.2).abs() > 0.6 {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "computed line height is size x spacing",
                    &format!("baseline {baseline}, live {live}"),
                );
            }
            // The 480px measure narrows the column: the inline padding grows from the baseline's.
            if live["pad"].as_f64().unwrap_or(0.0) <= baseline["pad"].as_f64().unwrap_or(f64::MAX) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "reading width narrowed the column",
                    &format!("baseline {baseline}, live {live}"),
                );
            }
            if baseline["size"] == live["size"] {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "font size changed the computed size",
                    &format!("baseline {baseline}, live {live}"),
                );
            }

            // d. Persistence across a real restart. The boot cache is cleared first, so the new process
            // can only read the native settings document.
            let _ = ctl.eval("localStorage.clear(); return 1");
            let _ = ctl.stop();
            ctl = qa_launch(&FAIL, &ws, sc, &md_path);
            wait_markdown_open(&ctl, &ws, sc);
            ctl.wait_eval(
                &format!(
                    "return {} === '28px' && {} === '480px' && {} === '1.2'",
                    root_var("--md-size"),
                    root_var("--md-measure"),
                    root_var("--md-leading"),
                ),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "reading variables restored after restart",
                    &e.0,
                )
            });
            ctl.wait_eval(&persisted, Duration::from_secs(30))
                .unwrap_or_else(|e| {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "reading settings re-read from the native store",
                        &e.0,
                    )
                });

            // e. Follow Typography clears each override and its variable.
            open_typography(&ctl, &ws, sc);
            for (label, var, key) in [
                ("Markdown font size", "--md-size", "markdownFontSizePx"),
                ("Markdown line spacing", "--md-leading", "markdownLineHeight"),
                (
                    "Markdown reading width",
                    "--md-measure",
                    "markdownReadingWidthPx",
                ),
            ] {
                let button =
                    format!("{SETTINGS} button[aria-label=\"{label}: follow Typography\"]");
                let _ = ctl.eval(&format!(
                    "document.querySelector({})?.scrollIntoView({{block: 'center'}}); return 1",
                    json!(button)
                ));
                ctl.click_until(
                    &button,
                    &format!("return {} === '' && {STORED}.{key} == null", root_var(var)),
                    3,
                    Duration::from_secs(8),
                )
                .unwrap_or_else(|e| {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        &format!("{label}: follow Typography clears {var}"),
                        &e.0,
                    )
                });
            }
            close_settings(&ctl, &ws, sc);
            let reset = geometry(&ctl, &ws, sc, "after reset");
            if reset["size"] != baseline["size"] {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "reset restores the baseline size",
                    &format!("baseline {baseline}, reset {reset}"),
                );
            }

            // f. The Markdown file on disk is byte-for-byte what the journey wrote: reading settings are
            // styling only. Read from the workspace path, not from the app.
            let bytes_after = std::fs::read(&md_path).expect("re-read read.md");
            if bytes_after != bytes_before {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "markdown file bytes unchanged on disk",
                    &format!("before {bytes_before:?}, after {bytes_after:?}"),
                );
            }
            ctl.wait_eval(
                "return !document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')",
                Duration::from_secs(10),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "tab stays clean", &e.0));
            sc.note(format!("baseline {baseline}; live {live}; reset {reset}"));

            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn markdown_reading_settings_apply_live_persist_and_never_touch_the_file() {
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    markdown_reading(&h);
}
