//! Real-app QA of the Markdown caret and scroll persistence (bogusyogi/viewright#352): launches the
//! `qa-native` ViewRight hidden with two Markdown files, clicks in the middle of a long document in
//! tab A, waits for the selection to be persisted, stops and relaunches the app on the same QA home,
//! activates tab A again and asserts that the caret offset and the scroll position are restored,
//! that the tab is not dirty and that the bytes of both files on disk never changed.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session). Like tests/drafts_toolbar.rs's restore
//! journey, the relaunch is `ctl.stop()` followed by `qa_launch` on the same workspace.
//!
//! UNVERIFIED (no existing journey uses them; each is marked in the source):
//! * the caret is read from `getSelection()` while the live surface (`.vr-pm-markdown-doc`, used by
//!   markdown_reading.rs and drafts_toolbar.rs) contains its anchor; no focus is required of it;
//! * the scroll container is found structurally (the nearest scrollable ancestor of the live
//!   surface), because no scroller selector exists in the other journeys;
//! * after the relaunch the tabs may or may not be restored by the app: tab A is activated through
//!   its tab if present, otherwise through its sidebar row (`click_until` as in sidebar_tabs.rs).

#![cfg(any(target_os = "macos", windows))]

use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::{json, Value};

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "markdown_caret",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), dirty: !!document.querySelector('[data-vr-tab-dirty-indicator]'), doc: !!document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc'), anchorInDoc: (() => { const d = document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc'); const s = getSelection(); return !!(d && s && s.anchorNode && d.contains(s.anchorNode)); })(), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

/// The journeys of this file share one app/QA home, so they run one at a time.
static SERIAL: Mutex<()> = Mutex::new(());

fn serial() -> MutexGuard<'static, ()> {
    SERIAL.lock().unwrap_or_else(|e| e.into_inner())
}

/// The live Markdown surface of the selected tab (`MarkdownEditor.tsx`).
const DOC: &str = "[data-vr-pane-state=\"active\"] .vr-pm-markdown-doc";
const DIRTY: &str = "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";
/// Sidebar rows and tab strip entries, as in sidebar_tabs.rs.
const TREE_ROWS: &str = "aside [role=\"treeitem\"][data-vr-tree-path]";
const TABS: &str = "[role=\"tablist\"] [data-vr-tab-path]";

/// The paragraph the caret is placed in, picked by its unique leading text.
const TARGET: &str = "Row 0120 ";

/// A long document: a heading and 240 paragraphs, each with unique leading text.
fn long_source() -> String {
    let mut s = String::from("# Caret journey A\n\n");
    for i in 0..240 {
        s.push_str(&format!(
            "Row {i:04} holds a sentence long enough to give the caret an offset worth restoring.\n\n"
        ));
    }
    s
}
const B_SOURCE: &str = "# Caret journey B\n\nSecond tab body.\n";

/// JS (function body): the caret as a text offset from the start of the live surface, or null while
/// the selection is outside it. UNVERIFIED: see the header.
fn caret_js() -> String {
    format!("return {}", caret_expr())
}

/// The caret expression `caret_js` returns, without the `return`.
fn caret_expr() -> String {
    r#"(() => { const d = document.querySelector('__DOC__'); const s = getSelection();
        if (!d || !s || !s.rangeCount || !s.anchorNode || !d.contains(s.anchorNode)) return null;
        const r = document.createRange(); r.setStart(d, 0); r.setEnd(s.anchorNode, s.anchorOffset);
        return r.toString().length; })()"#
        .replace("__DOC__", DOC)
}

/// JS (function body): scrollTop of the nearest scrollable ancestor of the live surface, or null.
/// UNVERIFIED: see the header.
fn scroll_js() -> String {
    format!("return {}", scroll_expr())
}

/// The scroll expression `scroll_js` returns, without the `return`.
fn scroll_expr() -> String {
    r#"(() => { const d = document.querySelector('__DOC__'); if (!d) return null;
        for (let n = d; n; n = n.parentElement) {
          const o = getComputedStyle(n).overflowY;
          if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n.scrollTop;
        }
        const e = document.scrollingElement; return e ? e.scrollTop : null; })()"#
        .replace("__DOC__", DOC)
}

/// JS (function body): the viewport point inside the target paragraph (scrolled to the centre), or
/// null while it is missing or not fully visible.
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

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or(f64::NAN)
}

/// Activates `docs/<name>`: by its tab when the strip has it, otherwise by its sidebar row.
fn activate(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, name: &str) {
    let suffix = format!("/docs/{name}");
    let has_tab = ctl
        .eval(&format!(
            "return [...document.querySelectorAll({})].some((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/').endsWith({}))",
            json!(TABS),
            json!(suffix)
        ))
        .unwrap_or_default()
        == json!(true);
    let (selector, attr) = if has_tab {
        (TABS, "data-vr-tab-path")
    } else {
        (TREE_ROWS, "data-vr-tree-path")
    };
    click_until(
        &FAIL,
        ctl,
        ws,
        sc,
        &format!("activate {name}"),
        &point_of_js(selector, attr, &suffix),
        &active_tab_ends_with(&suffix),
    );
}

fn wait_doc(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str) {
    ctl.wait_eval(
        &format!("return !!document.querySelector('{DOC}')"),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
}

fn assert_bytes(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    path: &Path,
    expected: &[u8],
) {
    let bytes = std::fs::read(path).expect("re-read fixture");
    if bytes != expected {
        fail(
            ctl,
            ws,
            sc,
            what,
            &format!("{} bytes on disk differ from the original", bytes.len()),
        );
    }
}

fn caret_scroll(h: &Harness) {
    h.scenario(
        "markdown caret and scroll position of an inactive tab are restored after a relaunch, the file untouched",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let a_path = docs.join("a.md");
            let b_path = docs.join("b.md");
            let a_source = long_source();
            std::fs::write(&a_path, a_source.as_bytes()).expect("write a.md");
            std::fs::write(&b_path, B_SOURCE.as_bytes()).expect("write b.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &a_path);
            ctl.wait_eval(&active_tab_ends_with("/docs/a.md"), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "a.md tab selected", &e.0));
            wait_doc(&ctl, &ws, sc, "a.md live surface mounted");

            // Two tabs: open b.md from its sidebar row, then come back to a.md.
            activate(&ctl, &ws, sc, "b.md");
            wait_doc(&ctl, &ws, sc, "b.md live surface mounted");
            activate(&ctl, &ws, sc, "a.md");
            wait_doc(&ctl, &ws, sc, "a.md live surface mounted again");
            ctl.wait_eval(
                &format!("return !!document.querySelector('{DOC}')?.textContent.includes({})", json!(TARGET)),
                Duration::from_secs(30),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "a.md shows its long content", &e.0));

            // Click mid-document with a real pointer (re-read the point each time: it scrolls).
            let caret = caret_js();
            let mut placed = false;
            for _ in 0..3 {
                let point = ctl
                    .wait_eval(&target_point_js(), Duration::from_secs(20))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "locate the mid-document paragraph", &e.0));
                ctl.click(
                    point[0].as_f64().unwrap_or(0.0),
                    point[1].as_f64().unwrap_or(0.0),
                    "left",
                    1,
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click mid-document", &e.0));
                if ctl.wait_eval(&caret, Duration::from_secs(6)).is_ok() {
                    placed = true;
                    break;
                }
            }
            if !placed {
                fail(&ctl, &ws, sc, "caret placed inside the document", "no selection in the surface after three clicks");
            }
            let caret_before = num(&ctl.eval(&caret).unwrap_or_default());
            let scroll_before = num(&ctl.eval(&scroll_js()).unwrap_or_default());
            // A caret in row 120 is far from the start; a scrolled-to-centre row sits well down.
            if caret_before.is_nan() || caret_before <= 1000.0 || scroll_before.is_nan() || scroll_before <= 200.0 {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the click landed mid-document",
                    &format!("caret {caret_before}, scrollTop {scroll_before}"),
                );
            }
            sc.note(format!("before relaunch: caret {caret_before}, scrollTop {scroll_before}"));
            if ctl.eval(&format!("return {DIRTY}")).unwrap_or_default() == json!(true) {
                fail(&ctl, &ws, sc, "a click does not dirty the tab", "dirty indicator shown");
            }

            // Let the selection persist, then also leave A for B so A is an inactive tab at quit.
            std::thread::sleep(Duration::from_millis(1500));
            activate(&ctl, &ws, sc, "b.md");
            std::thread::sleep(Duration::from_millis(1500));
            let _ = ctl.stop();

            // Relaunch on the same QA home, opening b.md, then go to a.md.
            ctl = qa_launch(&FAIL, &ws, sc, &b_path);
            ctl.wait_eval(&active_tab_ends_with("/docs/b.md"), Duration::from_secs(90))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "b.md tab selected after relaunch", &e.0));
            wait_doc(&ctl, &ws, sc, "b.md live surface mounted after relaunch");
            activate(&ctl, &ws, sc, "a.md");
            wait_doc(&ctl, &ws, sc, "a.md live surface mounted after relaunch");

            // The caret comes back at the same offset ...
            let want = caret_before;
            let same_caret = format!(
                "return (() => {{ const c = {}; return c !== null && Math.abs(c - {want}) <= 1; }})()",
                caret_expr()
            );
            ctl.wait_eval(&same_caret, Duration::from_secs(30)).unwrap_or_else(|e| {
                let now = ctl.eval(&caret).unwrap_or_default();
                fail(&ctl, &ws, sc, "caret offset restored", &format!("want {want}, have {now}: {}", e.0))
            });
            // ... and so does the scroll position (a few pixels of layout tolerance).
            let scroll_ok = format!(
                "return (() => {{ const s = {}; return s !== null && Math.abs(s - {scroll_before}) <= 4; }})()",
                scroll_expr()
            );
            ctl.wait_eval(&scroll_ok, Duration::from_secs(30)).unwrap_or_else(|e| {
                let now = ctl.eval(&scroll_js()).unwrap_or_default();
                fail(&ctl, &ws, sc, "scroll position restored", &format!("want {scroll_before}, have {now}: {}", e.0))
            });

            // Restoring is not an edit.
            if ctl.eval(&format!("return {DIRTY}")).unwrap_or_default() == json!(true) {
                fail(&ctl, &ws, sc, "restore leaves the tab clean", "dirty indicator shown");
            }
            std::thread::sleep(Duration::from_secs(2));
            assert_bytes(&ctl, &ws, sc, "a.md bytes unchanged", &a_path, a_source.as_bytes());
            assert_bytes(&ctl, &ws, sc, "b.md bytes unchanged", &b_path, B_SOURCE.as_bytes());
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn markdown_caret_and_scroll_restored_after_relaunch() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    caret_scroll(&h);
}
