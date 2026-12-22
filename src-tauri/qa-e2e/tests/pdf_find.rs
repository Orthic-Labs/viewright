//! Real-app QA of PDF Find (issue #370 double-space phrase and highlight placement, and the PDF part of
//! issue #91, regular-expression find). Launches the `qa-native` ViewRight hidden with a one-page PDF that
//! this journey writes into its own scratch home. The page text is `Alpha  Beta gamma delta`, with two
//! spaces between the first two words. The journey opens the Find bar with the app's own shortcut and types
//! into the "Find text" field, the same way tests/find_regex.rs does.
//!
//! Scenario 1 types a double-space phrase and a single-space phrase; each must report "Match 1 of 1". It
//! then reads the highlight `mark` elements drawn over page 1 and asserts that each one covers the phrase
//! "Alpha Beta" (whitespace collapsed) and sits inside the page slot. It also checks the PDF bytes on disk
//! never change.
//!
//! Scenario 2 turns the Regex toggle on for `Alp[a-z]+\s+Be[a-z]+`, which must report "Match 1 of 1". The
//! same text with the toggle off must report "No matches", and an unbalanced pattern must report "Invalid
//! regular expression".
//!
//! NOT COVERED here: the Turkish and Greek page cases of #370. The write path can only make ASCII and
//! WinAnsi text with the standard Helvetica font, and no tracked fixture under fixtures/ has Greek or
//! Turkish text, so a Turkish or Greek page cannot be built without a new fixture.
//!
//! UNVERIFIED on macOS: the macOS app reads PDFs in the native read pane (`MacPdfReadPane.tsx`), whose find
//! provider sets no `supportsRegex` (so no Regex toggle) and draws highlights natively, not as DOM `mark`
//! elements. Scenario 2 and the highlight step of scenario 1 are expected to fail there, which is the
//! finding; they are not skipped.
//!
//! Same launch, evidence and Windows workarounds as tests/pdf_outline.rs; read tests/pdf_edit.rs's header
//! for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "pdf_find",
    state_js: Some(
        r#"return JSON.stringify({page: document.querySelector('input[aria-label="Page number"]')?.value ?? null, bar: !!document.querySelector('[role="search"][aria-label="Find in document"]'), status: document.querySelector('[role="search"][aria-label="Find in document"] [role="status"]')?.textContent ?? null, query: document.querySelector('[aria-label="Find text"]')?.value ?? null, regex: document.querySelector('button[aria-label="Regex"]')?.getAttribute('aria-pressed') ?? null, marks: document.querySelectorAll('[data-page="1"] mark').length})"#,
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

const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";
const REGEX_TOGGLE: &str = "button[aria-label=\"Regex\"]";
/// The text drawn on the page: two spaces between the first two words.
const PAGE_TEXT: &str = "Alpha  Beta gamma delta";
const DOUBLE_SPACE_QUERY: &str = "Alpha  Beta";
const SINGLE_SPACE_QUERY: &str = "Alpha Beta";
const REGEX_PATTERN: &str = r"Alp[a-z]+\s+Be[a-z]+";
const INVALID_PATTERN: &str = "(Alpha";

/// A one-page PDF with `text` drawn in Helvetica at 24 pt. Byte offsets in the xref table are computed
/// while writing, so the file is valid for any reader that tokenises the table.
fn build_pdf(text: &str) -> Vec<u8> {
    let content = format!("BT /F1 24 Tf 72 700 Td ({text}) Tj ET");
    let objects = [
        "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_string(),
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>".to_string(),
        format!("<< /Length {} >>\nstream\n{content}\nendstream", content.len()),
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
    ];
    let mut out: Vec<u8> = b"%PDF-1.4\n".to_vec();
    let mut offsets = Vec::with_capacity(objects.len());
    for (i, body) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n{body}\nendobj\n", i + 1).as_bytes());
    }
    let xref_at = out.len();
    out.extend_from_slice(
        format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1).as_bytes(),
    );
    for offset in &offsets {
        out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_at}\n%%EOF\n",
            objects.len() + 1
        )
        .as_bytes(),
    );
    out
}

/// JS (function body) that is truthy when the viewer shows page `page` in its page number field.
fn page_is(page: u32) -> String {
    format!(
        "return document.querySelector('input[aria-label=\"Page number\"]')?.value === {}",
        json!(page.to_string())
    )
}

/// JS (function body) returning the page slot's highlight marks: each mark's text and whether every mark
/// sits inside the page-1 slot. Null while page 1 is not in the DOM.
const MARKS_JS: &str = r#"return (() => {
    const slot = document.querySelector('[data-page="1"]');
    if (!slot) return null;
    const s = slot.getBoundingClientRect();
    const marks = [...slot.querySelectorAll('mark')];
    return {
        marks: marks.map((m) => ({ text: m.textContent })),
        inside: marks.every((m) => {
            const r = m.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1;
        }),
    };
})()"#;

/// Opens the Find bar with the app's own shortcut; the first key into a hidden webview can be spent on
/// activating the surface, so the shortcut is pressed again (never more than three times) until it opens.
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

/// Types `query` into the Find field (native value setter plus an input event, as the app's own change
/// handler sees a user edit) and waits until the status line reads exactly `expect`.
fn find_status(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, query: &str, expect: &str) {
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
    ctl.wait_eval(
        &format!("return ({status}) === {}", json!(expect)),
        Duration::from_secs(30),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            &format!("Find status for {query:?} reads {expect:?}"),
            &e.0,
        )
    });
}

fn regex_pressed(on: bool) -> String {
    format!(
        "return document.querySelector({})?.getAttribute('aria-pressed') === {}",
        json!(REGEX_TOGGLE),
        json!(if on { "true" } else { "false" })
    )
}

fn double_space_phrase_and_highlight(h: &Harness) {
    h.scenario(
        "pdf find: a double-space phrase matches and its highlight covers the phrase on page 1",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let doc_path = ws.home.join("find-spacing.pdf");
            std::fs::write(&doc_path, build_pdf(PAGE_TEXT)).expect("write find-spacing.pdf");
            let source = std::fs::read(&doc_path).expect("read find-spacing.pdf");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &doc_path);
            ctl.wait_eval(&page_is(1), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 shown on open", &e.0));

            open_find(&ctl, &ws, sc);
            // a. The phrase typed with a double space finds the text the page draws with a double space.
            find_status(&ctl, &ws, sc, DOUBLE_SPACE_QUERY, "Match 1 of 1");
            // b. The single-space phrase finds the same text.
            find_status(&ctl, &ws, sc, SINGLE_SPACE_QUERY, "Match 1 of 1");

            // c. The highlight is drawn over page 1 for the committed phrase.
            ctl.wait_eval(
                "return document.querySelectorAll('[data-page=\"1\"] mark').length > 0",
                Duration::from_secs(30),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "highlight drawn on page 1", &e.0));
            let placed = ctl
                .eval(MARKS_JS)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read highlights on page 1", &e.0));
            let marks = placed["marks"].as_array().cloned().unwrap_or_default();
            if marks.is_empty() {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "highlight covers the phrase",
                    &format!("no marks: {placed}"),
                );
            }
            for mark in &marks {
                let text = mark["text"]
                    .as_str()
                    .unwrap_or_default()
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ");
                if text != "Alpha Beta" {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "highlight covers the phrase",
                        &format!("ACTUAL {text:?} EXPECTED \"Alpha Beta\""),
                    );
                }
            }
            if placed["inside"] != json!(true) {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "highlights sit inside the page 1 slot",
                    &format!("ACTUAL {placed} EXPECTED inside: true"),
                );
            }

            // d. Finding never changes the PDF on disk.
            let now = std::fs::read(&doc_path).expect("re-read find-spacing.pdf");
            if now != source {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the PDF bytes are unchanged by find",
                    &format!("{} bytes on disk differ", now.len()),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn regex_find(h: &Harness) {
    h.scenario(
        "pdf find: regex on matches across the phrase, regex off finds none, invalid is reported",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let doc_path = ws.home.join("find-regex.pdf");
            std::fs::write(&doc_path, build_pdf(PAGE_TEXT)).expect("write find-regex.pdf");
            let source = std::fs::read(&doc_path).expect("read find-regex.pdf");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &doc_path);
            ctl.wait_eval(&page_is(1), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 shown on open", &e.0));
            open_find(&ctl, &ws, sc);

            let toggle_regex = |on: bool| {
                ctl.click_until(REGEX_TOGGLE, &regex_pressed(on), 3, Duration::from_secs(8))
                    .unwrap_or_else(|e| {
                        fail(&ctl, &ws, sc, &format!("Regex toggle to {on}"), &e.0)
                    });
            };

            // a. Regex on: the pattern matches the phrase the page draws with a double space.
            toggle_regex(true);
            find_status(&ctl, &ws, sc, REGEX_PATTERN, "Match 1 of 1");
            // b. Regex off: the same characters are searched literally and match nothing.
            toggle_regex(false);
            find_status(&ctl, &ws, sc, REGEX_PATTERN, "No matches");
            // c. Regex on again: the pattern matches again.
            toggle_regex(true);
            find_status(&ctl, &ws, sc, REGEX_PATTERN, "Match 1 of 1");
            // d. An unbalanced pattern is reported, not silently treated as no match.
            find_status(&ctl, &ws, sc, INVALID_PATTERN, "Invalid regular expression");

            // e. Finding never changes the PDF on disk.
            let now = std::fs::read(&doc_path).expect("re-read find-regex.pdf");
            if now != source {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the PDF bytes are unchanged by find",
                    &format!("{} bytes on disk differ", now.len()),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn pdf_find_double_space_phrase_highlights_page_text() {
    viewright_qa::run_journey(double_space_phrase_and_highlight);
}

#[test]
fn pdf_find_regex_matches_and_literal_does_not() {
    viewright_qa::run_journey(regex_find);
}
