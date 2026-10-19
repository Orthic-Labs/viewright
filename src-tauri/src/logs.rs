use rightkit_db::rusqlite::{Connection, OpenFlags, OptionalExtension};
use rightkit_logs::{
    cap_batch, collect_diagnostics, AsyncWriter, BundleMetadata, CollectionPolicy,
    DiagnosticsBundle, EventRecord, JsonlStore, Level, LogSource, RedactionPolicy,
    DEFAULT_BATCH_CAP,
};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::{Arc, LazyLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::app_paths::app_data_namespace;

const MAX_LOG_BYTES: u64 = 4 * 1024 * 1024;
const WRITER_QUEUE: usize = 1024;
const SETTINGS_KEY: &str = "vr.settings.v1";

pub fn log_path() -> PathBuf {
    crate::app_paths::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(app_data_namespace())
        .join("logs")
        .join("events.jsonl")
}

fn enabled_from_settings(raw: Option<&str>) -> bool {
    raw.and_then(|value| serde_json::from_str::<Value>(value).ok())
        .and_then(|value| value.get("diagnostics").and_then(Value::as_bool))
        .unwrap_or(true)
}

fn load_persisted_enabled() -> bool {
    let Ok(connection) = Connection::open_with_flags(
        crate::persistence::db_path(),
        OpenFlags::SQLITE_OPEN_READ_ONLY,
    ) else {
        return true;
    };
    let raw = connection
        .query_row(
            "SELECT value FROM settings_kv WHERE key = ?1",
            [SETTINGS_KEY],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .ok()
        .flatten();
    enabled_from_settings(raw.as_deref())
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

/// Bundles drop these keys' values on top of the shared redaction defaults.
fn collection_policy() -> CollectionPolicy {
    let mut policy = CollectionPolicy::default();
    for fragment in ["path", "url", "html", "query", "text"] {
        policy
            .redaction
            .additional_key_fragments
            .insert(fragment.to_string());
    }
    policy
}

/// The one store behind the native `record*` helpers and the renderer commands.
static STORE: LazyLock<Arc<JsonlStore>> =
    LazyLock::new(|| Arc::new(JsonlStore::new(log_path(), MAX_LOG_BYTES)));

/// Native events go through the shared background writer. The persisted "diagnostics" setting is
/// read once, on first use, so an "off" choice survives relaunch before any native event is written.
/// `None` only when the writer thread could not start; recording then does nothing.
static WRITER: LazyLock<Option<AsyncWriter>> = LazyLock::new(|| {
    let writer = AsyncWriter::spawn(Arc::clone(&STORE), WRITER_QUEUE).ok()?;
    writer.set_recording(load_persisted_enabled());
    Some(writer)
});

/// Update the native logging gate after renderer settings mirror writes. Startup reads the same
/// persisted mirror before first native event, so off survives relaunch.
pub fn set_enabled(enabled: bool) {
    if let Some(writer) = WRITER.as_ref() {
        writer.set_recording(enabled);
    }
}

fn recording() -> bool {
    WRITER.as_ref().is_some_and(AsyncWriter::recording)
}

fn append(event: EventRecord) {
    let Some(writer) = WRITER.as_ref() else {
        return;
    };
    let is_error = event.level == Level::Error;
    if writer.append(event) && is_error {
        // Error records come from startup failures and panic hooks that may abort the process
        // next; wait briefly so they reach the file.
        writer.flush(Duration::from_millis(250));
    }
}

pub fn record(event: impl Into<String>, level: Level) {
    append(EventRecord::new(now_ms(), level, event));
}

/// Record an event with a free-form detail field. Used for startup errors and
/// panic hooks where the message carries diagnostic context (error text, panic
/// location) that a bare event name can't convey.
pub fn record_detail(event: impl Into<String>, level: Level, detail: impl Into<String>) {
    append(EventRecord::new(now_ms(), level, event).with_field("detail", json!(detail.into())));
}

/// The one crash configuration: `lib.rs` installs the panic hook with it and the renderer command
/// below records window errors through it, so both paths share the scrub and the log sink. Only
/// the message and location reach the log: no backtrace, stack, thread or process id.
pub fn crash_config() -> rightkit_crash::CrashConfig {
    rightkit_crash::CrashConfig::new(
        "ViewRight",
        env!("CARGO_PKG_VERSION"),
        log_path()
            .parent()
            .map(std::path::Path::to_path_buf)
            .unwrap_or_default(),
    )
    .write_report_file(false)
    .capture_backtrace(false)
    .with_sink(|report: Value| {
        let text = |key: &str| report.get(key).and_then(Value::as_str).unwrap_or_default();
        // The crate records `file:line:column`; the log has always held `file:line`.
        let location = text("location");
        let location = location.rsplit_once(':').map_or(location, |(line, _)| line);
        // A panic message can quote user content and paths carry the account name; the log line is
        // what a diagnostics export shares, so scrub both.
        let detail = rightkit_logs::redact_quoted(&rightkit_logs::scrub_text(&format!(
            "{} at {location}",
            text("message")
        )));
        let event = if text("process_kind") == "window" {
            "renderer_crash"
        } else {
            "rust_panic"
        };
        record_detail(event, Level::Error, detail);
    })
}

static WINDOW_CRASH: LazyLock<(rightkit_crash::CrashConfig, rightkit_crash::WindowErrorGate)> =
    LazyLock::new(|| (crash_config(), rightkit_crash::WindowErrorGate::default()));

/// Renderer `error` / `unhandledrejection` reports from `installWindowCrashCapture`
/// (`@rightkit/logs`). The crate bounds, scrubs and rate-limits again: the webview is untrusted.
#[tauri::command]
pub fn rightkit_crash_window_error(report: rightkit_crash::WindowErrorReport) {
    let (config, gate) = &*WINDOW_CRASH;
    rightkit_crash::record_window_error(config, gate, &report);
}

/// Renderer batch: redact, cap with the shared `logs_dropped` marker, append in order.
#[tauri::command]
pub fn rightkit_logs_write(events: Vec<Value>) -> Result<(), String> {
    if !recording() {
        return Ok(());
    }
    let redaction = RedactionPolicy::default();
    let mut records = Vec::with_capacity(events.len());
    for mut value in events {
        redaction.redact_value(&mut value);
        let record: EventRecord = serde_json::from_value(value)
            .map_err(|error| format!("invalid diagnostic event: {error}"))?;
        records.push(record);
    }
    for record in cap_batch(records, DEFAULT_BATCH_CAP) {
        STORE
            .append(&record)
            .map_err(|error| format!("write diagnostic log: {error}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn rightkit_logs_collect() -> DiagnosticsBundle {
    if let Some(writer) = WRITER.as_ref() {
        writer.flush(Duration::from_millis(500));
    }
    collect_diagnostics(
        &[LogSource::new("app", STORE.path())],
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
        &collection_policy(),
    )
}

#[tauri::command]
pub fn rightkit_logs_clear() -> Result<(), String> {
    if let Some(writer) = WRITER.as_ref() {
        writer.flush(Duration::from_millis(500));
    }
    STORE
        .clear()
        .map_err(|error| format!("clear diagnostic logs: {error}"))
}
