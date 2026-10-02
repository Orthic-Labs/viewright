use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, Weak};

use base64::Engine;
use serde::Serialize;
use sha2::{Digest, Sha256};

const MAX_TEXT_BYTES: u64 = 20 * 1024 * 1024;
const MAX_BINARY_BYTES: u64 = 150 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 50 * 1024 * 1024;
const MAX_BINARY_BASE64_CHARS: usize = (MAX_BINARY_BYTES as usize).div_ceil(3) * 4;
const TEXT_BINARY_SNIFF_BYTES: usize = 64 * 1024;

#[derive(Clone, Copy)]
struct DocumentFormatEntry {
    extension: &'static str,
    format: &'static str,
    mime: Option<&'static str>,
}

fn document_formats() -> &'static [DocumentFormatEntry] {
    static FORMATS: OnceLock<Vec<DocumentFormatEntry>> = OnceLock::new();
    FORMATS
        .get_or_init(|| {
            include_str!("../../shared/document_formats.tsv")
                .lines()
                .filter(|line| !line.is_empty() && !line.starts_with('#'))
                .map(|line| {
                    let mut fields = line.split('\t');
                    DocumentFormatEntry {
                        extension: fields.next().expect("format entry extension"),
                        format: fields.next().expect("format entry format"),
                        mime: fields.next(),
                    }
                })
                .collect()
        })
        .as_slice()
}

fn format_entry(extension: &str) -> Option<DocumentFormatEntry> {
    document_formats()
        .iter()
        .copied()
        .find(|entry| entry.extension == extension)
}

pub fn openable_extensions() -> &'static [&'static str] {
    static OPENABLE: OnceLock<Vec<&'static str>> = OnceLock::new();
    OPENABLE
        .get_or_init(|| {
            document_formats()
                .iter()
                .map(|entry| entry.extension)
                .collect()
        })
        .as_slice()
}

pub fn text_extensions() -> &'static [&'static str] {
    static TEXT: OnceLock<Vec<&'static str>> = OnceLock::new();
    TEXT.get_or_init(|| {
        document_formats()
            .iter()
            .filter(|entry| entry.format == "txt")
            .map(|entry| entry.extension)
            .collect()
    })
    .as_slice()
}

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
    /// SHA-256 of text bytes at read time. Save uses it to reject stale in-place writes even when
    /// mtime and size collide. Binary viewers do not need this identity in the renderer.
    pub source_sha256: Option<String>,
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

#[derive(Debug, Serialize)]
pub struct WriteDocumentResult {
    pub encoding: String,
    pub source_sha256: String,
}

const WRITE_CONFLICT: &str = "write conflict: file changed on disk before save";

static WRITE_LOCKS: OnceLock<Mutex<HashMap<PathBuf, Weak<Mutex<()>>>>> = OnceLock::new();
static NEXT_WRITE_ID: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

fn canonical_destination(path: &Path) -> PathBuf {
    if let Ok(canonical) = std::fs::canonicalize(path) {
        return canonical;
    }
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    std::fs::canonicalize(parent)
        .map(|parent| parent.join(path.file_name().map(PathBuf::from).unwrap_or_default()))
        .unwrap_or_else(|_| path.to_path_buf())
}

fn destination_write_lock(path: &Path) -> Result<Arc<Mutex<()>>, String> {
    let key = canonical_destination(path);
    let locks = WRITE_LOCKS.get_or_init(|| Mutex::new(HashMap::new()));
    let mut locks = locks
        .lock()
        .map_err(|_| "document write lock poisoned".to_string())?;
    if let Some(lock) = locks.get(&key).and_then(Weak::upgrade) {
        return Ok(lock);
    }
    locks.retain(|_, lock| lock.strong_count() > 0);
    let lock = Arc::new(Mutex::new(()));
    locks.insert(key, Arc::downgrade(&lock));
    Ok(lock)
}

fn source_sha256_bytes(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn source_sha256_path(path: &Path) -> Result<String, String> {
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    let mut total = 0u64;
    loop {
        let read = file.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        total += read as u64;
        if total > MAX_TEXT_BYTES {
            return Err("text document is too large to save safely".into());
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

#[cfg(test)]
pub(crate) fn source_sha256(path: &str) -> Result<String, String> {
    source_sha256_path(Path::new(path))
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
    let extension = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase());
    extension
        .as_deref()
        .and_then(format_entry)
        .map(|entry| entry.format)
        .unwrap_or_else(|| {
            if extension.is_none() {
                "txt"
            } else {
                "unknown"
            }
        })
}

fn image_mime(path: &str) -> Option<&'static str> {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
        .and_then(format_entry)
        .and_then(|entry| (entry.format == "image").then_some(entry.mime).flatten())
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
    if let Some((little_endian, bom_len)) = utf16_byte_order(bytes) {
        let body = &bytes[bom_len..];
        let (pairs, remainder) = body.as_chunks::<2>();
        let units = pairs
            .iter()
            .map(|pair| {
                if little_endian {
                    u16::from_le_bytes([pair[0], pair[1]])
                } else {
                    u16::from_be_bytes([pair[0], pair[1]])
                }
            })
            .collect::<Vec<_>>();
        let had_errors = !remainder.is_empty() || String::from_utf16(&units).is_err();
        return (
            String::from_utf16_lossy(&units),
            match (little_endian, bom_len > 0) {
                (true, true) => "UTF-16LE BOM",
                (true, false) => "UTF-16LE",
                (false, true) => "UTF-16BE BOM",
                (false, false) => "UTF-16BE",
            }
            .to_string(),
            had_errors,
        );
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return (s.to_string(), "UTF-8".to_string(), false);
    }
    let mut detector = chardetng::EncodingDetector::new(chardetng::Iso2022JpDetection::Allow);
    detector.feed(bytes, true);
    let encoding = detector.guess(None, chardetng::Utf8Detection::Allow);
    let (content, used, had_errors) = encoding.decode(bytes);
    (content.into_owned(), used.name().to_string(), had_errors)
}

fn utf16_byte_order(bytes: &[u8]) -> Option<(bool, usize)> {
    if bytes.starts_with(&[0xff, 0xfe]) {
        return Some((true, 2));
    }
    if bytes.starts_with(&[0xfe, 0xff]) {
        return Some((false, 2));
    }
    let sample = &bytes[..bytes.len().min(TEXT_BINARY_SNIFF_BYTES)];
    let pairs = sample.len() / 2;
    if pairs == 0 {
        return None;
    }
    let even_nuls = sample.iter().step_by(2).filter(|&&byte| byte == 0).count();
    let odd_nuls = sample
        .iter()
        .skip(1)
        .step_by(2)
        .filter(|&&byte| byte == 0)
        .count();
    if odd_nuls > even_nuls.saturating_mul(3) && utf16_sample_is_text(sample, true) {
        return Some((true, 0));
    }
    if even_nuls > odd_nuls.saturating_mul(3) && utf16_sample_is_text(sample, false) {
        return Some((false, 0));
    }
    None
}

fn utf16_sample_is_text(sample: &[u8], little_endian: bool) -> bool {
    let (pairs, _) = sample.as_chunks::<2>();
    let units = pairs
        .iter()
        .map(|pair| {
            if little_endian {
                u16::from_le_bytes([pair[0], pair[1]])
            } else {
                u16::from_be_bytes([pair[0], pair[1]])
            }
        })
        .collect::<Vec<_>>();
    let Ok(text) = String::from_utf16(&units) else {
        return false;
    };
    let total = text.chars().count();
    if total == 0 || text.chars().any(|character| character == '\0') {
        return false;
    }
    let disallowed_controls = text
        .chars()
        .filter(|character| {
            character.is_control() && !matches!(*character, '\t' | '\n' | '\r' | '\u{000c}')
        })
        .count();
    disallowed_controls * 4 <= total
}

/// Reject binary payloads that merely carry a text-like extension before allocating a giant editor
/// document. Preserve UTF-16 text (with or without a BOM); its alternating NUL bytes are encoding,
/// not binary content.
fn looks_like_binary_text(bytes: &[u8]) -> bool {
    let sample = &bytes[..bytes.len().min(TEXT_BINARY_SNIFF_BYTES)];
    if sample.is_empty() || utf16_byte_order(sample).is_some() {
        return false;
    }
    let nul_count = sample.iter().filter(|&&byte| byte == 0).count();
    if nul_count * 100 >= sample.len() {
        return true;
    }
    let controls = sample
        .iter()
        .filter(|&&byte| byte < 0x20 && !matches!(byte, b'\t' | b'\n' | b'\r' | 0x0c))
        .count();
    controls * 3 > sample.len()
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
    let utf16 = [
        ("UTF-16LE", true, false),
        ("UTF-16LE BOM", true, true),
        ("UTF-16BE", false, false),
        ("UTF-16BE BOM", false, true),
    ]
    .into_iter()
    .find(|(name, _, _)| label.eq_ignore_ascii_case(name));
    if let Some((name, little_endian, write_bom)) = utf16 {
        let mut bytes = Vec::with_capacity(content.len() * 2 + usize::from(write_bom) * 2);
        if write_bom {
            bytes.extend_from_slice(if little_endian {
                &[0xff, 0xfe]
            } else {
                &[0xfe, 0xff]
            });
        }
        for unit in content.encode_utf16() {
            let encoded = if little_endian {
                unit.to_le_bytes()
            } else {
                unit.to_be_bytes()
            };
            bytes.extend_from_slice(&encoded);
        }
        return Ok((bytes, name.to_string()));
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
pub fn write(
    path: &str,
    content: &str,
    encoding: &str,
    expected_source_sha256: Option<&str>,
) -> Result<WriteDocumentResult, String> {
    let (bytes, written) = encode_text(content, encoding)?;
    if bytes.len() as u64 > MAX_TEXT_BYTES {
        return Err("text document is too large to save safely".into());
    }
    // Atomic temp→fsync→rename (with .bak recovery), same as binary saves — a crash mid-write must
    // never leave a half-written / truncated source file. (Was a bare fs::write = non-atomic.)
    write_binary_with_backup(path, &bytes, expected_source_sha256)?;
    Ok(WriteDocumentResult {
        encoding: written,
        source_sha256: source_sha256_bytes(&bytes),
    })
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
    write_binary_with_backup(path, &bytes, None)
}

/// Write already-decoded binary bytes back to a path with the same MAX_BINARY_BYTES cap and the
/// same atomic backup-copy + temp-file + fsync + rename semantics as [`write_bytes`]. Used by
/// `commit_pdf_save`, which already holds raw candidate bytes in-process — routing them through
/// the base64 entry point would add a full-document encode+decode round-trip for no benefit.
/// `MAX_BINARY_BASE64_CHARS` is irrelevant here: it only bounds the encoded IPC payload.
pub(crate) fn write_raw_bytes(path: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.len() as u64 > MAX_BINARY_BYTES {
        return Err("binary document is too large to save through this build".into());
    }
    write_binary_with_backup(path, bytes, None)
}

fn write_binary_with_backup(
    path: &str,
    bytes: &[u8],
    expected_source_sha256: Option<&str>,
) -> Result<(), String> {
    write_atomic_with_backup(path, expected_source_sha256, |file| file.write_all(bytes))
}

/// Preserve the original binary without decoding it or allocating a document-sized IPC buffer.
pub(crate) fn copy_document(source: &str, target: &str) -> Result<(), String> {
    if source == target {
        return Ok(());
    }
    let mut source_file = std::fs::File::open(source).map_err(|e| e.to_string())?;
    let metadata = source_file.metadata().map_err(|e| e.to_string())?;
    if !metadata.is_file() {
        return Err("source document is not a regular file".into());
    }
    write_atomic_with_backup(target, None, |target_file| {
        let copied = std::io::copy(&mut source_file, target_file)?;
        if copied != metadata.len() || source_file.metadata()?.modified()? != metadata.modified()? {
            return Err(std::io::Error::other(
                "source document changed while copying",
            ));
        }
        Ok(())
    })
}

fn write_atomic_with_backup(
    path: &str,
    expected_source_sha256: Option<&str>,
    write: impl FnOnce(&mut std::fs::File) -> std::io::Result<()>,
) -> Result<(), String> {
    let path = Path::new(path);
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "path has no file name".to_string())?;
    let lock = destination_write_lock(path)?;
    let _guard = lock
        .lock()
        .map_err(|_| "document write lock poisoned".to_string())?;
    if let Some(expected) = expected_source_sha256 {
        let current = source_sha256_path(path).map_err(|_| WRITE_CONFLICT.to_string())?;
        if current != expected {
            return Err(WRITE_CONFLICT.to_string());
        }
    }
    let operation_id = NEXT_WRITE_ID.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    let suffix = format!("{}-{timestamp}-{operation_id}", std::process::id());
    let backup = parent.join(format!(".{file_name}.vr-bak-{suffix}"));
    let tmp = parent.join(format!(".{file_name}.vr-tmp-{suffix}"));

    if path.exists() {
        let mut source_file = std::fs::File::open(path).map_err(|e| e.to_string())?;
        let mut backup_file = match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&backup)
        {
            Ok(file) => file,
            Err(error) => return Err(error.to_string()),
        };
        if let Err(error) =
            std::io::copy(&mut source_file, &mut backup_file).and_then(|_| backup_file.sync_all())
        {
            drop(backup_file);
            let _ = std::fs::remove_file(&backup);
            return Err(error.to_string());
        }
    }

    {
        let mut file = match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
        {
            Ok(file) => file,
            Err(error) => {
                let _ = std::fs::remove_file(&backup);
                return Err(error.to_string());
            }
        };
        if let Err(error) = write(&mut file).and_then(|()| file.sync_all()) {
            drop(file);
            let _ = std::fs::remove_file(&tmp);
            let _ = std::fs::remove_file(&backup);
            return Err(error.to_string());
        }
    }

    // Recheck after staging the complete candidate so the identity comparison is immediately
    // before the atomic replacement. An external writer during backup or encoding must leave its
    // bytes untouched rather than being overwritten by this save.
    if let Some(expected) = expected_source_sha256 {
        let current = match source_sha256_path(path) {
            Ok(current) => current,
            Err(_) => {
                let _ = std::fs::remove_file(&tmp);
                let _ = std::fs::remove_file(&backup);
                return Err(WRITE_CONFLICT.to_string());
            }
        };
        if current != expected {
            let _ = std::fs::remove_file(&tmp);
            let _ = std::fs::remove_file(&backup);
            return Err(WRITE_CONFLICT.to_string());
        }
    }

    #[cfg(windows)]
    let removed_target = if path.exists() {
        match std::fs::remove_file(path) {
            Ok(()) => true,
            Err(error) => {
                let _ = std::fs::remove_file(&tmp);
                let _ = std::fs::remove_file(&backup);
                return Err(error.to_string());
            }
        }
    } else {
        false
    };
    std::fs::rename(&tmp, path).map_err(|e| {
        #[cfg(windows)]
        if removed_target && backup.exists() {
            if let Err(restore_error) = std::fs::copy(&backup, path) {
                let _ = std::fs::remove_file(&tmp);
                return format!("{}; failed to restore original: {}", e, restore_error);
            }
        }
        let _ = std::fs::remove_file(&tmp);
        let _ = std::fs::remove_file(&backup);
        e.to_string()
    })?;
    if backup.exists() {
        let _ = std::fs::remove_file(&backup);
    }
    Ok(())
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
            source_sha256: None,
            stream_token: None,
        })
    } else if format == "image" {
        if meta.len() > MAX_IMAGE_BYTES {
            return Err("image is too large to open through this build".into());
        }
        image_mime(path).ok_or_else(|| "unsupported image format".to_string())?;
        Ok(RawDocument {
            path: path.to_string(),
            // The command layer mints a revocable viewright-stream token for every image.
            // Do not duplicate up to 50 MB as base64 over IPC on a normal open; the viewer
            // fetches bytes from that stream only when it needs to display or export them.
            content: String::new(),
            last_view: None,
            view_meta: None,
            lossy: false,
            encoding: "binary".to_string(),
            mtime_ms,
            size,
            source_sha256: None,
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
        if looks_like_binary_text(&bytes) {
            return Err("file contains binary data rather than editable text".into());
        }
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
            source_sha256: Some(source_sha256_bytes(&bytes)),
            stream_token: None,
        })
    }
}

#[cfg(test)]
#[path = "documents_tests.rs"]
mod documents_tests;
