//! Real-app QA of DOCX find on the paged surface, DOCX regex find, and DOCX Copy as Markdown (issues
//! #231, #91 and #114, DOCX parts; the DOCX save of #246). Each journey launches the `qa-native`
//! ViewRight hidden with a DOCX generated at test time (stored-method ZIP, no zip crate, as in
//! tests/formats.rs and tests/docx_ink.rs) and drives the app's own controls: Ctrl/Cmd+F and the find bar
//! (FindBar.tsx: the query, Next match, Regex, Replace, Replace current match, Replace all, Close find),
//! Ctrl/Cmd+S, Ctrl/Cmd+W, the sidebar, and the command palette (Ctrl/Cmd+Shift+P, "Copy as Markdown").
//!
//! Outcomes are read from what the user sees (the find status line, the highlight overlays painted over
//! the pages, the palette and its toast, the text of the reopened pages) and from the bytes on disk. The
//! saved DOCX is reopened in ViewRight, not in Microsoft Word: the Word check of #231 stays manual.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).
//!
//! The Copy as Markdown journey writes the system clipboard (pbcopy on macOS, clip on Windows) with a
//! sentinel first, and reads it back (pbpaste, or Get-Clipboard on Windows) after the copy.

#![cfg(any(target_os = "macos", windows))]

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "docx_find_save",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), find: document.querySelector('[role="search"][aria-label="Find in document"] [role="status"]')?.textContent ?? null, palette: !!document.querySelector('[role="dialog"][aria-label="Command palette"]'), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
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

/// Sidebar rows live under the expanded sidebar (`SidebarExpandedPanel.tsx`), as in tests/formats.rs.
const TREE_ROWS: &str = "aside [role=\"treeitem\"][data-vr-tree-path]";
/// The DOCX pane's painted pages (`PagedEditor.tsx`, layout output only; the hidden ProseMirror is not in it).
const DOCX_PAGES: &str = "[data-vr-pane-state=\"active\"] .paged-editor__pages";
/// The painted pages' text of the active DOCX pane, as a JS expression.
const PAGE_TEXT: &str = "(document.querySelector('[data-vr-pane-state=\"active\"] .paged-editor__pages')?.textContent ?? '')";
/// Highlights are painted by the paged editor's decoration overlay (`DecorationLayer.tsx`), one div per
/// line-wrap rect, carrying the class from `docxFind.ts` (`vr-docx-search-active` / `vr-docx-search-match`).
const OVERLAY: &str = "[data-vr-pane-state=\"active\"] .paged-editor__decoration-overlay";
const FIND: &str = "[role=\"search\"][aria-label=\"Find in document\"]";
const FIND_STATUS: &str = "[role=\"search\"][aria-label=\"Find in document\"] [role=\"status\"]";
const FIND_INPUT: &str = "[aria-label=\"Find text\"]";
const REPLACE_WITH: &str = "[aria-label=\"Replace with\"]";
const REGEX_TOGGLE: &str = "button[aria-label=\"Regex\"]";
const PALETTE: &str = "[role=\"dialog\"][aria-label=\"Command palette\"]";
const PALETTE_INPUT: &str = "[role=\"combobox\"][aria-label=\"Search files and commands\"]";
const COPY_OPTION: &str = "[role=\"option\"][data-command=\"cmd:copy-as-markdown\"]";
const DIRTY: &str = "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";
const SENTINEL: &str = "VRQA-clipboard-sentinel-7c1e";
const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

/// JS (a function body) that is truthy once the Find bar's status line is exactly `status`.
fn status_is(status: &str) -> String {
    format!(
        "return document.querySelector('{FIND_STATUS}')?.textContent === {}",
        json!(status)
    )
}

/// JS expression: how many times `word` occurs in the painted pages of the active DOCX pane is `n`.
fn count_expr(word: &str, n: usize) -> String {
    format!("{PAGE_TEXT}.split({}).length - 1 === {n}", json!(word))
}

/// JS (a function body) that is truthy once the painted pages contain `text`.
fn pages_include(text: &str) -> String {
    format!("return {PAGE_TEXT}.includes({})", json!(text))
}

/// JS (a function body) that is truthy once the overlay holds exactly one active highlight and
/// `total` highlights in all, each with a box and a background that is not transparent.
fn highlights_ready(total: usize) -> String {
    format!(
        "return (() => {{ const o = document.querySelector('{OVERLAY}'); if (!o) return false; \
         const active = o.querySelectorAll('.vr-docx-search-active'); \
         const all = o.querySelectorAll('.vr-docx-search-active, .vr-docx-search-match'); \
         if (active.length !== 1 || all.length !== {total}) return false; \
         const r = active[0].getBoundingClientRect(); const bg = getComputedStyle(active[0]).backgroundColor; \
         return r.width > 0 && r.height > 0 && bg !== '' && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)'; }})()"
    )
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

/// A ZIP of STORED (method 0) entries in the order given, each local header carrying its real CRC and
/// sizes, then the central directory and end record. Names are ASCII, so the UTF-8 flag stays 0.
fn stored_zip(parts: &[(&str, String)]) -> Vec<u8> {
    const DOS_DATE: u16 = 0x0021; // 1980-01-01, time 0
    let mut zip: Vec<u8> = Vec::new();
    let mut central: Vec<u8> = Vec::new();
    for (name, body) in parts {
        let data = body.as_bytes();
        let (crc, size, offset) = (crc32(data), data.len() as u32, zip.len() as u32);
        let name = name.as_bytes();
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
    zip.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    zip.extend_from_slice(&[0u8; 4]); // this disk, disk with the central directory
    zip.extend_from_slice(&(parts.len() as u16).to_le_bytes());
    zip.extend_from_slice(&(parts.len() as u16).to_le_bytes());
    zip.extend_from_slice(&cd_size.to_le_bytes());
    zip.extend_from_slice(&cd_offset.to_le_bytes());
    zip.extend_from_slice(&0u16.to_le_bytes()); // comment length
    zip
}

/// One run of text, bold when asked.
fn docx_run(text: &str, bold: bool) -> String {
    let props = if bold { "<w:rPr><w:b/></w:rPr>" } else { "" };
    format!("<w:r>{props}<w:t xml:space=\"preserve\">{text}</w:t></w:r>")
}

/// One paragraph of runs, with an optional paragraph style id (`Heading1` is defined in `styles.xml`).
fn docx_para(style: Option<&str>, runs: &[String]) -> String {
    let props = style
        .map(|s| format!("<w:pPr><w:pStyle w:val=\"{s}\"/></w:pPr>"))
        .unwrap_or_default();
    format!("<w:p>{props}{}</w:p>", runs.concat())
}

/// A minimal Letter-size DOCX with a Normal and a Heading1 style around `body`.
fn docx_package(body: &str) -> Vec<u8> {
    let decl = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    let sect = "<w:sectPr><w:pgSz w:w=\"12240\" w:h=\"15840\"/><w:pgMar w:top=\"1440\" w:right=\"1440\" w:bottom=\"1440\" w:left=\"1440\" w:header=\"708\" w:footer=\"708\" w:gutter=\"0\"/></w:sectPr>";
    let parts: [(&str, String); 5] = [
        (
            "[Content_Types].xml",
            format!("{decl}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/></Types>"),
        ),
        (
            "_rels/.rels",
            format!("{decl}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>"),
        ),
        (
            "word/_rels/document.xml.rels",
            format!("{decl}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>"),
        ),
        (
            "word/styles.xml",
            format!("{decl}<w:styles xmlns:w=\"{W}\"><w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/></w:style><w:style w:type=\"paragraph\" w:styleId=\"Heading1\"><w:name w:val=\"heading 1\"/><w:basedOn w:val=\"Normal\"/></w:style></w:styles>"),
        ),
        (
            "word/document.xml",
            format!("{decl}<w:document xmlns:w=\"{W}\"><w:body>{body}{sect}</w:body></w:document>"),
        ),
    ];
    stored_zip(&parts)
}

/// Find and replace fixture: three "Alpha" matches over two paragraphs, under a heading.
fn ledger_body() -> String {
    [
        docx_para(Some("Heading1"), &[docx_run("Ledger Summary", false)]),
        docx_para(
            None,
            &[docx_run("Alpha invoice line one. Alpha total due.", false)],
        ),
        docx_para(None, &[docx_run("Beta section cites Alpha again.", false)]),
    ]
    .concat()
}

/// Regex fixture: three "Ref-<digits>" matches, none of them literal "Ref-[0-9]+".
fn regex_body() -> String {
    [
        docx_para(None, &[docx_run("Order Ref-1001 shipped.", false)]),
        docx_para(
            None,
            &[docx_run("Orders Ref-1002 and Ref-1003 followed.", false)],
        ),
    ]
    .concat()
}

/// Copy fixture: a heading, a bold run followed by plain text, and a plain paragraph.
fn copy_body() -> String {
    [
        docx_para(Some("Heading1"), &[docx_run("Quarterly Report", false)]),
        docx_para(
            None,
            &[docx_run("Total due", true), docx_run(" 4200 units", false)],
        ),
        docx_para(
            None,
            &[docx_run("Plain body text for the copy check.", false)],
        ),
    ]
    .concat()
}

/// Waits for `js` with a deadline; the failure names `what`.
fn wait_or_fail(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, js: &str, secs: u64, what: &str) {
    ctl.wait_eval(js, Duration::from_secs(secs))
        .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
}

/// Presses `chord` until `done_js` is truthy, at most three presses: the first key into a hidden
/// webview can be spent on activating the surface.
fn press_until(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    chord: &str,
    done_js: &str,
    what: &str,
) {
    for _ in 0..3 {
        ctl.key(chord)
            .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
        if ctl.wait_eval(done_js, Duration::from_secs(6)).is_ok() {
            return;
        }
    }
    fail(
        ctl,
        ws,
        sc,
        what,
        &format!("{chord} never reached the expected state after three presses"),
    );
}

/// Sets an `<input>` through the native setter and an input event, as a user edit does (see common).
fn set_input(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    selector: &str,
    value: &str,
    what: &str,
) {
    let done = ctl
        .eval(&qa_set_input_js(selector, value))
        .unwrap_or_else(|e| fail(ctl, ws, sc, what, &e.0));
    if done != json!(true) {
        fail(ctl, ws, sc, what, &format!("no element matches {selector}"));
    }
}

/// Fails if any alert is visible: an error toast (role="alert") or a crashed-view card.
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

/// Polls the file on disk until it is a ZIP package different from `original`, and returns its bytes.
fn wait_saved_package(
    ctl: &Control,
    ws: &QaWorkspace,
    sc: &Scenario,
    path: &Path,
    original: &[u8],
) -> Vec<u8> {
    let deadline = Instant::now() + Duration::from_secs(90);
    loop {
        if let Ok(bytes) = std::fs::read(path) {
            let is_zip = bytes.starts_with(&[0x50, 0x4b, 0x03, 0x04])
                && bytes.windows(4).any(|w| w == [0x50, 0x4b, 0x05, 0x06]);
            if is_zip && bytes != original {
                return bytes;
            }
        }
        if Instant::now() > deadline {
            fail(
                ctl,
                ws,
                sc,
                "saved DOCX on disk",
                &format!(
                    "{} never became a changed ZIP package within 90s",
                    path.display()
                ),
            );
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// An atomic save leaves no temporary sibling behind: rightkit-fs names them `.<name>.rktmp-...`.
fn assert_no_temp_residue(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, dir: &Path) {
    let entries = std::fs::read_dir(dir).unwrap_or_else(|e| {
        fail(
            ctl,
            ws,
            sc,
            "list the docs folder after save",
            &e.to_string(),
        )
    });
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.contains(".rktmp-") || name.ends_with(".tmp") {
            fail(
                ctl,
                ws,
                sc,
                "no temporary file left beside the saved DOCX",
                &name,
            );
        }
    }
}

#[cfg(target_os = "macos")]
fn clipboard_write(text: &str) -> std::io::Result<()> {
    let mut cmd = Command::new("pbcopy");
    finish_clipboard_write(&mut cmd, text)
}

#[cfg(windows)]
fn clipboard_write(text: &str) -> std::io::Result<()> {
    let mut cmd = Command::new("clip");
    finish_clipboard_write(&mut cmd, text)
}

fn finish_clipboard_write(cmd: &mut Command, text: &str) -> std::io::Result<()> {
    let mut child = cmd.stdin(Stdio::piped()).spawn()?;
    child
        .stdin
        .take()
        .ok_or_else(|| std::io::Error::other("no stdin pipe"))?
        .write_all(text.as_bytes())?;
    let status = child.wait()?;
    if status.success() {
        Ok(())
    } else {
        Err(std::io::Error::other(format!(
            "clipboard writer exited with {status}"
        )))
    }
}

#[cfg(target_os = "macos")]
fn clipboard_read() -> std::io::Result<String> {
    let out = Command::new("pbpaste").output()?;
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(windows)]
fn clipboard_read() -> std::io::Result<String> {
    let out = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-Clipboard -Raw",
        ])
        .output()?;
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Find, Replace current match, Replace all, then save, and reopen with the change in place.
fn find_replace_save(h: &Harness) {
    h.scenario(
        "DOCX find, replace and replace all on the paged surface, saved and reopened with the change",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let docx_path = docs.join("ledger.docx");
            let original = docx_package(&ledger_body());
            std::fs::write(&docx_path, &original).expect("write ledger.docx");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &docx_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/ledger.docx"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "ledger.docx tab selected", &e.0));
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &format!(
                    "return !!document.querySelector({})",
                    json!(format!("{DOCX_PAGES} .layout-page"))
                ),
                90,
                "DOCX pages laid out",
            );
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &pages_include("Alpha invoice line one"),
                60,
                "DOCX text painted on the page",
            );

            // a. Ctrl/Cmd+F opens the find bar; "Alpha" finds three matches, the first active.
            let bar_open = format!("return !!document.querySelector({})", json!(FIND));
            press_until(&ctl, &ws, sc, &format!("{MOD}+f"), &bar_open, "Find bar opens");
            set_input(&ctl, &ws, sc, FIND_INPUT, "Alpha", "type the find query");
            wait_or_fail(&ctl, &ws, sc, &status_is("Match 1 of 3"), 30, "find reports Match 1 of 3 for Alpha");
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &highlights_ready(3),
                30,
                "three highlights painted on the paged surface, one of them active",
            );

            // b. Next match moves the active highlight to the second match.
            ctl.click_until(
                "button[aria-label=\"Next match\"]",
                &status_is("Match 2 of 3"),
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Next match reaches Match 2 of 3", &e.0));

            // c. Replace current match: the second "Alpha" becomes "Gamma", the other two stay.
            ctl.click_until(
                "button[title=\"Show replace field\"]",
                "return !!document.querySelector('[data-vr-find-replace-row]')",
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "replace field shown", &e.0));
            set_input(&ctl, &ws, sc, REPLACE_WITH, "Gamma", "type the replacement");
            ctl.click_until(
                "button[title=\"Replace current match\"]",
                &format!(
                    "return {} && {}",
                    count_expr("Alpha", 2),
                    count_expr("Gamma", 1)
                ),
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Replace current match changes only the active match", &e.0));

            // d. Replace all: no "Alpha" is left, three "Gamma" are painted, and the find reports no matches.
            ctl.click_until(
                "button[title=\"Replace all matches\"]",
                &format!(
                    "return {} && {} && document.querySelector('{FIND_STATUS}')?.textContent === \"No matches\"",
                    count_expr("Alpha", 0),
                    count_expr("Gamma", 3)
                ),
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Replace all changes every match", &e.0));
            ctl.click_until(
                "button[title=\"Close find\"]",
                &format!("return !document.querySelector({})", json!(FIND)),
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Close find hides the bar", &e.0));
            assert_no_alert(&ctl, &ws, sc, "replacements");

            // e. Save with the shortcut: a changed ZIP package lands on disk, the tab is clean, and no
            // temporary sibling is left behind (atomic write evidence from outside the app).
            ctl.key(&format!("{MOD}+s"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "save shortcut", &e.0));
            let saved = wait_saved_package(&ctl, &ws, sc, &docx_path, &original);
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &format!("return !({DIRTY})"),
                30,
                "tab clean after save",
            );
            assert_no_temp_residue(&ctl, &ws, sc, &docs);
            assert_no_alert(&ctl, &ws, sc, "docx save");

            // f. Reopen: close the tab, open the saved file from the sidebar, and read the painted text.
            ctl.key(&format!("{MOD}+w"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "close tab shortcut", &e.0));
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                "return !document.querySelector('[data-vr-tab-path$=\"/docs/ledger.docx\"]')",
                30,
                "tab closed before reopen",
            );
            open_from_sidebar(&ctl, &ws, sc, "ledger.docx");
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &format!(
                    "return !!document.querySelector({})",
                    json!(format!("{DOCX_PAGES} .layout-page"))
                ),
                90,
                "reopened DOCX pages laid out",
            );
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &pages_include("Gamma invoice line one. Gamma total due."),
                60,
                "reopened DOCX shows the saved replacements",
            );
            let page_text = ctl
                .eval(&format!("return {PAGE_TEXT}"))
                .unwrap_or_else(|e| fail(&ctl, &ws, sc, "read reopened page text", &e.0));
            let page_text = page_text.as_str().unwrap_or_default().to_string();
            if page_text.contains("Alpha") {
                fail(&ctl, &ws, sc, "no Alpha left after reopen", &format!("{page_text:?}"));
            }
            for expected in [
                "Ledger Summary",
                "Gamma invoice line one. Gamma total due.",
                "Beta section cites Gamma again.",
            ] {
                if !page_text.contains(expected) {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "reopened DOCX keeps the rest of the file",
                        &format!("missing {expected:?} in {page_text:?}"),
                    );
                }
            }
            assert_no_alert(&ctl, &ws, sc, "docx reopen");
            sc.note(format!(
                "saved DOCX {} bytes; reopened page text {page_text:?}",
                saved.len()
            ));

            let _ = ctl.stop();
        },
    )
    .require_ran();
}

/// Regex find on the DOCX paged surface: literal search finds nothing, Regex on finds the three
/// matches with highlights, and an unbalanced pattern is reported. Find never changes the file.
fn regex_find(h: &Harness) {
    h.scenario(
        "DOCX regex find on the paged surface: pattern matches with Regex on, not with it off, invalid is reported",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let docx_path = docs.join("orders.docx");
            let original = docx_package(&regex_body());
            std::fs::write(&docx_path, &original).expect("write orders.docx");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &docx_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/orders.docx"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "orders.docx tab selected", &e.0));
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &pages_include("Order Ref-1001 shipped."),
                90,
                "DOCX text painted on the page",
            );

            let bar_open = format!("return !!document.querySelector({})", json!(FIND));
            press_until(&ctl, &ws, sc, &format!("{MOD}+f"), &bar_open, "Find bar opens");
            set_input(&ctl, &ws, sc, FIND_INPUT, "Ref-[0-9]+", "type the regex pattern");

            // a. Regex is off by default: the pattern is searched literally and matches nothing.
            wait_or_fail(&ctl, &ws, sc, &status_is("No matches"), 30, "regex off finds no matches for the pattern");

            // b. Regex on: the pattern finds three matches, painted on the paged surface.
            ctl.click_until(
                REGEX_TOGGLE,
                "return document.querySelector('button[aria-label=\"Regex\"]')?.getAttribute('aria-pressed') === 'true'",
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Regex toggle pressed", &e.0));
            wait_or_fail(&ctl, &ws, sc, &status_is("Match 1 of 3"), 30, "regex on finds Match 1 of 3");
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &highlights_ready(3),
                30,
                "three regex highlights painted on the paged surface, one of them active",
            );

            // c. An unbalanced pattern is reported, not treated as no match.
            set_input(&ctl, &ws, sc, FIND_INPUT, "(Ref", "type the invalid pattern");
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &status_is("Invalid regular expression"),
                30,
                "invalid pattern reports Invalid regular expression",
            );

            // d. Finding never modifies the package on disk.
            let after = std::fs::read(&docx_path).expect("re-read orders.docx");
            if after != original {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "orders.docx unchanged on disk after finding",
                    &format!("{} bytes before, {} after", original.len(), after.len()),
                );
            }
            assert_no_alert(&ctl, &ws, sc, "regex find");

            let _ = ctl.stop();
        },
    )
    .require_ran();
}

/// Copy as Markdown on a DOCX from the command palette: the converted Markdown reaches the clipboard.
fn copy_as_markdown(h: &Harness) {
    h.scenario(
        "DOCX Copy as Markdown from the command palette puts the converted Markdown on the clipboard",
        "fast",
        &[PLATFORM],
        |sc| {
            if let Err(e) = clipboard_write(SENTINEL) {
                panic!("set the clipboard sentinel before the copy: {e}");
            }
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let docx_path = docs.join("report.docx");
            std::fs::write(&docx_path, docx_package(&copy_body())).expect("write report.docx");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &docx_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/report.docx"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "report.docx tab selected", &e.0));
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &pages_include("Plain body text for the copy check."),
                90,
                "DOCX text painted on the page",
            );

            // a. Ctrl/Cmd+Shift+P opens the palette; the query narrows it to the copy command.
            let palette_open = format!("return !!document.querySelector({})", json!(PALETTE));
            press_until(
                &ctl,
                &ws,
                sc,
                &format!("{MOD}+shift+p"),
                &palette_open,
                "command palette opens",
            );
            set_input(&ctl, &ws, sc, PALETTE_INPUT, "Copy as Markdown", "type the palette query");
            wait_or_fail(
                &ctl,
                &ws,
                sc,
                &format!("return !!document.querySelector({})", json!(COPY_OPTION)),
                20,
                "Copy as Markdown listed in the palette for a DOCX",
            );

            // b. Running it reports the copy in the app's own toast.
            ctl.click_until(
                COPY_OPTION,
                "return document.body.textContent.includes('Markdown copied')",
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| fail(&ctl, &ws, sc, "Copy as Markdown reports Markdown copied", &e.0));

            // c. The clipboard holds the Markdown: the heading, the bold run and the plain paragraph.
            let deadline = Instant::now() + Duration::from_secs(30);
            let mut clip = String::new();
            loop {
                if let Ok(text) = clipboard_read() {
                    clip = text;
                    if clip.contains("# Quarterly Report") {
                        break;
                    }
                }
                if Instant::now() > deadline {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "copied Markdown reaches the clipboard",
                        &format!("the clipboard never held the heading within 30s; last read {clip:?}"),
                    );
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            for expected in [
                "# Quarterly Report",
                "**Total due** 4200 units",
                "Plain body text for the copy check.",
            ] {
                if !clip.contains(expected) {
                    fail(
                        &ctl,
                        &ws,
                        sc,
                        "copied Markdown holds the document's heading, bold run and text",
                        &format!("missing {expected:?} in {clip:?}"),
                    );
                }
            }
            if clip.contains("<w:") {
                fail(
                    &ctl,
                    &ws,
                    sc,
                    "copied text is Markdown, not package XML",
                    &format!("{clip:?}"),
                );
            }
            assert_no_alert(&ctl, &ws, sc, "copy as Markdown");
            sc.note(format!("clipboard after copy: {clip:?}"));

            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn docx_find_replace_and_save_on_the_paged_surface() {
    viewright_qa::run_journey(find_replace_save);
}

#[test]
fn docx_regex_find_on_the_paged_surface() {
    viewright_qa::run_journey(regex_find);
}

#[test]
#[ignore = "replaces the real clipboard; run it by name on a machine nobody is using"]
fn docx_copy_as_markdown_reaches_the_clipboard() {
    viewright_qa::run_journey(copy_as_markdown);
}
