use crate::error::ViewRightError;

/// The first call walks the OS font catalog (AppKit via osascript on macOS, a two-hive registry
/// scan on Windows) — subprocess/registry work that must not run on the IPC/UI thread. Later calls
/// hit the warm `OnceLock` cache and return quickly, but still run on the blocking pool for
/// symmetry.
#[tauri::command]
pub async fn list_system_fonts() -> Result<Vec<String>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(|| Ok(system_font_families()))
        .await
        .map_err(|e| ViewRightError::Other(e.to_string()))?
}
#[cfg(windows)]
fn system_font_families() -> Vec<String> {
    use std::collections::BTreeMap;
    use std::sync::OnceLock;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    use winreg::RegKey;

    // Mirrors the macOS warm-cache pattern below: the registry walk only ever runs once per process,
    // not on every `list_system_fonts` call (Settings could otherwise re-walk both hives each time).
    static CACHE: OnceLock<Vec<String>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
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
        })
        .clone()
}

#[cfg(not(windows))]
fn system_font_families() -> Vec<String> {
    #[cfg(target_os = "macos")]
    {
        macos_system_font_families()
    }
    #[cfg(not(target_os = "macos"))]
    {
        Vec::new()
    }
}

#[cfg(target_os = "macos")]
pub fn warm_font_cache() {
    std::thread::spawn(|| {
        let _ = macos_system_font_families();
    });
}

// Same warm-on-startup shape as macOS: populate the OnceLock cache on a background thread so the
// first real `list_system_fonts` call (from Settings) doesn't pay for the registry walk.
#[cfg(windows)]
pub fn warm_font_cache() {
    std::thread::spawn(|| {
        let _ = system_font_families();
    });
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn warm_font_cache() {}

#[cfg(target_os = "macos")]
fn macos_system_font_families() -> Vec<String> {
    use std::collections::BTreeMap;
    use std::sync::OnceLock;

    static CACHE: OnceLock<Vec<String>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            let mut fonts = BTreeMap::<String, String>::new();
            let out = super::apple_script::run_osascript([
                "use framework \"AppKit\"",
                "use scripting additions",
                "set families to current application's NSFontManager's sharedFontManager()'s availableFontFamilies()",
                "set out to {}",
                "repeat with f in families",
                "set end of out to f as text",
                "end repeat",
                "set AppleScript's text item delimiters to linefeed",
                "return out as text",
            ])
            .unwrap_or_default();
            for family in out.lines().map(str::trim).filter(|line| !line.is_empty()) {
                fonts
                    .entry(family.to_lowercase())
                    .or_insert_with(|| family.to_string());
            }
            fonts.into_values().collect()
        })
        .clone()
}

#[cfg(windows)]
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
    while let Some(suffix) = STYLE_SUFFIXES
        .iter()
        .find(|suffix| family.len() > suffix.len() + 1 && family.ends_with(**suffix))
    {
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

#[cfg(all(test, windows))]
mod tests {
    use super::font_family_from_registry_name;

    #[test]
    fn strips_type_suffix_and_style_words() {
        assert_eq!(
            font_family_from_registry_name("Arial Bold Italic (TrueType)").as_deref(),
            Some("Arial")
        );
        assert_eq!(
            font_family_from_registry_name("Segoe UI Semibold (TrueType)").as_deref(),
            Some("Segoe UI")
        );
    }

    #[test]
    fn strips_at_prefix_and_rejects_empty() {
        assert_eq!(
            font_family_from_registry_name("@Meiryo (TrueType)").as_deref(),
            Some("Meiryo")
        );
        assert_eq!(font_family_from_registry_name("   "), None);
    }
}
