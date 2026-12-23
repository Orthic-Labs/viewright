//! ViewRight's file-association declaration for `rightkit-tauri-shell` 0.5.0 `associations`.
//!
//! The shell owns the OS work (LaunchServices / NSWorkspace on macOS, registry reads and the
//! Default apps page on Windows) and the renderer commands `rk_shell_associations_status|set` and
//! `rk_shell_open_default_apps`. The app only declares what it handles: its bundle id and one group
//! per document format. Extensions come from the format table `rightkit-docs` reads, the same
//! manifest the document code uses, so every supported extension takes part in the status. The spec is native
//! state registered once in `lib.rs` setup; the renderer sends group ids only.

use rightkit_tauri_shell::associations::{AssociationGroup, AssociationSpec};

/// Typora's Markdown type is set together with Apple's canonical one when macOS knows it (the shell
/// skips a UTI the system cannot resolve).
const MARKDOWN_UTIS: &[&str] = &["net.daringfireball.markdown", "io.typora.markdown"];
/// ViewRight's own exported MDX type (declared in `tauri.conf.json` fileAssociations).
const MDX_UTIS: &[&str] = &["app.viewright.mdx"];

/// Windows ProgID per format. Tauri's Windows bundle registers these class names from the
/// association `name` fields in `tauri.conf.json`; keep this table explicit so a renamed display
/// name cannot silently make the status report a false match.
fn windows_prog_id(format_id: &str) -> Option<&'static str> {
    match format_id {
        "md" => Some("ViewRight Markdown Document"),
        "mdx" => Some("ViewRight MDX Document"),
        "txt" => Some("ViewRight Text and Code Document"),
        "pdf" => Some("ViewRight PDF Document"),
        "html" => Some("ViewRight HTML Document"),
        "docx" => Some("ViewRight Word Document"),
        "image" => Some("ViewRight Image Document"),
        _ => None,
    }
}

/// The association spec for the running app. `bundle_id` is the app identifier from the Tauri
/// config; on macOS the shell refuses to set a default unless the running bundle has this id.
pub(crate) fn spec(bundle_id: &str) -> AssociationSpec {
    let groups = rightkit_docs::files::format_groups()
        .into_iter()
        .map(|(id, extensions)| {
            let utis: &[&str] = match id {
                "md" => MARKDOWN_UTIS,
                "mdx" => MDX_UTIS,
                _ => &[],
            };
            AssociationGroup {
                windows_prog_id: windows_prog_id(id).map(str::to_owned),
                utis: utis.iter().map(|uti| (*uti).to_owned()).collect(),
                extensions: extensions.into_iter().map(str::to_owned).collect(),
                id: id.to_owned(),
            }
        })
        .collect();
    AssociationSpec {
        bundle_id: bundle_id.to_owned(),
        groups,
        // Unset: Windows opens the generic Default apps list, as ViewRight always did. Naming the
        // RegisteredApplications entry would open ViewRight's own page instead.
        windows_app_name: None,
    }
}
