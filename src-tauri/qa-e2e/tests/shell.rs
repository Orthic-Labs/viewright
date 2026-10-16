//! Real-app QA of the app shell: launches the debug `qa-native` ViewRight hidden with a markdown file
//! that sits next to 5,000 siblings, and proves the sidebar Explorer (whose Locations tree reveals the
//! open file and so expands that 5,000 row folder) keeps the app responsive, then opens two more files
//! from the sidebar and drives the tab strip with real clicks.
//!
//! This exercises a debug qa-native build, not the installed package. It shares its launch, evidence
//! and Windows workarounds with tests/pdf_edit.rs; read that file's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).
//!
//! Extra switches: VIEWRIGHT_QA_NO_VIEWPORT=1 keeps the window's own size instead of 1440x900.

#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use rightkit_qa::control::{self, Control, LaunchSpec, Mode};
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::{self, QaWorkspace};
use serde_json::{json, Value};

const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};
/// Files in the folder that holds the opened document (the regression is the app freezing on this).
const BIG_FILES: usize = 5000;
/// Latency probes after the tab is active, and the pause between them.
const PROBES: usize = 10;
const PROBE_GAP: Duration = Duration::from_millis(300);
/// Each probe must come back within this long, or the app counts as unresponsive.
const PROBE_LIMIT: Duration = Duration::from_secs(2);
/// Sidebar rows live under the expanded sidebar (`SidebarExpandedPanel.tsx` renders the only `aside`
/// with tree items; the collapsed rail has none).
const TREE_ROWS: &str = "aside [role=\"treeitem\"][data-vr-tree-path]";
const ACTIVE_TAB: &str = "[data-vr-tab-path][aria-selected=\"true\"]";

/// No real-app scenario may make macOS or Windows ask the user for file access. Everything the
/// app is pointed at must sit in a temp directory on the internal disk: not Documents, Desktop,
/// Downloads, iCloud Drive or other cloud storage, and not an external volume.
fn refuse_prompting_path(what: &str, path: &Path) {
    // Windows hands back verbatim paths (`\\\\?\\C:\\...`); compare the plain form.
    let shown = path.to_string_lossy().replace('\\', "/");
    let shown = shown.strip_prefix("//?/").unwrap_or(&shown).to_owned();
    let lower = shown.to_lowercase();
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_default()
        .replace('\\', "/")
        .to_lowercase();
    let mut banned: Vec<String> = vec![
        "/volumes/".into(),
        "/library/mobile documents".into(),
        "/library/cloudstorage".into(),
        "/onedrive".into(),
        "/icloud".into(),
    ];
    if !home.is_empty() {
        for folder in ["documents", "desktop", "downloads"] {
            banned.push(format!("{home}/{folder}"));
        }
    }
    if let Some(hit) = banned.iter().find(|b| lower.contains(b.as_str())) {
        panic!("{what} is at {shown}, under a location that can raise a file-access prompt ({hit}); use a temp directory on the internal disk");
    }
    let temp = std::env::temp_dir()
        .to_string_lossy()
        .replace('\\', "/")
        .to_lowercase();
    let in_temp = lower.starts_with(temp.trim_end_matches('/'))
        || lower.starts_with("/private/tmp/")
        || lower.starts_with("/tmp/")
        || lower.starts_with("/private/var/folders/")
        || lower.starts_with("/var/folders/");
    assert!(in_temp, "{what} is at {shown}, outside the temp directories; real-app scenarios keep every file there");
}

fn app_binary() -> PathBuf {
    if let Some(p) = std::env::var_os("VIEWRIGHT_QA_BIN") {
        return PathBuf::from(p);
    }
    // `rightkit cargo` owns the target directory; the test executable sits in `<target>/debug/deps`.
    let exe = std::env::current_exe().expect("current test executable");
    let debug = exe
        .parent()
        .and_then(Path::parent)
        .expect("target/debug directory")
        .to_path_buf();
    debug.join(if cfg!(windows) {
        "viewright.exe"
    } else {
        "viewright"
    })
}

/// rightkit-qa canonicalises its paths to `\\?\C:\...` on Windows; WebView2 and the app take plain
/// drive paths, so rewrite them (still inside the workspace home) as Pulse's QA does.
#[cfg(windows)]
fn plain_workspace(mut ws: QaWorkspace) -> QaWorkspace {
    fn plain(path: &str) -> Option<String> {
        path.strip_prefix(r"\\?\")
            .filter(|rest| !rest.starts_with("UNC\\"))
            .map(str::to_string)
    }
    if let Some(p) = plain(&ws.home.to_string_lossy()) {
        ws.home = PathBuf::from(p);
    }
    if let Some(p) = plain(&ws.data_dir.to_string_lossy()) {
        ws.data_dir = PathBuf::from(p);
    }
    for value in ws.env.values_mut() {
        if let Some(p) = plain(value) {
            *value = p;
        }
    }
    ws
}

fn fresh_workspace(sc: &Scenario) -> QaWorkspace {
    let ws = workspace::create(&sc.scratch("ws"), None, "viewright").expect("qa workspace");
    #[cfg(windows)]
    let ws = plain_workspace(ws);
    // ViewRight and Tauri resolve cache/data directories through the Windows known-folder API,
    // which expands `%USERPROFILE%\AppData\...` and fails when those folders do not exist in the
    // isolated home (the app then exits: "user cache directory unavailable").
    #[cfg(windows)]
    for known in ["AppData\\Local", "AppData\\Roaming"] {
        std::fs::create_dir_all(ws.home.join(known)).expect("known-folder directory in QA home");
    }
    ws
}

/// Last lines of the app's live log (stdout/stderr), which rightkit-qa keeps in the workspace home.
fn app_log_tail(ws: &QaWorkspace, lines: usize) -> String {
    let mut out = String::new();
    for entry in std::fs::read_dir(&ws.home).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with("app-") && name.ends_with(".log") {
            let text = std::fs::read_to_string(entry.path()).unwrap_or_default();
            let all: Vec<&str> = text.lines().collect();
            out.push_str(&all[all.len().saturating_sub(lines)..].join("\n"));
        }
    }
    out
}

/// Screenshots are audit evidence only. Set VIEWRIGHT_QA_VISUAL=1 (`pnpm qa:native:visual`) to take them.
fn visual_enabled() -> bool {
    std::env::var("VIEWRIGHT_QA_VISUAL").map(|v| v == "1").unwrap_or(false)
}

/// Fails the scenario with the page's recent errors and the app log tail; a screenshot only when visual.
fn fail(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, detail: &str) -> ! {
    let shot_note = if visual_enabled() {
        let shot = sc.dir().join("FAIL.png");
        match ctl.screenshot_to(&shot) {
            Ok(()) => {
                sc.keep("failure", &shot);
                shot.display().to_string()
            }
            Err(e) => format!("screenshot failed: {}", e.0),
        }
    } else {
        "off (set VIEWRIGHT_QA_VISUAL=1 to capture)".to_string()
    };
    let errors = ctl
        .eval("return (window.__qaErrors || []).slice(-20)")
        .map(|v| v.to_string())
        .unwrap_or_else(|e| format!("unreadable: {}", e.0));
    let state = ctl
        .eval("return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), treeRows: document.querySelectorAll('aside [role=\"treeitem\"]').length, sidebar: document.querySelector('aside[data-vr-sidebar]')?.getAttribute('data-vr-sidebar') ?? null, gate: !!document.querySelector('.rk-legal-gate')})")
        .map(|v| v.to_string())
        .unwrap_or_default();
    panic!(
        "shell scenario failed at: {what}\n{detail}\nscreenshot: {shot_note}\nstate: {state}\nlast page errors: {errors}\napp log tail:\n{}",
        app_log_tail(ws, 20)
    );
}

/// Installs a recorder for page errors so a failure can report the last ~20 of them.
const ERROR_RECORDER: &str = r#"
if (!window.__qaErrors) {
  window.__qaErrors = [];
  const push = (kind, message) => {
    window.__qaErrors.push(kind + ': ' + String(message).slice(0, 400));
    if (window.__qaErrors.length > 20) window.__qaErrors.shift();
  };
  window.addEventListener('error', (e) => push('error', e.message));
  window.addEventListener('unhandledrejection', (e) => push('rejection', (e.reason && e.reason.message) || e.reason));
  const original = console.error;
  console.error = function (...args) { push('console.error', args.map(String).join(' ')); return original.apply(console, args); };
}
return true;
"#;

/// Completes the first-run legal gate through the real UI (it shows in every debug build).
fn accept_legal_gate(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    ctl.wait_eval(
        "return !!document.querySelector('[data-vr-content-plane]') || !!document.querySelector('.rk-legal-gate')",
        Duration::from_secs(60),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "app mount", &e.0));
    let gated = ctl
        .eval("return !!document.querySelector('.rk-legal-gate')")
        .unwrap_or(Value::Null);
    if gated == json!(true) {
        for selector in [
            ".rk-legal-gate input[type=\"radio\"][value=\"individual\"]",
            ".rk-legal-gate input[type=\"checkbox\"]",
        ] {
            // The first click into a hidden WebView2 can be spent on activating the surface, so
            // click until the control reports checked (never more than three real clicks).
            let checked = format!("return document.querySelector('{selector}')?.checked === true");
            let mut done = false;
            for _ in 0..3 {
                if ctl.eval(&checked).unwrap_or(Value::Null) == json!(true) {
                    done = true;
                    break;
                }
                ctl.click_selector(selector)
                    .unwrap_or_else(|e| fail(ctl, ws, sc, selector, &e.0));
                if ctl.wait_eval(&checked, Duration::from_secs(2)).is_ok() {
                    done = true;
                    break;
                }
            }
            if !done {
                fail(
                    ctl,
                    ws,
                    sc,
                    selector,
                    "control never became checked after three clicks",
                );
            }
        }
        let agree = "return (() => { const b = [...document.querySelectorAll('.rk-legal-gate button')].find((x) => x.textContent.trim() === 'Agree & continue' && !x.disabled); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()";
        let point = ctl
            .wait_eval(agree, Duration::from_secs(10))
            .unwrap_or_else(|e| fail(ctl, ws, sc, "Agree & continue enabled", &e.0));
        let (x, y) = (
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
        );
        ctl.click(x, y, "left", 1)
            .unwrap_or_else(|e| fail(ctl, ws, sc, "click Agree & continue", &e.0));
    }
    ctl.wait_eval("return !!document.querySelector('[data-vr-content-plane]') && !document.querySelector('.rk-legal-gate')", Duration::from_secs(30))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "workspace after legal gate", &e.0));
}

/// JS (a function body) that is truthy once the active tab's path, with separators normalised to `/`,
/// ends with `suffix`. Paths differ in separator and drive prefix across platforms, so only a suffix
/// is ever compared.
fn active_tab_ends_with(suffix: &str) -> String {
    format!(
        "return (document.querySelector('{ACTIVE_TAB}')?.getAttribute('data-vr-tab-path') ?? '').replace(/\\\\/g, '/').endsWith({})",
        json!(suffix)
    )
}

/// JS (a function body) returning the viewport centre of the first `selector` match whose
/// `attr` value, separators normalised to `/`, ends with `suffix`. The match is scrolled into view
/// first; it returns null while the element is missing or not fully inside the viewport.
fn point_of_js(selector: &str, attr: &str, suffix: &str) -> String {
    format!(
        "return (() => {{ const el = [...document.querySelectorAll({sel})].find((n) => (n.getAttribute({attr}) ?? '').replace(/\\\\/g, '/').endsWith({suffix})); \
         if (!el) return null; el.scrollIntoView({{block: 'center', inline: 'nearest'}}); const r = el.getBoundingClientRect(); \
         if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight) return null; return [r.left + r.width / 2, r.top + r.height / 2]; }})()",
        sel = json!(selector),
        attr = json!(attr),
        suffix = json!(suffix),
    )
}

/// Clicks the element `point_js` finds and waits until `done_js` is truthy. The first click into a
/// hidden WebView2 can be spent on activating the surface, and a row can shift while the sidebar is
/// still scrolling to the revealed file, so the point is re-read and the click repeated (never more
/// than three real clicks) until the state is reached.
fn click_until(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    point_js: &str,
    done_js: &str,
) {
    for _ in 0..3 {
        if ctl.eval(done_js).unwrap_or(Value::Null) == json!(true) {
            return;
        }
        let point = ctl
            .wait_eval(point_js, Duration::from_secs(20))
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("locate {what}"), &e.0));
        let (x, y) = (
            point[0].as_f64().unwrap_or(0.0),
            point[1].as_f64().unwrap_or(0.0),
        );
        ctl.click(x, y, "left", 1)
            .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("click {what}"), &e.0));
        if ctl.wait_eval(done_js, Duration::from_secs(8)).is_ok() {
            return;
        }
    }
    fail(ctl, ws, sc, what, "state never reached after three clicks");
}

/// Control-server command (registered in src-tauri/src/lib.rs, debug `qa-native` macOS builds only) that
/// reads the main window's close, minimise and zoom button frames without touching them.
#[cfg(target_os = "macos")]
const LIGHTS_COMMAND: &str = "viewright.traffic_lights";
/// How far a button may sit from its expected position and still count as in place.
#[cfg(target_os = "macos")]
const LIGHTS_TOLERANCE: f64 = 0.5;

/// One native window button's frame, in its superview's coordinates (points).
#[cfg(target_os = "macos")]
#[derive(Clone, Copy, Debug, Default)]
struct Light {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    hidden: bool,
}

/// The three buttons (close, minimise, zoom) and whether AppKit reports the window as ordered in.
#[cfg(target_os = "macos")]
fn read_lights(ctl: &Control) -> Result<([Light; 3], bool), String> {
    let v = ctl.command(LIGHTS_COMMAND, &Value::Null).map_err(|e| {
        format!(
            "command {LIGHTS_COMMAND} failed (not registered in this build?): {}",
            e.0
        )
    })?;
    let list = v
        .get("buttons")
        .and_then(Value::as_array)
        .filter(|l| l.len() == 3)
        .ok_or_else(|| format!("{LIGHTS_COMMAND} returned no three-button list: {v}"))?;
    let num = |b: &Value, k: &str| {
        b.get(k)
            .and_then(Value::as_f64)
            .ok_or_else(|| format!("button field {k} missing in {b}"))
    };
    let mut out = [Light::default(); 3];
    for (slot, b) in out.iter_mut().zip(list) {
        *slot = Light {
            x: num(b, "x")?,
            y: num(b, "y")?,
            width: num(b, "width")?,
            height: num(b, "height")?,
            hidden: b.get("hidden").and_then(Value::as_bool).unwrap_or(false),
        };
    }
    let visible = v
        .get("windowVisible")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    Ok((out, visible))
}

/// Each button is `dx` points right of `base` (within tolerance) with y, width and height unchanged.
#[cfg(target_os = "macos")]
fn lights_at(base: &[Light; 3], now: &[Light; 3], dx: f64) -> bool {
    base.iter().zip(now).all(|(b, n)| {
        (n.x - b.x - dx).abs() <= LIGHTS_TOLERANCE
            && (n.y - b.y).abs() <= LIGHTS_TOLERANCE
            && (n.width - b.width).abs() <= LIGHTS_TOLERANCE
            && (n.height - b.height).abs() <= LIGHTS_TOLERANCE
    })
}

/// Polls the button frames until they sit `dx` right of `base`; Err carries the last frames seen.
#[cfg(target_os = "macos")]
fn wait_lights(
    ctl: &Control,
    base: &[Light; 3],
    dx: f64,
    timeout: Duration,
) -> Result<[Light; 3], String> {
    let deadline = Instant::now() + timeout;
    loop {
        let last = match read_lights(ctl) {
            Ok((now, _)) if lights_at(base, &now, dx) => return Ok(now),
            Ok((now, _)) => format!("{now:?}"),
            Err(e) => e,
        };
        if Instant::now() >= deadline {
            return Err(last);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// Paste reads a PRIVATE named pasteboard through the same function the production paste uses
/// (`read_board` in src/commands/clipboard.rs), via debug-only control commands. The general
/// clipboard is never touched: the app side only ever builds `Board::Named`, the staging command
/// refuses any name without the `viewright-paste-qa-` prefix, and the system-alias name is refused by
/// rightkit-tauri-shell before AppKit is asked. Nothing here raises a dialog or window.
#[cfg(target_os = "macos")]
fn paste_from_private_board(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let call = |name: &str, args: &Value| -> Result<Value, String> {
        let v = ctl.command(name, args).map_err(|e| e.0)?;
        match v {
            Value::String(s) => {
                serde_json::from_str(&s).map_err(|e| format!("{name} returned non-JSON {s:?}: {e}"))
            }
            other => Ok(other),
        }
    };
    let board = |tag: &str| format!("viewright-paste-qa-{}-{tag}", std::process::id());

    // Files: a file URL to a file inside the scenario workspace.
    let file = ws.home.join("docs").join("pasted-from-board.txt");
    std::fs::write(&file, "pasted body\n").expect("write paste fixture");
    let files_board = board("files");
    call(
        "viewright.stage_board",
        &json!({"board": files_board, "file": file.to_string_lossy()}),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "stage a file URL on the private board", &e));
    let got = call(
        "viewright.paste_from_board",
        &Value::String(files_board.clone()),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "paste from the private files board", &e));
    let want = std::fs::canonicalize(&file).expect("canonical fixture path");
    let paths: Vec<PathBuf> = got
        .get("paths")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .filter_map(|p| std::fs::canonicalize(p).ok())
                .collect()
        })
        .unwrap_or_default();
    if got.get("kind") != Some(&json!("files")) || paths != vec![want.clone()] {
        fail(
            ctl,
            ws,
            sc,
            "private board paste yields the staged file",
            &format!("expected files [{}], got {got}", want.display()),
        );
    }

    // Image: the production result is a granted temp PNG.
    let image_board = board("image");
    call(
        "viewright.stage_board",
        &json!({"board": image_board, "image": true}),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, "stage an image on the private board", &e));
    let got = call("viewright.paste_from_board", &Value::String(image_board))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "paste from the private image board", &e));
    let image = got.get("path").and_then(Value::as_str).map(PathBuf::from);
    let png_ok = got.get("kind") == Some(&json!("image"))
        && image
            .as_ref()
            .and_then(|p| std::fs::read(p).ok())
            .is_some_and(|b| b.starts_with(&[0x89, b'P', b'N', b'G']));
    if !png_ok {
        fail(
            ctl,
            ws,
            sc,
            "private board paste yields a temp PNG",
            &format!("got {got}"),
        );
    }

    // An empty private board is `empty`, not the user's clipboard.
    let got = call("viewright.paste_from_board", &Value::String(board("empty")))
        .unwrap_or_else(|e| fail(ctl, ws, sc, "paste from an empty private board", &e));
    if got.get("kind") != Some(&json!("empty")) {
        fail(
            ctl,
            ws,
            sc,
            "an empty private board pastes as empty",
            &format!("got {got}"),
        );
    }

    // System pasteboard aliases are refused, by the paste command and by the staging command.
    for alias in ["Apple CFPasteboard general", "apple cfpasteboard drag", ""] {
        if let Ok(v) = ctl.command("viewright.paste_from_board", &Value::String(alias.into())) {
            fail(
                ctl,
                ws,
                sc,
                "system pasteboard names are refused",
                &format!("{alias:?} was accepted: {v}"),
            );
        }
        if let Ok(v) = ctl.command(
            "viewright.stage_board",
            &json!({"board": alias, "image": true}),
        ) {
            fail(
                ctl,
                ws,
                sc,
                "staging refuses system pasteboard names",
                &format!("{alias:?} was accepted: {v}"),
            );
        }
    }
    sc.note("private pasteboard paste: files, image, empty and system-alias refusal verified");
}

/// The macOS window buttons follow the sidebar: collapsing it (the user's own "Collapse sidebar" click)
/// moves all three right by the rail inset, and expanding it returns them. Read-only against the native
/// window: the window is never ordered in or activated. Evidence is the window's own button frames.
#[cfg(target_os = "macos")]
fn traffic_lights_follow_sidebar(ctl: &Control, ws: &QaWorkspace, sc: &Scenario) {
    let (base, visible) = read_lights(ctl)
        .unwrap_or_else(|e| fail(ctl, ws, sc, "read window button frames (baseline)", &e));
    if base.iter().any(|l| l.width <= 0.0 || l.height <= 0.0) {
        fail(ctl, ws, sc, "read window button frames (baseline)", &format!("buttons have no size, so the hidden window is not laid out: {base:?}, windowVisible {visible}"));
    }
    let collapse = point_of_js(
        "aside[data-vr-sidebar=\"expanded\"] button[aria-label=\"Collapse sidebar\"]",
        "aria-label",
        "",
    );
    let rail = "return !!document.querySelector('aside[data-vr-sidebar=\"rail\"]')";
    click_until(ctl, ws, sc, "Collapse sidebar button", &collapse, rail);
    // Since the titlebar-tabs redesign (4d7e0008) the window buttons do not move when the sidebar
    // collapses: the tab strip keeps clear of them with a lead spacer instead. Both halves are
    // asserted, so a change in either direction is noticed.
    ctl.wait_eval(
        "return !!document.querySelector('.vr-tabstrip-lead-lights')",
        Duration::from_secs(10),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            "tab strip lead spacer appears when the sidebar collapses",
            &e.0,
        )
    });
    let shifted = wait_lights(ctl, &base, 0.0, Duration::from_secs(10)).unwrap_or_else(|last| {
        fail(
            ctl,
            ws,
            sc,
            "window buttons stay in place when the sidebar collapses",
            &format!("baseline {base:?}\nlast frames {last}"),
        )
    });
    let expand = point_of_js(
        "aside[data-vr-sidebar=\"rail\"] button[aria-label^=\"Show sidebar\"]",
        "aria-label",
        "",
    );
    let expanded = "return !!document.querySelector('aside[data-vr-sidebar=\"expanded\"]')";
    click_until(ctl, ws, sc, "Show sidebar button", &expand, expanded);
    ctl.wait_eval(
        "return !document.querySelector('.vr-tabstrip-lead-lights')",
        Duration::from_secs(10),
    )
    .unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            "tab strip lead spacer goes when the sidebar expands",
            &e.0,
        )
    });
    let back = wait_lights(ctl, &base, 0.0, Duration::from_secs(10)).unwrap_or_else(|last| {
        fail(
            ctl,
            ws,
            sc,
            "window buttons return to baseline when the sidebar expands",
            &format!("baseline {base:?}\nlast frames {last}"),
        )
    });

    let xs: Vec<f64> = base.iter().map(|l| l.x).collect();
    let shift: Vec<f64> = base.iter().zip(&shifted).map(|(b, s)| s.x - b.x).collect();
    sc.note(format!("traffic lights: baseline x {xs:?}, collapsed shift {shift:?} (expected 0: the tab strip makes room instead), windowVisible {visible}"));
    let metrics = json!({
        "baselineX": xs,
        "collapsedShiftX": shift,
        "expectedShiftX": 0.0,
        "baselineFrames": base.iter().map(|l| json!({"x": l.x, "y": l.y, "width": l.width, "height": l.height, "hidden": l.hidden})).collect::<Vec<_>>(),
        "afterExpandX": back.iter().map(|l| l.x).collect::<Vec<_>>(),
        "windowVisible": visible,
    });
    let path = sc.dir().join("traffic-lights-metrics.json");
    std::fs::write(
        &path,
        serde_json::to_vec_pretty(&metrics).expect("metrics json"),
    )
    .expect("write traffic light metrics");
    sc.keep("traffic-lights-metrics", &path);
}

fn shell(h: &Harness) {
    h.scenario("app shell stays responsive with a 5000 row folder revealed", "fast", &[PLATFORM], |sc| {
        let ws = fresh_workspace(sc);

        // a. Fixtures. They live inside the QA home, which is also the app's Home location, so the
        // Explorer's Locations tree contains them (rightkit-qa only lets env paths point inside it).
        let docs = ws.home.join("docs");
        let big = docs.join("big");
        std::fs::create_dir_all(&big).expect("create docs/big");
        std::fs::write(docs.join("a.md"), "# Alpha\n\nfirst").expect("write a.md");
        std::fs::write(docs.join("b.md"), "# Beta\n\nsecond").expect("write b.md");
        std::fs::write(docs.join("note.txt"), "plain note\n").expect("write note.txt");
        for i in 0..BIG_FILES {
            std::fs::write(big.join(format!("file-{i:04}.md")), format!("# File {i}\n")).expect("write big file");
        }
        // A link inside `big/` that resolves back to `big/` itself, as Windows' legacy
        // `AppData\Local\Application Data` junction does. `big/` is expanded by the reveal, so a
        // listing that returned this link with the folder's own path made the folder contain itself
        // and the tree recurse without end (the page froze and its memory grew without bound).
        #[cfg(unix)]
        std::os::unix::fs::symlink(".", big.join("loop")).expect("self link in big/");
        #[cfg(windows)]
        {
            let made = std::process::Command::new("cmd")
                .args(["/c", "mklink", "/J"])
                .arg(big.join("loop"))
                .arg(&big)
                .output()
                .expect("run mklink");
            assert!(made.status.success(), "self junction in big/: {}", String::from_utf8_lossy(&made.stderr));
        }
        let target = big.join("target.md");
        std::fs::write(&target, "# Target\n\nopened document body\n").expect("write target.md");

        // b. Launch hidden with the file queued through the debug-only open key (rightkit-qa cannot pass argv).
        refuse_prompting_path("the QA home", &ws.home);
        let spec = LaunchSpec {
            binary: app_binary(),
            mode: Mode::Hidden,
            env: vec![
                ("RIGHTKIT_VIEWRIGHT_QA_OPEN".into(), target.to_string_lossy().into_owned()),
                // Windows resolves Home through the known-folder API; point Locations at the QA home.
                ("RIGHTKIT_VIEWRIGHT_QA_HOME".into(), ws.home.to_string_lossy().into_owned()),
                // Every folder the app resolves (database, logs, WebView profile) stays in the QA home.
                ("RIGHTKIT_VIEWRIGHT_QA_DATA_DIR".into(), ws.home.join("qa-data").to_string_lossy().into_owned()),
            ],
            startup_timeout: Duration::from_secs(120),
            label: "ViewRight".into(),
        };
        let ctl = control::launch(&spec, &ws, sc.tracker()).expect("launch viewright (qa-native build?)");
        let _ = ctl.eval(ERROR_RECORDER);
        if std::env::var_os("VIEWRIGHT_QA_NO_VIEWPORT").is_none() {
            let _ = ctl.set_viewport(1440, 900);
        }
        accept_legal_gate(&ctl, &ws, sc);

        // c. The opened file is the active tab and its text is on screen (src/app/tabs/TabStrip.tsx:594,600).
        ctl.wait_eval(&active_tab_ends_with("/target.md"), Duration::from_secs(90))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "target.md tab active", &e.0));
        ctl.wait_eval(
            "return (document.querySelector('[data-vr-content-plane]')?.innerText ?? '').includes('Target')",
            Duration::from_secs(60),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "target.md text shown in the content plane", &e.0));

        // d. The regression: with `big/` expanded under Locations the page must keep answering.
        let mut latencies_ms: Vec<f64> = Vec::new();
        for i in 0..PROBES {
            let started = Instant::now();
            let value = ctl.eval("return 1 + 1");
            let took = started.elapsed();
            latencies_ms.push(took.as_secs_f64() * 1000.0);
            match value {
                Ok(v) if v == json!(2) => {}
                Ok(v) => fail(&ctl, &ws, sc, &format!("responsiveness probe {i}"), &format!("unexpected value {v}")),
                Err(e) => fail(&ctl, &ws, sc, &format!("responsiveness probe {i}"), &e.0),
            }
            if took > PROBE_LIMIT {
                fail(&ctl, &ws, sc, &format!("responsiveness probe {i}"), &format!("took {took:?}, limit {PROBE_LIMIT:?}"));
            }
            std::thread::sleep(PROBE_GAP);
        }
        let max_ms = latencies_ms.iter().cloned().fold(0.0_f64, f64::max);

        // The sidebar tree exists (role="treeitem" rows, src/app/sidebar/explorer/ExplorerTree.tsx:335).
        let rows = ctl
            .wait_eval("return document.querySelectorAll('aside [role=\"treeitem\"]').length", Duration::from_secs(60))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "sidebar tree rows exist", &e.0))
            .as_u64()
            .unwrap_or(0);
        assert!(rows > 0, "sidebar tree has no rows");
        // target.md sorts after big/'s 5,000-entry cut (file-*.md come first), so its row exists
        // only because the reveal lists big/ with target.md as the kept child.
        ctl.wait_eval(
            "return [...document.querySelectorAll('aside [role=\"treeitem\"][data-vr-tree-path]')].some((r) => r.getAttribute('data-vr-tree-path').replace(/\\\\/g, '/').endsWith('/big/target.md'))",
            Duration::from_secs(60),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "tree row for big/target.md past the cap", &e.0));
        let metrics = json!({
            "probes": PROBES,
            "latencyMs": latencies_ms,
            "maxLatencyMs": max_ms,
            "sidebarTreeItems": rows,
            "bigFolderFiles": BIG_FILES + 1,
        });
        sc.note(format!("responsiveness: max eval latency {max_ms:.1} ms over {PROBES} probes; sidebar treeitem count {rows}"));
        let metrics_path = sc.dir().join("shell-metrics.json");
        std::fs::write(&metrics_path, serde_json::to_vec_pretty(&metrics).expect("metrics json")).expect("write metrics");
        sc.keep("shell-metrics", &metrics_path);

        // e. Open docs/a.md and docs/b.md from the sidebar. The reveal of target.md has already expanded
        // Home > docs > big, so docs' own children (listed after the 5001 `big/` rows) are mounted; the
        // click helper scrolls each row into view first (ExplorerSections.tsx:238-253, 172-176).
        for (name, wanted) in [("a.md", "Alpha"), ("b.md", "Beta")] {
            let suffix = format!("/docs/{name}");
            click_until(
                &ctl,
                &ws,
                sc,
                &format!("sidebar row {name}"),
                &point_of_js(TREE_ROWS, "data-vr-tree-path", &suffix),
                &active_tab_ends_with(&suffix),
            );
            // The text check is evidence only: the scenario is about shell behavior, not renderers.
            let shown = ctl
                .wait_eval(
                    &format!("return (document.querySelector('[data-vr-content-plane]')?.innerText ?? '').includes({})", json!(wanted)),
                    Duration::from_secs(30),
                )
                .is_ok();
            sc.note(format!("{name} active, text {wanted:?} shown: {shown}"));
        }

        // f. Tab strip: one tab per opened file (TabStrip.tsx:599-600), then click the first tab.
        let tabs = ctl
            .eval("return [...document.querySelectorAll('[role=\"tablist\"] [data-vr-tab-path]')].map((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/'))")
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read tab strip", &e.0));
        let tabs: Vec<String> = tabs.as_array().cloned().unwrap_or_default().iter().filter_map(|v| v.as_str().map(str::to_string)).collect();
        sc.note(format!("tabs: {tabs:?}"));
        if tabs.len() != 3 {
            fail(&ctl, &ws, sc, "one tab per opened file", &format!("expected 3 tabs, found {tabs:?}"));
        }
        for suffix in ["/big/target.md", "/docs/a.md", "/docs/b.md"] {
            if !tabs.iter().any(|t| t.ends_with(suffix)) {
                fail(&ctl, &ws, sc, "one tab per opened file", &format!("no tab ends with {suffix}; tabs: {tabs:?}"));
            }
        }
        // The last opened file (b.md) is active, so the first tab (target.md) must become selected on click.
        click_until(
            &ctl,
            &ws,
            sc,
            "first tab (target.md)",
            &point_of_js("[role=\"tablist\"] [data-vr-tab-path]", "data-vr-tab-path", "/big/target.md"),
            &active_tab_ends_with("/big/target.md"),
        );

        // f2. Real file watchers. An editor-style atomic save (temp sibling renamed over the file) of
        // the open, clean a.md reloads its text; a sibling created and then renamed in the expanded
        // docs folder appears in, and leaves, the sidebar tree.
        let a_md = docs.join("a.md");
        let tmp = docs.join("a.md.tmp-editor");
        std::fs::write(&tmp, "# Alpha\n\nexternal edit\n").expect("write editor temp file");
        std::fs::rename(&tmp, &a_md).expect("atomic rename over a.md");
        click_until(
            &ctl,
            &ws,
            sc,
            "tab a.md",
            &point_of_js("[role=\"tablist\"] [data-vr-tab-path]", "data-vr-tab-path", "/docs/a.md"),
            &active_tab_ends_with("/docs/a.md"),
        );
        ctl.wait_eval(
            "return (document.querySelector('[data-vr-content-plane]')?.innerText ?? '').includes('external edit')",
            Duration::from_secs(30),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "atomic external write reloaded into a.md", &e.0));
        let row_present = |suffix: &str| {
            format!(
                "return [...document.querySelectorAll({TREE_ROWS:?})].some((r) => r.getAttribute('data-vr-tree-path').replace(/\\\\/g, '/').endsWith({}))",
                json!(suffix)
            )
        };
        std::fs::write(docs.join("sibling-new.md"), "# Sibling\n").expect("create sibling");
        ctl.wait_eval(&row_present("/docs/sibling-new.md"), Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "created sibling appears in the sidebar tree", &e.0));
        std::fs::rename(docs.join("sibling-new.md"), docs.join("sibling-renamed.md")).expect("rename sibling");
        ctl.wait_eval(&row_present("/docs/sibling-renamed.md"), Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "renamed sibling appears in the sidebar tree", &e.0));
        ctl.wait_eval(
            &format!("return !({})", row_present("/docs/sibling-new.md").trim_start_matches("return ")),
            Duration::from_secs(30),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "old sibling row removed from the sidebar tree", &e.0));

        // The native window buttons follow the sidebar's collapsed state (macOS only).
        #[cfg(target_os = "macos")]
        traffic_lights_follow_sidebar(&ctl, &ws, sc);

        // Paste reads a private named pasteboard through the production paste function (macOS only).
        #[cfg(target_os = "macos")]
        paste_from_private_board(&ctl, &ws, sc);

        // g. Visual audit evidence only (VIEWRIGHT_QA_VISUAL=1).
        if visual_enabled() {
            let shot = sc.dir().join("shell-final.png");
            ctl.screenshot_to(&shot).unwrap_or_else(|e| fail(&ctl, &ws, sc, "final screenshot", &e.0));
            sc.keep("shell-final", &shot);
        }

        let mut ctl = ctl;
        let _ = ctl.stop();
    });
}

#[test]
fn shell_stays_responsive_and_drives_sidebar_and_tabs() {
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    shell(&h);
}
