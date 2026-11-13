//! ViewRight's macOS menu bar, its click routing and its document-command state.
//!
//! The menu itself is a `rightkit_tauri_shell::MenuSpec` the shell builds (macOS only; Windows keeps
//! its in-window menus); this module owns the items, their click routing and their document state.
//!
//! * [`spec`] declares the menu bar for `Shell::builder().menu(..)`.
//! * [`on_menu_event`] routes a click (`vr-key:` replays a keystroke, `vr-event:` fires a window
//!   event, `vr-cmd:` raises a menu command, Undo/Redo/Quit are app-routed).
//! * [`set_native_menu_state`] enables and ticks the `vr-cmd:` items for the active document.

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
    if key.len() != 1 || !key.chars().all(|c| c.is_ascii_alphanumeric()) {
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
        key.to_string()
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
            let _ = window.close();
        }
        return;
    }
    let id = event.id().as_ref();
    if let Some(script) = menu_bridge_script(id) {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.eval(&script);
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
        let _ = window.eval(&script);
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
                        let _ = entry.set_enabled(enabled.iter().any(|e| e == id));
                    }
                }
                MenuItemKind::Check(entry) => {
                    if let Some(id) = entry.id().as_ref().strip_prefix("vr-cmd:") {
                        let _ = entry.set_enabled(enabled.iter().any(|e| e == id));
                        let _ = entry.set_checked(checked.iter().any(|c| c == id));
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

/// macOS: the menu bar, declared for the shell to build so Cmd+H (Hide), Cmd+Q (Quit), Cmd+M
/// (Minimize), and the Edit menu shortcuts (Cmd+Z undo, Cmd+C copy, etc.) work natively:
/// ViewRight, File, Edit (with Find), View, Format, Insert, Window. Every app command is a native
/// item with its usual shortcut. `vr-key:` items replay the same keystroke the web shortcut layer
/// already handles, so behaviour, focus guards and per-format routing stay in one place
/// (useGlobalShortcuts). `vr-cmd:` items are document commands: they start disabled and the active
/// document enables (and ticks) the ones that apply through [`set_native_menu_state`]. Clicks reach
/// [`on_menu_event`]. Windows keeps its in-window menus: only macOS passes this spec to the shell.
#[cfg(target_os = "macos")]
pub fn spec() -> rightkit_tauri_shell::MenuSpec {
    use rightkit_tauri_shell::{
        BuiltinItem, BuiltinMenu, MenuEntry, MenuGroup, MenuOverride, MenuPlacement, MenuSlot,
        MenuSpec, OverrideRole,
    };
    let key = |id: &str, label: &str, accel: Option<&str>| {
        let id = format!("vr-key:{id}");
        match accel {
            Some(accel) => MenuEntry::accel(&id, label, accel),
            None => MenuEntry::item(&id, label),
        }
    };
    let cmd = |id: &str, label: &str| MenuEntry::item(&format!("vr-cmd:{id}"), label).disabled();
    let check =
        |id: &str, label: &str| MenuEntry::check(&format!("vr-cmd:{id}"), label, false).disabled();
    let sep = || MenuEntry::Separator;
    let file = vec![
        key("meta+n", "New", Some("CmdOrCtrl+N")),
        key("meta+o", "Open…", Some("CmdOrCtrl+O")),
        key(
            "meta+shift+t",
            "Reopen Closed Document",
            Some("CmdOrCtrl+Shift+T"),
        ),
        sep(),
        key("meta+w", "Close", Some("CmdOrCtrl+W")),
        key("meta+s", "Save", Some("CmdOrCtrl+S")),
        key("meta+shift+s", "Save As…", Some("CmdOrCtrl+Shift+S")),
        cmd("edit-image-external", "Edit Image Externally…"),
        sep(),
        cmd("page-setup", "Page Setup…"),
        key("meta+p", "Print…", Some("CmdOrCtrl+P")),
    ];
    let find = MenuEntry::submenu(
        "Find",
        vec![
            key("meta+f", "Find…", Some("CmdOrCtrl+F")),
            // Cmd+H is Hide on macOS, so Replace keeps its web Ctrl+H route without a key equivalent.
            key("ctrl+h", "Find and Replace…", None),
            key("meta+g", "Find Next", Some("CmdOrCtrl+G")),
            key("meta+shift+g", "Find Previous", Some("CmdOrCtrl+Shift+G")),
        ],
    );
    let view = vec![
        key("meta+e", "Toggle Sidebar", Some("CmdOrCtrl+E")),
        sep(),
        check("view-interactive", "Interactive"),
        check("view-safe", "Safe"),
        check("view-raw-source", "Raw Markdown Source"),
        check("view-preview", "Preview"),
        check("view-source", "Source"),
        sep(),
        check("spellcheck", "Spell Check"),
        check("word-wrap", "Word Wrap"),
        sep(),
        key("meta+0", "Actual Size", Some("CmdOrCtrl+0")),
        sep(),
        key("meta+shift+f", "Focus Mode", Some("CmdOrCtrl+Shift+F")),
        key(
            "meta+shift+p",
            "Command Palette…",
            Some("CmdOrCtrl+Shift+P"),
        ),
    ];
    let format = vec![
        cmd("bold", "Bold"),
        cmd("italic", "Italic"),
        cmd("underline", "Underline"),
        cmd("strikethrough", "Strikethrough"),
        cmd("superscript", "Superscript"),
        cmd("subscript", "Subscript"),
        sep(),
        cmd("clear-formatting", "Clear Formatting"),
    ];
    let insert = vec![
        cmd("insert-table", "Table (3 × 3)"),
        cmd("insert-image", "Image…"),
        cmd("insert-link", "Link…"),
        cmd("insert-page-break", "Page Break"),
        cmd("insert-toc", "Table of Contents"),
    ];
    // Tab navigation lives in the Window menu next to Minimize. These are `vr-event:` items (the
    // `key()` helper only models single alphanumeric accelerators, and Ctrl+Tab isn't one): firing
    // one dispatches a window-level `viewright:next-tab`/`viewright:prev-tab` event, which
    // useGlobalShortcuts already listens for.
    let tabs = vec![
        MenuEntry::accel("vr-event:next-tab", "Select Next Tab", "Ctrl+Tab"),
        MenuEntry::accel("vr-event:prev-tab", "Select Previous Tab", "Ctrl+Shift+Tab"),
    ];
    let mut spec = MenuSpec::default();
    spec.app_name = "ViewRight".to_string();
    spec.settings = Some(("vr-event:open-settings".into(), "CmdOrCtrl+,".into()));
    spec.overrides = vec![
        MenuOverride::new(OverrideRole::Undo, "editor-undo"),
        MenuOverride::new(OverrideRole::Redo, "editor-redo"),
        MenuOverride::new(OverrideRole::Quit, "application-quit"),
    ];
    spec.groups = vec![
        MenuGroup::new("File", file),
        MenuGroup::new("Format", format),
        MenuGroup::new("Insert", insert),
    ];
    spec.order = vec![
        MenuSlot::App,
        MenuSlot::Group("File".into()),
        MenuSlot::Edit,
        MenuSlot::View,
        MenuSlot::Group("Format".into()),
        MenuSlot::Group("Insert".into()),
        MenuSlot::Window,
    ];
    spec.omit_menus = vec![BuiltinMenu::Help];
    spec.placements = vec![
        MenuPlacement::new(BuiltinMenu::App).omitting(&[BuiltinItem::About, BuiltinItem::Services]),
        MenuPlacement::new(BuiltinMenu::Edit).with_end(vec![find]),
        MenuPlacement::new(BuiltinMenu::View)
            .with_start(view)
            .omitting(&[BuiltinItem::Fullscreen]),
        MenuPlacement::new(BuiltinMenu::Window)
            .with_end(tabs)
            .omitting(&[BuiltinItem::Maximize, BuiltinItem::CloseWindow]),
    ];
    spec
}
