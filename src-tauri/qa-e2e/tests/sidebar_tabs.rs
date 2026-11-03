//! Real-app QA of the sidebar Explorer and the tab strip, replacing the deleted browser-style
//! `qa-sidebar-native-e2e`, `qa-shell-consolidation` and `qa-tab-reorder` journeys: launches the
//! `qa-native` ViewRight hidden with one Markdown file of three siblings, opens the others from the
//! sidebar with real clicks, and drives the tab strip with real pointer input.
//!
//! * `sidebar_lists_files_and_each_open_adds_one_tab`: the sidebar tree lists the three files,
//!   opening each adds exactly one tab in order, and opening an open file again adds none.
//! * `switching_tabs_shows_the_right_document_without_stale_content`: every switch leaves the
//!   selected tab, the active pane and the pane's text all about the same file.
//! * `dragging_a_tab_reorders_the_strip`: a real pointer drag moves a tab after and before others.
//! * `closing_tabs_removes_them_and_shows_the_neighbour`: the tab's close button and Ctrl/Cmd+W
//!   close tabs, the remaining selected tab shows its own text, and the files are never touched.
//!
//! The tab strip has no keyboard reorder (only Arrow/Home/End selection and Delete), so reorder is
//! by pointer drag only. DROPPED from the old journeys (fake native host or injected globals): the
//! `window.__viewrightQaText` byte reads, the new-buffer (`Ctrl+N`) reorder fixtures, the tab
//! overview journey and the 5,000-row Explorer regression (already in tests/shell.rs).
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

mod common;
use common::*;

const FAIL: Fail = Fail {
    label: "sidebar_tabs",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), pane: document.querySelector('[data-vr-pane-state="active"]')?.getAttribute('data-vr-document-path') ?? null, rows: [...document.querySelectorAll('aside [role="treeitem"][data-vr-tree-path]')].length, dialog: !!document.querySelector('[role="alertdialog"]'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

/// The journeys of this file share one app/QA home, so they run one at a time.
static SERIAL: Mutex<()> = Mutex::new(());

fn serial() -> MutexGuard<'static, ()> {
    SERIAL.lock().unwrap_or_else(|e| e.into_inner())
}

/// Sidebar rows live under the expanded sidebar (`SidebarExpandedPanel.tsx`).
const TREE_ROWS: &str = "aside [role=\"treeitem\"][data-vr-tree-path]";
const TABS: &str = "[role=\"tablist\"] [data-vr-tab-path]";
const ACTIVE_PANE: &str = "[data-vr-pane-state=\"active\"]";

/// (file name, text only that file contains).
const FILES: [(&str, &str); 3] = [
    ("a.md", "alpha-token-one"),
    ("b.md", "bravo-token-two"),
    ("c.md", "charlie-token-three"),
];

fn md_source(name: &str, token: &str) -> String {
    format!("# {name}\n\nParagraph holding {token} and nothing else.\n")
}

/// Writes the three files, launches with `docs/a.md` open and waits until it is selected.
fn start(sc: &Scenario) -> (QaWorkspace, PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    for (name, token) in FILES {
        std::fs::write(docs.join(name), md_source(name, token)).expect("write fixture");
    }
    let ctl = qa_launch(&FAIL, &ws, sc, &docs.join("a.md"));
    ctl.wait_eval(&active_tab_ends_with("/docs/a.md"), Duration::from_secs(90))
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "a.md tab selected", &e.0));
    (ws, docs, ctl)
}

/// Opens `docs/<name>` by clicking its sidebar row and waits until its tab is the selected one.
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

/// The tab strip's file names in strip order.
fn tab_names(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) -> Vec<String> {
    let tabs = ctl
        .eval(&format!(
            "return [...document.querySelectorAll({})].map((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/').split('/').pop())",
            json!(TABS)
        ))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "read the tab strip", &e.0));
    tabs.as_array()
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

/// Waits until the strip's order is exactly `want`.
fn wait_tab_order(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, want: &[&str]) {
    let js = format!(
        "return JSON.stringify([...document.querySelectorAll({})].map((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/').split('/').pop())) === {}",
        json!(TABS),
        json!(json!(want).to_string())
    );
    if let Err(e) = ctl.wait_eval(&js, Duration::from_secs(20)) {
        let now = tab_names(ctl, ws, sc);
        fail(
            ctl,
            ws,
            sc,
            what,
            &format!("want {want:?}, have {now:?}: {}", e.0),
        );
    }
}

/// Fails unless the selected tab, the active pane and the pane's text are all about `name`, and the
/// text holds none of the other files' tokens.
fn assert_shows_only(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, name: &str) {
    let suffix = format!("/docs/{name}");
    let token = FILES
        .iter()
        .find(|(n, _)| *n == name)
        .map(|(_, t)| *t)
        .expect("known file");
    let tab_ok = active_tab_ends_with(&suffix);
    let js = format!(
        "return (() => {{ const p = document.querySelector({pane}); \
         const path = (p?.getAttribute('data-vr-document-path') ?? '').replace(/\\\\/g, '/'); \
         const text = p?.textContent ?? ''; \
         return path.endsWith({suffix}) && text.includes({token}) && ![{others}].some((t) => text.includes(t)); }})()",
        pane = json!(ACTIVE_PANE),
        suffix = json!(suffix),
        token = json!(token),
        others = FILES
            .iter()
            .filter(|(n, _)| *n != name)
            .map(|(_, t)| json!(t).to_string())
            .collect::<Vec<_>>()
            .join(", "),
    );
    ctl.wait_eval(&tab_ok, Duration::from_secs(30))
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("{name} tab selected"), &e.0));
    ctl.wait_eval(&js, Duration::from_secs(60))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                &format!("{name} pane shows only its own text"),
                &e.0,
            )
        });
    // A stale pane can flash first and settle later: look again after the UI has been idle.
    std::thread::sleep(Duration::from_millis(500));
    if ctl.eval(&js).unwrap_or_default() != json!(true) {
        fail(
            ctl,
            ws,
            sc,
            &format!("{name} pane still shows only its own text"),
            "changed after settling",
        );
    }
}

/// The file name of the selected tab.
fn selected_name(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) -> String {
    ctl.eval(&format!(
        "return (document.querySelector({})?.getAttribute('data-vr-tab-path') ?? '').replace(/\\\\/g, '/').split('/').pop()",
        json!(ACTIVE_TAB)
    ))
    .unwrap_or_else(|e| fail(ctl, ws, sc, "read the selected tab", &e.0))
    .as_str()
    .unwrap_or_default()
    .to_string()
}

fn click_tab(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, name: &str) {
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

/// JS (function body) returning `[left, top, width, height]` of the strip tab for `name`, or null
/// while it is missing or not fully inside the viewport.
fn tab_rect_js(name: &str) -> String {
    format!(
        "return (() => {{ const el = [...document.querySelectorAll({tabs})].find((n) => (n.getAttribute('data-vr-tab-path') ?? '').replace(/\\\\/g, '/').endsWith({suffix})); \
         if (!el) return null; const r = el.getBoundingClientRect(); \
         if (r.width <= 0 || r.height <= 0 || r.left < 0 || r.right > innerWidth) return null; \
         return [r.left, r.top, r.width, r.height]; }})()",
        tabs = json!(TABS),
        suffix = json!(format!("/docs/{name}")),
    )
}

fn open_all(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    open_from_sidebar(ctl, ws, sc, "b.md");
    open_from_sidebar(ctl, ws, sc, "c.md");
    wait_tab_order(
        ctl,
        ws,
        sc,
        "three tabs, one per file",
        &["a.md", "b.md", "c.md"],
    );
}

fn listing(h: &Harness) {
    h.scenario(
        "sidebar lists the files and each open adds exactly one tab",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _docs, mut ctl) = start(sc);

            // The Explorer reveals the launched file's folder, so its three files are listed.
            for (name, _) in FILES {
                let row = format!(
                    "return [...document.querySelectorAll({})].some((r) => r.getAttribute('data-vr-tree-path').replace(/\\\\/g, '/').endsWith({}))",
                    json!(TREE_ROWS),
                    json!(format!("/docs/{name}"))
                );
                ctl.wait_eval(&row, Duration::from_secs(60))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, &format!("sidebar lists {name}"), &e.0));
            }
            let opened = tab_names(&ctl, &ws, sc);
            if opened != ["a.md"] {
                fail(&ctl, &ws, sc, "only the launched file is a tab", &format!("{opened:?}"));
            }

            open_from_sidebar(&ctl, &ws, sc, "b.md");
            wait_tab_order(&ctl, &ws, sc, "b.md adds one tab", &["a.md", "b.md"]);
            open_from_sidebar(&ctl, &ws, sc, "c.md");
            wait_tab_order(&ctl, &ws, sc, "c.md adds one tab", &["a.md", "b.md", "c.md"]);
            assert_shows_only(&ctl, &ws, sc, "c.md");

            // Opening an already open file selects its tab and adds none.
            open_from_sidebar(&ctl, &ws, sc, "a.md");
            wait_tab_order(&ctl, &ws, sc, "re-opening a.md adds no tab", &["a.md", "b.md", "c.md"]);
            assert_shows_only(&ctl, &ws, sc, "a.md");
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn switching(h: &Harness) {
    h.scenario(
        "switching tabs shows the right document without stale content",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _docs, mut ctl) = start(sc);
            open_all(&ctl, &ws, sc);
            assert_shows_only(&ctl, &ws, sc, "c.md");
            for name in ["a.md", "c.md", "b.md", "a.md", "b.md"] {
                click_tab(&ctl, &ws, sc, name);
                assert_shows_only(&ctl, &ws, sc, name);
            }
            // Arrow keys move the selection along the strip and the pane follows. The selected
            // tab is focused first: activating a tab may leave focus in the pane.
            ctl.eval(&format!(
                "document.querySelector({})?.focus(); return true",
                json!(ACTIVE_TAB)
            ))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "focus the selected tab", &e.0));
            ctl.key("right")
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "ArrowRight on the focused tab", &e.0));
            assert_shows_only(&ctl, &ws, sc, "c.md");
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

/// Drags the tab `from` to `x_fraction` of the way across the tab `onto` (0 = its left edge).
fn drag_tab(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    from: &str,
    onto: &str,
    x_fraction: f64,
) {
    let rect = |name: &str| -> Vec<f64> {
        let v = ctl
            .wait_eval(&tab_rect_js(name), Duration::from_secs(20))
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("locate tab {name}"), &e.0));
        v.as_array()
            .map(|a| a.iter().filter_map(|n| n.as_f64()).collect())
            .unwrap_or_default()
    };
    let (src, dst) = (rect(from), rect(onto));
    if src.len() < 4 || dst.len() < 4 {
        fail(ctl, ws, sc, "tab rectangles", &format!("{src:?} {dst:?}"));
    }
    // Grab the tab near its left edge, clear of the close button on its right.
    let start = (src[0] + (src[2] / 3.0).min(30.0), src[1] + src[3] / 2.0);
    let end = (dst[0] + dst[2] * x_fraction, dst[1] + dst[3] / 2.0);
    ctl.drag(start, end, 12)
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("drag {from} onto {onto}"), &e.0));
}

fn reorder(h: &Harness) {
    h.scenario(
        "dragging a tab reorders the strip and the selected document stays consistent",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _docs, mut ctl) = start(sc);
            open_all(&ctl, &ws, sc);

            // First tab dropped on the right half of the last tab: it moves to the end.
            drag_tab(&ctl, &ws, sc, "a.md", "c.md", 0.8);
            wait_tab_order(
                &ctl,
                &ws,
                sc,
                "a.md dragged after c.md",
                &["b.md", "c.md", "a.md"],
            );
            // Last tab dropped on the left half of the first: it moves to the front.
            drag_tab(&ctl, &ws, sc, "a.md", "b.md", 0.2);
            wait_tab_order(
                &ctl,
                &ws,
                sc,
                "a.md dragged before b.md",
                &["a.md", "b.md", "c.md"],
            );
            // A middle tab dropped after the last one.
            drag_tab(&ctl, &ws, sc, "b.md", "c.md", 0.8);
            wait_tab_order(
                &ctl,
                &ws,
                sc,
                "b.md dragged after c.md",
                &["a.md", "c.md", "b.md"],
            );

            // Whatever tab is selected after the drags, its pane shows its own document.
            let selected = selected_name(&ctl, &ws, sc);
            assert_shows_only(&ctl, &ws, sc, &selected);
            click_tab(&ctl, &ws, sc, "c.md");
            assert_shows_only(&ctl, &ws, sc, "c.md");
            wait_tab_order(
                &ctl,
                &ws,
                sc,
                "order kept after selecting",
                &["a.md", "c.md", "b.md"],
            );
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn closing(h: &Harness) {
    h.scenario(
        "closing tabs removes them and shows the neighbour without stale content",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, docs, mut ctl) = start(sc);
            open_all(&ctl, &ws, sc);
            assert_shows_only(&ctl, &ws, sc, "c.md");

            // The close button of the selected tab (c.md): hover first so a hover-only button shows.
            let close_point = format!(
                "return (() => {{ const tab = [...document.querySelectorAll({tabs})].find((n) => (n.getAttribute('data-vr-tab-path') ?? '').replace(/\\\\/g, '/').endsWith('/docs/c.md')); \
                 const b = tab?.querySelector('[data-vr-tab-action]'); if (!b) return null; \
                 const r = b.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null; \
                 return [r.left + r.width / 2, r.top + r.height / 2]; }})()",
                tabs = json!(TABS),
            );
            let rect = ctl
                .wait_eval(&tab_rect_js("c.md"), Duration::from_secs(20))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "locate tab c.md", &e.0));
            let (hx, hy) = (
                rect[0].as_f64().unwrap_or(0.0) + rect[2].as_f64().unwrap_or(0.0) / 2.0,
                rect[1].as_f64().unwrap_or(0.0) + rect[3].as_f64().unwrap_or(0.0) / 2.0,
            );
            ctl.move_to(hx, hy)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "hover tab c.md", &e.0));
            let gone = "return !document.querySelector('[data-vr-tab-path$=\"c.md\"]')";
            for _ in 0..3 {
                let point = ctl
                    .wait_eval(&close_point, Duration::from_secs(20))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "locate the close button", &e.0));
                ctl.click(
                    point[0].as_f64().unwrap_or(0.0),
                    point[1].as_f64().unwrap_or(0.0),
                    "left",
                    1,
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click the close button", &e.0));
                if ctl.wait_eval(gone, Duration::from_secs(8)).is_ok() {
                    break;
                }
            }
            wait_tab_order(&ctl, &ws, sc, "c.md closed by its button", &["a.md", "b.md"]);
            // The neighbour that took over shows its own text and none of c.md's.
            let now = selected_name(&ctl, &ws, sc);
            if now != "a.md" && now != "b.md" {
                fail(&ctl, &ws, sc, "a remaining tab is selected", &now);
            }
            assert_shows_only(&ctl, &ws, sc, &now);

            // Ctrl/Cmd+W closes the selected tab.
            click_tab(&ctl, &ws, sc, "a.md");
            assert_shows_only(&ctl, &ws, sc, "a.md");
            ctl.key(&format!("{MOD}+w"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "close tab shortcut", &e.0));
            wait_tab_order(&ctl, &ws, sc, "a.md closed by the shortcut", &["b.md"]);
            assert_shows_only(&ctl, &ws, sc, "b.md");

            // Nothing was edited, so no file may differ from what the journey wrote.
            for (name, token) in FILES {
                let bytes = std::fs::read(docs.join(name)).expect("re-read fixture");
                if bytes != md_source(name, token).as_bytes() {
                    fail(&ctl, &ws, sc, &format!("{name} unchanged on disk"), &format!("{bytes:?}"));
                }
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn sidebar_lists_files_and_each_open_adds_one_tab() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    listing(&h);
}

#[test]
fn switching_tabs_shows_the_right_document_without_stale_content() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    switching(&h);
}

#[test]
fn dragging_a_tab_reorders_the_strip() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    reorder(&h);
}

#[test]
fn closing_tabs_removes_them_and_shows_the_neighbour() {
    let _guard = serial();
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    closing(&h);
}
