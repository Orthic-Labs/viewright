//! Real-app QA of the main document formats: launches the debug `qa-native` ViewRight hidden with a
//! Markdown file, edits it in the raw source editor and saves, then opens a plain text file, a PNG and
//! a DOCX and an HTML page from the sidebar. Markdown and text edits are asserted on the FILE ON DISK;
//! the image, DOCX and HTML page are asserted on what the active pane mounted.
//!
//! The DOCX is generated at test time (no tracked fixture, no zip crate): a stored-method ZIP holding
//! the three parts the vendored parser needs (`document.xml` is the only one it requires). It is opened
//! only; the scenario never edits or saves it.
//!
//! This exercises a debug qa-native build, not the installed package. It shares its launch, evidence
//! and Windows workarounds with tests/pdf_edit.rs and tests/shell.rs; read pdf_edit.rs's header for how
//! to run it (`VIEWRIGHT_QA_BIN`, run from the user's login session).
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
/// Command modifier used by the app's shortcuts: Cmd on macOS, Ctrl on Windows.
const MOD: &str = if cfg!(windows) { "ctrl" } else { "cmd" };
/// Sidebar rows live under the expanded sidebar (`SidebarExpandedPanel.tsx` renders the only `aside`
/// with tree items; the collapsed rail has none).
const TREE_ROWS: &str = "aside [role=\"treeitem\"][data-vr-tree-path]";
const TABS: &str = "[role=\"tablist\"] [data-vr-tab-path]";
const ACTIVE_TAB: &str = "[data-vr-tab-path][aria-selected=\"true\"]";
/// The pane of the selected document (`DocumentRouterTable.tsx:204`); warm and cold panes stay mounted.
const ACTIVE: &str = "[data-vr-pane-state=\"active\"]";
const DIRTY: &str = "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";
/// CodeMirror source editor of the active pane (`TxtEditor.tsx` hosts it for .txt and Markdown source).
const CM_CONTENT: &str = "[data-vr-pane-state=\"active\"] .cm-content";
/// The editor's text, one line per `.cm-line`, as a JS expression.
const CM_TEXT: &str = "[...document.querySelectorAll('[data-vr-pane-state=\"active\"] .cm-content .cm-line')].map((e) => e.textContent).join('\\n')";
/// The image viewer's `<img>` (`@rightkit/media-ui` ImageViewerStage.js renders `img.rk-iv-img`).
const IMAGE: &str = "[data-vr-pane-state=\"active\"] img.rk-iv-img";
/// HTML preview frames (`HtmlViewer.tsx:762`, `HtmlDocumentView.tsx:52`).
const HTML_FRAME: &str = "[data-vr-pane-state=\"active\"] iframe[title=\"HTML preview\"], [data-vr-pane-state=\"active\"] iframe[title=\"Interactive HTML preview\"]";

/// The paged editor's page container, mounted by the vendored DocxEditor (`PagedEditor.tsx:712`) once
/// the package parsed and laid out; a parse failure renders "DOCX error" instead (`DocxPane.tsx:310`).
const DOCX_PAGES: &str = "[data-vr-pane-state=\"active\"] .paged-editor__pages";
const DOCX_TEXT: &str = "Docx hello paragraph";
/// The DOCX editing surface is the off-screen ProseMirror host the vendored editor mounts beside the
/// paged layout (`vendor/docx-editor/packages/react/.../HiddenProseMirror.tsx`, class
/// `paged-editor__hidden-pm`). Typing goes through its real input pipeline. This is the selector
/// `src/app/resourceCensusDev.ts` (`dirtyDocxViaEditor`) already uses for a DOCX edit; the paged
/// `.paged-editor__pages` container is layout output and is not editable.
const DOCX_EDITABLE: &str = ".paged-editor__hidden-pm .ProseMirror[contenteditable=\"true\"]";

const MD_ORIGINAL: &str = "# Title\n\nfirst paragraph\n";
const MD_MARKER: &str = "VRQA-markdown-7f3a91";
const MDX_SOURCE: &str = "# MDX preview heading\n\nmdx body paragraph\n";
/// A preview frame served by the native preview protocol: the macOS custom scheme or the WebView2 http form.
const PREVIEW_SRC_OK: &str = "return (() => { const f = document.querySelector('%SEL%'); const s = f?.getAttribute('src') ?? ''; return s.startsWith('viewright-preview://') || s.startsWith('http://viewright-preview.localhost/'); })()";
const TXT_ORIGINAL: &str = "plain note text\n";
const TXT_MARKER: &str = "VRQA-text-2c8d44";
const HTML_SOURCE: &str =
    "<!doctype html><title>t</title><main><h1>Hello page</h1><p>para</p></main>";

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
        .eval("return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), dirty: !!document.querySelector('[data-vr-tab-dirty-indicator]'), alerts: [...document.querySelectorAll('[role=\"alert\"]')].map(a => a.textContent.slice(0, 160)), activePane: document.querySelector('[data-vr-pane-state=\"active\"]')?.getAttribute('data-vr-document-path') ?? null, cmLines: document.querySelectorAll('[data-vr-pane-state=\"active\"] .cm-line').length, gate: !!document.querySelector('.rk-legal-gate')})")
        .map(|v| v.to_string())
        .unwrap_or_default();
    panic!(
        "formats scenario failed at: {what}\n{detail}\nscreenshot: {shot_note}\nstate: {state}\nlast page errors: {errors}\napp log tail:\n{}",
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

/// Opens `docs/<name>` by clicking its sidebar row and waits until its tab is the selected one.
/// The launch already revealed docs/ (the first file lives there), so the sibling rows are mounted.
fn open_from_sidebar(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, name: &str) {
    let suffix = format!("/docs/{name}");
    click_until(
        ctl,
        ws,
        sc,
        &format!("sidebar row {name}"),
        &point_of_js(TREE_ROWS, "data-vr-tree-path", &suffix),
        &active_tab_ends_with(&suffix),
    );
}

/// Fails if any alert is visible: an error toast (`ToastViewport.tsx`, role="alert" for errors only)
/// or a crashed-view card (`ErrorBoundary.tsx:42`).
fn assert_no_alert(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, after: &str) {
    let alerts = ctl
        .eval("return [...document.querySelectorAll('[role=\"alert\"]')].map((a) => a.textContent.trim().slice(0, 160))")
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("read alerts after {after}"), &e.0));
    if alerts.as_array().map(|a| !a.is_empty()).unwrap_or(true) {
        fail(
            ctl,
            ws,
            sc,
            &format!("no error alert after {after}"),
            &format!("alerts: {alerts}"),
        );
    }
}

/// Puts the caret at the very end of the active CodeMirror document by setting the DOM selection
/// (as pdf_edit.rs does for its inline editor: a synthetic Cmd/Ctrl+End is a menu key equivalent in a
/// hidden webview), then types `marker` with real key events and waits for the editor to show it.
fn type_marker_at_end(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, marker: &str) {
    ctl.wait_eval(
        &format!("return !!document.querySelector('{CM_CONTENT}')"),
        Duration::from_secs(30),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("{what}: source editor mounted"), &e.0));
    let caret = format!(
        "return (() => {{ const c = document.querySelector('{CM_CONTENT}'); if (!c) return false; c.focus(); \
         const lines = c.querySelectorAll('.cm-line'); const last = lines[lines.length - 1]; if (!last) return false; \
         const r = document.createRange(); r.selectNodeContents(last); \
         if (last.textContent === '') r.setStart(last, 0); r.collapse(last.textContent === ''); \
         const s = getSelection(); s.removeAllRanges(); s.addRange(r); \
         return document.activeElement === c && c.contains(s.anchorNode); }})()"
    );
    // The editor can re-render while it settles, so set the caret until it reports focus and selection.
    ctl.wait_eval(&caret, Duration::from_secs(15))
        .unwrap_or_else(|e| {
            fail(
                ctl,
                ws,
                sc,
                &format!("{what}: caret at end of document"),
                &e.0,
            )
        });
    ctl.type_text(marker)
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("{what}: type marker"), &e.0));
    ctl.wait_eval(
        &format!("return ({CM_TEXT}).includes({})", json!(marker)),
        Duration::from_secs(15),
    )
    .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("{what}: editor shows marker"), &e.0));
}

/// Saves with the platform shortcut and polls the file on disk (from this process) until it holds
/// `marker`. Returns the contents with line endings normalised to `\n`.
fn save_and_read_back(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    what: &str,
    path: &Path,
    marker: &str,
) -> String {
    ctl.key(&format!("{MOD}+s"))
        .unwrap_or_else(|e| fail(ctl, ws, sc, &format!("{what}: save shortcut"), &e.0));
    let deadline = Instant::now() + Duration::from_secs(90);
    loop {
        // A read can fail transiently on Windows while the app is replacing the file.
        if let Ok(text) = std::fs::read_to_string(path) {
            if text.contains(marker) {
                return text.replace("\r\n", "\n");
            }
        }
        if Instant::now() > deadline {
            fail(
                ctl,
                ws,
                sc,
                &format!("{what}: file on disk gains the marker"),
                &format!("{} never contained {marker:?} within 90s", path.display()),
            );
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &b in bytes {
        crc ^= u32::from(b);
        for _ in 0..8 {
            crc = if crc & 1 == 1 {
                (crc >> 1) ^ 0xedb8_8320
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

/// Writes an 8x8 RGB PNG (stored deflate block, no compression) so no fixture or image crate is needed.
fn tiny_png() -> Vec<u8> {
    fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        let mut body = kind.to_vec();
        body.extend_from_slice(data);
        out.extend_from_slice(&body);
        out.extend_from_slice(&crc32(&body).to_be_bytes());
    }
    const SIZE: u32 = 8;
    // Scanlines: filter byte 0 then SIZE RGB pixels, a diagonal gradient so the image is not blank.
    let mut raw = Vec::new();
    for y in 0..SIZE {
        raw.push(0u8);
        for x in 0..SIZE {
            raw.extend_from_slice(&[(x * 32) as u8, (y * 32) as u8, 160]);
        }
    }
    let (mut a, mut b) = (1u32, 0u32);
    for &byte in &raw {
        a = (a + u32::from(byte)) % 65521;
        b = (b + a) % 65521;
    }
    let mut zlib = vec![0x78, 0x01, 0x01];
    zlib.extend_from_slice(&(raw.len() as u16).to_le_bytes());
    zlib.extend_from_slice(&(!(raw.len() as u16)).to_le_bytes());
    zlib.extend_from_slice(&raw);
    zlib.extend_from_slice(&((b << 16) | a).to_be_bytes());
    let mut ihdr = Vec::new();
    ihdr.extend_from_slice(&SIZE.to_be_bytes());
    ihdr.extend_from_slice(&SIZE.to_be_bytes());
    ihdr.extend_from_slice(&[8, 2, 0, 0, 0]); // 8 bit, truecolor, deflate, no filter, no interlace
    let mut png = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    chunk(&mut png, b"IHDR", &ihdr);
    chunk(&mut png, b"IDAT", &zlib);
    chunk(&mut png, b"IEND", &[]);
    png
}

/// Writes a minimal valid .docx: a ZIP of STORED (method 0) entries in the order given, each with a
/// local header carrying its real CRC and sizes, then the central directory and end record. Names are
/// ASCII, so the UTF-8 flag stays 0.
fn tiny_docx() -> Vec<u8> {
    const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    let parts: [(&str, String); 3] = [
        (
            "[Content_Types].xml",
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>".to_string(),
        ),
        (
            "_rels/.rels",
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>".to_string(),
        ),
        (
            "word/document.xml",
            format!("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:document xmlns:w=\"{W}\"><w:body><w:p><w:r><w:t>{DOCX_TEXT}</w:t></w:r></w:p><w:sectPr><w:pgSz w:w=\"12240\" w:h=\"15840\"/></w:sectPr></w:body></w:document>"),
        ),
    ];
    const DOS_DATE: u16 = 0x0021; // 1980-01-01, time 0
    let mut zip: Vec<u8> = Vec::new();
    let mut central: Vec<u8> = Vec::new();
    for (name, body) in &parts {
        let data = body.as_bytes();
        let (crc, size, offset) = (crc32(data), data.len() as u32, zip.len() as u32);
        let name = name.as_bytes();
        // Local file header.
        zip.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        zip.extend_from_slice(&20u16.to_le_bytes()); // version needed
        zip.extend_from_slice(&0u16.to_le_bytes()); // flags
        zip.extend_from_slice(&0u16.to_le_bytes()); // method: stored
        zip.extend_from_slice(&0u16.to_le_bytes()); // time
        zip.extend_from_slice(&DOS_DATE.to_le_bytes());
        zip.extend_from_slice(&crc.to_le_bytes());
        zip.extend_from_slice(&size.to_le_bytes()); // compressed size
        zip.extend_from_slice(&size.to_le_bytes()); // uncompressed size
        zip.extend_from_slice(&(name.len() as u16).to_le_bytes());
        zip.extend_from_slice(&0u16.to_le_bytes()); // extra length
        zip.extend_from_slice(name);
        zip.extend_from_slice(data);
        // Central directory header for the same entry.
        central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes()); // version made by
        central.extend_from_slice(&20u16.to_le_bytes()); // version needed
        central.extend_from_slice(&0u16.to_le_bytes()); // flags
        central.extend_from_slice(&0u16.to_le_bytes()); // method
        central.extend_from_slice(&0u16.to_le_bytes()); // time
        central.extend_from_slice(&DOS_DATE.to_le_bytes());
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&(name.len() as u16).to_le_bytes());
        central.extend_from_slice(&[0u8; 2]); // extra length
        central.extend_from_slice(&[0u8; 2]); // comment length
        central.extend_from_slice(&[0u8; 2]); // disk number start
        central.extend_from_slice(&[0u8; 2]); // internal attributes
        central.extend_from_slice(&[0u8; 4]); // external attributes
        central.extend_from_slice(&offset.to_le_bytes());
        central.extend_from_slice(name);
    }
    let (cd_offset, cd_size) = (zip.len() as u32, central.len() as u32);
    zip.extend_from_slice(&central);
    // End of central directory record.
    zip.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    zip.extend_from_slice(&[0u8; 4]); // this disk, disk with the central directory
    zip.extend_from_slice(&(parts.len() as u16).to_le_bytes()); // entries on this disk
    zip.extend_from_slice(&(parts.len() as u16).to_le_bytes()); // entries in total
    zip.extend_from_slice(&cd_size.to_le_bytes());
    zip.extend_from_slice(&cd_offset.to_le_bytes());
    zip.extend_from_slice(&0u16.to_le_bytes()); // comment length
    zip
}

fn formats(h: &Harness) {
    h.scenario("main document formats open, edit and save in the real app", "fast", &[PLATFORM], |sc| {
        let ws = fresh_workspace(sc);

        // a. Fixtures. They live inside the QA home, which is also the app's Home location, so the
        // Explorer's Locations tree contains them (rightkit-qa only lets env paths point inside it).
        let docs = ws.home.join("docs");
        std::fs::create_dir_all(&docs).expect("create docs");
        let md_path = docs.join("edit.md");
        let txt_path = docs.join("note.txt");
        std::fs::write(&md_path, MD_ORIGINAL).expect("write edit.md");
        std::fs::write(&txt_path, TXT_ORIGINAL).expect("write note.txt");
        std::fs::write(docs.join("pic.png"), tiny_png()).expect("write pic.png");
        std::fs::write(docs.join("doc.docx"), tiny_docx()).expect("write doc.docx");
        std::fs::write(docs.join("page.html"), HTML_SOURCE).expect("write page.html");
        std::fs::write(docs.join("deck.mdx"), MDX_SOURCE).expect("write deck.mdx");
        let mut verified: Vec<Value> = Vec::new();

        // b. Launch hidden with the Markdown file queued through the debug-only open key (rightkit-qa cannot pass argv).
        refuse_prompting_path("the QA home", &ws.home);
        let spec = LaunchSpec {
            binary: app_binary(),
            mode: Mode::Hidden,
            env: vec![
                ("RIGHTKIT_VIEWRIGHT_QA_OPEN".into(), md_path.to_string_lossy().into_owned()),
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

        // c. Markdown: the launched file is the selected tab; switch to the raw source editor
        // (DocActionBar.tsx:771 aria-label), type a marker line at the end, save, read the file back.
        ctl.wait_eval(&active_tab_ends_with("/docs/edit.md"), Duration::from_secs(90))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "edit.md tab selected", &e.0));
        click_until(
            &ctl,
            &ws,
            sc,
            "Show raw Markdown source",
            &point_of_js("button[aria-label=\"Show raw Markdown source\"]", "aria-label", "Show raw Markdown source"),
            "return document.querySelector('button[aria-label=\"Show raw Markdown source\"]')?.getAttribute('aria-pressed') === 'true'",
        );
        ctl.wait_eval(&format!("return ({CM_TEXT}).includes('first paragraph')"), Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "markdown source editor shows the file text", &e.0));
        type_marker_at_end(&ctl, &ws, sc, "markdown", MD_MARKER);
        let md_saved = save_and_read_back(&ctl, &ws, sc, "markdown", &md_path, MD_MARKER);
        // Everything except the one inserted marker must be byte-for-byte the original.
        let md_rest = md_saved.replacen(MD_MARKER, "", 1);
        if md_rest != MD_ORIGINAL {
            fail(&ctl, &ws, sc, "markdown rest of file unchanged", &format!("expected {MD_ORIGINAL:?} after removing the marker, got {md_rest:?} (saved: {md_saved:?})"));
        }
        let md_clean = ctl.wait_eval(&format!("return !({DIRTY})"), Duration::from_secs(30)).is_ok();
        sc.note(format!("markdown saved: {md_saved:?}; tab clean after save: {md_clean}"));
        assert_no_alert(&ctl, &ws, sc, "markdown save");
        verified.push(json!({"format": "markdown", "file": "docs/edit.md", "tabSelected": true, "sourceEditorEdited": true,
            "savedOnDisk": true, "restOfFileUnchanged": true, "tabCleanAfterSave": md_clean}));

        // d. Plain text: open from the sidebar, its text is shown, type a marker, save, read back.
        open_from_sidebar(&ctl, &ws, sc, "note.txt");
        ctl.wait_eval(&format!("return ({CM_TEXT}).includes('plain note text')"), Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "note.txt text displayed", &e.0));
        type_marker_at_end(&ctl, &ws, sc, "text", TXT_MARKER);
        let txt_saved = save_and_read_back(&ctl, &ws, sc, "text", &txt_path, TXT_MARKER);
        let txt_rest = txt_saved.replacen(TXT_MARKER, "", 1);
        if txt_rest != TXT_ORIGINAL {
            fail(&ctl, &ws, sc, "text rest of file unchanged", &format!("expected {TXT_ORIGINAL:?} after removing the marker, got {txt_rest:?}"));
        }
        let txt_clean = ctl.wait_eval(&format!("return !({DIRTY})"), Duration::from_secs(30)).is_ok();
        sc.note(format!("text saved: {txt_saved:?}; tab clean after save: {txt_clean}"));
        assert_no_alert(&ctl, &ws, sc, "text save");
        verified.push(json!({"format": "text", "file": "docs/note.txt", "tabSelected": true, "textDisplayed": true,
            "savedOnDisk": true, "restOfFileUnchanged": true, "tabCleanAfterSave": txt_clean}));

        // e. Image: the viewer mounts an <img class="rk-iv-img"> in the active pane and it decodes.
        open_from_sidebar(&ctl, &ws, sc, "pic.png");
        let image_ready = format!("return (() => {{ const i = document.querySelector('{IMAGE}'); return !!i && i.complete && i.naturalWidth > 0; }})()");
        ctl.wait_eval(&image_ready, Duration::from_secs(60))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "pic.png image decoded in the active pane", &e.0));
        let natural = ctl
            .eval(&format!("return [document.querySelector('{IMAGE}').naturalWidth, document.querySelector('{IMAGE}').naturalHeight]"))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read image natural size", &e.0));
        sc.note(format!("image natural size: {natural}"));
        assert_no_alert(&ctl, &ws, sc, "image open");
        verified.push(json!({"format": "image", "file": "docs/pic.png", "tabSelected": true, "naturalSize": natural}));

        // f. DOCX: open the generated package; the paged editor mounts in the active pane and shows the
        // paragraph. Opened only, never edited or saved.
        open_from_sidebar(&ctl, &ws, sc, "doc.docx");
        ctl.wait_eval(&format!("return !!document.querySelector('{DOCX_PAGES}')"), Duration::from_secs(90))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "doc.docx paged editor mounted in the active pane", &e.0));
        ctl.wait_eval(&format!("return (document.querySelector('{ACTIVE}')?.textContent ?? '').includes({})", json!(DOCX_TEXT)), Duration::from_secs(60))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "doc.docx paragraph text shown in the active pane", &e.0));
        assert_no_alert(&ctl, &ws, sc, "docx open");
        verified.push(json!({"format": "docx", "file": "docs/doc.docx", "tabSelected": true, "pagedEditorMounted": true,
            "paragraphTextShown": DOCX_TEXT}));

        // f2. DOCX save: type a marker into the paged editor and save with the shortcut. The raw-bytes
        // IPC write must land a valid ZIP package on disk (PK header, end-of-central-directory record,
        // different from the generated original) and leave the tab clean. Replaces the isolated
        // `raw_write_round_trips_bytes_exactly` / write-request unit cases in commands/document_io.rs.
        let docx_path = docs.join("doc.docx");
        let docx_original = std::fs::read(&docx_path).expect("read generated docx");
        let docx_caret = format!(
            "return (() => {{ const e = document.querySelector('{DOCX_EDITABLE}'); if (!e) return false; e.focus(); \
             const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let last = null; while (w.nextNode()) last = w.currentNode; \
             if (!last) return false; const r = document.createRange(); r.setStart(last, last.textContent.length); r.collapse(true); \
             const s = getSelection(); s.removeAllRanges(); s.addRange(r); return e.contains(s.anchorNode); }})()"
        );
        ctl.wait_eval(&docx_caret, Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx: caret at end of paragraph", &e.0));
        ctl.type_text(" DOCXSAVED")
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx: type marker", &e.0));
        ctl.wait_eval(&format!("return (document.querySelector('{ACTIVE}')?.textContent ?? '').includes('DOCXSAVED')"), Duration::from_secs(15))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx: editor shows marker", &e.0));
        ctl.key(&format!("{MOD}+s"))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx: save shortcut", &e.0));
        let docx_deadline = Instant::now() + Duration::from_secs(90);
        let docx_saved = loop {
            if let Ok(bytes) = std::fs::read(&docx_path) {
                if bytes != docx_original && !bytes.is_empty() {
                    break bytes;
                }
            }
            if Instant::now() > docx_deadline {
                fail(&ctl, &ws, sc, "docx: file on disk changes after save", "doc.docx never changed within 90s");
            }
            std::thread::sleep(Duration::from_millis(250));
        };
        let eocd = docx_saved.windows(4).rposition(|w| w == [0x50, 0x4b, 0x05, 0x06]);
        if !docx_saved.starts_with(&[0x50, 0x4b, 0x03, 0x04]) || eocd.is_none() {
            fail(&ctl, &ws, sc, "docx: saved bytes are a ZIP package", &format!("{} bytes, header {:02x?}", docx_saved.len(), &docx_saved[..docx_saved.len().min(4)]));
        }
        ctl.wait_eval(&format!("return !({DIRTY})"), Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx: tab clean after save", &e.0));
        assert_no_alert(&ctl, &ws, sc, "docx save");
        // Required OOXML part names appear verbatim in the local/central ZIP headers (names are ASCII).
        for part in ["[Content_Types].xml", "_rels/.rels", "word/document.xml"] {
            if !docx_saved.windows(part.len()).any(|w| w == part.as_bytes()) {
                fail(&ctl, &ws, sc, "docx: saved package has required OOXML part", part);
            }
        }
        // Reopen: close the tab, open the saved file fresh from the sidebar, and assert the edit is shown.
        ctl.key(&format!("{MOD}+w"))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx: close tab shortcut", &e.0));
        ctl.wait_eval("return !document.querySelector('[data-vr-tab-path$=\"/docs/doc.docx\"]')", Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx: tab closed before reopen", &e.0));
        open_from_sidebar(&ctl, &ws, sc, "doc.docx");
        ctl.wait_eval(&format!("return !!document.querySelector('{DOCX_PAGES}')"), Duration::from_secs(90))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx reopen: paged editor mounted", &e.0));
        ctl.wait_eval(&format!("return (document.querySelector('{ACTIVE}')?.textContent ?? '').includes('DOCXSAVED')"), Duration::from_secs(60))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "docx reopen: saved edit present", &e.0));
        assert_no_alert(&ctl, &ws, sc, "docx reopen");
        verified.push(json!({"format": "docx", "file": "docs/doc.docx", "savedOnDisk": true, "zipPackage": true, "ooxmlParts": true, "reopenedWithEdit": true, "bytes": docx_saved.len(), "tabCleanAfterSave": true}));

        // g. HTML: a preview iframe (safe or interactive) mounts in the active pane.
        open_from_sidebar(&ctl, &ws, sc, "page.html");
        ctl.wait_eval(&format!("return !!document.querySelector({})", json!(HTML_FRAME)), Duration::from_secs(60))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page.html preview iframe mounted", &e.0));
        // Evidence only: the frame's own text, readable when the frame is same origin.
        let frame_text = ctl
            .wait_eval(
                &format!("return (() => {{ try {{ const t = document.querySelector({})?.contentDocument?.body?.textContent ?? ''; return t.includes('Hello page') ? t : null; }} catch (e) {{ return null; }} }})()", json!(HTML_FRAME)),
                Duration::from_secs(20),
            )
            .ok();
        sc.note(format!("html frame text shown: {}", frame_text.is_some()));
        assert_no_alert(&ctl, &ws, sc, "html open");
        // Interactive preview is served by the native preview protocol (replaces previewFrame.test.ts and
        // the preview_protocol round-trip case), and the unmarked folder shows the site-root notice
        // (replaces marker_flag_reflects_marker_presence for the not-found branch).
        ctl.wait_eval(&PREVIEW_SRC_OK.replace("%SEL%", "[data-vr-pane-state=\"active\"] iframe[title=\"Interactive HTML preview\"]"), Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "html preview served from viewright-preview", &e.0));
        ctl.wait_eval("return !!document.querySelector('[data-vr-pane-state=\"active\"] [data-vr-site-root-notice]')", Duration::from_secs(30))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "site-root notice for a folder without a marker", &e.0));

        // MDX: the preview frame is served by the same protocol, compiles without an error card, and nothing alerts.
        open_from_sidebar(&ctl, &ws, sc, "deck.mdx");
        ctl.wait_eval(&PREVIEW_SRC_OK.replace("%SEL%", "[data-vr-pane-state=\"active\"] iframe[title=\"MDX preview\"]"), Duration::from_secs(60))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "mdx preview served from viewright-preview", &e.0));
        std::thread::sleep(Duration::from_secs(2));
        let mdx_err = ctl
            .eval("return !!document.querySelector('[data-vr-mdx-error-card]')")
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read mdx error card", &e.0));
        if mdx_err.as_bool().unwrap_or(true) {
            fail(&ctl, &ws, sc, "mdx preview compiled", "an MDX error card is showing");
        }
        assert_no_alert(&ctl, &ws, sc, "mdx open");
        open_from_sidebar(&ctl, &ws, sc, "page.html");
        verified.push(json!({"format": "html", "file": "docs/page.html", "tabSelected": true, "previewIframeMounted": true,
            "frameTextReadable": frame_text.is_some()}));

        // h. One tab per opened file, the last opened one selected, nothing alerting.
        let tabs = ctl
            .eval(&format!("return [...document.querySelectorAll('{TABS}')].map((t) => t.getAttribute('data-vr-tab-path').replace(/\\\\/g, '/'))"))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read tab strip", &e.0));
        let tabs: Vec<String> = tabs.as_array().cloned().unwrap_or_default().iter().filter_map(|v| v.as_str().map(str::to_string)).collect();
        sc.note(format!("tabs: {tabs:?}"));
        if tabs.len() != 6 {
            fail(&ctl, &ws, sc, "one tab per opened file", &format!("expected 6 tabs, found {tabs:?}"));
        }
        for suffix in ["/docs/edit.md", "/docs/note.txt", "/docs/pic.png", "/docs/doc.docx", "/docs/page.html", "/docs/deck.mdx"] {
            if !tabs.iter().any(|t| t.ends_with(suffix)) {
                fail(&ctl, &ws, sc, "one tab per opened file", &format!("no tab ends with {suffix}; tabs: {tabs:?}"));
            }
        }
        ctl.wait_eval(&active_tab_ends_with("/docs/page.html"), Duration::from_secs(10))
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "page.html still the selected tab", &e.0));
        assert_no_alert(&ctl, &ws, sc, "all formats opened");

        let metrics = json!({
            "docx": "opened from a generated stored-ZIP package; paged editor mounted and paragraph text shown",
            "tabCount": tabs.len(),
            "tabs": tabs,
            "formats": verified,
        });
        let metrics_path = sc.dir().join("formats-metrics.json");
        std::fs::write(&metrics_path, serde_json::to_vec_pretty(&metrics).expect("metrics json")).expect("write metrics");
        sc.keep("formats-metrics", &metrics_path);

        // i. Visual audit evidence only (VIEWRIGHT_QA_VISUAL=1).
        if visual_enabled() {
            let shot = sc.dir().join("formats-final.png");
            ctl.screenshot_to(&shot).unwrap_or_else(|e| fail(&ctl, &ws, sc, "final screenshot", &e.0));
            sc.keep("formats-final", &shot);
        }

        let mut ctl = ctl;
        let _ = ctl.stop();
    });
}

#[test]
fn formats_open_edit_and_save_in_the_real_app() {
    let h = Harness::new("viewright", env!("CARGO_MANIFEST_DIR")).expect("rightkit-qa harness");
    formats(&h);
}
