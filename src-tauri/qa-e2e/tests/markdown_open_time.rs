//! Real-app timing of the first open of a large Markdown tab (viewright#178). Launches the `qa-native`
//! ViewRight hidden with a small Markdown file, then clicks a 1,000-paragraph Markdown file in the sidebar
//! (a file whose tab has never been mounted) and measures from that click until the tab is selected and its
//! live surface shows the document's first paragraph. The elapsed time is printed and recorded as evidence.
//!
//! The journey fails only above `LIMIT_MS`. The issue names a baseline of about 836 ms on cold mount and
//! asks for a measured value below a stated target; no target is written in the issue, so this journey does
//! not invent one. The limit is 3,600 ms: about 4.3 times the 836 ms baseline. It is generous enough for a
//! hidden webview and a loaded machine, and tight enough to catch a return to the multi-second openings
//! recorded in the performance audit (2.0 to 3.7 s). The fixture size is not the size of the baseline
//! document, so the number is a regression signal, not a comparison with 836 ms.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).
#![cfg(any(target_os = "macos", windows))]

use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "markdown_open_time",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), doc: !!document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

/// The live Markdown surface of the selected tab (as in markdown_reading.rs).
const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
/// Sidebar rows, as in formats.rs.
const TREE_ROWS: &str = "aside [role=\"treeitem\"][data-vr-tree-path]";

/// Paragraphs in the timed document.
const PARAS: usize = 1000;
/// The first paragraph; it is in the DOM for the whole document, so its presence means the tab rendered.
const FIRST: &str = "Paragraph 00000 of the open-time document";
/// The generous limit for the first open, in milliseconds (see the header).
const LIMIT_MS: u128 = 3600;

fn large_source() -> String {
    let mut s = String::from("# Open time document\n\n");
    for i in 0..PARAS {
        s.push_str(&format!(
            "Paragraph {i:05} of the open-time document, long enough to give the renderer real text to lay out.\n\n"
        ));
    }
    s
}

fn first_open(h: &Harness) {
    h.scenario(
        "first open of a 1,000-paragraph Markdown tab: measured from the sidebar click to its first paragraph, under the generous limit, file untouched",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let start_path = docs.join("start.md");
            let large_path = docs.join("large.md");
            std::fs::write(&start_path, b"# Start tab\n\nthe tab opened at launch\n")
                .expect("write start.md");
            let large_text = large_source();
            std::fs::write(&large_path, large_text.as_bytes()).expect("write large.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &start_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/start.md"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "start.md tab selected", &e.0));
            ctl.wait_eval(
                &format!("return !!document.querySelector('{DOC}')"),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "start.md live surface mounted", &e.0));

            // The large file's sidebar row, scrolled into view and fully visible.
            let row = point_of_js(TREE_ROWS, "data-vr-tree-path", "/docs/large.md");
            let point = ctl
                .wait_eval(&row, Duration::from_secs(20))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "large.md sidebar row visible", &e.0));
            let x = point[0]
                .as_f64()
                .unwrap_or_else(|| fail(&ctl, &ws, sc, "row x", "no coordinate"));
            let y = point[1]
                .as_f64()
                .unwrap_or_else(|| fail(&ctl, &ws, sc, "row y", "no coordinate"));

            // Timed: one click on the row, then wait for the tab to be selected and its first paragraph shown.
            let started = Instant::now();
            ctl.click(x, y, "left", 1)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click the large.md row", &e.0));
            ctl.wait_eval(
                &active_tab_ends_with("/docs/large.md"),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "large.md tab selected", &e.0));
            ctl.wait_eval(
                &format!(
                    "return (document.querySelector('{DOC}')?.textContent ?? '').includes({})",
                    serde_json::json!(FIRST)
                ),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "first paragraph of large.md shown", &e.0));
            let elapsed_ms = started.elapsed().as_millis();

            println!(
                "markdown_open_time: first open of a {PARAS}-paragraph Markdown tab took {elapsed_ms} ms (limit {LIMIT_MS} ms)"
            );
            sc.note(format!(
                "first open of {PARAS} paragraphs: {elapsed_ms} ms (limit {LIMIT_MS} ms)"
            ));
            if elapsed_ms > LIMIT_MS {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "first open within the generous limit",
                    &format!("{elapsed_ms} ms > {LIMIT_MS} ms"),
                );
            }

            // Opening is not an edit: the file on disk is still what the journey wrote.
            let on_disk = std::fs::read(&large_path).expect("re-read large.md");
            if on_disk != large_text.as_bytes() {
                fail(&ctl, &ws, sc, "large.md bytes unchanged", "bytes differ from the written fixture");
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn first_open_of_a_large_markdown_tab_is_measured_and_bounded() {
    common::run_journey(first_open);
}
