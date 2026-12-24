//! ViewRight's macOS menu bar: its items, labels and order. The ids, key equivalents, click routing
//! and command state are the document workspace's (`tauri_host::menu`); the shell builds the menu.

use rightkit_document_workspace::tauri_host::menu;

pub fn on_menu(app: &tauri::AppHandle, id: &str) {
    menu::on_menu(app, "viewright", id);
}

/// The menu bar. Windows keeps its in-window menus, so this is macOS only.
#[cfg(target_os = "macos")]
pub fn spec() -> rightkit_tauri_shell::menu::MenuSpec {
    use menu::{check, command as cmd, key, Shortcut};
    use rightkit_tauri_shell::menu::{
        BuiltinItem, BuiltinMenu, MenuEntry, MenuGroup, MenuPlacement, MenuSlot, MenuSpec,
    };
    let separator = || MenuEntry::Separator;

    let file = vec![
        key(Shortcut::New, "New"),
        key(Shortcut::Open, "Open…"),
        key(Shortcut::ReopenClosed, "Reopen Closed Document"),
        separator(),
        key(Shortcut::Close, "Close"),
        key(Shortcut::Save, "Save"),
        key(Shortcut::SaveAs, "Save As…"),
        cmd("edit-image-external", "Edit Image Externally…"),
        separator(),
        cmd("page-setup", "Page Setup…"),
        key(Shortcut::Print, "Print…"),
    ];
    let find = vec![
        key(Shortcut::Find, "Find…"),
        key(Shortcut::Replace, "Find and Replace…"),
        key(Shortcut::FindNext, "Find Next"),
        key(Shortcut::FindPrevious, "Find Previous"),
    ];
    let edit = vec![
        key(Shortcut::ToggleEdit, "Edit Document"),
        separator(),
        MenuEntry::submenu("Find", find),
    ];
    let view = vec![
        key(Shortcut::ToggleSidebar, "Toggle Sidebar"),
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
        key(Shortcut::ResetZoom, "Actual Size"),
        separator(),
        key(Shortcut::DistractionFree, "Focus Mode"),
        key(Shortcut::CommandPalette, "Command Palette…"),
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
    // Tab navigation lives in the Window menu next to Minimize.
    let tabs = menu::tab_items("Select Next Tab", "Select Previous Tab");

    MenuSpec {
        settings: Some(menu::settings_item()),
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
        overrides: menu::overrides(),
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
