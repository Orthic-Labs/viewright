//! ViewRight's macOS menu bar: its items, labels and order. The shell builds it
//! (`rightkit_tauri_shell::menu`), routes clicks into the page (`MenuBridge`) and keeps the
//! document commands' state.
//!
//! `vr-key:` items replay the same keystroke the web shortcut layer already handles, so behaviour,
//! focus guards and per-format routing stay in one place (useGlobalShortcuts). `vr-event:` items
//! fire `viewright:<name>`. `vr-cmd:` items are document commands: they start disabled and the
//! active document enables (and ticks) the ones that apply through [`set_native_menu_state`].

use crate::logs::note_failure;
use rightkit_tauri_shell::menu::{set_scoped_state, MenuBridge};

/// Routes a click on a menu item. Quit goes through the same Save/Discard/Cancel gate as the
/// titlebar close button.
pub fn on_menu(app: &tauri::AppHandle, id: &str) {
    let bridge = MenuBridge::new("vr", "viewright")
        .undo_redo("editor-undo", "editor-redo")
        .close_window("application-quit");
    note_failure("menu_command_not_sent", bridge.handle(app, id));
}

/// Enables and ticks the document commands for the active document; every other one is disabled.
#[tauri::command]
pub fn set_native_menu_state(app: tauri::AppHandle, enabled: Vec<String>, checked: Vec<String>) {
    note_failure(
        "menu_state_not_set",
        set_scoped_state(&app, "vr-cmd:", &enabled, &checked),
    );
}

/// The menu bar. Windows keeps its in-window menus, so this is macOS only.
#[cfg(target_os = "macos")]
pub fn spec() -> rightkit_tauri_shell::menu::MenuSpec {
    use rightkit_tauri_shell::menu::{
        BuiltinItem, BuiltinMenu, MenuEntry, MenuGroup, MenuOverride, MenuPlacement, MenuSlot,
        MenuSpec, OverrideRole,
    };
    let key = |id: &str, label: &str, accel: &str| {
        MenuEntry::accel(&format!("vr-key:{id}"), label, accel)
    };
    let cmd = |id: &str, label: &str| MenuEntry::item(&format!("vr-cmd:{id}"), label).disabled();
    let check =
        |id: &str, label: &str| MenuEntry::check(&format!("vr-cmd:{id}"), label, false).disabled();
    let separator = || MenuEntry::Separator;

    let file = vec![
        key("meta+n", "New", "CmdOrCtrl+N"),
        key("meta+o", "Open…", "CmdOrCtrl+O"),
        key(
            "meta+shift+t",
            "Reopen Closed Document",
            "CmdOrCtrl+Shift+T",
        ),
        separator(),
        key("meta+w", "Close", "CmdOrCtrl+W"),
        key("meta+s", "Save", "CmdOrCtrl+S"),
        key("meta+shift+s", "Save As…", "CmdOrCtrl+Shift+S"),
        cmd("edit-image-external", "Edit Image Externally…"),
        separator(),
        cmd("page-setup", "Page Setup…"),
        key("meta+p", "Print…", "CmdOrCtrl+P"),
    ];
    let find = vec![
        key("meta+f", "Find…", "CmdOrCtrl+F"),
        // Cmd+H is Hide on macOS, so Replace keeps its web Ctrl+H route without a key equivalent.
        MenuEntry::item("vr-key:ctrl+h", "Find and Replace…"),
        key("meta+g", "Find Next", "CmdOrCtrl+G"),
        key("meta+shift+g", "Find Previous", "CmdOrCtrl+Shift+G"),
    ];
    let edit = vec![
        key("meta+e", "Edit Document", "CmdOrCtrl+E"),
        separator(),
        MenuEntry::submenu("Find", find),
    ];
    let view = vec![
        key("meta+\\", "Toggle Sidebar", "CmdOrCtrl+\\"),
        separator(),
        check("view-interactive", "Interactive"),
        check("view-safe", "Safe"),
        check("view-raw-source", "Raw Markdown Source"),
        check("view-preview", "Preview"),
        check("view-source", "Source"),
        separator(),
        check("spellcheck", "Spell Check"),
        check("word-wrap", "Word Wrap"),
        separator(),
        key("meta+0", "Actual Size", "CmdOrCtrl+0"),
        separator(),
        key("meta+shift+f", "Focus Mode", "CmdOrCtrl+Shift+F"),
        key("meta+shift+p", "Command Palette…", "CmdOrCtrl+Shift+P"),
    ];
    let format = vec![
        cmd("bold", "Bold"),
        cmd("italic", "Italic"),
        cmd("underline", "Underline"),
        cmd("strikethrough", "Strikethrough"),
        cmd("superscript", "Superscript"),
        cmd("subscript", "Subscript"),
        separator(),
        cmd("clear-formatting", "Clear Formatting"),
    ];
    let insert = vec![
        cmd("insert-table", "Table (3 × 3)"),
        cmd("insert-image", "Image…"),
        cmd("insert-link", "Link…"),
        cmd("insert-page-break", "Page Break"),
        cmd("insert-toc", "Table of Contents"),
    ];
    // Tab navigation lives in the Window menu next to Minimize. These are `vr-event:` items (a
    // replayed key only models single alphanumeric accelerators, and Ctrl+Tab isn't one), which
    // useGlobalShortcuts listens for.
    let tabs = vec![
        MenuEntry::accel("vr-event:next-tab", "Select Next Tab", "Ctrl+Tab"),
        MenuEntry::accel("vr-event:prev-tab", "Select Previous Tab", "Ctrl+Shift+Tab"),
    ];

    MenuSpec {
        settings: Some(("vr-event:open-settings".into(), "CmdOrCtrl+,".into())),
        groups: vec![
            MenuGroup::new("File", file),
            MenuGroup::new("Format", format),
            MenuGroup::new("Insert", insert),
        ],
        order: vec![
            MenuSlot::App,
            MenuSlot::Group("File".into()),
            MenuSlot::Edit,
            MenuSlot::View,
            MenuSlot::Group("Format".into()),
            MenuSlot::Group("Insert".into()),
            MenuSlot::Window,
        ],
        overrides: vec![
            MenuOverride::new(OverrideRole::Undo, "editor-undo"),
            MenuOverride::new(OverrideRole::Redo, "editor-redo"),
            MenuOverride::new(OverrideRole::Quit, "application-quit"),
        ],
        omit_menus: vec![BuiltinMenu::Help],
        placements: vec![
            MenuPlacement::new(BuiltinMenu::App)
                .omitting(&[BuiltinItem::About, BuiltinItem::Services]),
            MenuPlacement::new(BuiltinMenu::Edit).with_end(edit),
            MenuPlacement::new(BuiltinMenu::View)
                .with_start(view)
                .omitting(&[BuiltinItem::Fullscreen]),
            MenuPlacement::new(BuiltinMenu::Window)
                .with_end(tabs)
                .omitting(&[BuiltinItem::Maximize, BuiltinItem::CloseWindow]),
        ],
        ..MenuSpec::default()
    }
}
