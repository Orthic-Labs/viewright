//! Real-app QA of PDF outline navigation (issue #288): launches the `qa-native` ViewRight hidden with a
//! copy of `fixtures/outline-two-page.pdf`, a two-page text PDF whose outline has two entries,
//! "Chapter One" (page 1) and "Chapter Two" (page 2). It opens the Outline bookmarks panel with a real
//! click, follows "Chapter Two" and checks that the viewer shows page 2 (the page number field reads 2
//! and page 2 is in the visible part of the scroll area), follows "Chapter One" and checks page 1 the
//! same way, and checks that the PDF bytes on disk never change.
//!
//! The fixture is hand-written: the object offsets were checked against the file bytes, and the xref
//! table lines are not padded to the 20-byte form, so readers that tokenise the xref table are needed.
//!
//! Same launch, evidence and Windows workarounds as tests/markdown_caret.rs; read tests/pdf_edit.rs's
//! header for how to run it (`VIEWRIGHT_QA_BIN`, from the user's login session).
//!
//! UNVERIFIED (no existing journey uses them): the outline buttons (`PdfOutline.tsx`, each entry is a
//! `button[title]` with the entry title) and the page field `input[aria-label="Page number"]`
//! (`PdfToolbar.tsx`) are the DOM viewer's; on macOS the PDF may be drawn by the native read pane
//! (`MacPdfReadPane.tsx`) instead, which would make these selectors report blocked, not pass.
//! The page text itself is drawn to a canvas and is not read; what the page shows is read as the
//! page number and the page slot position.

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "pdf_outline",
    state_js: Some(
        r#"return JSON.stringify({page: document.querySelector('input[aria-label="Page number"]')?.value ?? null, outlineButton: document.querySelector('button[aria-label="Outline bookmarks"]')?.getAttribute('aria-pressed') ?? null, entries: [...document.querySelectorAll('button[title]')].map(b => b.getAttribute('title')).slice(0, 20), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const OUTLINE_BUTTON: &str = "document.querySelector('button[aria-label=\"Outline bookmarks\"]')";

/// JS (function body): the viewport centre of the element `find` (a JS expression), scrolled into view
/// first; null while it is missing or not fully visible.
fn point_js(find: &str) -> String {
    format!(
        "return (() => {{ const b = {find}; if (!b) return null; b.scrollIntoView({{block: 'center', inline: 'nearest'}}); \
         const r = b.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight) return null; \
         return [r.left + r.width / 2, r.top + r.height / 2]; }})()"
    )
}

/// JS expression: the outline entry button whose title is `title`.
fn entry_js(title: &str) -> String {
    format!(
        "[...document.querySelectorAll('button[title]')].find((n) => n.getAttribute('title') === {})",
        json!(title)
    )
}

/// JS (function body): truthy when the page number field reads `page`.
fn page_is(page: u32) -> String {
    format!(
        "return document.querySelector('input[aria-label=\"Page number\"]')?.value === {}",
        json!(page.to_string())
    )
}

/// JS (function body): truthy when page slot `page` is in the visible part of the viewer.
fn page_visible(page: u32) -> String {
    format!(
        "return (() => {{ const s = document.querySelector('[data-page=\"{page}\"]'); if (!s) return false; \
         const r = s.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight / 2 && r.bottom > 0; }})()"
    )
}

/// Follows the outline entry `title` with a real click until the viewer shows `page`.
fn follow(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, title: &str, page: u32) {
    click_until(
        &FAIL,
        ctl,
        ws,
        sc,
        &format!("outline entry {title}"),
        &point_js(&entry_js(title)),
        &page_is(page),
    );
    ctl.wait_eval(&page_visible(page), Duration::from_secs(10))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                &format!("page {page} is in the visible viewer after {title}"),
                &e.0,
            )
        });
}

fn outline_navigation(h: &Harness) {
    h.scenario(
        "pdf outline: Chapter Two shows page 2, Chapter One shows page 1, the PDF bytes unchanged",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures/outline-two-page.pdf");
            let doc_path = ws.home.join("outline-two-page.pdf");
            std::fs::copy(&fixture, &doc_path)
                .unwrap_or_else(|e| panic!("copy fixture PDF {}: {e}", fixture.display()));
            let source = std::fs::read(&fixture).expect("read fixture PDF");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &doc_path);
            ctl.wait_eval(&page_is(1), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 shown on open", &e.0));

            // Open the outline bookmarks panel with a real click; it is only enabled for a PDF with an outline.
            click_until(
                &FAIL,
                &ctl,
                &ws,
                sc,
                "Outline bookmarks panel",
                &point_js(OUTLINE_BUTTON),
                "return document.querySelector('button[aria-label=\"Outline bookmarks\"]')?.getAttribute('aria-pressed') === 'true'",
            );
            for title in ["Chapter One", "Chapter Two"] {
                ctl.wait_eval(
                    &format!("return !!({})", entry_js(title)),
                    Duration::from_secs(20),
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("outline lists {title}"), &e.0));
            }

            follow(&ctl, &ws, sc, "Chapter Two", 2);
            follow(&ctl, &ws, sc, "Chapter One", 1);

            std::thread::sleep(Duration::from_secs(1));
            let now = std::fs::read(&doc_path).expect("re-read PDF");
            if now != source {
                fail(&ctl, &ws, sc, "the PDF bytes are unchanged by navigation", &format!("{} bytes on disk differ", now.len()));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn pdf_outline_entries_navigate_to_their_pages() {
    viewright_qa::run_journey(outline_navigation);
}
