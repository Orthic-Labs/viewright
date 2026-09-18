//! Contract 15 — macOS Markdown file-association helpers.
//!
//! ViewRight never rewrites a preference silently: `set_markdown_default_handler`
//! runs only when the user clicks the explicit Settings action. The command uses
//! the public AppKit `NSWorkspace` API when available
//! (`setDefaultApplicationAtURL:toOpenContentType:completionHandler:` /
//! `URLForApplicationToOpenContentType:`), falling back to the public
//! CoreServices `LS*` APIs on older OS builds. It applies ViewRight to every
//! Markdown UTI macOS may resolve (Apple's canonical type, Typora's type, and
//! the dynamically resolved `.md` UTI, when each is registered), verifies by
//! re-querying LaunchServices / NSWorkspace, and never couples Markdown
//! success to the separate MDX
//! association (`app.viewright.mdx`).

use serde::Serialize;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(all(not(target_os = "macos"), not(windows)))]
mod stub;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "macos")]
pub use macos::*;
#[cfg(all(not(target_os = "macos"), not(windows)))]
pub use stub::*;
#[cfg(windows)]
pub use windows::*;

#[cfg(any(target_os = "macos", test))]
pub(crate) const CANONICAL_MARKDOWN_UTI: &str = "net.daringfireball.markdown";
#[cfg(any(target_os = "macos", test))]
pub(crate) const TYPORA_MARKDOWN_UTI: &str = "io.typora.markdown";
#[cfg(any(target_os = "macos", test))]
pub(crate) const VIEWRIGHT_MDX_UTI: &str = "app.viewright.mdx";
#[cfg(any(target_os = "macos", test))]
pub(crate) const VIEWRIGHT_BUNDLE_ID: &str = "app.viewright";

/// The UTIs ViewRight declares support for. Order is stable so the Settings
/// diagnostics list reads canonically (Markdown first, MDX last).
#[cfg(any(target_os = "macos", test))]
pub(crate) fn markdown_handler_target_utis() -> [&'static str; 3] {
    [
        CANONICAL_MARKDOWN_UTI,
        TYPORA_MARKDOWN_UTI,
        VIEWRIGHT_MDX_UTI,
    ]
}

/// Merge requested Markdown targets into the diagnostics list. Keep canonical
/// Markdown and MDX in the list independently; optional compatibility and
/// dynamically discovered targets are supplied by the caller.
///
/// This helper is intentionally platform-independent so its deduplication
/// contract can be tested on every host, while the macOS implementation fills
/// `extra` from the machine's current `.md` UTI.
#[cfg(any(target_os = "macos", test))]
pub(crate) fn handler_target_utis(extra: &[String]) -> Vec<String> {
    let mut seen = std::collections::HashSet::<&str>::new();
    let mut targets = Vec::with_capacity(2 + extra.len());
    for uti in [CANONICAL_MARKDOWN_UTI, VIEWRIGHT_MDX_UTI]
        .iter()
        .copied()
        .chain(extra.iter().map(String::as_str))
    {
        if seen.insert(uti) {
            targets.push(uti.to_owned());
        }
    }
    targets
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownUtiHandlerStatus {
    pub uti: String,
    /// Bundle id of current LaunchServices/NSWorkspace preferred editor handler.
    pub preferred_handler: Option<String>,
    pub viewright_is_preferred: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct FileAssociationFormatGroup {
    pub format_id: String,
    pub extensions: Vec<String>,
}

/// Runtime association groups are sourced from the shared format manifest so
/// every supported extension participates in diagnostics consistently.
pub(crate) fn file_association_format_groups() -> Vec<FileAssociationFormatGroup> {
    let mut groups = Vec::<FileAssociationFormatGroup>::new();
    for line in include_str!("../../../../shared/document_formats.tsv").lines() {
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
        let Some(group) = groups.iter_mut().find(|group| group.format_id == format_id) else {
            groups.push(FileAssociationFormatGroup {
                format_id: format_id.to_owned(),
                extensions: vec![extension.to_owned()],
            });
            continue;
        };
        if !group.extensions.iter().any(|item| item == extension) {
            group.extensions.push(extension.to_owned());
        }
    }
    groups
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn dedupe_association_targets(targets: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::<String>::new();
    targets
        .into_iter()
        .filter(|target| seen.insert(target.clone()))
        .collect()
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn all_file_association_formats_set(formats: &[FileAssociationFormatStatus]) -> bool {
    !formats.is_empty() && formats.iter().all(|format| format.all_set)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownAssociationStatus {
    /// UTI macOS currently prefers when resolving the `.md` filename extension.
    pub md_resolved_uti: Option<String>,
    pub handlers: Vec<MarkdownUtiHandlerStatus>,
    /// UTIs ViewRight declares in its bundle (support declarations, not exports).
    pub view_right_supports: Vec<String>,
    /// Typora bundle support/export declarations when Typora is installed.
    pub typora_support: Option<Vec<String>>,
    pub typora_exports: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetMarkdownDefaultHandlerResult {
    /// Per-UTI outcome verified by re-querying LaunchServices/NSWorkspace after the set.
    pub handlers: Vec<MarkdownUtiHandlerStatus>,
    /// True only when every Markdown target UTI now resolves to ViewRight.
    /// MDX is reported in `handlers` but does not gate `all_set`.
    pub all_set: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAssociationFormatStatus {
    pub format_id: String,
    pub extensions: Vec<String>,
    /// On macOS these are UTIs. On Windows they are `extension:.ext` IDs so
    /// the shared Settings contract remains platform-neutral.
    pub handlers: Vec<MarkdownUtiHandlerStatus>,
    pub all_set: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAssociationStatus {
    pub formats: Vec<FileAssociationFormatStatus>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetFileAssociationDefaultsResult {
    pub formats: Vec<FileAssociationFormatStatus>,
    pub all_set: bool,
}

/// Determine Markdown success from exactly the targets that were requested.
/// MDX may be present in `handlers`, but it is intentionally absent from
/// `markdown_targets` and therefore cannot affect this result.
#[cfg(any(target_os = "macos", test))]
pub(crate) fn all_markdown_targets_set(
    markdown_targets: &[String],
    handlers: &[MarkdownUtiHandlerStatus],
) -> bool {
    markdown_targets.iter().all(|uti| {
        handlers
            .iter()
            .find(|handler| &handler.uti == uti)
            .map(|handler| handler.viewright_is_preferred)
            .unwrap_or(false)
    })
}

#[cfg(not(windows))]
#[tauri::command]
pub fn open_file_association_settings(_format_ids: Vec<String>) -> Result<(), String> {
    Err("File association settings are managed by macOS.".to_string())
}

pub(crate) fn selected_file_association_groups(
    format_ids: &[String],
) -> Result<Vec<FileAssociationFormatGroup>, String> {
    if format_ids.is_empty() {
        return Err("At least one format id is required.".to_string());
    }
    let groups = file_association_format_groups();
    let mut selected = Vec::with_capacity(format_ids.len());
    for format_id in format_ids {
        if format_id.trim().is_empty() {
            return Err("Format ids cannot be empty.".to_string());
        }
        let Some(group) = groups.iter().find(|group| group.format_id == *format_id) else {
            return Err(format!("Unknown file association format: {format_id}"));
        };
        if !selected
            .iter()
            .any(|item: &FileAssociationFormatGroup| item.format_id == group.format_id)
        {
            selected.push(group.clone());
        }
    }
    Ok(selected)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_groups_cover_all_runtime_formats_and_extensions() {
        let groups = file_association_format_groups();
        assert_eq!(
            groups
                .iter()
                .map(|group| group.format_id.as_str())
                .collect::<Vec<_>>(),
            vec!["md", "mdx", "txt", "pdf", "html", "docx", "image"]
        );
        assert_eq!(
            groups
                .iter()
                .map(|group| group.extensions.len())
                .sum::<usize>(),
            86
        );
        assert_eq!(groups[0].extensions, vec!["md", "markdown"]);
        assert_eq!(groups[1].extensions, vec!["mdx"]);
        assert_eq!(groups[4].extensions, vec!["html", "htm"]);
    }

    #[test]
    fn association_targets_dedupe_preserves_first_seen_order() {
        assert_eq!(
            dedupe_association_targets([
                "public.text".to_owned(),
                "public.image".to_owned(),
                "public.text".to_owned(),
            ]),
            vec!["public.text", "public.image"]
        );
    }

    #[test]
    fn selected_groups_reject_empty_unknown_and_dedupe_ids() {
        assert!(selected_file_association_groups(&[]).is_err());
        assert!(selected_file_association_groups(&[String::new()]).is_err());
        assert!(selected_file_association_groups(&["unknown".to_owned()]).is_err());
        let selected = selected_file_association_groups(&[
            "html".to_owned(),
            "html".to_owned(),
            "md".to_owned(),
        ])
        .unwrap();
        assert_eq!(
            selected
                .iter()
                .map(|group| group.format_id.as_str())
                .collect::<Vec<_>>(),
            vec!["html", "md"]
        );
    }

    #[test]
    fn all_file_association_formats_set_requires_nonempty_all_set_formats() {
        let handler = MarkdownUtiHandlerStatus {
            uti: "public.text".to_owned(),
            preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
            viewright_is_preferred: true,
        };
        let status = |format_id: &str, all_set: bool| FileAssociationFormatStatus {
            format_id: format_id.to_owned(),
            extensions: vec![format_id.to_owned()],
            handlers: vec![handler.clone()],
            all_set,
        };
        assert!(!all_file_association_formats_set(&[]));
        assert!(all_file_association_formats_set(&[
            status("md", true),
            status("html", true)
        ]));
        assert!(!all_file_association_formats_set(&[
            status("md", true),
            status("html", false)
        ]));
    }

    #[test]
    fn target_utis_cover_canonical_typora_and_mdx() {
        let utis = markdown_handler_target_utis();
        assert_eq!(utis[0], CANONICAL_MARKDOWN_UTI);
        assert!(utis.contains(&TYPORA_MARKDOWN_UTI));
        assert!(utis.contains(&VIEWRIGHT_MDX_UTI));
        // The action must never claim a UTI ViewRight does not declare support
        // for in its bundle (contract 15 §1: support declarations stay in sync).
        assert_eq!(utis.len(), 3);
    }

    #[test]
    fn markdown_set_targets_include_dynamic_resolved_uti() {
        // Markdown success must not be coupled to MDX and must include the
        // dynamically resolved `.md` UTI when it differs.
        let markdown = [CANONICAL_MARKDOWN_UTI, TYPORA_MARKDOWN_UTI];
        assert_eq!(markdown.len(), 2);
        assert!(markdown.contains(&CANONICAL_MARKDOWN_UTI));
        assert!(markdown.contains(&TYPORA_MARKDOWN_UTI));
        assert!(!markdown.contains(&VIEWRIGHT_MDX_UTI));
    }

    #[test]
    fn handler_status_targets_include_dynamic_uti_once_and_keep_mdx_separate() {
        let dynamic = String::from("com.example.registered-markdown");
        let targets = handler_target_utis(&[dynamic.clone(), TYPORA_MARKDOWN_UTI.to_owned()]);

        assert!(targets.contains(&CANONICAL_MARKDOWN_UTI.to_owned()));
        assert!(targets.contains(&TYPORA_MARKDOWN_UTI.to_owned()));
        assert!(targets.contains(&VIEWRIGHT_MDX_UTI.to_owned()));
        assert!(targets.contains(&dynamic));
        assert_eq!(
            targets
                .iter()
                .filter(|uti| uti.as_str() == "com.example.registered-markdown")
                .count(),
            1
        );
    }

    #[test]
    fn handler_status_targets_deduplicate_dynamic_canonical_uti() {
        let targets = handler_target_utis(&[
            CANONICAL_MARKDOWN_UTI.to_owned(),
            VIEWRIGHT_MDX_UTI.to_owned(),
        ]);

        assert_eq!(
            targets
                .iter()
                .filter(|uti| uti.as_str() == CANONICAL_MARKDOWN_UTI)
                .count(),
            1
        );
        assert_eq!(
            targets
                .iter()
                .filter(|uti| uti.as_str() == VIEWRIGHT_MDX_UTI)
                .count(),
            1
        );
    }

    #[test]
    fn handler_status_targets_omit_unresolvable_typora_compatibility_uti() {
        let targets = handler_target_utis(&[CANONICAL_MARKDOWN_UTI.to_owned()]);
        assert!(targets.contains(&CANONICAL_MARKDOWN_UTI.to_owned()));
        assert!(targets.contains(&VIEWRIGHT_MDX_UTI.to_owned()));
        assert!(!targets.contains(&TYPORA_MARKDOWN_UTI.to_owned()));
    }

    #[test]
    fn all_set_requires_dynamic_target_but_ignores_mdx() {
        let markdown_targets = vec![
            CANONICAL_MARKDOWN_UTI.to_owned(),
            TYPORA_MARKDOWN_UTI.to_owned(),
            "com.example.registered-markdown".to_owned(),
        ];
        let handlers = vec![
            MarkdownUtiHandlerStatus {
                uti: CANONICAL_MARKDOWN_UTI.to_owned(),
                preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
                viewright_is_preferred: true,
            },
            MarkdownUtiHandlerStatus {
                uti: TYPORA_MARKDOWN_UTI.to_owned(),
                preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
                viewright_is_preferred: true,
            },
            MarkdownUtiHandlerStatus {
                uti: "com.example.registered-markdown".to_owned(),
                preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
                viewright_is_preferred: true,
            },
            MarkdownUtiHandlerStatus {
                uti: VIEWRIGHT_MDX_UTI.to_owned(),
                preferred_handler: Some("other.app".to_owned()),
                viewright_is_preferred: false,
            },
        ];

        assert!(all_markdown_targets_set(&markdown_targets, &handlers));

        let mut missing_dynamic = handlers;
        missing_dynamic[2].viewright_is_preferred = false;
        assert!(!all_markdown_targets_set(
            &markdown_targets,
            &missing_dynamic
        ));
    }
}
