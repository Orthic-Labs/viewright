use std::path::Path;

use base64::Engine;
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct RawDocument {
    pub path: String,
    pub content: String,
    pub bytes_base64: Option<String>,
    pub last_view: Option<String>,
    pub last_scroll_pos: i64,
}

pub fn format_of(path: &str) -> &'static str {
    match Path::new(path).extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref() {
        Some("md") | Some("markdown") => "md",
        Some("mdx") => "mdx",
        Some("pdf") => "pdf",
        _ => "txt",
    }
}

/// Read a document off disk. PDFs come back as base64 bytes (rendered in the webview by pdf.js);
/// text formats come back as UTF-8 content.
pub fn read(path: &str) -> Result<RawDocument, String> {
    let format = format_of(path);
    if format == "pdf" {
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
        Ok(RawDocument { path: path.to_string(), content: String::new(), bytes_base64: Some(b64), last_view: None, last_scroll_pos: 0 })
    } else {
        let content = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
        Ok(RawDocument { path: path.to_string(), content, bytes_base64: None, last_view: None, last_scroll_pos: 0 })
    }
}
