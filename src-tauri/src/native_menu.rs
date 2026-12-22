//! ViewRight's macOS menu bar, its click routing and its document-command state.
//!
//! Restored app code (rightkit#386, deferred to the later M1 phase): the published
//! `rightkit-tauri-shell` 0.4.0 `menu` module builds only App / Edit / View / Window / Help from
//! plain items. It has no check items, no submenus, no per-item enabled/checked state, no role
//! overrides (Undo, Redo, Quit) and no `rk_shell_set_menu_state`, so the menu stays here exactly as
//! it was before the port (`git show HEAD:src-tauri/src/lib.rs`, lines 98-178 and 490-650).
//!
//! * [`install`] builds the menu and sets it on the app (macOS only; Windows keeps its in-window menus).
//! * [`on_menu_event`] routes a click (`vr-key:` replays a keystroke, `vr-event:` fires a window
//!   event, `vr-cmd:` raises a menu command, Undo/Redo/Quit are app-routed).
//! * [`set_native_menu_state`] enables and ticks the `vr-cmd:` items for the active document.

use crate::logs::note_failure;
use tauri::Manager;

/// Script for a native menu item routed into the web layer, or `None` for other ids.
/// `vr-key:<mods>+<key>` replays that keystroke on the focused element so the existing
/// shortcut handlers (and their focus guards) run; `vr-event:<name>` fires `viewright:<name>`.
fn menu_bridge_script(id: &str) -> Option<String> {
    let safe = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if let Some(name) = id.strip_prefix("vr-cmd:") {
        return safe(name).then(|| {
            format!("window.dispatchEvent(new CustomEvent('viewright:menu-command', {{ detail: '{name}' }}))")
        });
    }
    if let Some(name) = id.strip_prefix("vr-event:") {
        return safe(name).then(|| {
            format!("window.dispatchEvent(new Event('viewright:{name}', {{ cancelable: true }}))")
        });
    }
    let spec = id.strip_prefix("vr-key:")?;
    let mut parts: Vec<&str> = spec.split('+').collect();
    let key = parts.pop()?;
    if key.len() != 1 || !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '\\') {
        return None;
    }
    let mut flags = String::new();
    for modifier in parts {
        match modifier {
            "meta" => flags.push_str("metaKey: true, "),
            "ctrl" => flags.push_str("ctrlKey: true, "),
            "shift" => flags.push_str("shiftKey: true, "),
            "alt" => flags.push_str("altKey: true, "),
            _ => return None,
        }
    }
    let key = if spec.contains("shift") {
        key.to_ascii_uppercase()
    } else {
        // The one key that needs escaping inside the script's string.
        key.replace('\\', "\\\\")
    };
    Some(format!(
        "(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', {{ key: '{key}', {flags}bubbles: true, cancelable: true }}))"
    ))
}

/// Routes a click on one of ViewRight's native menu items. Quit goes through the same
/// Save/Discard/Cancel gate as the titlebar close button; Undo/Redo reach the focused editor
/// (CodeMirror/ProseMirror via a replayed keystroke), a plain text input through native
/// `execCommand`, and otherwise the app-level `viewright:undo` / `viewright:redo` events.
pub fn on_menu_event(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    if event.id().as_ref() == "application-quit" {
        // Closing uses the same Save/Discard/Cancel gate as the titlebar close button.
        if let Some(window) = app.get_webview_window("main") {
            note_failure("menu_quit_failed", window.close());
        }
        return;
    }
    let id = event.id().as_ref();
    if let Some(script) = menu_bridge_script(id) {
        if let Some(window) = app.get_webview_window("main") {
            note_failure("menu_command_not_sent", window.eval(&script));
        }
        return;
    }
    let command = match id {
        "editor-undo" => "undo",
        "editor-redo" => "redo",
        _ => return,
    };
    if let Some(window) = app.get_webview_window("main") {
        let script = format!(
            "(() => {{ let el = document.activeElement; try {{ while (el?.tagName === 'IFRAME' && el.contentDocument?.activeElement) el = el.contentDocument.activeElement; }} catch {{}} const modelEditor = el?.closest('.cm-editor, .ProseMirror'); if (modelEditor) el.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'z', metaKey: true, shiftKey: '{command}' === 'redo', bubbles: true, cancelable: true }})); else if (el?.closest('input, textarea, [contenteditable=\"true\"]')) el.ownerDocument.execCommand('{command}'); else window.dispatchEvent(new Event('viewright:{command}', {{ cancelable: true }})); }})()"
        );
        note_failure("menu_command_not_sent", window.eval(&script));
    }
}

/// Enables and ticks the macOS menu's document commands (`vr-cmd:` items) for the active document;
/// every other document command is disabled. No-op where there is no app menu.
#[tauri::command]
pub fn set_native_menu_state(app: tauri::AppHandle, enabled: Vec<String>, checked: Vec<String>) {
    use tauri::menu::MenuItemKind;
    fn walk<R: tauri::Runtime>(
        items: Vec<MenuItemKind<R>>,
        enabled: &[String],
        checked: &[String],
    ) {
        for item in items {
            match item {
                MenuItemKind::Submenu(sub) => {
                    if let Ok(children) = sub.items() {
                        walk(children, enabled, checked);
                    }
                }
                MenuItemKind::MenuItem(entry) => {
                    if let Some(id) = entry.id().as_ref().strip_prefix("vr-cmd:") {
                        note_failure(
                            "menu_state_not_set",
                            entry.set_enabled(enabled.iter().any(|e| e == id)),
                        );
                    }
                }
                MenuItemKind::Check(entry) => {
                    if let Some(id) = entry.id().as_ref().strip_prefix("vr-cmd:") {
                        note_failure(
                            "menu_state_not_set",
                            entry.set_enabled(enabled.iter().any(|e| e == id)),
                        );
                        note_failure(
                            "menu_state_not_set",
                            entry.set_checked(checked.iter().any(|c| c == id)),
                        );
                    }
                }
                _ => {}
            }
        }
    }
    if let Some(menu) = app.menu() {
        if let Ok(items) = menu.items() {
            walk(items, &enabled, &checked);
        }
    }
}

/// macOS: build a standard menu bar so Cmd+H (Hide), Cmd+Q (Quit), Cmd+M (Minimize), and the Edit
/// menu shortcuts (Cmd+Z undo, Cmd+C copy, etc.) work natively. ViewRight, File, Edit (with Find),
/// View, Format, Insert, Window. Every app command is a native item with its usual shortcut.
/// `vr-key:` items replay the same keystroke the web shortcut layer already handles, so behaviour,
/// focus guards and per-format routing stay in one place (useGlobalShortcuts). `vr-cmd:` items are
/// document commands: they start disabled and the active document enables (and ticks) the ones
/// that apply through [`set_native_menu_state`].
#[cfg(target_os = "macos")]
pub fn install(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
    let handle = app;
    let app_menu = SubmenuBuilder::new(handle, "ViewRight")
        .item(
            &MenuItemBuilder::with_id("vr-event:open-settings", "Settings…")
                .accelerator("CmdOrCtrl+,")
                .build(handle)?,
        )
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .item(
            &MenuItemBuilder::with_id("application-quit", "Quit ViewRight")
                .accelerator("CmdOrCtrl+Q")
                .build(handle)?,
        )
        .build()?;
    let key = |id: &str, label: &str, accel: Option<&str>| {
        let mut item = MenuItemBuilder::with_id(format!("vr-key:{id}"), label);
        if let Some(accel) = accel {
            item = item.accelerator(accel);
        }
        item.build(handle)
    };
    let cmd = |id: &str, label: &str| {
        MenuItemBuilder::with_id(format!("vr-cmd:{id}"), label)
            .enabled(false)
            .build(handle)
    };
    let check = |id: &str, label: &str| {
        CheckMenuItemBuilder::with_id(format!("vr-cmd:{id}"), label)
            .enabled(false)
            .checked(false)
            .build(handle)
    };
    let file_menu = SubmenuBuilder::new(handle, "File")
        .item(&key("meta+n", "New", Some("CmdOrCtrl+N"))?)
        .item(&key("meta+o", "Open…", Some("CmdOrCtrl+O"))?)
        .item(&key(
            "meta+shift+t",
            "Reopen Closed Document",
            Some("CmdOrCtrl+Shift+T"),
        )?)
        .separator()
        .item(&key("meta+w", "Close", Some("CmdOrCtrl+W"))?)
        .item(&key("meta+s", "Save", Some("CmdOrCtrl+S"))?)
        .item(&key("meta+shift+s", "Save As…", Some("CmdOrCtrl+Shift+S"))?)
        .item(&cmd("edit-image-external", "Edit Image Externally…")?)
        .separator()
        .item(&cmd("page-setup", "Page Setup…")?)
        .item(&key("meta+p", "Print…", Some("CmdOrCtrl+P"))?)
        .build()?;
    let find_menu = SubmenuBuilder::new(handle, "Find")
        .item(&key("meta+f", "Find…", Some("CmdOrCtrl+F"))?)
        // Cmd+H is Hide on macOS, so Replace keeps its web Ctrl+H route without a key equivalent.
        .item(&key("ctrl+h", "Find and Replace…", None)?)
        .item(&key("meta+g", "Find Next", Some("CmdOrCtrl+G"))?)
        .item(&key(
            "meta+shift+g",
            "Find Previous",
            Some("CmdOrCtrl+Shift+G"),
        )?)
        .build()?;
    let edit_menu = SubmenuBuilder::new(handle, "Edit")
        .item(
            &MenuItemBuilder::with_id("editor-undo", "Undo")
                .accelerator("CmdOrCtrl+Z")
                .build(handle)?,
        )
        .item(
            &MenuItemBuilder::with_id("editor-redo", "Redo")
                .accelerator("CmdOrCtrl+Shift+Z")
                .build(handle)?,
        )
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .separator()
        .item(&key("meta+e", "Edit Document", Some("CmdOrCtrl+E"))?)
        .separator()
        .item(&find_menu)
        .build()?;
    let view_menu = SubmenuBuilder::new(handle, "View")
        .item(&key("meta+\\", "Toggle Sidebar", Some("CmdOrCtrl+\\"))?)
        .separator()
        .item(&check("view-interactive", "Interactive")?)
        .item(&check("view-safe", "Safe")?)
        .item(&check("view-raw-source", "Raw Markdown Source")?)
        .item(&check("view-preview", "Preview")?)
        .item(&check("view-source", "Source")?)
        .separator()
        .item(&check("spellcheck", "Spell Check")?)
        .item(&check("word-wrap", "Word Wrap")?)
        .separator()
        .item(&key("meta+0", "Actual Size", Some("CmdOrCtrl+0"))?)
        .separator()
        .item(&key(
            "meta+shift+f",
            "Focus Mode",
            Some("CmdOrCtrl+Shift+F"),
        )?)
        .item(&key(
            "meta+shift+p",
            "Command Palette…",
            Some("CmdOrCtrl+Shift+P"),
        )?)
        .build()?;
    let format_menu = SubmenuBuilder::new(handle, "Format")
        .item(&cmd("bold", "Bold")?)
        .item(&cmd("italic", "Italic")?)
        .item(&cmd("underline", "Underline")?)
        .item(&cmd("strikethrough", "Strikethrough")?)
        .item(&cmd("superscript", "Superscript")?)
        .item(&cmd("subscript", "Subscript")?)
        .separator()
        .item(&cmd("clear-formatting", "Clear Formatting")?)
        .build()?;
    let insert_menu = SubmenuBuilder::new(handle, "Insert")
        .item(&cmd("insert-table", "Table (3 × 3)")?)
        .item(&cmd("insert-image", "Image…")?)
        .item(&cmd("insert-link", "Link…")?)
        .item(&cmd("insert-page-break", "Page Break")?)
        .item(&cmd("insert-toc", "Table of Contents")?)
        .build()?;
    // Tab navigation lives in the Window menu next to Minimize. These are `vr-event:` items (the
    // `key()` helper only models single alphanumeric accelerators, and Ctrl+Tab isn't one): firing
    // one dispatches a window-level `viewright:next-tab`/`viewright:prev-tab` event, which
    // useGlobalShortcuts already listens for.
    let window_menu = SubmenuBuilder::new(handle, "Window")
        .minimize()
        .separator()
        .item(
            &MenuItemBuilder::with_id("vr-event:next-tab", "Select Next Tab")
                .accelerator("Ctrl+Tab")
                .build(handle)?,
        )
        .item(
            &MenuItemBuilder::with_id("vr-event:prev-tab", "Select Previous Tab")
                .accelerator("Ctrl+Shift+Tab")
                .build(handle)?,
        )
        .build()?;
    let menu = MenuBuilder::new(handle)
        .item(&app_menu)
        .item(&file_menu)
        .item(&edit_menu)
        .item(&view_menu)
        .item(&format_menu)
        .item(&insert_menu)
        .item(&window_menu)
        .build()?;
    app.set_menu(menu)?;
    Ok(())
}

/// Windows keeps its in-window menus: the native menu bar is macOS only.
#[cfg(not(target_os = "macos"))]
pub fn install(_app: &tauri::AppHandle) -> tauri::Result<()> {
    Ok(())
}
