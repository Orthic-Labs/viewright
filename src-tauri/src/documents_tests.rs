// Concurrency test for documents.rs atomic save path.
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
fn concurrent_same_target_writes_are_serialized_and_complete() {
    let path = fixture("concurrent-docx-save.docx");
    std::fs::write(&path, b"initial").unwrap();
    let path = path.to_str().unwrap().to_string();
    let values: Vec<Vec<u8>> = (0..8)
        .map(|index| format!("complete-write-{index:02}").into_bytes())
        .collect();
    let barrier = std::sync::Arc::new(std::sync::Barrier::new(values.len()));
    let handles = values
        .iter()
        .cloned()
        .map(|value| {
            let path = path.clone();
            let barrier = std::sync::Arc::clone(&barrier);
            std::thread::spawn(move || {
                barrier.wait();
                super::write_raw_bytes(&path, &value).unwrap();
            })
        })
        .collect::<Vec<_>>();
    for handle in handles {
        handle.join().unwrap();
    }
    let result = std::fs::read(&path).unwrap();
    assert!(
        values.iter().any(|value| value == &result),
        "partial or unknown final bytes"
    );
    let temp_prefix = ".concurrent-docx-save.docx.rktmp-";
    let backup_prefix = ".concurrent-docx-save.docx.vr-bak-";
    assert!(
        !std::fs::read_dir(std::path::Path::new(&path).parent().unwrap())
            .unwrap()
            .filter_map(|entry| entry.ok())
            .any(|entry| {
                let name = entry.file_name().to_string_lossy().into_owned();
                name.starts_with(temp_prefix) || name.starts_with(backup_prefix)
            })
    );
}

#[test]
fn embedded_format_table_parses() {
    let entries = super::parse_format_table(include_str!("../../shared/document_formats.tsv"))
        .expect("embedded table parses");
    assert!(!entries.is_empty());
}

#[test]
fn malformed_format_table_reports_named_error() {
    assert_eq!(
        super::parse_format_table("md\tmd\n\tmd\n").unwrap_err(),
        super::FormatTableError::MissingExtension { line: 2 }
    );
    assert_eq!(
        super::parse_format_table("md\n").unwrap_err(),
        super::FormatTableError::MissingFormat { line: 1 }
    );
}

/// Agreement with the TypeScript `formatFromPath`: both layers classify the shared cases in
/// `shared/document_format_cases.tsv`, so drift in either classifier fails one of the two suites.
#[test]
fn format_of_agrees_with_shared_case_table() {
    let mut checked = 0;
    for line in include_str!("../../shared/document_format_cases.tsv").lines() {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (path, expected) = line
            .split_once('\t')
            .unwrap_or_else(|| panic!("malformed case line: {line:?}"));
        assert_eq!(
            super::format_of(path),
            expected,
            "format_of({path:?}) disagrees with the shared case table"
        );
        checked += 1;
    }
    assert!(checked > 10, "shared case table unexpectedly small");
}
