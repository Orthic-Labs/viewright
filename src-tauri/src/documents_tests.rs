// Tests for documents.rs (UTF-8 / legacy-encoding round-trip + format detection + atomic save).
use super::{decode_text, encode_text, looks_like_binary_text};
use base64::Engine;
use std::path::PathBuf;

struct CopyFixture(PathBuf);
impl CopyFixture {
    fn new(name: &str) -> Self {
        let path =
            std::env::temp_dir().join(format!("viewright-copy-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
    fn path(&self) -> &std::path::Path {
        &self.0
    }
}
impl Drop for CopyFixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn clean_document_copy_preserves_exact_bytes_and_existing_target() {
    let dir = CopyFixture::new("exact");
    let source = dir.path().join("signed.pdf");
    let target = dir.path().join("copy.pdf");
    let bytes = b"%PDF\x00\xff encrypted signed bytes\r\n%%EOF";
    std::fs::write(&source, bytes).unwrap();
    std::fs::write(&target, b"previous target").unwrap();
    super::copy_document(source.to_str().unwrap(), target.to_str().unwrap()).unwrap();
    assert_eq!(std::fs::read(&target).unwrap(), bytes);
    assert_eq!(std::fs::read(&source).unwrap(), bytes);
    assert!(!super::backup_path_for(&target).exists());
    super::copy_document(source.to_str().unwrap(), source.to_str().unwrap()).unwrap();
    assert_eq!(std::fs::read(&source).unwrap(), bytes);
}

#[test]
fn failed_document_copy_leaves_target_intact() {
    let dir = CopyFixture::new("failure");
    let target = dir.path().join("copy.pdf");
    std::fs::write(&target, b"original").unwrap();
    assert!(super::copy_document(
        dir.path().join("missing.pdf").to_str().unwrap(),
        target.to_str().unwrap()
    )
    .is_err());
    assert_eq!(std::fs::read(target).unwrap(), b"original");
}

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
fn nul_filled_payload_is_rejected_as_binary_text() {
    let payload = vec![0; 8 * 1024 * 1024];
    assert!(looks_like_binary_text(&payload));
    let path = fixture("nul-filled.txt");
    std::fs::write(&path, payload).unwrap();
    let error = match super::read(path.to_str().unwrap()) {
        Err(error) => error,
        Ok(_) => panic!("NUL-filled text payload opened as editable text"),
    };
    assert_eq!(error, "file contains binary data rather than editable text");
}

#[test]
fn utf16_text_is_not_rejected_as_binary() {
    let utf16le = "ViewRight plain text"
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect::<Vec<_>>();
    assert!(!looks_like_binary_text(&utf16le));
    assert!(!looks_like_binary_text(&[0xff, 0xfe, b'V', 0, b'R', 0]));
    let (content, encoding, lossy) = decode_text(&utf16le);
    assert_eq!(content, "ViewRight plain text");
    assert_eq!(encoding, "UTF-16LE");
    assert!(!lossy);
    let (roundtrip, written) = encode_text(&content, &encoding).unwrap();
    assert_eq!(roundtrip, utf16le);
    assert_eq!(written, "UTF-16LE");

    let utf16be_bom = [0xfe, 0xff]
        .into_iter()
        .chain(
            "ViewRight plain text"
                .encode_utf16()
                .flat_map(u16::to_be_bytes),
        )
        .collect::<Vec<_>>();
    let (content, encoding, lossy) = decode_text(&utf16be_bom);
    assert_eq!(content, "ViewRight plain text");
    assert_eq!(encoding, "UTF-16BE BOM");
    assert!(!lossy);
    let (roundtrip, written) = encode_text(&content, &encoding).unwrap();
    assert_eq!(roundtrip, utf16be_bom);
    assert_eq!(written, "UTF-16BE BOM");

    for (bytes, expected_content, expected_encoding) in [
        (vec![b'X', 0], "X", "UTF-16LE"),
        (vec![0, b'X'], "X", "UTF-16BE"),
        (vec![b'O', 0, b'K', 0], "OK", "UTF-16LE"),
        (vec![0, b'O', 0, b'K'], "OK", "UTF-16BE"),
    ] {
        assert!(!looks_like_binary_text(&bytes));
        let (content, encoding, lossy) = decode_text(&bytes);
        assert_eq!(content, expected_content);
        assert_eq!(encoding, expected_encoding);
        assert!(!lossy);
        assert_eq!(encode_text(&content, &encoding).unwrap().0, bytes);
    }

    for (bytes, expected_encoding) in [
        (
            "A東京BéC"
                .encode_utf16()
                .flat_map(u16::to_le_bytes)
                .collect::<Vec<_>>(),
            "UTF-16LE",
        ),
        (
            "A東京BéC"
                .encode_utf16()
                .flat_map(u16::to_be_bytes)
                .collect::<Vec<_>>(),
            "UTF-16BE",
        ),
    ] {
        assert!(!looks_like_binary_text(&bytes));
        let (content, encoding, lossy) = decode_text(&bytes);
        assert_eq!(content, "A東京BéC");
        assert_eq!(encoding, expected_encoding);
        assert!(!lossy);
        assert_eq!(encode_text(&content, &encoding).unwrap().0, bytes);
    }

    assert!(looks_like_binary_text(&[0, 0]));
}

#[test]
fn ordinary_text_controls_remain_openable() {
    assert!(!looks_like_binary_text(b"line one\nline two\tvalue\r\n"));
}

#[test]
fn image_extensions_are_image_format() {
    assert_eq!(super::format_of("photo.png"), "image");
    assert_eq!(super::format_of("portrait.JPG"), "image");
    assert_eq!(super::format_of("cover.webp"), "image");
    assert_eq!(super::format_of("diagram.svg"), "image");
}

#[test]
fn image_open_returns_metadata_without_a_base64_payload() {
    let path = fixture("stream-only-open.png");
    std::fs::write(&path, b"not-decoded-by-read").unwrap();

    let doc = super::read(path.to_str().unwrap()).unwrap();

    assert_eq!(doc.content, "");
    assert_eq!(doc.encoding, "binary");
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
fn jsonl_and_friends_classify_as_txt_not_unknown() {
    // JSON Lines and friends used to fall through to "unknown" and trip the
    // "unsupported file type" rejection in `read`. They open as plain text now.
    assert_eq!(super::format_of("events.jsonl"), "txt");
    assert_eq!(super::format_of("events.NDJSON"), "txt");
    assert_eq!(super::format_of("with-comments.json5"), "txt");
    assert_eq!(super::format_of("app.properties"), "txt");
    assert_eq!(super::format_of("captions.srt"), "txt");
    assert_eq!(super::format_of("captions.vtt"), "txt");
    assert_eq!(super::format_of(".dockerignore"), "txt");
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
