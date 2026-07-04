use tauri::State;

use super::common::authorize_existing_for_read;
use crate::error::{broker_error, ViewRightError};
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
pub fn open_external(url: String) -> Result<(), ViewRightError> {
    let trimmed = url.trim_start();
    if external_scheme_allowed(trimmed) {
        opener::open(trimmed).map_err(|e| ViewRightError::Other(e.to_string()))
    } else {
        Err(ViewRightError::Other(
            "blocked: only http(s)/mailto links open externally".into(),
        ))
    }
}

#[tauri::command]
pub fn edit_image_external(path: String, broker: State<PathBroker>) -> Result<(), ViewRightError> {
    let path = authorize_existing_for_read(&path, &broker).map_err(broker_error)?;
    #[cfg(target_os = "windows")]
    {
        let mspaint = std::env::var("SystemRoot")
            .map(|root| format!("{root}\\System32\\mspaint.exe"))
            .unwrap_or_else(|_| "mspaint.exe".to_string());
        match std::process::Command::new(&mspaint).arg(&path).spawn() {
            Ok(_) => Ok(()),
            Err(_) => opener::open(&path).map_err(|e| ViewRightError::Other(e.to_string())),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        opener::open(&path).map_err(|e| ViewRightError::Other(e.to_string()))
    }
}

#[tauri::command]
pub fn reveal_in_file_explorer(
    path: String,
    broker: State<PathBroker>,
) -> Result<(), ViewRightError> {
    let path = authorize_existing_for_read(&path, &broker).map_err(broker_error)?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{path}"))
            .spawn()
            .map(|_| ())
            .map_err(|e| ViewRightError::Other(e.to_string()))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let path = std::path::PathBuf::from(path);
        #[cfg(target_os = "macos")]
        {
            if std::process::Command::new("/usr/bin/open")
                .arg("-R")
                .arg(&path)
                .spawn()
                .is_ok()
            {
                return Ok(());
            }
        }
        let folder = path
            .parent()
            .ok_or_else(|| ViewRightError::FileNotFound("file has no parent folder".into()))?;
        opener::open(folder).map_err(|e| ViewRightError::Other(e.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::external_scheme_allowed;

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
}
