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
    let temp_prefix = ".concurrent-docx-save.docx.vr-tmp-";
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
