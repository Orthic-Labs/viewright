//! Real-app QA of interactive HTML browsing (#220, #232). Launches the `qa-native` ViewRight hidden
//! with real `.html` files written into a scratch workspace and drives it through the UI only.
//!
//! * `html_interactive_subresources_render_without_fallback` (#220): the Interactive page links a
//!   relative stylesheet and a relative image. The page's own script runs after `load` and checks
//!   that the stylesheet is still a linked sheet (not inlined by a fallback), that its computed colour
//!   and size apply, and that the image decoded; it writes CHECK-OK-220 or CHECK-FAIL-220 into the
//!   page. The Interactive frame is opaque-origin, so the result is read through the app's Find bar,
//!   the same way a user reads it.
//! * `html_find_spans_document_switch` (#232): Find results follow a document switch made by a real
//!   click on a link to a sibling page in Safe mode. The new page's text is found and the old page's
//!   text is reported as "No matches".
//!
//! Not covered here (see the report): remote assets staying blocked (needs a local server, which no
//! existing journey starts), and the native Mac context menu and DevTools window (not readable through
//! the driver).
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! legal-gate handling with the other native journeys (`common/mod.rs`).

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;
use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "html_browse",
    state_js: Some(
        "return document.querySelector('[data-vr-tab-path][aria-selected=\"true\"]')?.getAttribute('data-vr-tab-path') ?? null",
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
/// The HTML scripts switch (`DocActionBar.tsx` ScriptsSwitch). Interactive is `aria-checked="true"`.
const SCRIPTS_SWITCH: &str = "button[role=\"switch\"][aria-label^=\"Scripts o\"]";
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";

const STYLE_CSS: &str = "#styled { color: rgb(12, 34, 56); font-size: 33px; }\n";

/// The script writes the verdict at run time, so the source itself never contains the marker Find
/// searches for. A missing stylesheet link, a wrong computed style or an undecoded image gives FAIL.
const CHECK_HTML: &str = r#"<!doctype html><html><head><title>Subresources</title><link rel="stylesheet" href="style.css"></head><body><main><h1 id="styled">Subresource page</h1><img id="pic" src="pic.png" alt="pic"><p id="out">checking</p></main>
<script>
window.addEventListener('load', function () {
  var h = document.getElementById('styled');
  var s = getComputedStyle(h);
  var img = document.getElementById('pic');
  var linked = [].some.call(document.styleSheets, function (sheet) {
    return typeof sheet.href === 'string' && sheet.href.indexOf('style.css') !== -1;
  });
  var ok = linked && s.color === 'rgb(12, 34, 56)' && s.fontSize === '33px' && img.complete && img.naturalWidth > 0;
  document.getElementById('out').textContent = 'CHECK-' + (ok ? 'OK' : 'FAIL') + '-220';
});
</script></body></html>"#;

/// A valid 1x1 PNG.
const PIC_PNG: [u8; 70] = [
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
    0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0xF8, 0xFF, 0xFF, 0xFF,
    0x7F, 0x00, 0x09, 0xFB, 0x03, 0xFD, 0x2A, 0x86, 0xE3, 0x8A, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
    0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
];

const BROWSE_ONE: &str = r#"<!doctype html><html><head><title>Browse one</title></head><body><main><h1>Browse page one</h1><p>Static paragraph alpha</p><a href="other.html">Go to the second page</a></main></body></html>"#;
const BROWSE_TWO: &str = r#"<!doctype html><html><head><title>Browse two</title></head><body><main><h1>Browse page two</h1><p>Second page body</p></main></body></html>"#;

/// Like `start`: writes `files` into `docs/`, opens `docs/page.html` and waits for the default
/// Interactive preview frame.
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

/// JS (function body) that is truthy once the Safe frame's own text contains `text`. The Safe frame
/// is same-origin (`sandbox="allow-same-origin"`), so its document is readable.
fn safe_has(text: &str) -> String {
    format!(
        "return (() => {{ try {{ return (document.querySelector({frame})?.contentDocument?.body?.innerText ?? '').includes({text}); }} catch (e) {{ return false; }} }})()",
        frame = json!(SAFE_FRAME),
        text = json!(text),
    )
}

/// JS (function body) returning the parent-viewport centre of the first Safe-frame element matching
/// `selector`, or null while it is missing or has no box.
fn safe_point_js(selector: &str) -> String {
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

/// Moves the scripts switch to Safe (scripts off) with a real click and waits for the Safe frame to
/// replace the Interactive one.
fn set_safe(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let off = format!(
        "return document.querySelector({})?.getAttribute('aria-checked') === 'false'",
        json!(SCRIPTS_SWITCH)
    );
    if ctl.eval(&off).unwrap_or_default() != json!(true) {
        ctl.click_until(SCRIPTS_SWITCH, &off, 3, Duration::from_secs(8))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "scripts switch click", &e.0));
    }
    ctl.wait_eval(
        &format!(
            "return !!document.querySelector({}) && !document.querySelector({})",
            json!(SAFE_FRAME),
            json!(INTERACTIVE_FRAME)
        ),
        Duration::from_secs(30),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            "Safe frame replaces the Interactive frame",
            &e.0,
        )
    });
}

/// Opens the Find bar with its shortcut. Returns at once when the bar is already open.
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

/// #220: relative stylesheet and image in an Interactive page resolve without an inlining fallback.
fn interactive_subresources(h: &Harness) {
    h.scenario(
        "html preview: a relative stylesheet and image load in the Interactive frame",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start_files(
                sc,
                &[
                    ("page.html", CHECK_HTML.as_bytes()),
                    ("style.css", STYLE_CSS.as_bytes()),
                    ("pic.png", &PIC_PNG[..]),
                ],
            );
            open_find(&ctl, &ws, sc);
            // The page script's verdict is searched for; "No matches" here means the check failed.
            find_status(&ctl, &ws, sc, "CHECK-OK-220", None);
            assert_file_unchanged(&ctl, &ws, sc, &page, CHECK_HTML);
            close_find(&ctl, &ws, sc);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

/// #232: Find follows a document switch made by a real link click in Safe mode.
fn find_spans_document_switch(h: &Harness) {
    h.scenario(
        "html preview: Find reports the new document after a link switches documents",
        "fast",
        &[PLATFORM],
        |sc| {
            let (ws, page, mut ctl) = start_files(
                sc,
                &[
                    ("page.html", BROWSE_ONE.as_bytes()),
                    ("other.html", BROWSE_TWO.as_bytes()),
                ],
            );
            set_safe(&ctl, &ws, sc);
            ctl.wait_eval(&safe_has("Static paragraph alpha"), Duration::from_secs(60))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Safe frame shows page one", &e.0));
            open_find(&ctl, &ws, sc);
            find_status(&ctl, &ws, sc, "Static paragraph alpha", None);

            let landed = safe_has("Second page body");
            let mut opened = false;
            for _ in 0..3 {
                let point = ctl
                    .wait_eval(&safe_point_js("a"), Duration::from_secs(20))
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
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "page two shown after the link",
                    "three clicks, no navigation",
                );
            }

            // The Find bar may close with the old page; reopen it (no-op when still open).
            open_find(&ctl, &ws, sc);
            find_status(&ctl, &ws, sc, "Second page body", None);
            find_status(&ctl, &ws, sc, "Static paragraph alpha", Some("No matches"));
            assert_file_unchanged(&ctl, &ws, sc, &page, BROWSE_ONE);
            close_find(&ctl, &ws, sc);
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn html_interactive_subresources_render_without_fallback() {
    viewright_qa::run_journey(interactive_subresources);
}

#[test]
fn html_find_spans_document_switch() {
    viewright_qa::run_journey(find_spans_document_switch);
}
