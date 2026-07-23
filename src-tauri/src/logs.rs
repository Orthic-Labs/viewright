use rightkit_logs::{
    collect_diagnostics as collect_shared, BundleMetadata, CollectionPolicy, DiagnosticsBundle,
    EventRecord, JsonlStore, Level, LogSource, RedactionPolicy,
};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_LOG_BYTES: u64 = 4 * 1024 * 1024;

fn data_dir_name() -> &'static str {
    if cfg!(debug_assertions) {
        "ViewRightDev"
    } else {
        "ViewRight"
    }
}

pub fn log_path() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(data_dir_name())
        .join("logs")
        .join("events.jsonl")
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

pub fn record(event: impl Into<String>, level: Level) {
    JsonlStore::new(log_path(), MAX_LOG_BYTES).append_best_effort(&EventRecord::new(
        now_ms(),
        level,
        event,
    ));
}

/// Record an event with a free-form detail field. Used for startup errors and
/// panic hooks where the message carries diagnostic context (error text, panic
/// location) that a bare event name can't convey.
pub fn record_detail(event: impl Into<String>, level: Level, detail: impl Into<String>) {
    JsonlStore::new(log_path(), MAX_LOG_BYTES).append_best_effort(
        &EventRecord::new(now_ms(), level, event).with_field("detail", json!(detail.into())),
    );
}

pub fn collect_for_path(path: &Path) -> DiagnosticsBundle {
    let mut policy = CollectionPolicy::default();
    for fragment in ["path", "url", "html", "query", "text"] {
        policy
            .redaction
            .additional_key_fragments
            .insert(fragment.to_string());
    }
    collect_shared(
        &[LogSource::new("app", path)],
        BundleMetadata {
            app_name: "ViewRight".to_string(),
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            build: if cfg!(debug_assertions) {
                "debug"
            } else {
                "release"
            }
            .to_string(),
            os: std::env::consts::OS.to_string(),
            settings: json!({}),
        },
        &policy,
    )
}

pub fn clear_path(path: &Path) -> std::io::Result<()> {
    JsonlStore::new(path, MAX_LOG_BYTES).clear()
}

pub fn write_for_path(path: &Path, events: Vec<Value>) -> Result<(), String> {
    const MAX_BATCH_EVENTS: usize = 500;
    let store = JsonlStore::new(path, MAX_LOG_BYTES);
    let dropped = events.len().saturating_sub(MAX_BATCH_EVENTS);

    if dropped > 0 {
        store
            .append(
                &EventRecord::new(now_ms(), Level::Warn, "logs_dropped")
                    .with_field("dropped_count", json!(dropped)),
            )
            .map_err(|error| format!("write diagnostic log: {error}"))?;
    }

    for mut value in events.into_iter().skip(dropped) {
        RedactionPolicy::default().redact_value(&mut value);
        let event: EventRecord = serde_json::from_value(value)
            .map_err(|error| format!("invalid diagnostic event: {error}"))?;
        store
            .append(&event)
            .map_err(|error| format!("write diagnostic log: {error}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn rightkit_logs_write(events: Vec<Value>) -> Result<(), String> {
    write_for_path(&log_path(), events)
}

#[tauri::command]
pub fn rightkit_logs_collect() -> DiagnosticsBundle {
    collect_for_path(&log_path())
}

#[tauri::command]
pub fn rightkit_logs_clear() -> Result<(), String> {
    clear_path(&log_path()).map_err(|error| format!("clear diagnostic logs: {error}"))
}

#[tauri::command]
pub fn collect_diagnostics() -> DiagnosticsBundle {
    rightkit_logs_collect()
}

#[tauri::command]
pub fn clear_diagnostic_logs() -> Result<(), String> {
    rightkit_logs_clear()
}
