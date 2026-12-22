//! Real-app QA of the HTML preview, replacing the deleted browser-style `qa-html-consolidation` and
//! `qa-html-interactive` journeys: launches the `qa-native` ViewRight hidden with a real `.html`
//! file and drives it through the real UI only.
//!
//! * `html_modes_render_run_scripts_only_when_interactive`: the Interactive frame renders and runs
//!   the page script, the scripts switch moves to the Safe (scriptless) frame, which renders the
//!   same page without running it, and the switch moves back. Page content is proven through the
//!   Find bar (the Interactive frame has an opaque origin, so the parent cannot read it) and, for
//!   the same-origin Safe frame, through its document text.
//! * `html_find_works_in_both_modes`: Find reports matches and "No matches" in both modes.
//! * `html_local_link_opens_in_app`: a real click on a link to a sibling `.html` file (Safe mode)
//!   shows the linked page inside ViewRight.
//! * `html_local_link_keeps_rich_draft` (#366): a rich block draft opened by double-clicking a
//!   paragraph in the Safe frame, typed into, then a click on a link to a sibling `.html` must end
//!   with the typed text in `page.html` on disk, not discarded. Auto save is off, so if the bytes
//!   do not carry the text right after the navigation the journey saves with the app's own
//!   Ctrl/Cmd+S and re-reads the file.
//! * `html_relative_assets_resolve_in_safe_frame` (#220): a page with a relative stylesheet and a
//!   relative image in its own folder; the Safe frame document shows the stylesheet applied
//!   (computed colour and size) and the image decoded (`naturalWidth > 0`).
//!
//! UNVERIFIED (used by no existing journey; each is marked in the source): a double click
//! (`ctl.click(x, y, "left", 2)`, assumed to be a click count) on a Safe-frame paragraph opens the
//! rich draft; `.ProseMirror` inside the Safe frame document marks the open draft
//! (`HtmlSafeBlockEditor.tsx` injects `.ProseMirror` CSS there); `ctl.type_text` reaches the
//! frame's focused editor (the editor calls `view.focus()`); after the link the active tab may be
//! `page.html` or `other.html`, so the Ctrl/Cmd+S fallback may save the wrong one.
//!
//! DROPPED from the old journeys (they need an injected host or an observer the installed app does
//! not have): exact-byte save assertions through `window.__viewrightQaText`; the CDP observer of the
//! opaque Interactive frame (live CSS update, authored viewport meta, inline-handler click count,
//! meta-refresh and parent-isolation probes, remote `http` script, development-server notice);
//! runtime-only block refusal toast and the block-edit planner journeys; clicking a link inside the
//! Interactive frame (its DOM cannot be read, so the navigation cannot be observed); the #394
//! muted-media-in-inactive-frames check (the Interactive frame has an opaque origin, so audio
//! `muted` and paused state cannot be read from the real UI, the mute is unobservable).
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "html_preview",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), interactive: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]'), safe: !!document.querySelector('[data-vr-pane-state="active"] iframe[title="HTML preview"]'), scripts: document.querySelector('button[role="switch"][aria-label^="Scripts o"]')?.getAttribute('aria-checked') ?? null, status: document.querySelector('[role="search"][aria-label="Find in document"] [role="status"]')?.textContent ?? null, alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

const INTERACTIVE_FRAME: &str =
    "[data-vr-pane-state=\"active\"] iframe[title=\"Interactive HTML preview\"]";
const SAFE_FRAME: &str = "[data-vr-pane-state=\"active\"] iframe[title=\"HTML preview\"]";
/// The HTML scripts switch (`DocActionBar.tsx` ScriptsSwitch). `DocStatsPill` has another
/// `role="switch"`, so the label prefix keeps this one unambiguous.
const SCRIPTS_SWITCH: &str = "button[role=\"switch\"][aria-label^=\"Scripts o\"]";
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";

const PAGE_HTML: &str = "<!doctype html><html><head><title>Page one</title></head><body>\
<main><h1>Journey page one</h1><p>Static paragraph alpha</p>\
<p id=\"out\">script not run</p><a href=\"other.html\">Go to the other page</a></main>\
<script>document.getElementById('out').textContent='script ran '+'marker';</script>\
</body></html>";
const OTHER_HTML: &str = "<!doctype html><html><head><title>Page two</title></head><body>\
<main><h1>Journey page two</h1><p>Second page body</p></main></body></html>";

/// Launches with `docs/page.html` (and its sibling `docs/other.html`) and waits for the default
/// Interactive preview frame.
fn start(sc: &Scenario) -> (QaWorkspace, PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    let page = docs.join("page.html");
    std::fs::write(&page, PAGE_HTML).expect("write page.html");
    std::fs::write(docs.join("other.html"), OTHER_HTML).expect("write other.html");
    let ctl = qa_launch(&FAIL, &ws, sc, &page);
    ctl.wait_eval(
        &active_tab_ends_with("/docs/page.html"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page.html tab selected", &e.0));
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({})",
            json!(INTERACTIVE_FRAME)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Interactive preview frame mounted", &e.0));
    (ws, page, ctl)
}

/// JS (function body) that is truthy once the Safe frame's own text contains `text`. The Safe frame
/// is same-origin (`sandbox="allow-same-origin"`), so its document is readable.
fn safe_has(text: &str) -> String {
    format!(
        "return (() => {{ try {{ return (document.querySelector({frame})?.contentDocument?.body?.innerText ?? '').includes({text}); }} catch (e) {{ return false; }} }})()",
        frame = json!(SAFE_FRAME),
        text = json!(text),
    )
}

/// Moves the scripts switch to `interactive` (true = Interactive/scripts on) with a real click and
/// waits for the matching frame to replace the other one.
fn set_interactive(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, interactive: bool) {
    let want = if interactive { "true" } else { "false" };
    let checked = format!(
        "return document.querySelector({})?.getAttribute('aria-checked') === '{want}'",
        json!(SCRIPTS_SWITCH)
    );
    if ctl.eval(&checked).unwrap_or_default() != json!(true) {
        ctl.click_until(SCRIPTS_SWITCH, &checked, 3, Duration::from_secs(8))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "scripts switch click", &e.0));
    }
    let (shown, hidden) = if interactive {
        (INTERACTIVE_FRAME, SAFE_FRAME)
    } else {
        (SAFE_FRAME, INTERACTIVE_FRAME)
    };
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({}) && !document.querySelector({})",
            json!(shown),
            json!(hidden)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            &format!(
                "{} frame replaces the other",
                if interactive { "Interactive" } else { "Safe" }
            ),
            &e.0,
        )
    });
}

/// Opens the Find bar with the app's own shortcut (the first key into a hidden webview can be spent
/// on activating the surface, so it presses again, at most three times) unless it is already open.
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

/// Types `query` into the open Find bar and waits until its status line satisfies `expect`
/// (`Some(text)` = exactly that text, `None` = "Match 1 of N").
fn find_status(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, query: &str, expect: Option<&str>) {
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
    let js = match expect {
        Some(text) => format!("return ({status}) === {}", json!(text)),
        None => format!("return /^Match 1 of [1-9][0-9]*$/.test({status})"),
    };
    ctl.wait_eval(&js, Duration::from_secs(30))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                &format!(
                    "Find status for {query:?} is {}",
                    expect.unwrap_or("Match 1 of N")
                ),
                &e.0,
            )
        });
}

fn close_find(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let gone = format!("return !document.querySelector({})", json!(FIND));
    for _ in 0..3 {
        let _ = ctl.key("escape");
        if ctl.wait_eval(&gone, Duration::from_secs(5)).is_ok() {
            return;
        }
    }
    fail(ctl, ws, sc, "Escape closes the Find bar", "bar still open");
}

fn assert_file_unchanged(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    expected: &str,
) {
    let bytes = std::fs::read(path).expect("re-read page.html");
    if bytes != expected.as_bytes() {
        fail(
            ctl,
            ws,
            sc,
            "page.html unchanged on disk",
            &format!("{bytes:?}"),
        );
    }
}

fn modes(h: &Harness) {
    h.scenario(
        "html preview: Interactive runs the page script, Safe does not, the switch toggles both ways",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start(sc);

            // a. Interactive: the switch reads ON and the page script's text is what Find sees.
            let on = format!(
                "return document.querySelector({})?.getAttribute('aria-checked') === 'true'",
                json!(SCRIPTS_SWITCH)
            );
            ctl.wait_eval(&on, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "switch reads Interactive on open", &e.0));
            open_find(&ctl, &ws, sc);
            find_status(&ctl, &ws, sc, "script ran marker", None);
            // The text the script replaced is gone, so this is not a static page.
            find_status(&ctl, &ws, sc, "script not run", Some("No matches"));
            close_find(&ctl, &ws, sc);

            let isolated_frame = format!(
                "const frame = document.querySelector({}); return !!frame && frame.contentDocument === null && frame.sandbox.length === 1 && frame.sandbox.contains('allow-scripts');",
                json!(INTERACTIVE_FRAME)
            );
            if ctl.eval(&isolated_frame).unwrap_or_default() != json!(true) {
                fail(&ctl, &ws, sc, "Interactive HTML frame isolation", "expected a scripts-only sandbox with an inaccessible document");
            }
            let inspector_token = format!(
                "const frame = document.querySelector({}); const marked = document.querySelectorAll('[data-vr-inspector-token]'); return marked.length === 1 && marked[0] === frame && frame.dataset.vrInspectorToken;",
                json!(INTERACTIVE_FRAME)
            );
            let first_registration = ctl.wait_eval(&inspector_token, Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "only active Interactive HTML offers inspection", &e.0));

            // b. Safe: scriptless frame, same page, the script did not run.
            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Static paragraph alpha"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame renders the page", &e.0));
            ctl.wait_eval(&safe_has("script not run"), Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame keeps the unscripted text", &e.0));
            if ctl.eval(&safe_has("script ran marker")).unwrap_or_default() == json!(true) {
                fail(&ctl, &ws, sc, "Safe frame must not run page scripts", "marker present");
            }
            if ctl.eval("return document.querySelector('[data-vr-inspector-token]') === null").unwrap_or_default() != json!(true) {
                fail(&ctl, &ws, sc, "Safe mode offers no HTML inspector", "an inspector registration is exposed");
            }

            // c. Back to Interactive: the script runs again in a fresh frame.
            set_interactive(&ctl, &ws, sc, true);
            let next_registration = ctl.wait_eval(&inspector_token, Duration::from_secs(10))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "restored Interactive HTML offers inspection", &e.0));
            if first_registration == next_registration {
                fail(&ctl, &ws, sc, "restored Interactive frame owns a fresh registration", "previous registration reused");
            }
            open_find(&ctl, &ws, sc);
            find_status(&ctl, &ws, sc, "script ran marker", None);

            assert_file_unchanged(&ctl, &ws, sc, &page, PAGE_HTML);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn find(h: &Harness) {
    h.scenario(
        "html preview: Find reports matches and no matches in Interactive and Safe",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start(sc);

            open_find(&ctl, &ws, sc);
            find_status(
                &ctl,
                &ws,
                sc,
                "Static paragraph alpha",
                Some("Match 1 of 1"),
            );
            find_status(&ctl, &ws, sc, "no-such-text-zzz", Some("No matches"));
            close_find(&ctl, &ws, sc);

            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Static paragraph alpha"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame renders the page", &e.0));
            open_find(&ctl, &ws, sc);
            find_status(
                &ctl,
                &ws,
                sc,
                "Static paragraph alpha",
                Some("Match 1 of 1"),
            );
            find_status(&ctl, &ws, sc, "no-such-text-zzz", Some("No matches"));

            assert_file_unchanged(&ctl, &ws, sc, &page, PAGE_HTML);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn link(h: &Harness) {
    h.scenario(
        "html preview: a link to another local html file opens inside ViewRight",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, _page, mut ctl) = start(sc);
            // Safe mode: its frame is same-origin, so the link's real position can be read and
            // then clicked with a real pointer.
            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Journey page one"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame shows page one", &e.0));
            let point_js = format!(
                "return (() => {{ try {{ const f = document.querySelector({frame}); \
                 const a = f?.contentDocument?.querySelector('a'); if (!a) return null; \
                 const fr = f.getBoundingClientRect(); const r = a.getBoundingClientRect(); \
                 if (r.width <= 0 || r.height <= 0) return null; \
                 return [fr.left + r.left + r.width / 2, fr.top + r.top + r.height / 2]; }} \
                 catch (e) {{ return null; }} }})()",
                frame = json!(SAFE_FRAME),
            );
            let landed = safe_has("Journey page two");
            let mut opened = false;
            for _ in 0..3 {
                let point = ctl
                    .wait_eval(&point_js, Duration::from_secs(20))
                    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "locate the link in the frame", &e.0));
                ctl.click(
                    point[0].as_f64().unwrap_or(0.0),
                    point[1].as_f64().unwrap_or(0.0),
                    "left",
                    1,
                )
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "click the link", &e.0));
                if ctl.wait_eval(&landed, Duration::from_secs(8)).is_ok() {
                    opened = true;
                    break;
                }
            }
            if !opened {
                fail(&ctl, &ws, sc, "linked page shown in the preview", "three clicks, no navigation");
            }
            // The page one content is gone, not stacked under the new page.
            if ctl.eval(&safe_has("Journey page one")).unwrap_or_default() == json!(true) {
                fail(&ctl, &ws, sc, "page one replaced by page two", "page one text still shown");
            }
            let alerts = ctl
                .eval("return document.querySelectorAll('[role=\"alert\"]').length")
                .unwrap_or_default();
            if alerts != json!(0) {
                fail(&ctl, &ws, sc, "no alert after the link opens", &format!("{alerts}"));
            }
            let tabs = ctl
                .eval("return [...document.querySelectorAll('[data-vr-tab-path]')].map((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/'))")
                .unwrap_or_default();
            sc.note(format!("tabs after link navigation: {tabs}"));
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

const EDIT_MARKER: &str = "VRQA-link-366a";
const EDIT_HTML: &str = "<!doctype html><html><head><title>Edit page</title></head><body>\
<main><h1>Edit journey</h1><p id=\"target\">Draft target paragraph</p>\
<p><a href=\"other.html\">Go to the other page</a></p></main></body></html>";

const STYLE_CSS: &str = "#styled { color: rgb(12, 34, 56); font-size: 33px; }\n";
const ASSET_HTML: &str = "<!doctype html><html><head><title>Assets</title>\
<link rel=\"stylesheet\" href=\"style.css\"></head><body>\
<main><h1 id=\"styled\">Relative asset page</h1><img id=\"pic\" src=\"pic.png\" alt=\"pic\"></main></body></html>";
/// A valid 1x1 PNG.
const PIC_PNG: [u8; 70] = [
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
    0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0xF8, 0xFF, 0xFF, 0xFF,
    0x7F, 0x00, 0x09, 0xFB, 0x03, 0xFD, 0x2A, 0x86, 0xE3, 0x8A, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
    0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
];

/// Like `start`, but writes `files` (name, bytes) into `docs/` and opens `docs/page.html`.
fn start_files(sc: &Scenario, files: &[(&str, &[u8])]) -> (QaWorkspace, PathBuf, Control) {
    let ws = fresh_workspace(sc, "ws");
    let docs = ws.home.join("docs");
    std::fs::create_dir_all(&docs).expect("create docs");
    for (name, bytes) in files {
        std::fs::write(docs.join(name), bytes).expect("write fixture");
    }
    let page = docs.join("page.html");
    let ctl = qa_launch(&FAIL, &ws, sc, &page);
    ctl.wait_eval(
        &active_tab_ends_with("/docs/page.html"),
        Duration::from_secs(90),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page.html tab selected", &e.0));
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({})",
            json!(INTERACTIVE_FRAME)
        ),
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Interactive preview frame mounted", &e.0));
    (ws, page, ctl)
}

/// JS (function body) returning the parent-viewport centre of the first `selector` match inside
/// the Safe frame, or null while it is missing or has no box.
fn frame_point_js(selector: &str) -> String {
    format!(
        "return (() => {{ try {{ const f = document.querySelector({frame}); \
         const el = f?.contentDocument?.querySelector({sel}); if (!el) return null; \
         const fr = f.getBoundingClientRect(); const r = el.getBoundingClientRect(); \
         if (r.width <= 0 || r.height <= 0) return null; \
         return [fr.left + r.left + r.width / 2, fr.top + r.top + r.height / 2]; }} \
         catch (e) {{ return null; }} }})()",
        frame = json!(SAFE_FRAME),
        sel = json!(selector),
    )
}

/// Clicks (twice when `double`) at the centre of the Safe-frame element `selector`, repeating the gesture
/// (at most three times) until `done_js` is truthy.
fn frame_click_until(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    selector: &str,
    double: bool,
    done_js: &str,
) {
    for _ in 0..3 {
        let point = ctl
            .wait_eval(&frame_point_js(selector), Duration::from_secs(20))
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("locate {what}"), &e.0));
        ctl.click(
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
            "left",
            if double { 2 } else { 1 },
        )
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("click {what}"), &e.0));
        if ctl.wait_eval(done_js, Duration::from_secs(8)).is_ok() {
            return;
        }
    }
    fail(
        ctl,
        ws,
        sc,
        what,
        "state never reached after three attempts",
    );
}

/// Polls `path` for up to `secs` seconds until its text contains `needle`.
fn disk_contains(path: &Path, needle: &str, secs: u64) -> Option<String> {
    let deadline = std::time::Instant::now() + Duration::from_secs(secs);
    loop {
        if let Ok(text) = std::fs::read_to_string(path) {
            if text.contains(needle) {
                return Some(text);
            }
        }
        if std::time::Instant::now() > deadline {
            return None;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn link_keeps_draft(h: &Harness) {
    h.scenario(
        "html preview: following a local link commits the open rich draft to the file",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start_files(
                sc,
                &[
                    ("page.html", EDIT_HTML.as_bytes()),
                    ("other.html", OTHER_HTML.as_bytes()),
                ],
            );
            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Draft target paragraph"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame shows the paragraph", &e.0));

            // UNVERIFIED: double click opens the rich draft; `.ProseMirror` in the frame marks it.
            let editor_open = format!(
                "return !!document.querySelector({})?.contentDocument?.querySelector('.ProseMirror')",
                json!(SAFE_FRAME)
            );
            frame_click_until(&ctl, &ws, sc, "paragraph (double click)", "#target", true, &editor_open);

            // UNVERIFIED: the editor holds focus, so real key events type into it.
            ctl.type_text(EDIT_MARKER)
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "type into the draft", &e.0));
            let typed = format!(
                "return (document.querySelector({})?.contentDocument?.querySelector('.ProseMirror')?.textContent ?? '').includes({})",
                json!(SAFE_FRAME),
                json!(EDIT_MARKER)
            );
            ctl.wait_eval(&typed, Duration::from_secs(15))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "the draft shows the typed text", &e.0));
            // Nothing is written while the draft is open.
            if let Ok(text) = std::fs::read_to_string(&page) {
                if text.contains(EDIT_MARKER) {
                    fail(&ctl, &ws, sc, "draft not on disk before the link", &text);
                }
            }

            // Follow the link to the sibling page.
            let landed = safe_has("Journey page two");
            frame_click_until(&ctl, &ws, sc, "the link", "a", false, &landed);

            // The edit must be kept. Auto save is off, so give the commit a moment, then save with
            // the app's own shortcut if the bytes have not changed yet.
            let mut text = disk_contains(&page, EDIT_MARKER, 10);
            if text.is_none() {
                sc.note("marker not on disk right after the link; saving with the shortcut".to_string());
                let _ = ctl.key(&format!("{MOD}+s"));
                text = disk_contains(&page, EDIT_MARKER, 30);
            }
            let text = text.unwrap_or_else(|| {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "the typed edit is kept in page.html (not discarded)",
                    "marker never reached the file",
                )
            });
            if !text.contains("href=\"other.html\"") || !text.contains("Edit journey") {
                fail(&ctl, &ws, sc, "the rest of page.html is intact", &text);
            }
            let other = std::fs::read(page.with_file_name("other.html")).expect("re-read other.html");
            if other != OTHER_HTML.as_bytes() {
                fail(&ctl, &ws, sc, "other.html unchanged", &format!("{other:?}"));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

fn relative_assets(h: &Harness) {
    h.scenario(
        "html preview: a relative stylesheet and image resolve in the Safe frame",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start_files(
                sc,
                &[
                    ("page.html", ASSET_HTML.as_bytes()),
                    ("style.css", STYLE_CSS.as_bytes()),
                    ("pic.png", &PIC_PNG[..]),
                ],
            );
            set_interactive(&ctl, &ws, sc, false);
            ctl.wait_eval(&safe_has("Relative asset page"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame shows the page", &e.0));
            let doc = format!("document.querySelector({})?.contentDocument", json!(SAFE_FRAME));
            let styled = format!(
                "return (() => {{ try {{ const d = {doc}; const h = d?.getElementById('styled'); \
                 if (!h) return false; const s = d.defaultView.getComputedStyle(h); \
                 return s.color === 'rgb(12, 34, 56)' && s.fontSize === '33px'; }} catch (e) {{ return false; }} }})()"
            );
            ctl.wait_eval(&styled, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "relative stylesheet applied in the Safe frame", &e.0));
            let decoded = format!(
                "return (() => {{ try {{ const i = {doc}?.getElementById('pic'); return !!i && i.complete && i.naturalWidth > 0; }} catch (e) {{ return false; }} }})()"
            );
            ctl.wait_eval(&decoded, Duration::from_secs(30))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "relative image decoded (naturalWidth > 0)", &e.0));
            assert_file_unchanged(&ctl, &ws, sc, &page, ASSET_HTML);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_modes_render_run_scripts_only_when_interactive() {
    viewright_qa::run_journey(modes);
}

#[test]
fn html_find_works_in_both_modes() {
    viewright_qa::run_journey(find);
}

#[test]
fn html_local_link_opens_in_app() {
    viewright_qa::run_journey(link);
}

#[test]
fn html_local_link_keeps_rich_draft() {
    viewright_qa::run_journey(link_keeps_draft);
}

#[test]
fn html_relative_assets_resolve_in_safe_frame() {
    viewright_qa::run_journey(relative_assets);
}
