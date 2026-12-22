//! Real-app QA of the main page's Content Security Policy on a qa-native build (issue 65). The policy
//! in `tauri.conf.json` drops `unsafe-eval` and remote script sources, so the page itself must refuse
//! both at run time, not only the build-time check in `scripts/check-csp.mjs`.
//!
//! * `page_refuses_eval_and_remote_scripts`: `eval` and `new Function` throw in the page, and a script
//!   element that points at a remote origin is blocked by a `securitypolicyviolation` and never loads.
//!   The remote origin is a loopback address on the discard port, so nothing leaves the machine even
//!   if the policy were missing; in that case the script errors instead, and the journey fails.
//!
//! Covered by another journey and not repeated here: MDX rendering under the production policy is
//! `tests/mdx_preview.rs` (not run yet, issue 65).
//!
//! Not driven, with the reason:
//! * Issue 248, the forced panic logged through the rightkit-crash sink: the qa-native build registers
//!   no panic trigger (`common/mod.rs` registers only `viewright.traffic_lights`, `viewright.stage_board`
//!   and `viewright.paste_from_board`), and adding one is an app change outside this journey.
//! * Issue 245, a real OCR pass: no scanned-page fixture is tracked under `qa-e2e/fixtures` (only two
//!   text PDFs), and the issue names rightkit-ocr 0.2.1 as unpublished while the app pins 0.3.0.
//! * Issue 380, the legal receipt write: the renderer no longer awaits a settings patch (`AppRoot.tsx`
//!   uses `createNativeLegalReceiptPort`), and the native receipt write fails startup by design
//!   (`src/legal_host.rs`), so no failure can be injected inside a running session.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence
//! and Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).
#![cfg(any(target_os = "macos", windows))]

use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "shell_recovery",
    state_js: Some(r#"return JSON.stringify({csp: window.__vrCspProbe ?? null})"#),
};

fn fail(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, detail: &str) -> ! {
    FAIL.fail(ctl, ws, sc, what, detail)
}

const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};

fn refuses_eval_and_remote_scripts(h: &Harness) {
    h.scenario(
        "the main page refuses eval and a remote script",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let file = docs.join("a.md");
            std::fs::write(&file, "# Policy\n\nbody\n").expect("write a.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &file);
            ctl.wait_eval(&active_tab_ends_with("/docs/a.md"), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "a.md tab selected", &e.0));

            // 1. Run-time string evaluation: the policy refuses indirect `eval` and `new Function`.
            let refused = ctl
                .eval(concat!(
                    "return (() => { const refused = (run) => { try { run(); return false; } catch (e) { return true; } }; ",
                    "return { eval: refused(() => (0, eval)('1')), function: refused(() => new Function('return 1')) }; })()"
                ))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "run the eval probe", &e.0));
            if refused != json!({"eval": true, "function": true}) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "eval and new Function are refused by the page policy",
                    &format!("got {refused}"),
                );
            }

            // 2. A remote script: the policy blocks it with a violation, and it never loads.
            ctl.eval(concat!(
                "window.__vrCspProbe = { violations: [], loaded: false, errored: false }; ",
                "document.addEventListener('securitypolicyviolation', (e) => { ",
                "window.__vrCspProbe.violations.push({ directive: e.effectiveDirective || e.violatedDirective, uri: e.blockedURI }); }); ",
                "const s = document.createElement('script'); ",
                "s.src = 'https://127.0.0.1:9/viewright-csp-probe.js'; ",
                "s.addEventListener('load', () => { window.__vrCspProbe.loaded = true; }); ",
                "s.addEventListener('error', () => { window.__vrCspProbe.errored = true; }); ",
                "document.head.appendChild(s); return true;"
            ))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "inject the remote script probe", &e.0));
            ctl.wait_eval(
                "return window.__vrCspProbe.violations.length > 0 || window.__vrCspProbe.loaded",
                Duration::from_secs(15),
            )
            .unwrap_or_else(|e| {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the remote script is decided by the page policy",
                    &e.0,
                )
            });
            let blocked = ctl
                .eval(
                    "return !window.__vrCspProbe.loaded && window.__vrCspProbe.violations.some((v) => String(v.directive).startsWith('script-src'))",
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read the remote script probe", &e.0));
            if blocked != json!(true) {
                let state = ctl
                    .eval("return window.__vrCspProbe")
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read the probe state", &e.0));
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the remote script is refused by script-src",
                    &format!("probe state: {state}"),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn page_refuses_eval_and_remote_scripts() {
    viewright_qa::run_journey(refuses_eval_and_remote_scripts);
}
