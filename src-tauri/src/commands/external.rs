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

/// What "Open from clipboard" / paste found on the clipboard. Tagged for the frontend: copied files
/// (CF_HDROP) win, then a bitmap (CF_DIB → temp `.bmp`), then plain text (CF_UNICODETEXT).
#[derive(serde::Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ClipboardContent {
    /// Files copied in Explorer — granted paths the frontend opens like drag-drop.
    Files { paths: Vec<String> },
    /// A bitmap (e.g. a screenshot) written to a granted temp `.bmp` the frontend opens as an image.
    Image { path: String },
    /// Plain Unicode text — the frontend drops it into a new untitled draft.
    Text { text: String },
    /// Nothing we can open.
    Empty,
}

/// "Open from clipboard" / paste: inspect the Windows clipboard and return the richest thing we can
/// open — files, then a bitmap, then text. Windows only; everywhere else returns `Empty`.
#[tauri::command]
pub fn read_clipboard_content(broker: State<PathBroker>) -> Result<ClipboardContent, String> {
    #[cfg(target_os = "windows")]
    {
        let paths = clipboard_file_paths()?;
        if !paths.is_empty() {
            let granted: Vec<String> = paths
                .iter()
                .filter_map(|p| broker.grant_existing_file_path(p).ok())
                .collect();
            if !granted.is_empty() {
                return Ok(ClipboardContent::Files { paths: granted });
            }
        }
        if let Some(path) = clipboard_image_to_temp_bmp(&broker)? {
            return Ok(ClipboardContent::Image { path });
        }
        if let Some(text) = clipboard_unicode_text()? {
            if !text.is_empty() {
                return Ok(ClipboardContent::Text { text });
            }
        }
        Ok(ClipboardContent::Empty)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = broker;
        Ok(ClipboardContent::Empty)
    }
}

#[cfg(target_os = "windows")]
fn clipboard_file_paths() -> Result<Vec<std::path::PathBuf>, String> {
    use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
    use windows::Win32::System::Ole::CF_HDROP;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    unsafe {
        OpenClipboard(None).map_err(|e| e.to_string())?;
        // Always close the clipboard, even on early return.
        let read = (|| -> Result<Vec<std::path::PathBuf>, String> {
            let handle = match GetClipboardData(CF_HDROP.0 as u32) {
                Ok(h) if !h.0.is_null() => h,
                _ => return Ok(Vec::new()), // no file list on the clipboard
            };
            let hdrop = HDROP(handle.0);
            let count = DragQueryFileW(hdrop, u32::MAX, None);
            let mut paths = Vec::with_capacity(count as usize);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None); // length in chars, excluding NUL
                if len == 0 {
                    continue;
                }
                let mut buf = vec![0u16; (len + 1) as usize];
                let written = DragQueryFileW(hdrop, i, Some(&mut buf));
                if written > 0 {
                    paths.push(std::path::PathBuf::from(String::from_utf16_lossy(
                        &buf[..written as usize],
                    )));
                }
            }
            Ok(paths)
        })();
        let _ = CloseClipboard();
        read
    }
}

/// Read the raw CF_DIB blob (a BITMAPINFO + pixels — a BMP file minus its 14-byte file header).
#[cfg(target_os = "windows")]
fn clipboard_dib_bytes() -> Result<Option<Vec<u8>>, String> {
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
    use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
    use windows::Win32::System::Ole::CF_DIB;

    unsafe {
        OpenClipboard(None).map_err(|e| e.to_string())?;
        let read = (|| -> Result<Option<Vec<u8>>, String> {
            let handle = match GetClipboardData(CF_DIB.0 as u32) {
                Ok(h) if !h.0.is_null() => h,
                _ => return Ok(None),
            };
            let hglobal = HGLOBAL(handle.0);
            let size = GlobalSize(hglobal);
            if size == 0 {
                return Ok(None);
            }
            let ptr = GlobalLock(hglobal);
            if ptr.is_null() {
                return Err("GlobalLock failed for clipboard bitmap".into());
            }
            let bytes = std::slice::from_raw_parts(ptr as *const u8, size).to_vec();
            let _ = GlobalUnlock(hglobal);
            Ok(Some(bytes))
        })();
        let _ = CloseClipboard();
        read
    }
}

/// Read CF_UNICODETEXT as a Rust string (trimmed at the first NUL).
#[cfg(target_os = "windows")]
fn clipboard_unicode_text() -> Result<Option<String>, String> {
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
    use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
    use windows::Win32::System::Ole::CF_UNICODETEXT;

    unsafe {
        OpenClipboard(None).map_err(|e| e.to_string())?;
        let read = (|| -> Result<Option<String>, String> {
            let handle = match GetClipboardData(CF_UNICODETEXT.0 as u32) {
                Ok(h) if !h.0.is_null() => h,
                _ => return Ok(None),
            };
            let hglobal = HGLOBAL(handle.0);
            let size = GlobalSize(hglobal); // bytes
            if size < 2 {
                return Ok(None);
            }
            let ptr = GlobalLock(hglobal);
            if ptr.is_null() {
                return Err("GlobalLock failed for clipboard text".into());
            }
            let count = size / 2;
            let wide = std::slice::from_raw_parts(ptr as *const u16, count);
            let end = wide.iter().position(|&c| c == 0).unwrap_or(count);
            let text = String::from_utf16_lossy(&wide[..end]);
            let _ = GlobalUnlock(hglobal);
            Ok(Some(text))
        })();
        let _ = CloseClipboard();
        read
    }
}

/// A clipboard bitmap → a granted temp `.bmp` path (CF_DIB just needs the 14-byte file header
/// prepended — `.bmp` is a format ViewRight already opens, so no image-encoding crate is needed).
#[cfg(target_os = "windows")]
fn clipboard_image_to_temp_bmp(broker: &PathBroker) -> Result<Option<String>, String> {
    let Some(dib) = clipboard_dib_bytes()? else {
        return Ok(None);
    };
    let Some(bmp) = dib_to_bmp(&dib) else {
        return Ok(None);
    };
    let dir = std::env::temp_dir().join("viewright-clipboard");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let path = dir.join(format!("clipboard-{stamp}.bmp"));
    std::fs::write(&path, &bmp).map_err(|e| e.to_string())?;
    Ok(broker.grant_existing_file_path(&path).ok())
}

/// Wrap a CF_DIB blob in a BMP file: a 14-byte BITMAPFILEHEADER then the DIB verbatim. `bfOffBits`
/// must skip the info header, any BI_BITFIELDS color masks, and the palette to point at the pixels.
/// Returns None for unsupported/short headers (e.g. legacy BITMAPCOREHEADER). Pure — unit-tested.
#[cfg(target_os = "windows")]
fn dib_to_bmp(dib: &[u8]) -> Option<Vec<u8>> {
    if dib.len() < 40 {
        return None;
    }
    let header_size = u32::from_le_bytes([dib[0], dib[1], dib[2], dib[3]]) as usize;
    if header_size < 40 || dib.len() < header_size {
        return None; // only BITMAPINFOHEADER (40) and newer are supported
    }
    let bit_count = u16::from_le_bytes([dib[14], dib[15]]) as usize;
    let compression = u32::from_le_bytes([dib[16], dib[17], dib[18], dib[19]]);
    let clr_used = u32::from_le_bytes([dib[32], dib[33], dib[34], dib[35]]) as usize;
    let mask_bytes = match compression {
        3 => 12, // BI_BITFIELDS: 3 DWORD color masks
        6 => 16, // BI_ALPHABITFIELDS: 4 DWORD masks
        _ => 0,
    };
    let palette_colors = if bit_count <= 8 {
        if clr_used != 0 {
            clr_used
        } else {
            1usize << bit_count
        }
    } else {
        clr_used
    };
    let off_bits = 14 + header_size + mask_bytes + palette_colors * 4;
    // Reject a malformed DIB whose computed pixel offset lands past the end of the data — it would
    // produce a BMP with bfOffBits pointing beyond the pixels (an unreadable file). Not a memory-
    // safety issue (Rust is bounds-checked), but better to refuse than to write garbage.
    if off_bits > 14 + dib.len() {
        return None;
    }
    let file_size = 14 + dib.len();
    let mut out = Vec::with_capacity(file_size);
    out.extend_from_slice(b"BM");
    out.extend_from_slice(&(file_size as u32).to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes()); // bfReserved1/2
    out.extend_from_slice(&(off_bits as u32).to_le_bytes());
    out.extend_from_slice(dib);
    Some(out)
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

    #[cfg(target_os = "windows")]
    fn info_header(bit_count: u16, compression: u32, clr_used: u32, trailing: usize) -> Vec<u8> {
        let mut dib = vec![0u8; 40 + trailing];
        dib[0..4].copy_from_slice(&40u32.to_le_bytes()); // biSize = BITMAPINFOHEADER
        dib[14..16].copy_from_slice(&bit_count.to_le_bytes());
        dib[16..20].copy_from_slice(&compression.to_le_bytes());
        dib[32..36].copy_from_slice(&clr_used.to_le_bytes());
        dib
    }

    #[cfg(target_os = "windows")]
    fn off_bits(bmp: &[u8]) -> u32 {
        u32::from_le_bytes([bmp[10], bmp[11], bmp[12], bmp[13]])
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dib_to_bmp_writes_a_valid_file_header() {
        use super::dib_to_bmp;
        // 24-bit, no palette, no masks: pixels start right after the 14+40 headers.
        let dib = info_header(24, 0, 0, 16);
        let bmp = dib_to_bmp(&dib).expect("24-bit DIB should convert");
        assert_eq!(&bmp[0..2], b"BM");
        assert_eq!(off_bits(&bmp), 54); // 14 + 40
        assert_eq!(
            u32::from_le_bytes([bmp[2], bmp[3], bmp[4], bmp[5]]) as usize,
            14 + dib.len()
        );
        // 8-bit implicit 256-colour palette pushes the pixel offset past the palette. The DIB must
        // actually CONTAIN that palette (256*4 bytes) + some pixels, else the off_bits>len guard
        // correctly rejects it as malformed.
        let pal = dib_to_bmp(&info_header(8, 0, 0, 256 * 4 + 8)).unwrap();
        assert_eq!(off_bits(&pal), 14 + 40 + 256 * 4);
        // BI_BITFIELDS (compression 3) adds three DWORD colour masks (12 bytes) before the pixels.
        let bf = dib_to_bmp(&info_header(32, 3, 0, 12 + 8)).unwrap();
        assert_eq!(off_bits(&bf), 14 + 40 + 12);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dib_to_bmp_rejects_offset_past_pixels() {
        use super::dib_to_bmp;
        // Declares a 256-colour palette but carries none of it → pixel offset would land past EOF.
        assert!(dib_to_bmp(&info_header(8, 0, 0, 4)).is_none());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dib_to_bmp_rejects_short_or_legacy_headers() {
        use super::dib_to_bmp;
        assert!(dib_to_bmp(&[0u8; 8]).is_none()); // too short
        let mut core = vec![0u8; 12];
        core[0] = 12; // BITMAPCOREHEADER — unsupported
        assert!(dib_to_bmp(&core).is_none());
    }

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
