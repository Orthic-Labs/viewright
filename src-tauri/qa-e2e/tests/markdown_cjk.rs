//! Real-app QA of Korean, Japanese and Chinese text in the Markdown live editor (issue #350):
//! launches the `qa-native` ViewRight hidden with a Markdown file that has a heading, a paragraph, a
//! list and a table. It places the caret at the end of each block with a real pointer, types a
//! Korean, a Japanese and a Chinese run into each one, saves with the app's own shortcut and checks
//! the FILE ON DISK. Then it undoes with Cmd/Ctrl+Z until the page shows none of the typed text,
//! saves, and checks that the file no longer holds the typed text and still holds the original.
//!
//! Limit: `ctl.type_text` sends committed characters. It does not drive an IME composition session
//! (compositionstart, compositionupdate, compositionend), because the helpers have no such call.
//! Composition-specific caret behaviour is therefore not covered here.
//!
//! Same launch, evidence and Windows workarounds as tests/markdown_caret.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session).
//!
//! UNVERIFIED (no existing journey types non-ASCII text): that `type_text` delivers Hangul, kana and
//! Han characters to the live ProseMirror surface.

#![cfg(any(target_os = "macos", windows))]

use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "markdown_cjk",
    state_js: Some(
        r#"return JSON.stringify({dirty: !!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]'), doc: document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc')?.textContent ?? null, alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
const SOURCE: &str =
    "# Title\n\nBody paragraph\n\n- List item\n\n| Column | Value |\n| --- | --- |\n| Cell | 1 |\n";

/// Typed text per block: Korean in the heading, Japanese in the paragraph, Chinese in the list item,
/// Korean in the table cell.
const HEADING: (&str, &str, &str) = ("h1", "Title", "한국어입력");
const PARAGRAPH: (&str, &str, &str) = ("p", "Body paragraph", "日本語入力");
const ITEM: (&str, &str, &str) = ("li", "List item", "中文输入法");
const CELL: (&str, &str, &str) = ("td", "Cell", "한글표입력");

const BLOCKS: [(&str, &str, &str); 4] = [HEADING, PARAGRAPH, ITEM, CELL];

/// JS (function body): the viewport point near the right edge of the first `selector` block whose text
/// includes `text`, scrolled into view first; null while it is missing or not fully visible.
fn end_point_js(selector: &str, text: &str) -> String {
    format!(
        "return (() => {{ const d = document.querySelector('{DOC}'); if (!d) return null; \
         const b = [...d.querySelectorAll({sel})].find((n) => n.textContent.includes({text})); if (!b) return null; \
         b.scrollIntoView({{block: 'center', inline: 'nearest'}}); const r = b.getBoundingClientRect(); \
         if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight) return null; \
         return [r.right - 6, r.top + r.height / 2]; }})()",
        sel = json!(selector),
        text = json!(text),
    )
}

/// JS (function body): truthy while the caret (the selection anchor) is inside the `selector` block
/// whose text includes `text`.
fn caret_in_js(selector: &str, text: &str) -> String {
    format!(
        "return (() => {{ const s = getSelection(); if (!s || !s.anchorNode) return false; \
         const el = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement; \
         const b = el?.closest({sel}); return !!b && b.textContent.includes({text}); }})()",
        sel = json!(selector),
        text = json!(text),
    )
}

/// JS (function body): truthy when the live surface shows none of `markers`.
fn none_shown_js(markers: &[&str]) -> String {
    format!(
        "return (() => {{ const t = document.querySelector('{DOC}')?.textContent ?? ''; \
         return {markers}.every((m) => !t.includes(m)); }})()",
        markers = json!(markers),
    )
}

/// JS (function body): truthy when the live surface shows `text`.
fn shows_js(text: &str) -> String {
    format!(
        "return (document.querySelector('{DOC}')?.textContent ?? '').includes({});",
        json!(text)
    )
}

fn file_has_all(path: &std::path::Path, needles: &[&str], secs: u64) -> Option<String> {
    let deadline = std::time::Instant::now() + Duration::from_secs(secs);
    loop {
        if let Ok(text) = std::fs::read_to_string(path) {
            if needles.iter().all(|n| text.contains(n)) {
                return Some(text);
            }
        }
        if std::time::Instant::now() > deadline {
            return None;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn file_has_none(path: &std::path::Path, needles: &[&str], secs: u64) -> Option<String> {
    let deadline = std::time::Instant::now() + Duration::from_secs(secs);
    loop {
        if let Ok(text) = std::fs::read_to_string(path) {
            if needles.iter().all(|n| !text.contains(n)) {
                return Some(text);
            }
        }
        if std::time::Instant::now() > deadline {
            return None;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn cjk_markdown(h: &Harness) {
    h.scenario(
        "Korean, Japanese and Chinese text typed into Markdown heading, paragraph, list and table reaches the file, undo removes it",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let path = docs.join("cjk.md");
            std::fs::write(&path, SOURCE.as_bytes()).expect("write cjk.md");
            let markers: Vec<&str> = BLOCKS.iter().map(|b| b.2).collect();

            let mut ctl = qa_launch(&FAIL, &ws, sc, &path);
            ctl.wait_eval(&active_tab_ends_with("/docs/cjk.md"), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "cjk.md tab selected", &e.0));
            ctl.wait_eval(&shows_js("List item"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "document shows its blocks", &e.0));

            // Type into each block with the caret placed by a real click at its end.
            for (selector, text, typed) in BLOCKS {
                let point = end_point_js(selector, text);
                let caret = caret_in_js(selector, text);
                click_until(&FAIL, &ctl, &ws, sc, &format!("caret in {text}"), &point, &caret);
                ctl.type_text(typed)
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("type {typed}"), &e.0));
                ctl.wait_eval(&shows_js(typed), Duration::from_secs(15))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("page shows {typed} in {text}"), &e.0));
            }

            ctl.key(&format!("{MOD}+s"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "save shortcut", &e.0));
            let saved = file_has_all(&path, &markers, 60).unwrap_or_else(|| {
                let text = std::fs::read_to_string(&path).unwrap_or_default();
                fail(&ctl, &ws, sc, "typed CJK text reaches the file", &text)
            });
            sc.note(format!("saved cjk.md:\n{saved}"));
            // Each typed run must share a line with the block text it was typed into.
            let on_line = |block: &str, typed: &str| saved.lines().any(|l| l.contains(block) && l.contains(typed));
            if !on_line("# Title", HEADING.2) {
                fail(&ctl, &ws, sc, "heading line holds the Korean text", &saved);
            }
            if !on_line("Body paragraph", PARAGRAPH.2) {
                fail(&ctl, &ws, sc, "paragraph line holds the Japanese text", &saved);
            }
            if !on_line("- List item", ITEM.2) {
                fail(&ctl, &ws, sc, "list item holds the Chinese text", &saved);
            }
            if !on_line("| Cell", CELL.2) {
                fail(&ctl, &ws, sc, "table cell holds the Korean text", &saved);
            }

            // Undo until the page shows none of the typed text.
            let gone = none_shown_js(&markers);
            for _ in 0..12 {
                if ctl.eval(&gone).unwrap_or_default() == json!(true) {
                    break;
                }
                ctl.key(&format!("{MOD}+z"))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "undo shortcut", &e.0));
                std::thread::sleep(Duration::from_millis(400));
            }
            ctl.wait_eval(&gone, Duration::from_secs(5))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "undo removes all typed CJK text from the page", &e.0));
            for (_, text, _) in BLOCKS {
                ctl.wait_eval(&shows_js(text), Duration::from_secs(5))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("original {text} still shown after undo"), &e.0));
            }

            ctl.key(&format!("{MOD}+s"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "save after undo", &e.0));
            let undone = file_has_none(&path, &markers, 60).unwrap_or_else(|| {
                let text = std::fs::read_to_string(&path).unwrap_or_default();
                fail(&ctl, &ws, sc, "undo removes the typed CJK text from the file", &text)
            });
            for needle in ["# Title", "Body paragraph", "- List item", "| Cell |", "| Column | Value |"] {
                if !undone.contains(needle) {
                    fail(&ctl, &ws, sc, &format!("file still holds {needle:?} after undo"), &undone);
                }
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn markdown_cjk_composed_text_saves_and_undoes() {
    viewright_qa::run_journey(cjk_markdown);
}
