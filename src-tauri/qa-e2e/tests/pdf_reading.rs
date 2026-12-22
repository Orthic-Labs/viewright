//! Real-app QA of PDF reading and editing history (issues #236, #224 and the PDF part of #114). Launches
//! the `qa-native` ViewRight hidden with a copy of `fixtures/proof-text-50page.pdf` (612 x 792 pt, page 1
//! text "Page 1: external link below"). Four scenarios:
//!
//! 1. Rotate: "Rotate right" turns page 1 from portrait to landscape, "Rotate left" turns it back. The PDF
//!    bytes on disk never change.
//! 2. Last page restored: page 7 is typed into the "Page number" field, the app is stopped and launched
//!    again on the same home and document, and the page number must read 7 after reopening.
//! 3. Undo and redo after zoom changes: a word on page 1 is replaced in the inline editor, the zoom is
//!    changed in and out, Ctrl/Cmd+Z returns the tab to clean, Ctrl/Cmd+Shift+Z makes it dirty again, and the
//!    saved file must carry the redone text. No page error and no history error may appear in the log.
//! 4. Copy as Markdown on a PDF: the command palette's "Copy as Markdown" puts Markdown with the page text
//!    on the clipboard.
//!
//! NOT COVERED here: outline navigation (tests/pdf_outline.rs covers it on a two-page fixture), and the
//! undo/redo step after switching tabs in #224, because the QA open key can only queue a file at launch and
//! no tracked journey opens a second PDF tab.
//!
//! UNVERIFIED on macOS: a macOS PDF is read in the native pane (`MacPdfReadPane.tsx`), so the DOM
//! `[data-page]` slot and canvas that scenarios 1 and 3 read may not exist there; those steps then fail
//! (blocked), they are not skipped.
//!
//! Same launch, evidence and Windows workarounds as tests/pdf_edit.rs; read its header for how to run it
//! (`VIEWRIGHT_QA_BIN`, from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::{json, Value};

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "pdf_reading",
    state_js: Some(
        r#"return JSON.stringify({page: document.querySelector('input[aria-label="Page number"]')?.value ?? null, zoom: document.querySelector('input[aria-label="Zoom percentage"]')?.value ?? null, editors: [...document.querySelectorAll('[data-pdf-inline-text-editor]')].map(e => e.dataset.draftKind + ':' + e.textContent), dirty: !!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]'), palette: !!document.querySelector('[role="dialog"][aria-label="Command palette"]'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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
const FIXTURE: &str = "proof-text-50page.pdf";
const EDITOR: &str = "[data-pdf-inline-text-editor]";
const DIRTY: &str =
    "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";
const PAGE_FIELD: &str = "input[aria-label=\"Page number\"]";
const ZOOM_FIELD: &str = "input[aria-label=\"Zoom percentage\"]";
const PALETTE: &str = "[role=\"dialog\"][aria-label=\"Command palette\"]";
const PALETTE_SEARCH: &str = "[aria-label=\"Search files and commands\"]";
const COPY_AS_MARKDOWN: &str = "[data-command=\"cmd:copy-as-markdown\"]";
const COPY_AS_MARKDOWN_ID: &str = "cmd:copy-as-markdown";
const CLIPBOARD_SENTINEL: &str = "QA-SENTINEL-BEFORE-COPY-AS-MARKDOWN";
const PAGE_ONE_TEXT: &str = "external link below";

/// Copies the corpus PDF into the workspace home and returns its path and the source bytes.
fn copy_fixture(ws: &QaWorkspace) -> (std::path::PathBuf, Vec<u8>) {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("fixtures")
        .join(FIXTURE);
    let doc_path = ws.home.join(FIXTURE);
    std::fs::copy(&fixture, &doc_path)
        .unwrap_or_else(|e| panic!("copy fixture PDF {}: {e}", fixture.display()));
    let source = std::fs::read(&doc_path).expect("read copied PDF");
    (doc_path, source)
}

/// JS (function body) that is truthy when the viewer shows page `page` in its page number field.
fn page_is(page: u32) -> String {
    format!(
        "return document.querySelector('{PAGE_FIELD}')?.value === {}",
        json!(page.to_string())
    )
}

/// JS (expression) returning "portrait" or "landscape" from the bounding box of page 1's canvas, or null.
const ORIENTATION_EXPR: &str = r#"(() => {
    const c = document.querySelector('[data-page="1"] canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return r.height > r.width ? 'portrait' : 'landscape';
})()"#;

/// Waits until the Command palette's own Find-like shortcut has opened it, pressing the chord at most
/// three times as the first key into a hidden webview can be spent on activating the surface.
fn open_palette(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let open = format!("return !!document.querySelector({})", json!(PALETTE));
    for _ in 0..3 {
        if ctl.eval(&open).unwrap_or_default() == json!(true) {
            return;
        }
        ctl.key(&format!("{MOD}+shift+p"))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "command palette shortcut", &e.0));
        if ctl.wait_eval(&open, Duration::from_secs(6)).is_ok() {
            return;
        }
    }
    fail(
        ctl,
        ws,
        sc,
        "command palette opens",
        "never opened after three shortcuts",
    );
}

/// Reads the OS clipboard as text: `pbpaste` on macOS, `Get-Clipboard` on Windows.
#[cfg(target_os = "macos")]
fn read_clipboard() -> String {
    rightkit_qa::desktop_mac::read_clipboard()
}

#[cfg(windows)]
fn read_clipboard() -> String {
    let out = rightkit_qa::process::output_bounded(
        std::process::Command::new("powershell").args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-Clipboard -Raw",
        ]),
        Duration::from_secs(30),
    )
    .expect("run Get-Clipboard")
    .expect("Get-Clipboard timed out");
    String::from_utf8_lossy(&out.stdout).into_owned()
}

/// Puts `value` on the OS clipboard: `pbcopy` on macOS, `Set-Clipboard` on Windows.
#[cfg(target_os = "macos")]
fn write_clipboard(value: &str) {
    rightkit_qa::desktop_mac::copy_clipboard(value).unwrap_or_else(|e| panic!("pbcopy: {e}"));
}

#[cfg(windows)]
fn write_clipboard(value: &str) {
    let out = rightkit_qa::process::output_bounded(
        std::process::Command::new("powershell")
            .env("QA_CLIPBOARD_VALUE", value)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Set-Clipboard -Value $env:QA_CLIPBOARD_VALUE",
            ]),
        Duration::from_secs(30),
    )
    .expect("run Set-Clipboard")
    .expect("Set-Clipboard timed out");
    assert!(
        out.status.success(),
        "Set-Clipboard failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
}

fn rotate_pdf_page(h: &Harness) {
    h.scenario(
        "pdf rotate: Rotate right turns page 1 landscape, Rotate left turns it back, the bytes are unchanged",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let (doc_path, source) = copy_fixture(&ws);

            let mut ctl = qa_launch(&FAIL, &ws, sc, &doc_path);
            ctl.wait_eval(&page_is(1), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 shown on open", &e.0));
            ctl.wait_eval(
                "return document.querySelector('[data-page=\"1\"] canvas')?.width > 0",
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "PDF page 1 painted", &e.0));

            let before = ctl
                .eval(&format!("return {ORIENTATION_EXPR}"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read page 1 orientation", &e.0));
            if before != json!("portrait") {
                fail(&ctl, &ws, sc, "page 1 starts portrait", &format!("ACTUAL {before} EXPECTED \"portrait\""));
            }

            // a. Rotate right: page 1 becomes landscape.
            ctl.click_selector("[aria-label=\"Rotate right\"]")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click Rotate right", &e.0));
            ctl.wait_eval(
                &format!("return ({ORIENTATION_EXPR}) === \"landscape\""),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 is landscape after Rotate right", &e.0));

            // b. Rotate left: page 1 is portrait again.
            ctl.click_selector("[aria-label=\"Rotate left\"]")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click Rotate left", &e.0));
            ctl.wait_eval(
                &format!("return ({ORIENTATION_EXPR}) === \"portrait\""),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 is portrait after Rotate left", &e.0));

            // c. Rotation is a view change: the PDF on disk is byte-identical.
            let now = std::fs::read(&doc_path).expect("re-read PDF");
            if now != source {
                fail(&ctl, &ws, sc, "the PDF bytes are unchanged by rotate", &format!("{} bytes on disk differ", now.len()));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn last_page_restored_after_reopen(h: &Harness) {
    h.scenario(
        "pdf last page: page 7 is shown again after the app is closed and the document reopened",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let (doc_path, source) = copy_fixture(&ws);

            let mut ctl = qa_launch(&FAIL, &ws, sc, &doc_path);
            ctl.wait_eval(&page_is(1), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 shown on open", &e.0));

            // a. Go to page 7 with the page number field: select its text, type 7 and press Enter.
            ctl.click_selector("[aria-label=\"Page number\"]")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click the page number field", &e.0));
            ctl.eval(&format!(
                "return (() => {{ const f = document.querySelector('{PAGE_FIELD}'); if (!f) return false; f.focus(); f.select(); return true; }})()"
            ))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "select the page number text", &e.0));
            ctl.type_text("7")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type page 7", &e.0));
            ctl.key("enter")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "commit page 7", &e.0));
            ctl.wait_eval(&page_is(7), Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 7 shown before closing", &e.0));

            // b. Close the app and open the same document again on the same home.
            let _ = ctl.stop();
            let mut ctl = qa_launch(&FAIL, &ws, sc, &doc_path);

            // c. The reopened viewer shows page 7 again.
            ctl.wait_eval(&page_is(7), Duration::from_secs(90))
                .unwrap_or_else(|e| {
                    let shown = ctl
                        .eval(&format!("return document.querySelector('{PAGE_FIELD}')?.value ?? null"))
                        .unwrap_or(Value::Null);
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "last page restored after reopening",
                        &format!("ACTUAL page {shown} EXPECTED page \"7\": {}", e.0),
                    )
                });
            let now = std::fs::read(&doc_path).expect("re-read PDF");
            if now != source {
                fail(&ctl, &ws, sc, "the PDF bytes are unchanged by paging", &format!("{} bytes on disk differ", now.len()));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

/// JS (function body): the zoom percentage field's value, or null.
fn zoom_value_js() -> String {
    format!("return document.querySelector('{ZOOM_FIELD}')?.value ?? null")
}

fn undo_redo_after_zoom(h: &Harness) {
    h.scenario(
        "pdf undo and redo after zoom changes: undo returns the tab to clean, redo reapplies the text on disk",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let (doc_path, source) = copy_fixture(&ws);
            let source_sha = rightkit_qa::util::sha256_hex(&source);

            // Plan an edit the engine accepts inside the island's own bounds (as tests/pdf_edit.rs does).
            let graph = rightkit_pdf::inspect::page_graph_from_bytes(&source, 1).expect("source page graph");
            let media = graph.media_box;
            let mut candidates: Vec<_> = graph
                .islands
                .iter()
                .filter(|i| i.editable && !i.quads.is_empty())
                .filter_map(|i| plan_replacement(&source, i).map(|after| (i, after)))
                .collect();
            candidates.sort_by(|a, b| island_bbox(&b.0.quads)[3].total_cmp(&island_bbox(&a.0.quads)[3]));
            assert!(!candidates.is_empty(), "fixture page 1 has no island with a replacement the engine accepts");

            let mut ctl = launch_before_legal_gate(&ws, sc, Some(doc_path.as_path()), 2400);
            accept_legal_gate(&FAIL, &ctl, &ws, sc);
            ctl.wait_eval(
                "return document.querySelector('[data-page=\"1\"] canvas')?.width > 0 && document.querySelector('[data-page=\"1\"]').clientWidth > 400",
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "PDF page 1 painted", &e.0));
            let _ = ctl.eval("document.querySelector('[data-page=\"1\"]').scrollIntoView({block: 'start'}); return true");

            // a. Enter edit mode and replace one island's word.
            ctl.click_selector("[aria-label=\"Edit PDF text\"]")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click Edit PDF text", &e.0));
            ctl.wait_eval(
                "return document.querySelector('[aria-label=\"Edit PDF text\"]')?.getAttribute('aria-pressed') === 'true'",
                Duration::from_secs(10),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "edit mode active", &e.0));

            let mut edited: Option<(String, String)> = None;
            for (island, new_text) in candidates.iter().take(6) {
                let b = island_bbox(&island.quads);
                let center = ((b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0);
                let Ok(point) = ctl.eval(&screen_points_js(&[center], media)) else { continue };
                let (Some(x), Some(y)) = (point.get(0).and_then(Value::as_f64), point.get(1).and_then(Value::as_f64)) else { continue };
                ctl.click(x, y, "left", 1).unwrap_or_else(|e| fail(&ctl, &ws, sc, "click island", &e.0));
                let opened = ctl.wait_eval(
                    &format!("return document.querySelector('{EDITOR}[data-draft-kind=\"sourceEdit\"]') !== null"),
                    Duration::from_secs(4),
                );
                if opened.is_err() {
                    let _ = ctl.key("escape");
                    let _ = ctl.wait_eval(&format!("return document.querySelector('{EDITOR}') === null"), Duration::from_secs(3));
                    continue;
                }
                let draft_text = ctl
                    .eval(&format!("return document.querySelector('{EDITOR}').textContent"))
                    .unwrap_or(Value::Null)
                    .as_str()
                    .unwrap_or_default()
                    .to_string();
                if draft_text != island.text {
                    let _ = ctl.key("escape");
                    continue;
                }
                // Select the draft's text so typing replaces it (a synthetic Cmd/Ctrl+A is not an editing command here).
                ctl.eval(&format!(
                    "return (() => {{ const e = document.querySelector('{EDITOR}'); e.focus(); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return s.toString().length; }})()"
                ))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "select all in editor", &e.0));
                ctl.type_text(new_text).unwrap_or_else(|e| fail(&ctl, &ws, sc, "type replacement", &e.0));
                ctl.wait_eval(&editor_text_is(new_text), Duration::from_secs(15))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "editor shows replaced text", &e.0));
                ctl.key("enter").unwrap_or_else(|e| fail(&ctl, &ws, sc, "commit replacement", &e.0));
                edited = Some((draft_text, new_text.clone()));
                break;
            }
            let Some((original_island, new_island)) = edited else {
                fail(&ctl, &ws, sc, "replace a word", "none of the first 6 editable islands opened an inline editor");
            };
            ctl.wait_eval(
                &format!("return document.querySelector('{EDITOR}') === null && {DIRTY}"),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "replacement committed (editor closed, tab dirty)", &e.0));

            // b. Zoom in, then undo: the tab returns to clean with the edit taken back.
            let zoom_before = ctl.eval(&zoom_value_js()).unwrap_or(Value::Null);
            ctl.click_selector("[aria-label=\"Zoom in\"]")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click Zoom in", &e.0));
            ctl.wait_eval(
                &format!("return ({}) !== {}", zoom_value_js(), zoom_before),
                Duration::from_secs(15),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "zoom changed by Zoom in", &e.0));
            let zoomed = ctl.eval(&zoom_value_js()).unwrap_or(Value::Null);

            ctl.key(&format!("{MOD}+z"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "undo shortcut", &e.0));
            ctl.wait_eval(&format!("return !({DIRTY})"), Duration::from_secs(20))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "undo returns the tab to clean", &e.0));

            // c. Zoom out, then redo: the tab is dirty again.
            ctl.click_selector("[aria-label=\"Zoom out\"]")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click Zoom out", &e.0));
            ctl.wait_eval(
                &format!("return ({}) !== {}", zoom_value_js(), zoomed),
                Duration::from_secs(15),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "zoom changed by Zoom out", &e.0));

            ctl.key(&format!("{MOD}+shift+z"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "redo shortcut", &e.0));
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(20))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "redo makes the tab dirty again", &e.0));

            // d. Save with the app's own shortcut; the saved file must carry the redone text.
            ctl.key(&format!("{MOD}+s")).unwrap_or_else(|e| fail(&ctl, &ws, sc, "save shortcut", &e.0));
            let deadline = Instant::now() + Duration::from_secs(90);
            let saved = loop {
                let now = std::fs::read(&doc_path).expect("read saved PDF");
                if rightkit_qa::util::sha256_hex(&now) != source_sha {
                    break now;
                }
                if Instant::now() > deadline {
                    fail(&ctl, &ws, sc, "file on disk changes after save", "the PDF bytes never changed within 90s");
                }
                std::thread::sleep(Duration::from_millis(250));
            };
            ctl.wait_eval(&format!("return !({DIRTY})"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "document clean after save", &e.0));

            let graph = rightkit_pdf::inspect::page_graph_from_bytes(&saved, 1).expect("saved PDF page 1 inspects");
            let joined = graph.islands.iter().map(|i| i.text.as_str()).collect::<Vec<_>>().join("\n");
            sc.note(format!("saved page 1 text after redo: {joined}"));
            if !joined.contains(&new_island) {
                fail(&ctl, &ws, sc, "redone text is on disk", &format!("ACTUAL page 1 lacks {new_island:?}"));
            }
            if joined.contains(&original_island) {
                fail(&ctl, &ws, sc, "original text is gone from disk", &format!("ACTUAL page 1 still has {original_island:?}"));
            }

            // e. No page error and no history error in the app log during the whole run.
            let errors = ctl
                .page_errors()
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read page errors", &e.0));
            if !errors.is_empty() {
                fail(&ctl, &ws, sc, "no page errors during undo and redo", &format!("ACTUAL {errors:?}"));
            }
            let log = ctl.log_tail(400_000);
            let history_errors: Vec<&str> = log
                .lines()
                .filter(|line| {
                    let lower = line.to_lowercase();
                    lower.contains("history") && (lower.contains("null") || lower.contains("error"))
                })
                .collect();
            if !history_errors.is_empty() {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "no null-history errors in the log",
                    &format!("ACTUAL {} line(s): {}", history_errors.len(), history_errors.join(" | ")),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn copy_as_markdown(h: &Harness) {
    h.scenario(
        "pdf copy as markdown: the palette's Copy as Markdown puts Markdown with page 1 text on the clipboard",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let (doc_path, _source) = copy_fixture(&ws);

            let mut ctl = qa_launch(&FAIL, &ws, sc, &doc_path);
            ctl.wait_eval(&page_is(1), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page 1 shown on open", &e.0));

            // a. Put a sentinel on the clipboard so a copy is visible as a change.
            write_clipboard(CLIPBOARD_SENTINEL);
            if read_clipboard().trim() != CLIPBOARD_SENTINEL {
                fail(&ctl, &ws, sc, "clipboard sentinel set", "the OS clipboard did not take the sentinel");
            }

            // b. Open the command palette with the app's shortcut and filter it to the command.
            open_palette(&ctl, &ws, sc);
            ctl.eval(&qa_set_input_js(PALETTE_SEARCH, "Copy as Markdown"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type into the palette", &e.0));
            ctl.wait_eval(
                &format!("return !!document.querySelector('{COPY_AS_MARKDOWN}')"),
                Duration::from_secs(20),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Copy as Markdown listed for a PDF", &e.0));

            // c. Click the command; the palette closes when it runs.
            click_until(
                &FAIL,
                &ctl,
                &ws,
                sc,
                "Copy as Markdown command",
                &point_of_js(COPY_AS_MARKDOWN, "data-command", COPY_AS_MARKDOWN_ID),
                &format!("return !document.querySelector('{PALETTE}')"),
            );

            // d. The conversion runs in the background; the clipboard must carry the Markdown with page 1 text.
            let deadline = Instant::now() + Duration::from_secs(60);
            let copied = loop {
                let now = read_clipboard();
                if now != CLIPBOARD_SENTINEL && now.contains(PAGE_ONE_TEXT) {
                    break now;
                }
                if Instant::now() > deadline {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "clipboard carries Markdown with page 1 text",
                        &format!(
                            "ACTUAL clipboard {:?} EXPECTED text containing {PAGE_ONE_TEXT:?}",
                            now.chars().take(160).collect::<String>()
                        ),
                    );
                }
                std::thread::sleep(Duration::from_millis(250));
            };
            sc.note(format!("copied Markdown: {}", copied.chars().take(400).collect::<String>()));
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

/// Replacement text the engine accepts for one island, or `None` (as in tests/pdf_edit.rs).
fn plan_replacement(source: &[u8], island: &rightkit_pdf::model::PdfTextIsland) -> Option<String> {
    let (at, word, rotated) = pick_word(&island.text)?;
    let b = island_bbox(&island.quads);
    let variants = [
        rotated,
        word[..word.len() - 1].to_string(),
        word[..word.len() - 2].to_string(),
    ];
    for variant in variants {
        let after = format!(
            "{}{}{}",
            &island.text[..at],
            variant,
            &island.text[at + word.len()..]
        );
        let command = json!([{
            "kind": "replaceSourceText",
            "id": "plan",
            "locator": island.locator,
            "before": {"text": island.text, "appearance": island.appearance},
            "after": {"text": after, "appearance": island.appearance},
            "availableBounds": {"x": b[0], "y": b[1], "width": b[2] - b[0], "height": b[3] - b[1]},
        }]);
        let Ok(commands) =
            serde_json::from_value::<Vec<rightkit_pdf::model::PdfEditCommand>>(command)
        else {
            continue;
        };
        if rightkit_pdf::compose::compose_candidate(
            source,
            &commands,
            rightkit_pdf::font::FontCatalog::shared(),
        )
        .is_ok()
        {
            return Some(after);
        }
    }
    None
}

/// First run of ASCII letters of length >= 5 whose one-letter rotation differs from it.
fn pick_word(text: &str) -> Option<(usize, String, String)> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_alphabetic() {
            let start = i;
            while i < bytes.len() && bytes[i].is_ascii_alphabetic() {
                i += 1;
            }
            let word = &text[start..i];
            if word.len() >= 5 {
                let rotated = format!("{}{}", &word[1..], &word[..1]);
                if rotated != word {
                    return Some((start, word.to_string(), rotated));
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

fn island_bbox(quads: &[[f64; 8]]) -> [f64; 4] {
    let mut b = [f64::MAX, f64::MAX, f64::MIN, f64::MIN];
    for q in quads {
        for i in 0..4 {
            b[0] = b[0].min(q[2 * i]);
            b[1] = b[1].min(q[2 * i + 1]);
            b[2] = b[2].max(q[2 * i]);
            b[3] = b[3].max(q[2 * i + 1]);
        }
    }
    b
}

/// Screen point (viewport CSS px) of a PDF-space point on page 1, or null when it is not visible.
fn screen_points_js(points: &[(f64, f64)], media: [f64; 4]) -> String {
    format!(
        "return (() => {{ const slot = document.querySelector('[data-page=\"1\"]'); if (!slot) return null; \
         const r = slot.getBoundingClientRect(); const s = slot.clientWidth / ({w}); \
         for (const [px, py] of {points}) {{ const x = r.left + (px - ({x0})) * s, y = r.top + (({y1}) - py) * s; \
           if (x > r.left + 4 && x < r.right - 4 && y > 120 && y < innerHeight - 70) return [x, y]; }} return null; }})()",
        w = media[2] - media[0],
        x0 = media[0],
        y1 = media[3],
        points = serde_json::to_string(&points.iter().map(|p| json!([p.0, p.1])).collect::<Vec<_>>()).unwrap(),
    )
}

fn editor_text_is(expected: &str) -> String {
    format!(
        "return document.querySelector('{EDITOR}')?.textContent === {}",
        json!(expected)
    )
}

#[test]
fn pdf_rotate_turns_the_page_and_back() {
    viewright_qa::run_journey(rotate_pdf_page);
}

#[test]
fn pdf_last_page_is_restored_after_reopen() {
    viewright_qa::run_journey(last_page_restored_after_reopen);
}

#[test]
fn pdf_undo_and_redo_after_zoom_changes() {
    viewright_qa::run_journey(undo_redo_after_zoom);
}

#[test]
#[ignore = "replaces the real clipboard; run it by name on a machine nobody is using"]
fn pdf_copy_as_markdown_puts_page_text_on_the_clipboard() {
    viewright_qa::run_journey(copy_as_markdown);
}
