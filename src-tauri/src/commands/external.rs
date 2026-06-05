use tauri::State;

use super::common::authorize_existing_for_read;
use crate::path_broker::PathBroker;

/// Open the WebView2 devtools (Chromium inspector) for this window — bound to F12 in the frontend.
/// The inspector sees the whole webview, so it works on BOTH the disk-HTML and localhost iframe
/// previews. `WebviewWindow::open_devtools` is gated by tauri's own `devtools` feature, which we
/// enable in Cargo.toml — so it's available in ALL builds (debug AND release) and needs no cfg here.
/// (The earlier `#[cfg(feature = "devtools")]` was wrong: it referenced viewright's crate features,
/// not tauri's, so it was always false in release and silently compiled a no-op — F12 did nothing.)
#[tauri::command]
pub fn open_devtools(window: tauri::WebviewWindow) {
    window.open_devtools();
}

fn external_scheme_allowed(url: &str) -> bool {
    let lower = url.trim_start().to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")
}

#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    let trimmed = url.trim_start();
    if external_scheme_allowed(trimmed) {
        opener::open(trimmed).map_err(|e| e.to_string())
    } else {
        Err("blocked: only http(s)/mailto links open externally".into())
    }
}

#[tauri::command]
pub fn edit_image_external(path: String, broker: State<PathBroker>) -> Result<(), String> {
    let path = authorize_existing_for_read(&path, &broker)?;
    #[cfg(target_os = "windows")]
    {
        let mspaint = std::env::var("SystemRoot")
            .map(|root| format!("{root}\\System32\\mspaint.exe"))
            .unwrap_or_else(|_| "mspaint.exe".to_string());
        match std::process::Command::new(&mspaint).arg(&path).spawn() {
            Ok(_) => return Ok(()),
            Err(_) => opener::open(&path).map_err(|e| e.to_string()),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        opener::open(&path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn reveal_in_file_explorer(path: String, broker: State<PathBroker>) -> Result<(), String> {
    let path = authorize_existing_for_read(&path, &broker)?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{path}"))
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let path = std::path::PathBuf::from(path);
        let folder = path
            .parent()
            .ok_or_else(|| "file has no parent folder".to_string())?;
        opener::open(folder).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn list_system_fonts() -> Result<Vec<String>, String> {
    Ok(system_font_families())
}

#[cfg(windows)]
fn system_font_families() -> Vec<String> {
    use std::collections::BTreeMap;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    use winreg::RegKey;

    let mut fonts = BTreeMap::<String, String>::new();
    for hive in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        let root = RegKey::predef(hive);
        let Ok(key) = root.open_subkey_with_flags(
            r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
            KEY_READ,
        ) else {
            continue;
        };
        for item in key.enum_values().filter_map(Result::ok) {
            if let Some(family) = font_family_from_registry_name(&item.0) {
                fonts.entry(family.to_lowercase()).or_insert(family);
            }
        }
    }
    fonts.into_values().collect()
}

#[cfg(not(windows))]
fn system_font_families() -> Vec<String> {
    Vec::new()
}

fn font_family_from_registry_name(name: &str) -> Option<String> {
    let mut family = name
        .split(" (")
        .next()
        .unwrap_or(name)
        .trim()
        .trim_start_matches('@')
        .trim()
        .to_string();
    if family.is_empty() {
        return None;
    }
    const STYLE_SUFFIXES: &[&str] = &[
        " Bold Italic",
        " Bold Oblique",
        " Semibold Italic",
        " SemiBold Italic",
        " Semilight Italic",
        " SemiLight Italic",
        " Light Italic",
        " Medium Italic",
        " Regular Italic",
        " Bold",
        " Oblique",
        " Italic",
        " Semibold",
        " SemiBold",
        " Semilight",
        " SemiLight",
        " Regular",
        " Medium",
        " Light",
    ];
    loop {
        let Some(suffix) = STYLE_SUFFIXES
            .iter()
            .find(|suffix| family.len() > suffix.len() + 1 && family.ends_with(**suffix))
        else {
            break;
        };
        let next_len = family.len() - suffix.len();
        family.truncate(next_len);
        family = family.trim().to_string();
    }
    if family.is_empty() {
        None
    } else {
        Some(family)
    }
}

#[cfg(test)]
mod tests {
    use super::{external_scheme_allowed, font_family_from_registry_name};

    #[test]
    fn allows_web_and_mail_any_case() {
        assert!(external_scheme_allowed("https://example.com"));
        assert!(external_scheme_allowed("HTTP://Example.com"));
        assert!(external_scheme_allowed("MailTo:a@b.com"));
        assert!(external_scheme_allowed("  https://x.com"));
    }

    #[test]
    fn blocks_dangerous_schemes() {
        assert!(!external_scheme_allowed("file:///etc/passwd"));
        assert!(!external_scheme_allowed("javascript:alert(1)"));
        assert!(!external_scheme_allowed("ms-msdt:/id"));
        assert!(!external_scheme_allowed("data:text/html,<script>"));
        assert!(!external_scheme_allowed("/relative/path"));
    }

    #[test]
    fn normalizes_windows_font_registry_names_to_families() {
        assert_eq!(
            font_family_from_registry_name("Arial Bold Italic (TrueType)").as_deref(),
            Some("Arial")
        );
        assert_eq!(
            font_family_from_registry_name("Segoe UI Variable Display Light (TrueType)").as_deref(),
            Some("Segoe UI Variable Display")
        );
        assert_eq!(
            font_family_from_registry_name("Arial Black (TrueType)").as_deref(),
            Some("Arial Black")
        );
    }
}
