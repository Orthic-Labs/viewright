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

/// Open DevTools AND arm the element-picker (CDP `Overlay.setInspectMode`) so the next click in the
/// page selects that node — browser-style right-click → Inspect. Windows/WebView2 only; everywhere
/// else (and on any failure) this is just a plain devtools open. Bound to the HTML context-menu
/// "Inspect" item, NOT to F12 (F12 stays the source-drawer toggle).
#[tauri::command]
pub fn arm_inspect(window: tauri::WebviewWindow) -> Result<(), String> {
    window.open_devtools();

    #[cfg(target_os = "windows")]
    window
        .with_webview(|webview| {
            // with_webview runs this on the UI/STA thread — required for WebView2 calls.
            unsafe {
                if let Ok(core) = webview.controller().CoreWebView2() {
                    arm_inspect_cdp(core);
                }
            }
        })
        .map_err(|e| e.to_string())?;

    Ok(())
}

/// Chain the CDP calls: issue the NEXT only after the PREVIOUS completes. WebView2 dispatches CDP
/// calls in order but may *process* them out of order if not awaited — so we drive the sequence from
/// each completion handler rather than fire-and-forget. DOM.enable → Overlay.enable → setInspectMode.
#[cfg(target_os = "windows")]
fn arm_inspect_cdp(core: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2) {
    const STEPS: &[(&str, &str)] = &[
        ("DOM.enable", "{}"),
        ("Overlay.enable", "{}"),
        (
            "Overlay.setInspectMode",
            r#"{"mode":"searchForNode","highlightConfig":{"showInfo":true,"showStyles":true,"contentColor":{"r":111,"g":168,"b":220,"a":0.66},"paddingColor":{"r":147,"g":196,"b":125,"a":0.55},"marginColor":{"r":246,"g":178,"b":107,"a":0.66}}}"#,
        ),
    ];
    fire_cdp_step(core, STEPS, 0);
}

#[cfg(target_os = "windows")]
fn fire_cdp_step(
    core: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2,
    steps: &'static [(&'static str, &'static str)],
    index: usize,
) {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows::core::{HSTRING, PCWSTR};

    let Some((method, params)) = steps.get(index) else {
        return;
    };
    let method_w = HSTRING::from(*method);
    let params_w = HSTRING::from(*params);
    let core_next = core.clone();
    // On completion, advance the chain.
    let handler =
        CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |_hr, _json| {
            fire_cdp_step(core_next.clone(), steps, index + 1);
            Ok(())
        }));
    unsafe {
        // Binding is `CallDevToolsProtocolMethod` (NO `Async` — that's the .NET name). WebView2 copies
        // the param strings synchronously, so method_w/params_w only need to live until this returns.
        let _ = core.CallDevToolsProtocolMethod(
            PCWSTR(method_w.as_ptr()),
            PCWSTR(params_w.as_ptr()),
            &handler,
        );
    }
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
            Ok(_) => Ok(()),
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
