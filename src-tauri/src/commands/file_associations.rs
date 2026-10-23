//! ViewRight's file-association declaration for `rightkit-tauri-shell` 0.5.0 `associations`.
//!
//! The shell owns the OS work (LaunchServices / NSWorkspace on macOS, registry reads and the
//! Default apps page on Windows) and the renderer commands `rk_shell_associations_status|set` and
//! `rk_shell_open_default_apps`. The app only declares what it handles: its bundle id and one group
//! per document format. Extensions come from `shared/document_formats.tsv`, the same manifest the
//! document code uses, so every supported extension takes part in the status. The spec is native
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

/// `(format id, extensions)` in manifest order, from the shared format manifest.
fn format_groups() -> Vec<(String, Vec<String>)> {
    let mut groups: Vec<(String, Vec<String>)> = Vec::new();
    for line in include_str!("../../../shared/document_formats.tsv").lines() {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut fields = line.split('\t');
        let Some(extension) = fields.next().filter(|value| !value.is_empty()) else {
            continue;
        };
        let Some(format_id) = fields.next().filter(|value| !value.is_empty()) else {
            continue;
        };
        match groups.iter_mut().find(|(id, _)| id == format_id) {
            Some((_, extensions)) => {
                if !extensions.iter().any(|item| item == extension) {
                    extensions.push(extension.to_owned());
                }
            }
            None => groups.push((format_id.to_owned(), vec![extension.to_owned()])),
        }
    }
    groups
}

/// The association spec for the running app. `bundle_id` is the app identifier from the Tauri
/// config; on macOS the shell refuses to set a default unless the running bundle has this id.
pub(crate) fn spec(bundle_id: &str) -> AssociationSpec {
    let groups = format_groups()
        .into_iter()
        .map(|(id, extensions)| {
            let utis: &[&str] = match id.as_str() {
                "md" => MARKDOWN_UTIS,
                "mdx" => MDX_UTIS,
                _ => &[],
            };
            AssociationGroup {
                windows_prog_id: windows_prog_id(&id).map(str::to_owned),
                utis: utis.iter().map(|uti| (*uti).to_owned()).collect(),
                extensions,
                id,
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

#[cfg(test)]
mod tests {
    use super::*;

    const EXPECTED_FORMATS: [&str; 7] = ["md", "mdx", "txt", "pdf", "html", "docx", "image"];

    #[test]
    fn spec_covers_every_manifest_format_and_passes_the_shell_validation() {
        let spec = spec("app.viewright");
        let validated = rightkit_tauri_shell::associations::validate_spec(&spec)
            .expect("the shell accepts the spec");
        let ids: Vec<&str> = validated.groups.iter().map(|g| g.id.as_str()).collect();
        for expected in EXPECTED_FORMATS {
            assert!(ids.contains(&expected), "missing format group {expected}");
        }
        assert_eq!(ids.len(), EXPECTED_FORMATS.len(), "unexpected format group");
        for group in &validated.groups {
            assert!(
                group.windows_prog_id.is_some(),
                "format {} has no Windows ProgID",
                group.id
            );
            assert!(!group.extensions.is_empty());
        }
    }

    #[test]
    fn markdown_group_carries_both_markdown_utis_and_mdx_its_own() {
        let spec = spec("app.viewright");
        let md = spec.groups.iter().find(|g| g.id == "md").unwrap();
        assert_eq!(
            md.utis,
            vec!["net.daringfireball.markdown", "io.typora.markdown"]
        );
        assert!(md.extensions.iter().any(|e| e == "md"));
        let mdx = spec.groups.iter().find(|g| g.id == "mdx").unwrap();
        assert_eq!(mdx.utis, vec!["app.viewright.mdx"]);
    }
}
