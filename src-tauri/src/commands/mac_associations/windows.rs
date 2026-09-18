// ---------------------------------------------------------------------------
// Windows implementation — read registered ProgIDs, never write UserChoice
// ---------------------------------------------------------------------------

use super::*;

#[cfg(windows)]
mod windows_impl {
    use super::{
        FileAssociationFormatGroup, FileAssociationFormatStatus, MarkdownUtiHandlerStatus,
    };
    use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_CURRENT_USER};
    use winreg::RegKey;

    /// Tauri's Windows bundle registers these class names from the association
    /// `name` fields in `tauri.conf.json`. Keep this mapping explicit so a
    /// changed display name cannot silently make status report a false match.
    pub(super) fn registered_class_name(format_id: &str) -> Option<&'static str> {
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

    fn read_string(key: &RegKey, name: &str) -> Option<String> {
        key.get_value::<String, _>(name)
            .ok()
            .filter(|value| !value.is_empty())
    }

    fn user_choice(extension: &str) -> Option<String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let path = format!(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.{extension}\\UserChoice"
        );
        hkcu.open_subkey(path)
            .ok()
            .and_then(|key| read_string(&key, "ProgId"))
    }

    fn registered_handler(extension: &str) -> Option<String> {
        // HKCU is where the installer writes per-user classes. HKCR is the
        // merged read-only view and covers machine installs or older bundles.
        let extension_path = format!("Software\\Classes\\.{extension}");
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        hkcu.open_subkey(&extension_path)
            .ok()
            .and_then(|key| read_string(&key, ""))
            .or_else(|| {
                let hkcr = RegKey::predef(HKEY_CLASSES_ROOT);
                hkcr.open_subkey(format!(".{extension}"))
                    .ok()
                    .and_then(|key| read_string(&key, ""))
            })
    }

    fn handler_for_extension(extension: &str, expected_class: &str) -> MarkdownUtiHandlerStatus {
        let preferred_handler = user_choice(extension).or_else(|| registered_handler(extension));
        let viewright_is_preferred = preferred_handler
            .as_deref()
            .map(|handler| handler.eq_ignore_ascii_case(expected_class))
            .unwrap_or(false);
        MarkdownUtiHandlerStatus {
            // Windows has no UTI. Prefixing the extension keeps this field
            // unambiguous for existing clients that display it as an ID.
            uti: format!("extension:.{extension}"),
            preferred_handler,
            viewright_is_preferred,
        }
    }

    pub(super) fn file_association_format_status(
        group: &FileAssociationFormatGroup,
    ) -> Result<FileAssociationFormatStatus, String> {
        let expected_class = registered_class_name(&group.format_id).ok_or_else(|| {
            format!(
                "Unknown Windows file association format: {}",
                group.format_id
            )
        })?;
        let handlers = group
            .extensions
            .iter()
            .map(|extension| handler_for_extension(extension, expected_class))
            .collect::<Vec<_>>();
        let all_set = !handlers.is_empty()
            && handlers
                .iter()
                .all(|handler| handler.viewright_is_preferred);
        Ok(FileAssociationFormatStatus {
            format_id: group.format_id.clone(),
            extensions: group.extensions.clone(),
            handlers,
            all_set,
        })
    }

    pub(super) fn open_default_apps() -> Result<(), String> {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:defaultapps")
            .spawn()
            .map(|_| ())
            .map_err(|error| format!("Could not open Windows Default apps: {error}"))
    }
}

/// Registry reads (HKCU/HKCR per extension) run on a blocking-pool thread.
/// `markdown_association_status_impl` stays sync so the sync `set_markdown_default_handler`
/// command below can reuse it.
#[cfg(windows)]
#[tauri::command]
pub async fn markdown_association_status() -> Result<MarkdownAssociationStatus, String> {
    tauri::async_runtime::spawn_blocking(markdown_association_status_impl)
        .await
        .map_err(|error| format!("association status worker failed: {error}"))?
}

#[cfg(windows)]
fn markdown_association_status_impl() -> Result<MarkdownAssociationStatus, String> {
    let markdown = file_association_format_groups()
        .into_iter()
        .find(|group| group.format_id == "md")
        .ok_or_else(|| "Markdown association group is missing from format manifest.".to_string())?;
    let status = windows_impl::file_association_format_status(&markdown)?;
    Ok(MarkdownAssociationStatus {
        md_resolved_uti: None,
        handlers: status.handlers,
        view_right_supports: markdown
            .extensions
            .iter()
            .map(|extension| format!("extension:.{extension}"))
            .collect(),
        typora_support: None,
        typora_exports: None,
    })
}

#[cfg(windows)]
#[tauri::command]
pub fn set_markdown_default_handler(
    _app: tauri::AppHandle,
) -> Result<SetMarkdownDefaultHandlerResult, String> {
    let status = markdown_association_status_impl()?;
    windows_impl::open_default_apps()?;
    let all_set = status
        .handlers
        .iter()
        .all(|handler| handler.viewright_is_preferred);
    Ok(SetMarkdownDefaultHandlerResult {
        handlers: status.handlers,
        all_set,
    })
}

#[cfg(windows)]
#[tauri::command]
pub async fn file_association_status() -> Result<FileAssociationStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let formats = file_association_format_groups()
            .iter()
            .map(windows_impl::file_association_format_status)
            .collect::<Result<Vec<_>, _>>()?;
        Ok(FileAssociationStatus { formats })
    })
    .await
    .map_err(|error| format!("association status worker failed: {error}"))?
}

#[cfg(windows)]
#[tauri::command]
pub async fn set_file_association_defaults(
    _app: tauri::AppHandle,
    _format_ids: Vec<String>,
) -> Result<SetFileAssociationDefaultsResult, String> {
    // Windows protects UserChoice with a system-managed hash. Never write it
    // from ViewRight or make this legacy mutator look successful.
    Err(
        "Windows protects file defaults. Open Windows Default apps to choose ViewRight."
            .to_string(),
    )
}

#[cfg(windows)]
#[tauri::command]
pub fn open_file_association_settings(format_ids: Vec<String>) -> Result<(), String> {
    let _ = selected_file_association_groups(&format_ids)?;
    windows_impl::open_default_apps()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn windows_classes_match_installer_association_names() {
        assert_eq!(
            windows_impl::registered_class_name("md"),
            Some("ViewRight Markdown Document")
        );
        assert_eq!(
            windows_impl::registered_class_name("txt"),
            Some("ViewRight Text and Code Document")
        );
        assert_eq!(
            windows_impl::registered_class_name("image"),
            Some("ViewRight Image Document")
        );
        assert_eq!(windows_impl::registered_class_name("unknown"), None);
    }
}
