use std::path::Path;

use base64::Engine;
use serde::Serialize;

const MAX_TEXT_BYTES: u64 = 20 * 1024 * 1024;
const MAX_BINARY_BYTES: u64 = 150 * 1024 * 1024;
const MAX_BINARY_BASE64_CHARS: usize = ((MAX_BINARY_BYTES as usize + 2) / 3) * 4;

#[derive(Debug, Serialize)]
pub struct RawDocument {
    pub path: String,
    pub content: String,
    pub last_view: Option<String>,
    pub last_scroll_pos: i64,
    /// Per-format view metadata (JSON string) restored from the DB by read_document.
    pub view_meta: Option<String>,
    /// True when the file was not valid UTF-8 and was lossily decoded on read. Saving will rewrite
    /// it as UTF-8, dropping the original encoding — the UI warns the user before that happens.
    pub lossy: bool,
}

pub fn format_of(path: &str) -> &'static str {
    match Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("md") | Some("markdown") => "md",
        Some("mdx") => "mdx",
        Some("pdf") => "pdf",
        Some("html") | Some("htm") => "html",
        Some("docx") => "docx",
        _ => "txt",
    }
}

/// Write UTF-8 text back to a path (txt editing). Used by the editable TXT pane.
pub fn write(path: &str, content: &str) -> Result<(), String> {
    if content.len() as u64 > MAX_TEXT_BYTES {
        return Err("text document is too large to save safely".into());
    }
    std::fs::write(path, content).map_err(|e| e.to_string())
}

/// Write base64-encoded bytes back to a path (docx editing — binary round-trip).
///
/// DECISION (cap, not stream): DOCX save crosses IPC as base64 (≈33% overhead), bounded by
/// MAX_BINARY_BYTES (150 MB raw). That's well above any realistic everyday Word document, so we cap
/// + reject rather than build a streaming/chunked save path. The base64 length is checked before
/// decoding so an oversized payload is rejected without allocating the decoded buffer. If real-world
/// DOCX sizes ever approach the cap, revisit with a chunked/streamed writer.
pub fn write_bytes(path: &str, content_base64: &str) -> Result<(), String> {
    if content_base64.len() > MAX_BINARY_BASE64_CHARS {
        return Err("binary document is too large to save through this build".into());
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(content_base64)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_BINARY_BYTES {
        return Err("binary document is too large to save through this build".into());
    }
    std::fs::write(path, bytes).map_err(|e| e.to_string())
}

/// Read a document off disk. Binary formats return metadata only; the webview streams bytes through
/// the broker-scoped asset protocol. Text formats come back as UTF-8 content.
pub fn read(path: &str) -> Result<RawDocument, String> {
    let format = format_of(path);
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if format == "pdf" || format == "docx" {
        if format == "docx" && meta.len() > MAX_BINARY_BYTES {
            return Err("Word document is too large to open through this build".into());
        }
        // Binary formats stream to the webview via the asset protocol (convertFileSrc + HTTP range
        // requests) — no full read into RAM, no base64 over IPC. metadata() above confirms the file
        // exists and is reachable; the webview fetches bytes by URL against its broker-scoped grant.
        Ok(RawDocument {
            path: path.to_string(),
            content: String::new(),
            last_view: None,
            last_scroll_pos: 0,
            view_meta: None,
            lossy: false,
        })
    } else {
        if meta.len() > MAX_TEXT_BYTES {
            return Err("text document is too large to open safely".into());
        }
        // Tolerate non-UTF-8 text (Latin-1 / Windows-1252 etc.) via lossy decode instead of erroring,
        // but flag it: a later UTF-8 save would silently drop the original encoding.
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let (content, lossy) = match String::from_utf8(bytes) {
            Ok(s) => (s, false),
            Err(e) => (String::from_utf8_lossy(e.as_bytes()).into_owned(), true),
        };
        Ok(RawDocument {
            path: path.to_string(),
            content,
            last_view: None,
            last_scroll_pos: 0,
            view_meta: None,
            lossy,
        })
    }
}
