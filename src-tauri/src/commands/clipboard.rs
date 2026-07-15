use tauri::{AppHandle, Manager};

use crate::error::ViewRightError;
use crate::path_broker::PathBroker;

#[cfg(target_os = "macos")]
use super::apple_script::{applescript_string, run_osascript};

/// What "Open from clipboard" / paste found on the clipboard. Tagged for the frontend: copied files
/// (CF_HDROP) win, then a bitmap (CF_DIB -> temp `.bmp`), then plain text (CF_UNICODETEXT).
#[derive(serde::Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ClipboardContent {
    /// Files copied in Explorer - granted paths the frontend opens like drag-drop.
    Files { paths: Vec<String> },
    /// A bitmap (e.g. a screenshot) written to a granted temp `.bmp` the frontend opens as an image.
    Image { path: String },
    /// Plain Unicode text - the frontend drops it into a new untitled draft.
    Text { text: String },
    /// Nothing we can open.
    Empty,
}

/// "Open from clipboard" / paste: inspect the platform clipboard and return the richest thing we can
/// open - files, then a bitmap/image, then text.
///
/// The whole native-clipboard round trip (macOS: `osascript` subprocess spawns; Windows: OpenClipboard
/// + GlobalLock + copying the DIB blob) runs inside one `spawn_blocking` closure, off the IPC thread.
/// `PathBroker` state can't be moved into a `'static` blocking closure, so the closure re-resolves it
/// from the cloned `AppHandle` instead of capturing the `State<'_, PathBroker>` extractor. Each
/// platform's Open/Close (or process-spawn) sequence still runs start-to-finish on the single
/// blocking-pool thread the closure is scheduled on, so no OS resource crosses threads mid-sequence.
#[tauri::command]
pub async fn read_clipboard_content(app: AppHandle) -> Result<ClipboardContent, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || -> Result<ClipboardContent, ViewRightError> {
        let broker = app.state::<PathBroker>();
        let broker = broker.inner();
        #[cfg(target_os = "windows")]
        {
            let paths = clipboard_file_paths().map_err(ViewRightError::Clipboard)?;
            if !paths.is_empty() {
                let granted: Vec<String> = paths
                    .iter()
                    .filter_map(|p| broker.grant_existing_file_path(p).ok())
                    .collect();
                if !granted.is_empty() {
                    return Ok(ClipboardContent::Files { paths: granted });
                }
            }
            if let Some(path) =
                clipboard_image_to_temp_bmp(broker).map_err(ViewRightError::Clipboard)?
            {
                return Ok(ClipboardContent::Image { path });
            }
            if let Some(text) = clipboard_unicode_text().map_err(ViewRightError::Clipboard)? {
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
            if let Some(path) =
                macos_clipboard_image_to_temp_png(broker).map_err(ViewRightError::Clipboard)?
            {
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
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[cfg(target_os = "windows")]
fn clipboard_file_paths() -> Result<Vec<std::path::PathBuf>, String> {
    use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
    use windows::Win32::System::Ole::CF_HDROP;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    unsafe {
        OpenClipboard(None).map_err(|e| e.to_string())?;
        let read = (|| -> Result<Vec<std::path::PathBuf>, String> {
            let handle = match GetClipboardData(CF_HDROP.0 as u32) {
                Ok(h) if !h.0.is_null() => h,
                _ => return Ok(Vec::new()),
            };
            let hdrop = HDROP(handle.0);
            let count = DragQueryFileW(hdrop, u32::MAX, None);
            let mut paths = Vec::with_capacity(count as usize);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None);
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

/// Read the raw CF_DIB blob (a BITMAPINFO + pixels - a BMP file minus its 14-byte file header).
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
            let size = GlobalSize(hglobal);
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

/// A clipboard bitmap -> a granted temp `.bmp` path.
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

fn purge_stale_clipboard_files(dir: &std::path::Path) {
    let cutoff = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let Ok(modified) = meta.modified() else {
            continue;
        };
        if modified < cutoff {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

#[cfg(target_os = "windows")]
fn dib_to_bmp(dib: &[u8]) -> Option<Vec<u8>> {
    if dib.len() < 40 {
        return None;
    }
    let header_size = u32::from_le_bytes([dib[0], dib[1], dib[2], dib[3]]) as usize;
    if header_size < 40 || dib.len() < header_size {
        return None;
    }
    let bit_count = u16::from_le_bytes([dib[14], dib[15]]) as usize;
    let compression = u32::from_le_bytes([dib[16], dib[17], dib[18], dib[19]]);
    let clr_used = u32::from_le_bytes([dib[32], dib[33], dib[34], dib[35]]) as usize;
    let mask_bytes = match compression {
        3 => 12,
        6 => 16,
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
    if off_bits > 14 + dib.len() {
        return None;
    }
    let file_size = 14 + dib.len();
    let mut out = Vec::with_capacity(file_size);
    out.extend_from_slice(b"BM");
    out.extend_from_slice(&(file_size as u32).to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&(off_bits as u32).to_le_bytes());
    out.extend_from_slice(dib);
    Some(out)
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

#[cfg(test)]
mod tests {
    #[cfg(target_os = "windows")]
    fn info_header(bit_count: u16, compression: u32, clr_used: u32, trailing: usize) -> Vec<u8> {
        let mut dib = vec![0u8; 40 + trailing];
        dib[0..4].copy_from_slice(&40u32.to_le_bytes());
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
        let dib = info_header(24, 0, 0, 16);
        let bmp = dib_to_bmp(&dib).expect("24-bit DIB should convert");
        assert_eq!(&bmp[0..2], b"BM");
        assert_eq!(off_bits(&bmp), 54);
        assert_eq!(
            u32::from_le_bytes([bmp[2], bmp[3], bmp[4], bmp[5]]) as usize,
            14 + dib.len()
        );
        let pal = dib_to_bmp(&info_header(8, 0, 0, 256 * 4 + 8)).unwrap();
        assert_eq!(off_bits(&pal), 14 + 40 + 256 * 4);
        let bf = dib_to_bmp(&info_header(32, 3, 0, 12 + 8)).unwrap();
        assert_eq!(off_bits(&bf), 14 + 40 + 12);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dib_to_bmp_rejects_offset_past_pixels() {
        use super::dib_to_bmp;
        assert!(dib_to_bmp(&info_header(8, 0, 0, 4)).is_none());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dib_to_bmp_rejects_short_or_legacy_headers() {
        use super::dib_to_bmp;
        assert!(dib_to_bmp(&[0u8; 8]).is_none());
        let mut core = vec![0u8; 12];
        core[0] = 12;
        assert!(dib_to_bmp(&core).is_none());
    }
}
