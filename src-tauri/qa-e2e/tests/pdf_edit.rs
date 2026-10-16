//! Real-app QA of PDF editing: launches the debug `qa-native` ViewRight hidden, opens a copy of
//! `fixtures/proof-text-50page.pdf`, replaces one word and adds one text block on page 1 with real input,
//! saves through the app's own save shortcut, and then asserts on the FILE ON DISK through the
//! same engine the app uses (`rightkit-pdf`, called from `src/commands/pdf_adapter.rs`).
//!
//! This exercises a debug qa-native build, not the installed package.
//!
//! Run from the user's login session (macOS: the launcher needs a GUI session for `open`), via
//! `pnpm qa:native` (see scripts/qa-native.sh), or by hand:
//!   rightkit cargo build --manifest-path src-tauri/Cargo.toml --features qa-native
//!   VIEWRIGHT_QA_BIN=<that viewright binary> <test binary of src-tauri/qa-e2e, run directly>
//! The app binary is `$VIEWRIGHT_QA_BIN`, else `viewright[.exe]` next to the test executable's
//! `deps/` directory. Evidence (hashes; screenshots only with VIEWRIGHT_QA_VISUAL=1) lands in the scenario evidence directory.

#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::time::Duration;

use rightkit_qa::control::{self, Control, LaunchSpec, Mode};
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::{self, QaWorkspace};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};
const ADDED_TEXT: &str = "QA ADDED TEXT";
/// Command modifier used by the app's shortcuts: Cmd on macOS, Ctrl on Windows.
const MOD: &str = if cfg!(windows) { "ctrl" } else { "cmd" };
const EDITOR: &str = "[data-pdf-inline-text-editor]";
const DIRTY: &str =
    "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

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
        .eval("return JSON.stringify({editors: [...document.querySelectorAll('[data-pdf-inline-text-editor]')].map(e => e.dataset.draftKind + ':' + e.textContent), dirty: !!document.querySelector('[data-vr-tab-dirty-indicator]'), tab: document.querySelector('[data-vr-tab-path][aria-selected=\"true\"]')?.getAttribute('data-vr-tab-path') ?? null, gate: !!document.querySelector('.rk-legal-gate'), editPressed: document.querySelector('[aria-label=\"Edit PDF text\"]')?.getAttribute('aria-pressed') ?? null})")
        .map(|v| v.to_string())
        .unwrap_or_default();
    panic!(
        "PDF edit scenario failed at: {what}\n{detail}\nscreenshot: {shot_note}\nstate: {state}\nlast page errors: {errors}\napp log tail:\n{}",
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

/// Screen point (viewport CSS px) of a PDF-space point on page 1, or null when it is not visible.
/// The page slot is `slot.clientWidth` wide for `mediaWidth` PDF units (same mapping the app's own
/// browser journeys use in scripts/qa-browser-functional.mjs), so scale = clientWidth / mediaWidth.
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

/// First run of ASCII letters of length >= 5 whose one-letter rotation differs from it. Rotating
/// letters of the same word keeps the length and only uses glyphs the source font already has.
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

/// A replacement for this island that the engine itself accepts inside the island's own tight
/// bounds, or `None`. Many real fonts are rejected (`unsupported_encoding`), and a run whose font
/// cannot be measured is checked with a conservative width, so even a same-length swap can be
/// refused (`text_overflow`). Planning from the engine keeps the scenario about the app path.
/// Variants, in order: rotate the first 5+ letter word; then drop its last one or two letters.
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

fn editor_text_is(expected: &str) -> String {
    format!(
        "return document.querySelector('{EDITOR}')?.textContent === {}",
        json!(expected)
    )
}

fn pdf_edit(h: &Harness) {
    h.scenario("pdf text edit saves through the real engine", "fast", &[PLATFORM], |sc| {
        let ws = fresh_workspace(sc);

        // a. Copy the corpus PDF into the QA app home. rightkit-qa only lets env paths point inside it.
        let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures/proof-text-50page.pdf");
        // VIEWRIGHT_QA_SUBDIR opens the document from a subfolder, away from the files the launcher
        // writes into the home itself (a diagnostic for watcher noise).
        let doc_dir = if std::env::var_os("VIEWRIGHT_QA_SUBDIR").is_some() { ws.home.join("docs") } else { ws.home.clone() };
        std::fs::create_dir_all(&doc_dir).expect("document directory");
        let doc_path = doc_dir.join("proof-text-50page.pdf");
        std::fs::copy(&fixture, &doc_path).unwrap_or_else(|e| panic!("copy fixture PDF {}: {e}", fixture.display()));
        let source = std::fs::read(&doc_path).expect("read copied PDF");
        let source_sha = sha256_hex(&source);

        // Plan the edits from the same engine the app uses, so every click lands on a known island.
        let graph = rightkit_pdf::inspect::page_graph_from_bytes(&source, 1).expect("source page graph");
        assert_eq!(graph.rotation, 0, "scenario maps clicks only for unrotated pages");
        let media = graph.media_box;
        let mut candidates: Vec<_> = graph
            .islands
            .iter()
            .filter(|i| i.editable && !i.quads.is_empty())
            .filter_map(|i| plan_replacement(&source, i).map(|after| (i, after)))
            .collect();
        candidates.sort_by(|a, b| island_bbox(&b.0.quads)[3].total_cmp(&island_bbox(&a.0.quads)[3]));
        assert!(!candidates.is_empty(), "fixture page 1 has no island with a replacement the engine accepts");
        let boxes: Vec<[f64; 4]> = graph.islands.iter().map(|i| island_bbox(&i.quads)).collect();
        // Empty page space for the added block: clear of every island by a margin.
        let mut empty: Vec<(f64, f64)> = Vec::new();
        let mut y = media[3] - 60.0;
        while y > media[1] + 60.0 {
            let mut x = media[0] + 72.0;
            while x < media[2] - 200.0 {
                let clear = boxes.iter().all(|b| x + 190.0 < b[0] || x - 10.0 > b[2] || y + 40.0 < b[1] || y - 30.0 > b[3]);
                if clear {
                    empty.push((x, y));
                }
                x += 24.0;
            }
            y -= 12.0;
        }
        assert!(!empty.is_empty(), "no empty area on page 1 for the added text");

        // b. Launch hidden with the file queued through the debug-only open key (rightkit-qa cannot pass argv).
        refuse_prompting_path("the QA home", &ws.home);
        let spec = LaunchSpec {
            binary: app_binary(),
            mode: Mode::Hidden,
            env: if std::env::var_os("VIEWRIGHT_QA_NO_OPEN").is_some() {
                Vec::new()
            } else if std::env::var_os("VIEWRIGHT_QA_OPEN_MD").is_some() {
                let md = ws.home.join("note.md");
                std::fs::write(&md, "# Probe\n\nplain markdown\n").expect("write md");
                vec![("RIGHTKIT_VIEWRIGHT_QA_OPEN".into(), md.to_string_lossy().into_owned())]
            } else {
                vec![("RIGHTKIT_VIEWRIGHT_QA_OPEN".into(), doc_path.to_string_lossy().into_owned())]
            },
            startup_timeout: Duration::from_secs(120),
            label: "ViewRight".into(),
        };
        // Home and every folder the app resolves (database, logs, WebView profile) stay in the QA home.
        let mut spec = spec;
        spec.env.push(("RIGHTKIT_VIEWRIGHT_QA_HOME".into(), ws.home.to_string_lossy().into_owned()));
        spec.env.push(("RIGHTKIT_VIEWRIGHT_QA_DATA_DIR".into(), ws.home.join("qa-data").to_string_lossy().into_owned()));
        let ctl = control::launch(&spec, &ws, sc.tracker()).expect("launch viewright (qa-native build?)");
        let _ = ctl.eval(ERROR_RECORDER);
        // Tall enough to show all of page 1 at fit-width, so every planned point is on screen.
        if std::env::var_os("VIEWRIGHT_QA_NO_VIEWPORT").is_none() {
            let _ = ctl.set_viewport(1440, 2400);
        }
        if std::env::var_os("VIEWRIGHT_QA_TRACE").is_some() {
            // Window metrics and frame timing while the page still answers (before the gate).
            let _ = ctl.wait_eval("return !!document.querySelector('[data-vr-content-plane]') || !!document.querySelector('.rk-legal-gate')", Duration::from_secs(60));
            let _ = ctl.eval("window.__qaRaf = -2; const t = performance.now(); requestAnimationFrame(() => { window.__qaRaf = performance.now() - t; }); let n = 0; const t0 = performance.now(); const tick = () => { n += 1; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else window.__qaFps = n; }; requestAnimationFrame(tick); return true");
            std::thread::sleep(Duration::from_secs(2));
            let m = ctl.eval("const p = document.querySelector('[data-vr-content-plane]') || document.querySelector('.rk-legal-gate'); return JSON.stringify({w: innerWidth, h: innerHeight, ow: outerWidth, oh: outerHeight, dpr: devicePixelRatio, vis: document.visibilityState, hidden: document.hidden, focus: document.hasFocus(), rafMs: window.__qaRaf, framesIn1s: window.__qaFps ?? null, plane: p ? [p.clientWidth, p.clientHeight] : null})");
            eprintln!("TRACE pre-gate: {}", m.map(|v| v.to_string()).unwrap_or_else(|e| format!("ERR {}", e.0)));
            // Count ResizeObserver callbacks, window resizes, animation frames and DOM mutations so a
            // layout loop shows up in the last evals that still answer after the document mounts.
            let _ = ctl.eval("if (!window.__qaStat) { const st = window.__qaStat = {ro: 0, roSizes: [], resize: 0, raf: 0, mut: 0, long: 0}; const RO = window.ResizeObserver; window.ResizeObserver = class extends RO { constructor(cb) { super((entries, obs) => { st.ro += entries.length; for (const e of entries) { const r = e.target.getBoundingClientRect(); st.roSizes.push((e.target.className || e.target.tagName).toString().slice(0, 28) + ':' + r.width.toFixed(2) + 'x' + r.height.toFixed(2)); if (st.roSizes.length > 16) st.roSizes.shift(); } cb(entries, obs); }); } }; addEventListener('resize', () => { st.resize += 1; }); const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf((t) => { st.raf += 1; cb(t); }); new MutationObserver((records) => { st.mut += records.length; }).observe(document.documentElement, {subtree: true, childList: true, attributes: true}); try { new PerformanceObserver((list) => { st.long += list.getEntries().length; }).observe({entryTypes: ['longtask']}); } catch (e) {} } return true");
        }
        accept_legal_gate(&ctl, &ws, sc);
        if std::env::var_os("VIEWRIGHT_QA_TRACE").is_some() {
            for i in 0..12 {
                let stat = ctl.eval("return JSON.stringify({t: Math.round(performance.now()), tab: !!document.querySelector('[data-vr-tab-path]'), s: window.__qaStat})");
                eprintln!("STAT {i}: {}", stat.map(|v| v.to_string()).unwrap_or_else(|e| format!("ERR {}", e.0)));
                std::thread::sleep(Duration::from_millis(150));
            }
            for i in 0..20 {
                let probe = ctl.eval("return JSON.stringify({t: Math.round(performance.now()), tab: document.querySelector('[data-vr-tab-path][aria-selected=\"true\"]')?.getAttribute('data-vr-tab-path') ?? null, pages: document.querySelectorAll('[data-page]').length, canvases: document.querySelectorAll('canvas').length, errors: (window.__qaErrors || []).slice(-3), alert: document.querySelector('[role=\"alert\"],[role=\"alertdialog\"]')?.textContent?.slice(0, 160) ?? null, hidden: document.hidden, vis: document.visibilityState, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, focus: document.hasFocus(), plane: (() => { const p = document.querySelector('[data-vr-content-plane]'); return p ? [p.clientWidth, p.clientHeight] : null; })()})");
                eprintln!("TRACE {i}: {}", probe.map(|v| v.to_string()).unwrap_or_else(|e| format!("ERR {}", e.0)));
                std::thread::sleep(Duration::from_secs(3));
            }
        }

        ctl.wait_eval(
            "return document.querySelector('[data-page=\"1\"] canvas')?.width > 0 && document.querySelector('[data-page=\"1\"]').clientWidth > 400",
            Duration::from_secs(60),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "PDF page 1 painted", &e.0));
        // The page slot must be full size before island coordinates mean anything.
        let _ = ctl.eval("document.querySelector('[data-page=\"1\"]').scrollIntoView({block: 'start'}); return true");

        // c. Enter text edit mode (toolbar button), then edit one existing word.
        ctl.click_selector("[aria-label=\"Edit PDF text\"]").unwrap_or_else(|e| fail(&ctl, &ws, sc, "click Edit PDF text", &e.0));
        ctl.wait_eval(
            "return document.querySelector('[aria-label=\"Edit PDF text\"]')?.getAttribute('aria-pressed') === 'true'",
            Duration::from_secs(10),
        )
        .unwrap_or_else(|e| fail(&ctl, &ws, sc, "edit mode active", &e.0));

        let mut edited: Option<(String, String)> = None; // (original island text, new island text)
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
                // Not editable here (or a click on empty space opened an add-text draft): back out and try the next.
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
                // The draft is not the island the plan was made for: leave it alone.
                let _ = ctl.key("escape");
                continue;
            }
            // Select the draft's text so typing replaces it. A synthetic Cmd/Ctrl+A is a menu key
            // equivalent, not an editing command, in a hidden webview, so set the selection directly;
            // the replacement itself is still typed.
            ctl.eval(&format!(
                "return (() => {{ const e = document.querySelector('{EDITOR}'); e.focus(); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return s.toString().length; }})()"
            ))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "select all in editor", &e.0));
            ctl.type_text(new_text).unwrap_or_else(|e| fail(&ctl, &ws, sc, "type replacement", &e.0));
            ctl.wait_eval(&editor_text_is(new_text), Duration::from_secs(15))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "editor shows replaced text", &e.0));
            ctl.key("enter").unwrap_or_else(|e| fail(&ctl, &ws, sc, "commit replacement", &e.0));
            sc.note(format!("replaced island text {draft_text:?} with {new_text:?}"));
            edited = Some((draft_text, new_text.clone()));
            break;
        }
        let Some((original_island, new_island)) = edited else {
            fail(&ctl, &ws, sc, "replace a word", "none of the first 6 editable islands opened an inline editor");
        };
        ctl.wait_eval(&format!("return document.querySelector('{EDITOR}') === null && {DIRTY}"), Duration::from_secs(20))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "replacement committed (editor closed, tab dirty)", &e.0));

        // c. Add one text block in empty space.
        let mut added = false;
        for chunk in empty.chunks(40) {
            let Ok(point) = ctl.eval(&screen_points_js(chunk, media)) else { break };
            let (Some(x), Some(y)) = (point.get(0).and_then(Value::as_f64), point.get(1).and_then(Value::as_f64)) else { continue };
            ctl.click(x, y, "left", 1).unwrap_or_else(|e| fail(&ctl, &ws, sc, "click empty space", &e.0));
            // A click that lands while the page repaints after the replacement opens nothing; try
            // the next empty point instead of failing on the first, as step b does for islands.
            if ctl
                .wait_eval(
                    &format!("return document.querySelector('{EDITOR}[data-draft-kind=\"addText\"]') !== null"),
                    Duration::from_secs(10),
                )
                .is_err()
            {
                sc.note(format!("click at ({x:.0}, {y:.0}) opened no add-text editor; trying the next empty point"));
                continue;
            }
            ctl.type_text(ADDED_TEXT).unwrap_or_else(|e| fail(&ctl, &ws, sc, "type added text", &e.0));
            ctl.wait_eval(&editor_text_is(ADDED_TEXT), Duration::from_secs(15))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "editor shows added text", &e.0));
            ctl.key("enter").unwrap_or_else(|e| fail(&ctl, &ws, sc, "commit added text", &e.0));
            added = true;
            break;
        }
        if !added {
            fail(&ctl, &ws, sc, "add text", "no empty point in the viewport opened an add-text editor");
        }
        ctl.wait_eval(&format!("return document.querySelector('{EDITOR}') === null"), Duration::from_secs(20))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "added text committed", &e.0));

        // d. Save with the app's own shortcut, then wait for the file to change and the tab to go clean.
        ctl.key(&format!("{MOD}+s")).unwrap_or_else(|e| fail(&ctl, &ws, sc, "save shortcut", &e.0));
        let deadline = std::time::Instant::now() + Duration::from_secs(90);
        let saved = loop {
            let now = std::fs::read(&doc_path).expect("read saved PDF");
            if sha256_hex(&now) != source_sha {
                break now;
            }
            if std::time::Instant::now() > deadline {
                fail(&ctl, &ws, sc, "file on disk changes after save", "the PDF bytes never changed within 90s");
            }
            std::thread::sleep(Duration::from_millis(250));
        };
        ctl.wait_eval(&format!("return !({DIRTY})"), Duration::from_secs(60))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "document clean after save", &e.0));
        if visual_enabled() {
            let shot = sc.dir().join("pdf-edit-after-save.png");
            ctl.screenshot_to(&shot).unwrap_or_else(|e| fail(&ctl, &ws, sc, "screenshot after save", &e.0));
            sc.keep("after-save", &shot);
        }

        // e. Assert on the file on disk, not on the UI.
        assert!(saved.starts_with(b"%PDF"), "saved file does not start with %PDF");
        assert_ne!(sha256_hex(&saved), source_sha, "saved file is byte-identical to the source");
        let graph = rightkit_pdf::inspect::page_graph_from_bytes(&saved, 1).expect("saved PDF page 1 inspects");
        let joined = graph.islands.iter().map(|i| i.text.as_str()).collect::<Vec<_>>().join("\n");
        sc.note(format!("saved page 1 text: {joined}"));
        assert!(joined.contains(ADDED_TEXT), "saved page 1 lacks {ADDED_TEXT:?}");
        assert!(joined.contains(&new_island), "saved page 1 lacks the replaced island text {new_island:?}");
        assert!(!joined.contains(&original_island), "saved page 1 still has the original island text {original_island:?}");

        let mut ctl = ctl;
        let _ = ctl.stop();
    });
}

#[test]
fn pdf_text_edit_saves_through_the_real_engine() {
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    pdf_edit(&h);
}
