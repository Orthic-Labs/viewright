use rightkit_logs::{EventRecord, JsonlStore, Level};
use serde_json::json;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

fn temp_log() -> std::path::PathBuf {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let path = std::env::temp_dir().join(format!(
        "viewright-logs-{}-{nonce}-{}.jsonl",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::SeqCst)
    ));
    // Erase any stale file left by a previous run that used the same PID/nanoslot.
    let _ = std::fs::remove_file(&path);
    path
}

#[test]
fn diagnostics_adapter_anchors_redacts_and_clears() {
    let path = temp_log();
    let store = JsonlStore::new(&path, 1024 * 1024);
    store
        .append(&EventRecord::new(1, Level::Info, "before").with_field("message", json!("private")))
        .unwrap();
    store
        .append(
            &EventRecord::new(2, Level::Error, "render_failed")
                .with_field("message", json!("private failure")),
        )
        .unwrap();
    store
        .append(&EventRecord::new(3, Level::Info, "recovered"))
        .unwrap();

    let bundle = viewright_lib::logs::collect_for_path(&path);
    let serialized = serde_json::to_string(&bundle).unwrap();

    assert_eq!(bundle.metadata.app_name, "ViewRight");
    assert_eq!(bundle.sources[0].events.len(), 2);
    assert_eq!(bundle.sources[0].events[0]["event"], "render_failed");
    assert!(!serialized.contains("private failure"));

    viewright_lib::logs::clear_path(&path).unwrap();
    assert!(!path.exists());
}

#[test]
fn shared_sdk_write_contract_is_bounded_and_collectable() {
    let path = temp_log();
    let events = (0..505)
        .map(|index| {
            json!({
                "schema_version": 1,
                "ts_ms": index,
                "level": if index == 503 { "error" } else { "info" },
                "event": format!("event_{index}"),
                "fields": { "surface": "viewer" }
            })
        })
        .collect();

    viewright_lib::logs::write_for_path(&path, events).unwrap();
    let bundle = viewright_lib::logs::collect_for_path(&path);

    assert_eq!(bundle.sources[0].events.len(), 2);
    assert_eq!(bundle.sources[0].events[0]["event"], "event_503");
    assert_eq!(bundle.sources[0].events[1]["event"], "event_504");

    viewright_lib::logs::clear_path(&path).unwrap();
}
