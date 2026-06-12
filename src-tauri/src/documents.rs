use std::io::Write;
use std::path::{Path, PathBuf};

use base64::Engine;
use serde::Serialize;

const MAX_TEXT_BYTES: u64 = 20 * 1024 * 1024;
const MAX_BINARY_BYTES: u64 = 150 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 50 * 1024 * 1024;
const MAX_BINARY_BASE64_CHARS: usize = (MAX_BINARY_BYTES as usize).div_ceil(3) * 4;

pub const TEXT_EXTENSIONS: &[&str] = &[
    "txt",
    "text",
    "log",
    "csv",
    "tsv",
    "json",
    "jsonc",
    "xml",
    "yml",
    "yaml",
    "toml",
    "ini",
    "cfg",
    "conf",
    "config",
    "env",
    "gitignore",
    "gitattributes",
    "editorconfig",
    "npmrc",
    "css",
    "scss",
    "sass",
    "less",
    "js",
    "jsx",
    "ts",
    "tsx",
    "mjs",
    "cjs",
    "vue",
    "svelte",
    "astro",
    "py",
    "rb",
    "php",
    "java",
    "kt",
    "kts",
    "cs",
    "c",
    "h",
    "cpp",
    "cc",
    "cxx",
    "hpp",
    "rs",
    "go",
    "swift",
    "sh",
    "bash",
    "zsh",
    "fish",
    "ps1",
    "psm1",
    "bat",
    "cmd",
    "sql",
    "lua",
    "pl",
    "r",
    "dockerfile",
    "makefile",
];

pub const OPENABLE_EXTENSIONS: &[&str] = &[
    "md",
    "mdx",
    "markdown",
    "txt",
    "text",
    "log",
    "csv",
    "tsv",
    "json",
    "jsonc",
    "xml",
    "yml",
    "yaml",
    "toml",
    "ini",
    "cfg",
    "conf",
    "config",
    "env",
    "gitignore",
    "gitattributes",
    "editorconfig",
    "npmrc",
    "css",
    "scss",
    "sass",
    "less",
    "js",
    "jsx",
    "ts",
    "tsx",
    "mjs",
    "cjs",
    "vue",
    "svelte",
    "astro",
    "py",
    "rb",
    "php",
    "java",
    "kt",
    "kts",
    "cs",
    "c",
    "h",
    "cpp",
    "cc",
    "cxx",
    "hpp",
    "rs",
    "go",
    "swift",
    "sh",
    "bash",
    "zsh",
    "fish",
    "ps1",
    "psm1",
    "bat",
    "cmd",
    "sql",
    "lua",
    "pl",
    "r",
    "dockerfile",
    "makefile",
    "pdf",
    "html",
    "htm",
    "docx",
    "png",
    "jpg",
    "jpeg",
    "webp",
    "gif",
    "bmp",
    "svg",
    "ico",
    "avif",
];

#[derive(Debug, Serialize)]
pub struct RawDocument {
    pub path: String,
    pub content: String,
    pub last_view: Option<String>,
    /// Per-format view metadata (JSON string) restored from the DB by read_document.
    pub view_meta: Option<String>,
    /// True only when even the detected encoding couldn't decode the bytes cleanly (genuinely
    /// garbled input) — replacement characters were substituted. A correctly-decoded legacy file
    /// (Windows-1252 etc.) is NOT lossy.
    pub lossy: bool,
    /// The encoding the content was decoded from (e.g. "UTF-8", "windows-1252"). Saving re-encodes
    /// to this encoding to preserve the file's original byte format. Surfaced in the UI.
    pub encoding: String,
    /// Modified-time (ms since epoch) at read time. 0 if the platform/FS doesn't report it.
    pub mtime_ms: i64,
    /// Byte size at read time. Together with mtime_ms this is the cheap on-disk fingerprint used to
    /// detect background-tab changes on activation without re-reading the file.
    pub size: i64,
    /// Opaque token for binary viewer URLs. The renderer turns this into a custom-protocol URL; it
    /// never receives the filesystem path in that URL.
    pub stream_token: Option<String>,
}

/// Cheap on-disk fingerprint (mtime ms + size) used to detect that a file changed while its tab was
/// inactive. Reads only metadata, never the file body.
#[derive(Debug, Serialize)]
pub struct FileFingerprint {
    pub mtime_ms: i64,
    pub size: i64,
}

/// Convert a file's metadata into the (mtime_ms, size) pair. A missing/unsupported mtime maps to 0
/// ("can't tell") rather than failing — callers treat 0 as "no fingerprint", never as "unchanged".
fn fingerprint_of(meta: &std::fs::Metadata) -> (i64, i64) {
    let mtime_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    (mtime_ms, meta.len() as i64)
}

/// Stat a path for its current fingerprint. Used on tab activation to compare against the value
/// captured when the document was last read or saved.
pub fn fingerprint(path: &str) -> Result<FileFingerprint, String> {
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    let (mtime_ms, size) = fingerprint_of(&meta);
    Ok(FileFingerprint { mtime_ms, size })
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
        Some(ext) if TEXT_EXTENSIONS.contains(&ext) => "txt",
        Some("pdf") => "pdf",
        Some("html") | Some("htm") => "html",
        Some("docx") => "docx",
        Some("png") | Some("jpg") | Some("jpeg") | Some("webp") | Some("gif") | Some("bmp")
        | Some("svg") | Some("ico") | Some("avif") => "image",
        None => "txt",
        _ => "unknown",
    }
}

fn image_mime(path: &str) -> Option<&'static str> {
    match Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => Some("image/png"),
        Some("jpg") | Some("jpeg") => Some("image/jpeg"),
        Some("webp") => Some("image/webp"),
        Some("gif") => Some("image/gif"),
        Some("bmp") => Some("image/bmp"),
        Some("svg") => Some("image/svg+xml"),
        Some("ico") => Some("image/x-icon"),
        Some("avif") => Some("image/avif"),
        _ => None,
    }
}

pub fn document_mime(path: &str) -> Option<&'static str> {
    match format_of(path) {
        "pdf" => Some("application/pdf"),
        "docx" => Some("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        "image" => image_mime(path),
        _ => None,
    }
}

pub fn is_openable_format(path: &str) -> bool {
    !matches!(format_of(path), "unknown")
}

/// Decode raw file bytes into text, returning (content, encoding_name, lossy). UTF-8 is the fast
/// path (the common case for our formats). Otherwise chardetng detects the legacy encoding and
/// encoding_rs decodes it faithfully — so Windows-1252/Latin-1 text reads correctly instead of
/// being mangled into U+FFFD replacement characters by a lossy UTF-8 decode. `lossy` is true only
/// if even the detected encoding hit undecodable bytes.
fn decode_text(bytes: &[u8]) -> (String, String, bool) {
    if let Ok(s) = std::str::from_utf8(bytes) {
        return (s.to_string(), "UTF-8".to_string(), false);
    }
    let mut detector = chardetng::EncodingDetector::new(chardetng::Iso2022JpDetection::Allow);
    detector.feed(bytes, true);
    let encoding = detector.guess(None, chardetng::Utf8Detection::Allow);
    let (content, used, had_errors) = encoding.decode(bytes);
    (content.into_owned(), used.name().to_string(), had_errors)
}

/// Encode text to bytes for a target encoding label, returning (bytes, encoding_written). UTF-8 (and
/// new/untitled files) write through unchanged. For a legacy encoding we re-encode to preserve the
/// file's original byte format — UNLESS the edited content now contains characters that encoding
/// can't represent: rather than silently inserting numeric character references / '?', we upgrade
/// the file to UTF-8 and report that back so the document state reflects the new encoding.
fn encode_text(content: &str, encoding_label: &str) -> Result<(Vec<u8>, String), String> {
    let label = encoding_label.trim();
    if label.is_empty() || label.eq_ignore_ascii_case("UTF-8") {
        return Ok((content.as_bytes().to_vec(), "UTF-8".to_string()));
    }
    let Some(encoding) = encoding_rs::Encoding::for_label(label.as_bytes()) else {
        return Err(format!("unknown text encoding: {label}"));
    };
    let (bytes, _used, had_unmappable) = encoding.encode(content);
    if had_unmappable {
        return Ok((content.as_bytes().to_vec(), "UTF-8".to_string()));
    }
    Ok((bytes.into_owned(), encoding.name().to_string()))
}

/// Write text back to a path (txt editing), re-encoding to `encoding` to preserve the file's
/// original byte format. Returns the encoding actually written (UTF-8 if the content couldn't be
/// represented in the requested legacy encoding). Used by the editable TXT pane.
pub fn write(path: &str, content: &str, encoding: &str) -> Result<String, String> {
    let (bytes, written) = encode_text(content, encoding)?;
    if bytes.len() as u64 > MAX_TEXT_BYTES {
        return Err("text document is too large to save safely".into());
    }
    // Atomic temp→fsync→rename (with .bak recovery), same as binary saves — a crash mid-write must
    // never leave a half-written / truncated source file. (Was a bare fs::write = non-atomic.)
    write_binary_with_backup(path, &bytes)?;
    Ok(written)
}

/// Write base64-encoded bytes back to a path (docx editing — binary round-trip).
///
/// DECISION (cap, not stream): DOCX save crosses IPC as base64 (≈33% overhead), bounded by
/// MAX_BINARY_BYTES (150 MB raw). That's well above any realistic everyday Word document, so we cap
/// and reject rather than build a streaming/chunked save path. The base64 length is checked before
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
    write_binary_with_backup(path, &bytes)
}

fn write_binary_with_backup(path: &str, bytes: &[u8]) -> Result<(), String> {
    let path = Path::new(path);
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "path has no file name".to_string())?;
    let backup = backup_path_for(path);
    let tmp = parent.join(format!(".{file_name}.vr-tmp-{}", std::process::id()));

    if path.exists() {
        std::fs::copy(path, &backup).map_err(|e| e.to_string())?;
    }

    {
        let mut file = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
        file.write_all(bytes).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
    }

    #[cfg(windows)]
    let removed_target = if path.exists() {
        std::fs::remove_file(path).map_err(|e| e.to_string())?;
        true
    } else {
        false
    };
    std::fs::rename(&tmp, path).map_err(|e| {
        #[cfg(windows)]
        if removed_target && backup.exists() {
            let _ = std::fs::copy(&backup, path);
        }
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })?;
    if backup.exists() {
        let _ = std::fs::remove_file(&backup);
    }
    Ok(())
}

fn backup_path_for(path: &Path) -> PathBuf {
    let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("doc");
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    parent.join(format!(".{file_name}.vr-bak-{}", std::process::id()))
}

/// Read a document off disk. PDF/DOCX return metadata only; the webview streams bytes through a
/// revocable custom-protocol token minted by the command layer. Text formats come back as UTF-8
/// content, and images also return a data URL for canvas-safe editing/export.
pub fn read(path: &str) -> Result<RawDocument, String> {
    let format = format_of(path);
    if format == "unknown" {
        return Err("unsupported file type; ViewRight does not open this format".into());
    }
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    let (mtime_ms, size) = fingerprint_of(&meta);
    if format == "pdf" || format == "docx" {
        if format == "docx" && meta.len() > MAX_BINARY_BYTES {
            return Err("Word document is too large to open through this build".into());
        }
        // Binary formats stream to the webview via viewright-stream range requests — no full read
        // into RAM, no base64 over IPC. metadata() above confirms the file exists and is reachable.
        Ok(RawDocument {
            path: path.to_string(),
            content: String::new(),
            last_view: None,
            view_meta: None,
            lossy: false,
            encoding: "UTF-8".to_string(),
            mtime_ms,
            size,
            stream_token: None,
        })
    } else if format == "image" {
        if meta.len() > MAX_IMAGE_BYTES {
            return Err("image is too large to open through this build".into());
        }
        let mime = image_mime(path).ok_or_else(|| "unsupported image format".to_string())?;
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let content = format!(
            "data:{};base64,{}",
            mime,
            base64::engine::general_purpose::STANDARD.encode(bytes)
        );
        Ok(RawDocument {
            path: path.to_string(),
            content,
            last_view: None,
            view_meta: None,
            lossy: false,
            encoding: "binary".to_string(),
            mtime_ms,
            size,
            stream_token: None,
        })
    } else {
        if meta.len() > MAX_TEXT_BYTES {
            return Err("text document is too large to open safely".into());
        }
        // Decode UTF-8 fast, else detect + faithfully decode the legacy encoding. The original
        // encoding is preserved on save (see `write`), so a Windows-1252 file round-trips instead
        // of being silently rewritten as UTF-8.
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let (content, encoding, lossy) = decode_text(&bytes);
        Ok(RawDocument {
            path: path.to_string(),
            content,
            last_view: None,
            view_meta: None,
            lossy,
            encoding,
            mtime_ms,
            size,
            stream_token: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::{decode_text, encode_text};
    use base64::Engine;
    use std::path::PathBuf;

    fn fixture(name: &str) -> PathBuf {
        let dir = std::env::current_dir()
            .unwrap()
            .join("target")
            .join("documents-tests");
        std::fs::create_dir_all(&dir).unwrap();
        dir.join(name)
    }

    #[test]
    fn utf8_is_the_fast_path() {
        let (content, encoding, lossy) = decode_text("héllo — world".as_bytes());
        assert_eq!(content, "héllo — world");
        assert_eq!(encoding, "UTF-8");
        assert!(!lossy);
    }

    #[test]
    fn windows_1252_decodes_faithfully_not_lossily() {
        // 0x93/0x94 = curly quotes, 0x97 = em dash in Windows-1252 — invalid as UTF-8.
        let bytes = [b'A', 0x93, b'B', 0x94, 0x97, b'C'];
        let (content, encoding, lossy) = decode_text(&bytes);
        assert!(!lossy, "a correctly-detected legacy file is not lossy");
        assert!(
            encoding.eq_ignore_ascii_case("windows-1252"),
            "got {encoding}"
        );
        assert!(content.contains('\u{201C}') && content.contains('\u{201D}')); // “ ”
        assert!(!content.contains('\u{FFFD}'), "no replacement characters");
    }

    #[test]
    fn round_trips_legacy_encoding_on_save() {
        // Use the same unambiguous Windows-1252 sample the decode test detects reliably.
        let bytes = [b'A', 0x93, b'B', 0x94, 0x97, b'C'];
        let (content, encoding, lossy) = decode_text(&bytes);
        assert!(!lossy);
        // Save back using exactly the detected encoding → byte-for-byte round trip, same label.
        let (out, written) = encode_text(&content, &encoding).unwrap();
        assert!(
            written.eq_ignore_ascii_case(&encoding),
            "written {written} != detected {encoding}"
        );
        assert_eq!(out, bytes);
    }

    #[test]
    fn upgrades_to_utf8_when_content_is_unmappable() {
        // An emoji can't be represented in Windows-1252 — saving must upgrade to UTF-8, not corrupt.
        let (out, written) = encode_text("hello 🌍", "windows-1252").unwrap();
        assert_eq!(written, "UTF-8");
        assert_eq!(out, "hello 🌍".as_bytes());
    }

    #[test]
    fn utf8_label_writes_bytes_directly() {
        let (out, written) = encode_text("plain text", "UTF-8").unwrap();
        assert_eq!(written, "UTF-8");
        assert_eq!(out, b"plain text");
    }

    #[test]
    fn unknown_encoding_is_rejected() {
        assert!(encode_text("x", "not-a-real-encoding").is_err());
    }

    #[test]
    fn image_extensions_are_image_format() {
        assert_eq!(super::format_of("photo.png"), "image");
        assert_eq!(super::format_of("portrait.JPG"), "image");
        assert_eq!(super::format_of("cover.webp"), "image");
        assert_eq!(super::format_of("diagram.svg"), "image");
    }

    #[test]
    fn text_extensions_are_txt_format() {
        assert_eq!(super::format_of("notes.txt"), "txt");
        assert_eq!(super::format_of("readme.TEXT"), "txt");
        assert_eq!(super::format_of("LICENSE"), "txt");
        assert_eq!(super::format_of("settings.json"), "txt");
        assert_eq!(super::format_of("app.config.ts"), "txt");
        assert_eq!(super::format_of("deploy.ps1"), "txt");
        assert_eq!(super::format_of(".gitignore"), "txt");
    }

    #[test]
    fn write_bytes_overwrites_atomically_without_persistent_backup() {
        let path = fixture("atomic-docx-save.docx");
        let backup = fixture("atomic-docx-save.docx.bak");
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_file(&backup);
        std::fs::write(&path, b"old docx bytes").unwrap();

        let encoded = base64::engine::general_purpose::STANDARD.encode(b"new docx bytes");
        super::write_bytes(path.to_str().unwrap(), &encoded).unwrap();

        assert_eq!(std::fs::read(&path).unwrap(), b"new docx bytes");
        assert!(
            !backup.exists(),
            "backup should not persist after a successful save"
        );
        let temp_prefix = format!(".{}.vr-tmp-", path.file_name().unwrap().to_string_lossy());
        let has_temp = std::fs::read_dir(path.parent().unwrap())
            .unwrap()
            .filter_map(|e| e.ok())
            .any(|e| e.file_name().to_string_lossy().starts_with(&temp_prefix));
        assert!(!has_temp, "temp file should be cleaned up");
    }
}
