//! Real-app QA of the shell's text writes on a qa-native build: a text save that the file system
//! refuses must leave the previous file on disk byte for byte, must show an error in the UI, and must
//! keep the unsaved edit in the editor. Once the file is writable again the same save reaches disk.
//!
//! * `refused_text_save_keeps_the_previous_file_and_the_edit` (issue 246, text part). The write is
//!   refused by the file system: on macOS the file is made read-only and so is its folder, so an
//!   in-place write and an atomic temporary-file rename both fail; on Windows the file's read-only
//!   attribute refuses both as well.
//!
//! Covered by other journeys and not repeated here: the successful text, DOCX and image saves read
//! back from disk in tests/formats.rs (issue 246, save path); a 5,000 entry folder keeps the app
//! responsive in tests/shell.rs `shell_stays_responsive_and_drives_sidebar_and_tabs` (issue 219);
//! switching tabs leaves no stale pane in tests/sidebar_tabs.rs (issue 254); the file and image
//! paste from a private board, and the window buttons, in tests/shell.rs (issue 249).
//! Not driven: a text paste. `viewright.stage_board` stages a file URL or the test PNG only, and the
//! general clipboard is never touched by these journeys.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence
//! and Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).
#![cfg(any(target_os = "macos", windows))]

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "shell_files",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), dirty: !!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]'), alerts: [...document.querySelectorAll('[role="alert"],[role="dialog"],[role="alertdialog"]')].map(a => (a.getAttribute('aria-label') ?? a.textContent ?? '').trim().slice(0, 120))})"#,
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
/// CodeMirror source editor of the active pane (`TxtEditor.tsx` hosts it for .txt and Markdown source).
const CM_CONTENT: &str = "[data-vr-pane-state=\"active\"] .cm-content";
const CM_TEXT: &str = "[...document.querySelectorAll('[data-vr-pane-state=\"active\"] .cm-content .cm-line')].map((e) => e.textContent).join('\\n')";
/// The selected tab's dirty indicator (`formats.rs` uses the same selector).
const DIRTY: &str = "!!document.querySelector('[data-vr-tab-path][aria-selected=\"true\"] [data-vr-tab-dirty-indicator]')";
/// Markdown view switch (`DocActionBar.tsx`), as formats.rs clicks it.
const RAW_SOURCE_BUTTON: &str = "button[aria-label=\"Show raw Markdown source\"]";
/// The app's generic error notice (`AppErrorNotice` in document-core `app/chrome.tsx`), which the
/// document saver's failure tail opens.
const ERROR_NOTICE: &str = "[aria-label=\"Something went wrong\"]";
const CLOSE_ERROR: &str = "button[aria-label=\"Close error\"]";
const ORIGINAL: &str = "# Keep\n\nfirst paragraph\n";
const MARKER: &str = "VRQA-refused-3c81d2";

/// Makes `file` refuse writes until dropped, then restores its permissions. On macOS the folder is
/// locked too: an atomic save writes a temporary file beside the target, so an in-place write and a
/// rename over the target both fail. Windows refuses writes to a read-only file.
struct WriteLock {
    file: PathBuf,
    file_perms: std::fs::Permissions,
    dir: PathBuf,
    dir_perms: std::fs::Permissions,
}

impl WriteLock {
    fn engage(file: &Path) -> Self {
        let dir = file.parent().expect("file has a folder").to_path_buf();
        let file_perms = std::fs::metadata(file)
            .expect("file metadata")
            .permissions();
        let dir_perms = std::fs::metadata(&dir)
            .expect("folder metadata")
            .permissions();
        let mut locked = file_perms.clone();
        locked.set_readonly(true);
        std::fs::set_permissions(file, locked).expect("make the file read-only");
        if cfg!(target_os = "macos") {
            let mut locked = dir_perms.clone();
            locked.set_readonly(true);
            std::fs::set_permissions(&dir, locked).expect("make the folder read-only");
        }
        Self {
            file: file.to_path_buf(),
            file_perms,
            dir,
            dir_perms,
        }
    }
}

impl Drop for WriteLock {
    fn drop(&mut self) {
        // Drop cannot return an error and may run while a panic unwinds: report the failure, never panic.
        if let Err(e) = std::fs::set_permissions(&self.dir, self.dir_perms.clone()) {
            eprintln!("restore folder {}: {e}", self.dir.display());
        }
        if let Err(e) = std::fs::set_permissions(&self.file, self.file_perms.clone()) {
            eprintln!("restore file {}: {e}", self.file.display());
        }
    }
}

/// Puts the caret at the very end of the active CodeMirror document by setting the DOM selection
/// (as pdf_edit.rs does for its inline editor: a synthetic Cmd/Ctrl+End is a menu key equivalent in a
/// hidden webview), then types `marker` with real key events and waits for the editor to show it.
fn type_marker_at_end(ctl: &Control, ws: &QaWorkspace, sc: &Scenario, what: &str, marker: &str) {
    start_editing(&FAIL, ctl, ws, sc);
    ctl.wait_eval(
        &format!("return !!document.querySelector('{CM_CONTENT}')"),
        Duration::from_secs(30),
    )
    .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, &format!("{what}: source editor mounted"), &e.0));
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
            FAIL.fail(
                ctl,
                ws,
                sc,
                &format!("{what}: caret at end of document"),
                &e.0,
            )
        });
    ctl.type_text(marker)
        .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, &format!("{what}: type marker"), &e.0));
    ctl.wait_eval(
        &format!("return ({CM_TEXT}).includes({})", json!(marker)),
        Duration::from_secs(15),
    )
    .unwrap_or_else(|e| FAIL.fail(ctl, ws, sc, &format!("{what}: editor shows marker"), &e.0));
}

fn refused_text_save(h: &Harness) {
    h.scenario(
        "a text save the file system refuses keeps the previous file and the edit",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let file = docs.join("keep.md");
            std::fs::write(&file, ORIGINAL).expect("write keep.md");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &file);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/keep.md"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "keep.md tab selected", &e.0));
            ctl.click_until(
                RAW_SOURCE_BUTTON,
                &format!(
                    "return document.querySelector('{RAW_SOURCE_BUTTON}')?.getAttribute('aria-pressed') === 'true'"
                ),
                3,
                Duration::from_secs(8),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "Show raw Markdown source", &e.0));
            ctl.wait_eval(
                &format!("return ({CM_TEXT}).includes('first paragraph')"),
                Duration::from_secs(30),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "source editor shows the file text", &e.0));
            type_marker_at_end(&ctl, &ws, sc, "keep.md", MARKER);

            // Refuse the write, then save with the platform shortcut.
            let lock = WriteLock::engage(&file);
            ctl.key(&format!("{MOD}+s"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "save shortcut", &e.0));
            ctl.wait_eval(
                &format!(
                    "return !!document.querySelector({})",
                    json!(ERROR_NOTICE)
                ),
                Duration::from_secs(30),
            )
            .unwrap_or_else(|e| {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "the refused save shows the error notice",
                    &e.0,
                )
            });

            // The edit is not thrown away and the tab still shows unsaved changes.
            let kept = ctl
                .eval(&format!(
                    "return ({CM_TEXT}).includes({})",
                    json!(MARKER)
                ))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "read the editor after the refused save", &e.0));
            if kept != json!(true) {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "the unsaved edit stays in the editor",
                    &format!("editor no longer holds the marker: {kept}"),
                );
            }
            ctl.wait_eval(&format!("return {DIRTY}"), Duration::from_secs(10))
                .unwrap_or_else(|e| {
                    FAIL.fail(
                        &ctl,
                        &ws,
                        sc,
                        "the tab still shows unsaved changes",
                        &e.0,
                    )
                });

            // The previous file is still there, byte for byte.
            let on_disk = std::fs::read(&file).expect("read keep.md after the refused save");
            if on_disk.as_slice() != ORIGINAL.as_bytes() {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "the previous file is kept byte for byte",
                    &format!("on disk: {:?}", String::from_utf8_lossy(&on_disk)),
                );
            }

            // Dismiss the notice, make the file writable again and save: the same save reaches disk.
            ctl.click_selector(CLOSE_ERROR)
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "close the error notice", &e.0));
            drop(lock);
            ctl.key(&format!("{MOD}+s"))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "save shortcut after unlock", &e.0));
            let deadline = Instant::now() + Duration::from_secs(60);
            loop {
                if let Ok(text) = std::fs::read_to_string(&file) {
                    if text.contains(MARKER) {
                        break;
                    }
                }
                if Instant::now() > deadline {
                    FAIL.fail(
                        &ctl,
                        &ws,
                        sc,
                        "after the file is writable again the save reaches disk",
                        &format!("{} never contained {MARKER:?} within 60s", file.display()),
                    );
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn refused_text_save_keeps_the_previous_file_and_the_edit() {
    viewright_qa::run_journey(refused_text_save);
}
