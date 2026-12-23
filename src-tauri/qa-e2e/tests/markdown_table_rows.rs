//! Real-app QA of Markdown table row commands reaching the saved file (issue #374): launches the
//! `qa-native` ViewRight hidden with a Markdown file that has a table, places the caret in a cell
//! with a real pointer, runs Row > Insert below, Row > Insert above and Row > Delete row from the
//! table toolbar (`MarkdownTableControls.tsx`), saves with the app's own shortcut, and then checks the
//! table rows in the FILE ON DISK. The rows the page shows must match the rows the file holds.
//!
//! Expected on disk, starting from header, apple, pear: insert below pear, insert above apple, then
//! delete pear. That leaves header, an empty row, apple and an empty row (the one inserted below
//! pear). Nothing else in the file may change: the heading and the closing paragraph stay.
//!
//! Same launch, evidence and Windows workarounds as tests/markdown_caret.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session).
//!
//! UNVERIFIED (no existing journey uses them): the table toolbar's Dropdown trigger
//! `button[aria-label="Row"][aria-haspopup="menu"]` and its `[role="menu"][aria-label="Row"]` panel
//! (`documents/toolbarPrimitives.tsx`); a table cell is a `td` or `th` in the live surface; the
//! serializer writes an empty row as cells without text.

#![cfg(any(target_os = "macos", windows))]

use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "markdown_table_rows",
    state_js: Some(
        r#"return JSON.stringify({rows: document.querySelectorAll('[data-vr-pane-state="active"] .vr-pm-markdown-doc tr').length, dirty: !!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
    ),
    visual_env: VISUAL_ENV,
};
const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};
/// Command modifier used by the app's shortcuts: Cmd on macOS, Ctrl on Windows.
const MOD: &str = if cfg!(windows) { "ctrl" } else { "cmd" };

const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
const SOURCE: &str = "# Table journey\n\n| Name | Qty |\n| --- | --- |\n| apple | 1 |\n| pear | 2 |\n\nClosing paragraph.\n";

/// JS (function body): the viewport centre of the table cell whose text is `text`, scrolled into
/// view first; null while it is missing or not fully visible.
fn cell_point_js(text: &str) -> String {
    format!(
        "return (() => {{ const d = document.querySelector('{DOC}'); if (!d) return null; \
         const c = [...d.querySelectorAll('td, th')].find((n) => n.textContent.trim() === {text}); if (!c) return null; \
         c.scrollIntoView({{block: 'center', inline: 'nearest'}}); const r = c.getBoundingClientRect(); \
         if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight) return null; \
         return [r.left + r.width / 2, r.top + r.height / 2]; }})()",
        text = json!(text),
    )
}

/// JS (function body): truthy while the caret (the selection anchor) is inside the cell `text`.
fn caret_in_cell_js(text: &str) -> String {
    format!(
        "return (() => {{ const s = getSelection(); if (!s || !s.anchorNode) return false; \
         const el = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement; \
         const c = el?.closest('td, th'); return !!c && c.textContent.trim() === {text}; }})()",
        text = json!(text),
    )
}

/// JS (function body): truthy when the live table has `rows` rows (header included).
fn rows_js(rows: usize) -> String {
    format!("return document.querySelectorAll('{DOC} tr').length === {rows}")
}

/// Places the caret in the cell `text` with a real click.
fn caret_in(f: &Fail, ctl: &Control, ws: &QaWorkspace, sc: &Scenario, text: &str) {
    click_until(
        f,
        ctl,
        ws,
        sc,
        &format!("caret in the {text} cell"),
        &cell_point_js(text),
        &caret_in_cell_js(text),
    );
}

/// Opens the table toolbar's Row menu and runs the item `item` with a real click.
fn row_command(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, item: &str) {
    let scope = "[role=\"menu\"][aria-label=\"Row\"]";
    ctl.click_selector("button[aria-label=\"Row\"][aria-haspopup=\"menu\"]")
        .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "open the Row menu", &e.0));
    ctl.wait_eval(
        &format!("return !!document.querySelector('{scope}')"),
        Duration::from_secs(10),
    )
    .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "Row menu opens", &e.0));
    qa_click_button_text(&FAIL, ctl, ws, sc, scope, item);
}

fn cells(line: &str) -> Vec<String> {
    line.trim()
        .trim_matches('|')
        .split('|')
        .map(|c| c.trim().to_string())
        .collect()
}

fn markdown_table_rows(h: &Harness) {
    h.scenario(
        "markdown table Insert below, Insert above and Delete row reach the saved file",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let path = docs.join("table.md");
            std::fs::write(&path, SOURCE.as_bytes()).expect("write table.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &path);
            ctl.wait_eval(&active_tab_ends_with("/docs/table.md"), Duration::from_secs(90))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "table.md tab selected", &e.0));
            ctl.wait_eval(&rows_js(3), Duration::from_secs(60))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "table shows header, apple and pear", &e.0));

            start_editing(&FAIL, &ctl, &ws, sc);

            // Insert below pear: 4 rows.
            caret_in(&FAIL, &ctl, &ws, sc, "pear");
            row_command(&ctl, &ws, sc, "Insert below");
            ctl.wait_eval(&rows_js(4), Duration::from_secs(10))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "Insert below adds a row to the page", &e.0));

            // Insert above apple: 5 rows.
            caret_in(&FAIL, &ctl, &ws, sc, "apple");
            row_command(&ctl, &ws, sc, "Insert above");
            ctl.wait_eval(&rows_js(5), Duration::from_secs(10))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "Insert above adds a row to the page", &e.0));

            // Delete the pear row: 4 rows.
            caret_in(&FAIL, &ctl, &ws, sc, "pear");
            row_command(&ctl, &ws, sc, "Delete row");
            ctl.wait_eval(&rows_js(4), Duration::from_secs(10))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "Delete row removes the pear row from the page", &e.0));

            // Save with the app's own shortcut and wait for the file to change.
            ctl.key(&format!("{MOD}+s"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "save shortcut", &e.0));
            let deadline = std::time::Instant::now() + Duration::from_secs(60);
            let saved = loop {
                let text = std::fs::read_to_string(&path).expect("read saved table.md");
                if text != SOURCE {
                    break text;
                }
                if std::time::Instant::now() > deadline {
                    FAIL.fail(&ctl, &ws, sc, "file on disk changes after save", "table.md unchanged after 60s");
                }
                std::thread::sleep(Duration::from_millis(250));
            };
            ctl.wait_eval(
                "return !document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')",
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "tab clean after save", &e.0));

            // Check the rows in the file: header, empty, apple, empty.
            sc.note(format!("saved table.md:\n{saved}"));
            let table: Vec<&str> = saved.lines().filter(|l| l.trim_start().starts_with('|')).collect();
            let body: Vec<Vec<String>> = table.iter().map(|l| cells(l)).collect();
            let expected_rows = 5;
            if table.len() != expected_rows {
                FAIL.fail(&ctl, &ws, sc, "saved table has 5 rows (header, delimiter, 3 body)", &saved);
            }
            if body[0] != ["Name", "Qty"] {
                FAIL.fail(&ctl, &ws, sc, "saved header row is Name, Qty", &saved);
            }
            if !body[1].iter().all(|c| c.contains("---")) {
                FAIL.fail(&ctl, &ws, sc, "saved delimiter row is kept", &saved);
            }
            let empty_row = |r: &Vec<String>| !r.is_empty() && r.iter().all(|c| c.is_empty());
            if !empty_row(&body[2]) {
                FAIL.fail(&ctl, &ws, sc, "saved row 1 is the empty row inserted above apple", &saved);
            }
            if body[3] != ["apple", "1"] {
                FAIL.fail(&ctl, &ws, sc, "saved row 2 is apple, 1", &saved);
            }
            if !empty_row(&body[4]) {
                FAIL.fail(&ctl, &ws, sc, "saved row 3 is the empty row inserted below pear", &saved);
            }
            if saved.contains("pear") {
                FAIL.fail(&ctl, &ws, sc, "deleted pear row is gone from the file", &saved);
            }
            if !saved.contains("# Table journey") || !saved.contains("Closing paragraph.") {
                FAIL.fail(&ctl, &ws, sc, "heading and closing paragraph kept", &saved);
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn markdown_table_row_commands_reach_the_saved_file() {
    viewright_qa::run_journey(markdown_table_rows);
}
