//! Real-app QA of the Markdown and TXT find bar, Markdown newline, paste and undo, the Find shortcut's
//! focus, the tab that Cmd+W activates, and the placement of the Markdown outline button (viewright#91,
//! #303, #339, #233). Launches the `qa-native` ViewRight hidden and drives it with real key, pointer and
//! text events; every assertion reads what the page shows or the bytes on disk.
//!
//! * `regex_find_in_markdown_and_txt`: the Regex toggle finds the pattern in a 240-row Markdown tab
//!   ("Match n of 240", Enter steps to the next one) and in a TXT tab ("Match n of 3"); with the toggle
//!   off the same characters are a literal search and find nothing. Finding never writes either file.
//! * `markdown_newline_paste_undo`: Cmd+F moves focus into the Find field; Enter splits a paragraph of a
//!   large Markdown tab and the new paragraph appears within 1.5 s; text copied from the Find field pastes
//!   at the caret; one Undo removes only the paste; nothing is saved.
//! * `markdown_outline_button_clear_of_toolbar`: with the raw source drawer open, the "Jump to heading"
//!   button overlaps no other visible button or source line at every width the window can reach down to
//!   700 px. The check compares on-screen boxes; the wrap width of the toolbar is not known in advance, so
//!   the journey walks down from 1200 px.
//! * `cmd_w_closes_to_most_recent_tab`: with four activations the most recently used tab is not the tab
//!   beside the closed one, so Cmd+W must pick the most recently used tab.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).
#![cfg(any(target_os = "macos", windows))]

use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::{json, Value};

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "markdown_find_paste",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), bar: !!document.querySelector('[role="search"][aria-label="Find in document"]'), status: document.querySelector('[role="search"][aria-label="Find in document"] [role="status"]')?.textContent ?? null, focus: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName ?? null, dirty: !!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

/// The live (rich) Markdown surface of the selected tab, as in markdown_reading.rs.
const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
/// The CodeMirror source editor of the selected TXT tab, as in formats.rs.
const CM_CONTENT: &str = "[data-vr-pane-state=\"active\"] .cm-content";
/// The find bar (`FindBar.tsx`) and its controls.
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";
const REGEX_TOGGLE: &str = "button[aria-label=\"Regex\"]";
/// The Markdown view switch (`DocActionBar.tsx`) that opens the raw source drawer, and the outline
/// dropdown inside the drawer's toolbar (`MarkdownSplitPane.tsx`, `toolbarPrimitives.tsx`).
const SOURCE_TOGGLE: &str = "button[aria-label=\"Show raw Markdown source\"]";
const OUTLINE: &str = "button[aria-label=\"Jump to heading\"]";
/// Sidebar rows and tab strip entries, as in formats.rs.
const TREE_ROWS: &str = "aside [role=\"treeitem\"][data-vr-tree-path]";
const TABS: &str = "[role=\"tablist\"] [data-vr-tab-path]";
const DIRTY: &str = "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";

/// Rows in the Markdown fixture, each with unique leading text, so the regex count is exact.
const MD_ROWS: usize = 240;
const MD_PATTERN: &str = "Row [0-9]{4} holds";
/// The paragraph the caret is placed in (its text is unique in the fixture).
const TARGET: &str = "Row 0120 ";
const NEWLINE_MARK: &str = "NEWLINE-MARK-7731";
const PASTE_MARK: &str = "PASTE-SRC-5519";
/// The Enter budget: the audit's bad state was 2.0 to 3.7 s; a new paragraph must appear well inside 2.0 s.
const ENTER_BUDGET_MS: u64 = 1500;

const TXT_SOURCE: &str = "alpha 101 beta\nalpha 202 beta\nalpha 303 beta\n";
const TXT_PATTERN: &str = "alpha [0-9]+ beta";

const OUTLINE_SOURCE: &str = "# Outline heading one\n\nBody text under the first heading.\n\n## Outline heading two\n\nMore body text under the second heading.\n\n### Outline heading three\n\nClosing text.\n";

fn md_source() -> String {
    let mut s = String::from("# Find and paste journey\n\n");
    for i in 0..MD_ROWS {
        s.push_str(&format!(
            "Row {i:04} holds a sentence long enough to give the editor real text to search and split.\n\n"
        ));
    }
    s
}

/// JS (a function body) that is truthy once the find bar's status line reads `Match n of total` for
/// some n. The active match index may carry over when the bar reopens, so only the total is fixed.
fn status_matches_js(total: usize) -> String {
    format!(
        "return /^Match [0-9]+ of {total}$/.test(document.querySelector('{FIND} [role=\"status\"]')?.textContent ?? '')"
    )
}

/// JS (a function body) that is truthy once the find bar's status line is exactly `status`.
fn status_is_js(status: &str) -> String {
    format!(
        "return document.querySelector('{FIND} [role=\"status\"]')?.textContent === {}",
        json!(status)
    )
}

/// JS (a function body): the caret or selection sits inside the live Markdown surface.
fn caret_in_doc_js() -> String {
    format!(
        "return (() => {{ const d = document.querySelector('{DOC}'); const s = getSelection(); \
         return !!(d && s && s.anchorNode && d.contains(s.anchorNode)); }})()"
    )
}

/// JS (a function body) returning the viewport point inside the target paragraph (scrolled to the
/// centre), or null while it is missing or not fully visible.
fn target_point_js() -> String {
    r#"return (() => { const d = document.querySelector('__DOC__'); if (!d) return null;
        const p = [...d.querySelectorAll('p')].find((n) => n.textContent.includes(__TARGET__)); if (!p) return null;
        p.scrollIntoView({block: 'center', inline: 'nearest'});
        const r = p.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight) return null;
        return [r.left + Math.min(r.width * 0.3, 200), r.top + r.height / 2]; })()"#
        .replace("__DOC__", DOC)
        .replace("__TARGET__", &json!(TARGET).to_string())
}

/// JS (a function body): the on-screen boxes of the outline button and of every other visible button
/// and source line in the page. Source lines are clipped to their scroller, so a line scrolled out of
/// view is not counted. Returns null while the outline button is missing or hidden.
fn overlap_js() -> String {
    r#"return (() => {
        const shown = (r) => r.width > 0 && r.height > 0;
        const outline = document.querySelector('__OUTLINE__');
        if (!outline) return null;
        const ro = outline.getBoundingClientRect();
        if (!shown(ro)) return null;
        const o = {l: ro.left, t: ro.top, r: ro.right, b: ro.bottom};
        const clipped = (el) => {
          const r = el.getBoundingClientRect();
          const s = el.closest('.cm-scroller');
          if (!s) return {l: r.left, t: r.top, r: r.right, b: r.bottom};
          const q = s.getBoundingClientRect();
          return {l: Math.max(r.left, q.left), t: Math.max(r.top, q.top), r: Math.min(r.right, q.right), b: Math.min(r.bottom, q.bottom)};
        };
        const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
        const others = [...document.querySelectorAll('button, .cm-line')]
          .filter((el) => el !== outline && !el.contains(outline) && !outline.contains(el))
          .filter((el) => shown(el.getBoundingClientRect()));
        const overlaps = [];
        for (const el of others) {
          const b = clipped(el);
          if (b.r - b.l <= 0 || b.b - b.t <= 0) continue;
          if (hit(o, b)) overlaps.push(el.tagName === 'BUTTON'
            ? (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent.trim().slice(0, 40))
            : 'source line: ' + el.textContent.slice(0, 40));
        }
        return {outline: o, inViewport: o.l >= 0 && o.r <= innerWidth, checked: others.length, overlaps};
      })()"#
        .replace("__OUTLINE__", OUTLINE)
}

/// Waits for the launched file's tab to be selected (the tab's own check, as in the other journeys).
fn wait_doc(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str) {
    ctl.wait_eval(
        &format!("return !!document.querySelector('{DOC}')"),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, what, &e.0));
}

/// Waits until the live Markdown surface does (or does not) contain `text`.
fn wait_in_doc(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    text: &str,
    present: bool,
    what: &str,
    within: Duration,
) {
    let test = format!(
        "(document.querySelector('{DOC}')?.textContent ?? '').includes({})",
        json!(text)
    );
    let js = if present {
        format!("return !!document.querySelector('{DOC}') && {test}")
    } else {
        format!("return !!document.querySelector('{DOC}') && !{test}")
    };
    ctl.wait_eval(&js, within)
        .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, what, &e.0));
}

/// The number of paragraphs in the live Markdown surface.
fn para_count(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) -> u64 {
    ctl.eval(&format!(
        "return document.querySelectorAll('{DOC} p').length"
    ))
    .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "count paragraphs", &e.0))
    .as_u64()
    .unwrap_or_else(|| FAIL.fail(ctl, ws, sc, "count paragraphs", "not a number"))
}

/// Opens the find bar with the app's own shortcut and waits until its query field has focus. The first
/// key into a hidden webview can be spent on activating the surface, so the shortcut is pressed again
/// (at most three times) until the field takes focus.
fn open_find(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let focused = "return document.activeElement?.getAttribute('aria-label') === 'Find text'";
    for _ in 0..3 {
        ctl.key(&format!("{MOD}+f"))
            .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "Find shortcut", &e.0));
        if ctl.wait_eval(focused, Duration::from_secs(6)).is_ok() {
            return;
        }
    }
    FAIL.fail(
        ctl,
        ws,
        sc,
        "Cmd+F focuses the Find field",
        "the query field did not take focus after three presses",
    );
}

/// Closes the find bar with Escape and waits until it is gone.
fn close_find(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.key("escape")
        .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "Escape closes Find", &e.0));
    ctl.wait_eval(
        &format!("return !document.querySelector('{FIND}')"),
        Duration::from_secs(10),
    )
    .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "Find bar closed", &e.0));
}

/// Sets the find query through the input's native setter and an input event, as a user edit does.
fn set_query(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, query: &str) {
    let done = ctl
        .eval(&qa_set_input_js(FIND_INPUT, query))
        .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "type the find query", &e.0));
    if done != json!(true) {
        FAIL.fail(ctl, ws, sc, "Find input present", "input not found");
    }
}

/// Sets the Regex toggle to `on`, pressing it only while `aria-pressed` disagrees (at most three clicks).
fn set_regex(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, on: bool) {
    let want = if on { "true" } else { "false" };
    let pressed = format!(
        "return document.querySelector('{REGEX_TOGGLE}')?.getAttribute('aria-pressed') === '{want}'"
    );
    for _ in 0..3 {
        if ctl.eval(&pressed).unwrap_or(Value::Null) == json!(true) {
            return;
        }
        ctl.click_selector(REGEX_TOGGLE)
            .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "click the Regex toggle", &e.0));
        if ctl.wait_eval(&pressed, Duration::from_secs(8)).is_ok() {
            return;
        }
    }
    FAIL.fail(
        ctl,
        ws,
        sc,
        &format!("Regex toggle set to {want}"),
        "aria-pressed never changed",
    );
}

/// Clicks the point `point_js` returns (re-read each time, as it scrolls) until the caret is in the
/// live Markdown surface. A hidden webview can spend the first click on activation, so up to three.
fn place_caret_in_target(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    for _ in 0..3 {
        let point = ctl
            .wait_eval(&target_point_js(), Duration::from_secs(20))
            .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "locate the target paragraph", &e.0));
        let x = point[0]
            .as_f64()
            .unwrap_or_else(|| FAIL.fail(ctl, ws, sc, "target x", "no coordinate"));
        let y = point[1]
            .as_f64()
            .unwrap_or_else(|| FAIL.fail(ctl, ws, sc, "target y", "no coordinate"));
        ctl.click(x, y, "left", 1)
            .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, "click the target paragraph", &e.0));
        if ctl
            .wait_eval(&caret_in_doc_js(), Duration::from_secs(6))
            .is_ok()
        {
            return;
        }
    }
    FAIL.fail(
        ctl,
        ws,
        sc,
        "caret placed in the document",
        "no selection in the editor after three clicks",
    );
}

/// Opens a sidebar file as a tab (a real click on its row, as in formats.rs).
fn open_from_sidebar(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, name: &str) {
    let suffix = format!("/docs/{name}");
    click_until(
        &FAIL,
        ctl,
        ws,
        sc,
        &format!("sidebar row {name}"),
        &point_of_js(TREE_ROWS, "data-vr-tree-path", &suffix),
        &active_tab_ends_with(&suffix),
    );
}

/// Activates an open tab by its strip entry (a real click), as in markdown_caret.rs.
fn activate_tab(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, name: &str) {
    let suffix = format!("/docs/{name}");
    click_until(
        &FAIL,
        ctl,
        ws,
        sc,
        &format!("tab {name}"),
        &point_of_js(TABS, "data-vr-tab-path", &suffix),
        &active_tab_ends_with(&suffix),
    );
}

fn regex_find_in_markdown_and_txt(h: &Harness) {
    h.scenario(
        "regex find: Markdown and TXT honour the Regex toggle, Enter steps matches, literal mode finds nothing, no file is written",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let md_path = docs.join("rows.md");
            let txt_path = docs.join("note.txt");
            let md_text = md_source();
            std::fs::write(&md_path, md_text.as_bytes()).expect("write rows.md");
            std::fs::write(&txt_path, TXT_SOURCE.as_bytes()).expect("write note.txt");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &md_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/rows.md"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "rows.md tab selected", &e.0));
            wait_doc(&ctl, &ws, sc, "rows.md live surface mounted");
            wait_in_doc(
                &ctl,
                &ws,
                sc,
                "Row 0239 ",
                true,
                "last row rendered",
                Duration::from_secs(60),
            );

            // a. Regex on: the pattern matches all 240 rows, and Enter steps to the next match.
            open_find(&ctl, &ws, sc);
            set_regex(&ctl, &ws, sc, true);
            set_query(&ctl, &ws, sc, MD_PATTERN);
            ctl.wait_eval(&status_matches_js(MD_ROWS), Duration::from_secs(30))
                .unwrap_or_else(|e| {
                    FAIL.fail(&ctl, &ws, sc, "regex finds 240 rows in Markdown", &e.0)
                });
            ctl.click_selector(FIND_INPUT)
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "focus the Find field", &e.0));
            ctl.key("enter")
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "Enter steps to the next match", &e.0));
            ctl.wait_eval(&status_is_js("Match 2 of 240"), Duration::from_secs(10))
                .unwrap_or_else(|e| {
                    FAIL.fail(&ctl, &ws, sc, "Enter steps to Match 2 of 240", &e.0)
                });

            // b. Regex off: the same characters are a literal search and find nothing.
            set_regex(&ctl, &ws, sc, false);
            ctl.wait_eval(&status_is_js("No matches"), Duration::from_secs(30))
                .unwrap_or_else(|e| {
                    FAIL.fail(&ctl, &ws, sc, "literal search finds nothing for the regex text", &e.0)
                });

            // c. Regex on again: the matches return for the same query.
            set_regex(&ctl, &ws, sc, true);
            ctl.wait_eval(&status_matches_js(MD_ROWS), Duration::from_secs(30))
                .unwrap_or_else(|e| {
                    FAIL.fail(&ctl, &ws, sc, "regex finds 240 rows again", &e.0)
                });
            close_find(&ctl, &ws, sc);

            // d. Plain text: the same regex toggle finds the TXT matches in the CodeMirror source.
            open_from_sidebar(&ctl, &ws, sc, "note.txt");
            ctl.wait_eval(
                &format!("return !!document.querySelector('{CM_CONTENT}')"),
                Duration::from_secs(60),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "note.txt source editor mounted", &e.0));
            open_find(&ctl, &ws, sc);
            set_regex(&ctl, &ws, sc, true);
            set_query(&ctl, &ws, sc, TXT_PATTERN);
            ctl.wait_eval(&status_matches_js(3), Duration::from_secs(30))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "regex finds 3 matches in TXT", &e.0));
            set_regex(&ctl, &ws, sc, false);
            ctl.wait_eval(&status_is_js("No matches"), Duration::from_secs(30))
                .unwrap_or_else(|e| {
                    FAIL.fail(&ctl, &ws, sc, "literal search finds nothing in TXT", &e.0)
                });
            close_find(&ctl, &ws, sc);

            // e. Finding writes nothing: no dirty tab, and both files are byte-for-byte what was written.
            if ctl.eval(&format!("return {DIRTY}")).unwrap_or(Value::Null) == json!(true) {
                FAIL.fail(&ctl, &ws, sc, "finding leaves the tab clean", "dirty indicator shown");
            }
            let md_after = std::fs::read(&md_path).expect("re-read rows.md");
            if md_after != md_text.as_bytes() {
                FAIL.fail(&ctl, &ws, sc, "rows.md bytes unchanged", "bytes differ from the written fixture");
            }
            let txt_after = std::fs::read(&txt_path).expect("re-read note.txt");
            if txt_after != TXT_SOURCE.as_bytes() {
                FAIL.fail(&ctl, &ws, sc, "note.txt bytes unchanged", "bytes differ from the written fixture");
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn markdown_newline_paste_undo(h: &Harness) {
    h.scenario(
        "large Markdown: Cmd+F focuses Find, Enter splits a paragraph within 1.5 s, pasted text lands and one Undo removes only it, nothing is saved",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let md_path = docs.join("large.md");
            let md_text = md_source();
            std::fs::write(&md_path, md_text.as_bytes()).expect("write large.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &md_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/large.md"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "large.md tab selected", &e.0));
            wait_doc(&ctl, &ws, sc, "large.md live surface mounted");
            wait_in_doc(
                &ctl,
                &ws,
                sc,
                TARGET,
                true,
                "target paragraph rendered",
                Duration::from_secs(60),
            );

            // a. Cmd+F moves focus into the Find field; closing it hands focus back to the document.
            open_find(&ctl, &ws, sc);
            close_find(&ctl, &ws, sc);

            // b. Enter splits the target paragraph; the new paragraph appears within the budget.
            start_editing(&FAIL, &ctl, &ws, sc);
            place_caret_in_target(&ctl, &ws, sc);
            let before = para_count(&ctl, &ws, sc);
            let started = Instant::now();
            ctl.key("enter")
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "press Enter in the document", &e.0));
            ctl.wait_eval(
                &format!(
                    "return document.querySelectorAll('{DOC} p').length === {}",
                    before + 1
                ),
                Duration::from_millis(ENTER_BUDGET_MS),
            )
            .unwrap_or_else(|e| {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "Enter adds one paragraph within 1.5 s",
                    &format!("paragraphs before Enter: {before}; {}", e.0),
                )
            });
            sc.note(format!(
                "Enter to new paragraph: {} ms (budget {ENTER_BUDGET_MS} ms)",
                started.elapsed().as_millis()
            ));
            ctl.type_text(NEWLINE_MARK)
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "type after Enter", &e.0));
            wait_in_doc(
                &ctl,
                &ws,
                sc,
                NEWLINE_MARK,
                true,
                "typed text lands in the new paragraph",
                Duration::from_secs(10),
            );
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(10))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "edit marks the tab dirty", &e.0));

            // c. Copy a marker from the Find field, then paste it at the caret in the document.
            open_find(&ctl, &ws, sc);
            ctl.type_text(PASTE_MARK)
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "type the clipboard text", &e.0));
            ctl.wait_eval(
                &format!("return document.querySelector('{FIND_INPUT}')?.value === {}", json!(PASTE_MARK)),
                Duration::from_secs(5),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "Find field holds the clipboard text", &e.0));
            ctl.key(&format!("{MOD}+a"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "select the Find field text", &e.0));
            ctl.key(&format!("{MOD}+c"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "copy the Find field text", &e.0));
            close_find(&ctl, &ws, sc);

            place_caret_in_target(&ctl, &ws, sc);
            let before_paste = para_count(&ctl, &ws, sc);
            ctl.key(&format!("{MOD}+v"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "paste in the document", &e.0));
            wait_in_doc(
                &ctl,
                &ws,
                sc,
                PASTE_MARK,
                true,
                "paste inserts the copied text",
                Duration::from_secs(5),
            );

            // d. One Undo removes the paste and nothing else: the typed text and the split stay.
            ctl.key(&format!("{MOD}+z"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "undo in the document", &e.0));
            wait_in_doc(
                &ctl,
                &ws,
                sc,
                PASTE_MARK,
                false,
                "one Undo removes the pasted text",
                Duration::from_secs(5),
            );
            wait_in_doc(
                &ctl,
                &ws,
                sc,
                NEWLINE_MARK,
                true,
                "one Undo keeps the text typed before the paste",
                Duration::from_secs(5),
            );
            let after_undo = para_count(&ctl, &ws, sc);
            if after_undo != before_paste {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "one Undo keeps the Enter split",
                    &format!("paragraphs before paste {before_paste}, after undo {after_undo}"),
                );
            }

            // e. Nothing was saved: the file on disk is still what the journey wrote.
            let on_disk = std::fs::read(&md_path).expect("re-read large.md");
            if on_disk != md_text.as_bytes() {
                FAIL.fail(&ctl, &ws, sc, "large.md bytes unchanged", "bytes differ from the written fixture");
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn markdown_outline_button_clear_of_toolbar(h: &Harness) {
    h.scenario(
        "Markdown source drawer: the Jump to heading button overlaps no visible button or source line at each reachable width down to 700 px",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let md_path = docs.join("outline.md");
            std::fs::write(&md_path, OUTLINE_SOURCE.as_bytes()).expect("write outline.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &md_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/outline.md"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "outline.md tab selected", &e.0));
            wait_doc(&ctl, &ws, sc, "outline.md live surface mounted");

            // Open the raw source drawer, whose toolbar holds the outline dropdown (headings exist).
            ctl.click_until(
                SOURCE_TOGGLE,
                &format!("return !!document.querySelector('{OUTLINE}')"),
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "open the raw source drawer", &e.0));
            ctl.wait_eval(&overlap_js(), Duration::from_secs(20))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "outline button shown", &e.0));

            let mut tested: Vec<u32> = Vec::new();
            for width in [1200u32, 900, 700, 560, 480] {
                ctl.set_viewport(width, 900)
                    .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, &format!("resize to {width} px"), &e.0));
                if ctl
                    .wait_eval(
                        &format!("return window.innerWidth <= {}", width + 2),
                        Duration::from_secs(10),
                    )
                    .is_err()
                {
                    let floor = ctl
                        .eval("return window.innerWidth")
                        .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "read window width", &e.0));
                    sc.note(format!("window would not go below {floor} px; {width} px not reached"));
                    break;
                }
                tested.push(width);
                let report = ctl
                    .wait_eval(&overlap_js(), Duration::from_secs(10))
                    .unwrap_or_else(|e| {
                        FAIL.fail(&ctl, &ws, sc, &format!("outline box read at {width} px"), &e.0)
                    });
                let overlaps = report
                    .get("overlaps")
                    .and_then(Value::as_array)
                    .unwrap_or_else(|| {
                        FAIL.fail(&ctl, &ws, sc, "overlap report shape", &report.to_string())
                    });
                if !overlaps.is_empty() || report["inViewport"] != json!(true) {
                    FAIL.fail(
                        &ctl,
                        &ws,
                        sc,
                        &format!("outline button clear of the toolbar at {width} px"),
                        &report.to_string(),
                    );
                }
                sc.note(format!("{width} px: {}", report));
            }
            let narrowest = tested.last().copied().unwrap_or(u32::MAX);
            if narrowest > 700 {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "a width of 700 px or less was reached",
                    &format!("narrowest reachable width tested: {narrowest} px"),
                );
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn cmd_w_closes_to_most_recent_tab(h: &Harness) {
    h.scenario(
        "Cmd+W on the active tab activates the most recently used tab, not the tab beside it",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            for name in ["a.md", "b.md", "c.md"] {
                let body = format!("# Tab {}\n\nbody of {name}\n", name.trim_end_matches(".md"));
                std::fs::write(docs.join(name), body.as_bytes()).expect("write tab fixture");
            }

            let mut ctl = qa_launch(&FAIL, &ws, sc, &docs.join("a.md"));
            ctl.wait_eval(&active_tab_ends_with("/docs/a.md"), Duration::from_secs(90))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "a.md tab selected", &e.0));
            wait_doc(&ctl, &ws, sc, "a.md live surface mounted");

            // Strip order is a, b, c. Activation order ends c, a, b, so the most recently used tab
            // besides b is a, while the tab beside b in the strip is c.
            open_from_sidebar(&ctl, &ws, sc, "b.md");
            wait_doc(&ctl, &ws, sc, "b.md live surface mounted");
            open_from_sidebar(&ctl, &ws, sc, "c.md");
            wait_doc(&ctl, &ws, sc, "c.md live surface mounted");
            activate_tab(&ctl, &ws, sc, "b.md");
            activate_tab(&ctl, &ws, sc, "c.md");
            activate_tab(&ctl, &ws, sc, "a.md");
            activate_tab(&ctl, &ws, sc, "b.md");

            ctl.key(&format!("{MOD}+w"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "press Cmd+W", &e.0));
            ctl.wait_eval(
                &format!(
                    "return (() => {{ const tabs = [...document.querySelectorAll('{TABS}')].map((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/')); \
                     return !tabs.some((p) => p.endsWith('/docs/b.md')) && (document.querySelector('{ACTIVE_TAB}')?.getAttribute('data-vr-tab-path') ?? '').replace(/\\\\/g, '/').endsWith('/docs/a.md'); }})()"
                ),
                Duration::from_secs(10),
            )
            .unwrap_or_else(|e| {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "Cmd+W closes b.md and activates a.md (the most recent tab)",
                    &e.0,
                )
            });
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn regex_find_works_in_markdown_and_txt() {
    viewright_qa::run_journey(regex_find_in_markdown_and_txt);
}

#[test]
#[ignore = "replaces the real clipboard; run it by name on a machine nobody is using"]
fn markdown_newline_paste_and_undo_in_a_large_document() {
    viewright_qa::run_journey(markdown_newline_paste_undo);
}

#[test]
fn markdown_outline_button_clear_of_toolbar_at_narrow_widths() {
    viewright_qa::run_journey(markdown_outline_button_clear_of_toolbar);
}

#[test]
fn cmd_w_activates_the_most_recent_tab() {
    viewright_qa::run_journey(cmd_w_closes_to_most_recent_tab);
}
