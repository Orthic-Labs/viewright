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

/// "Open from clipboard" / paste: inspect the platform clipboard and return the richest thing we can
/// open — files, then a bitmap/image, then text.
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
    #[cfg(target_os = "macos")]
    {
        let paths = macos_clipboard_file_paths();
        if !paths.is_empty() {
            let granted: Vec<String> = paths
                .iter()
                .filter_map(|p| broker.grant_existing_file_path(p).ok())
                .collect();
            if !granted.is_empty() {
                return Ok(ClipboardContent::Files { paths: granted });
            }
        }
        if let Some(path) = macos_clipboard_image_to_temp_png(&broker)? {
            return Ok(ClipboardContent::Image { path });
        }
        if let Some(text) = macos_clipboard_text() {
            if !text.is_empty() {
                return Ok(ClipboardContent::Text { text });
            }
        }
        Ok(ClipboardContent::Empty)
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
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
    purge_stale_clipboard_files(&dir);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let path = dir.join(format!("clipboard-{stamp}.bmp"));
    std::fs::write(&path, &bmp).map_err(|e| e.to_string())?;
    Ok(broker.grant_existing_file_path(&path).ok())
}

/// Delete clipboard temp files older than 1 hour from the given directory. Ignores individual
/// deletion failures (the file may have been cleaned up already).
fn purge_stale_clipboard_files(dir: &std::path::Path) {
    let cutoff = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let Ok(meta) = entry.metadata() else { continue };
        let Ok(modified) = meta.modified() else {
            continue;
        };
        if modified < cutoff {
            let _ = std::fs::remove_file(entry.path());
        }
    }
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

#[cfg(target_os = "macos")]
fn run_osascript<I, S>(lines: I) -> Result<String, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut cmd = std::process::Command::new("/usr/bin/osascript");
    for line in lines {
        cmd.arg("-e").arg(line.as_ref());
    }
    let output = cmd.output().map_err(|e| e.to_string())?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

#[cfg(target_os = "macos")]
fn macos_clipboard_file_paths() -> Vec<std::path::PathBuf> {
    let out = run_osascript([
        "use framework \"AppKit\"",
        "use scripting additions",
        "set pb to current application's NSPasteboard's generalPasteboard()",
        "set urlClass to current application's NSURL",
        "set urls to pb's readObjectsForClasses:{urlClass} options:(missing value)",
        "if urls is missing value then return \"\"",
        "set out to {}",
        "repeat with u in urls",
        "if (u's isFileURL()) as boolean then set end of out to (u's |path|()) as text",
        "end repeat",
        "set AppleScript's text item delimiters to linefeed",
        "return out as text",
    ])
    .unwrap_or_default();
    out.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(std::path::PathBuf::from)
        .collect()
}

#[cfg(target_os = "macos")]
fn macos_clipboard_text() -> Option<String> {
    let output = std::process::Command::new("/usr/bin/pbpaste")
        .arg("-Prefer")
        .arg("txt")
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout).to_string();
    (!text.is_empty()).then_some(text)
}

#[cfg(target_os = "macos")]
fn macos_clipboard_image_to_temp_png(broker: &PathBroker) -> Result<Option<String>, String> {
    let dir = std::env::temp_dir().join("viewright-clipboard");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    purge_stale_clipboard_files(&dir);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let path = dir.join(format!("clipboard-{stamp}.png"));
    let path_string = path.to_string_lossy().into_owned();
    let script = vec![
        "try".to_string(),
        "set imageData to (the clipboard as «class PNGf»)".to_string(),
        format!(
            "set outPath to POSIX file {}",
            applescript_string(&path_string)
        ),
        "set fileRef to open for access outPath with write permission".to_string(),
        "set eof fileRef to 0".to_string(),
        "write imageData to fileRef".to_string(),
        "close access fileRef".to_string(),
        "return \"ok\"".to_string(),
        "on error".to_string(),
        "try".to_string(),
        "close access outPath".to_string(),
        "end try".to_string(),
        "return \"\"".to_string(),
        "end try".to_string(),
    ];
    let wrote = run_osascript(script).unwrap_or_default() == "ok";
    if wrote && path.is_file() {
        return Ok(broker.grant_existing_file_path(&path).ok());
    }
    let _ = std::fs::remove_file(&path);
    Ok(None)
}

#[cfg(target_os = "macos")]
fn applescript_string(value: &str) -> String {
    let escaped = value.replace('\\', "\\\\").replace('"', "\\\"");
    format!("\"{escaped}\"")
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
    // Pre-warm the font family cache on a background thread so the first `list_system_fonts` call
    // doesn't block the IPC thread with a filesystem dir-walk.
    std::thread::spawn(|| {
        let _ = macos_system_font_families();
    });
}

#[cfg(not(target_os = "macos"))]
pub fn warm_font_cache() {}

#[cfg(target_os = "macos")]
fn macos_system_font_families() -> Vec<String> {
    use std::collections::BTreeMap;
    use std::sync::OnceLock;

    static CACHE: OnceLock<Vec<String>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            let mut fonts = BTreeMap::<String, String>::new();
            let mut dirs = vec![
                std::path::PathBuf::from("/System/Library/Fonts"),
                std::path::PathBuf::from("/Library/Fonts"),
            ];
            if let Ok(home) = std::env::var("HOME") {
                dirs.push(std::path::PathBuf::from(home).join("Library/Fonts"));
            }
            for dir in dirs {
                let Ok(entries) = std::fs::read_dir(dir) else {
                    continue;
                };
                for entry in entries.filter_map(Result::ok) {
                    let path = entry.path();
                    if !path.is_file() {
                        continue;
                    }
                    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
                        continue;
                    };
                    if !matches!(
                        ext.to_ascii_lowercase().as_str(),
                        "ttf" | "ttc" | "otf" | "dfont"
                    ) {
                        continue;
                    }
                    let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                        continue;
                    };
                    let family = font_family_from_file_stem(stem);
                    if !family.is_empty() {
                        fonts.entry(family.to_lowercase()).or_insert(family);
                    }
                }
            }
            fonts.into_values().collect()
        })
        .clone()
}

#[cfg(target_os = "macos")]
fn font_family_from_file_stem(stem: &str) -> String {
    let mut family = stem
        .split(['-', '_'])
        .next()
        .unwrap_or(stem)
        .trim()
        .to_string();
    if family.ends_with("UI") {
        family = family.replace("UI", " UI");
    }
    family
}

#[cfg(any(windows, test))]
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
