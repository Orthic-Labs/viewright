//! ViewRight's native diagnostics log. The renderer commands (`rightkit_logs_write|collect|clear`
//! and `rightkit_crash_window_error`) are the shell's (`rightkit-tauri-shell` 0.5.0, features `logs`
//! and `host-services` + `crash`); this module owns only what the app decides: where the log lives,
//! the diagnostics gate, and the native `record*` helpers.
//!
//! There is one runtime. Once `install` has run (in `setup`), native records go through the
//! shell's managed `LogsRuntime` (the same store, writer and gate the renderer commands use). Before
//! that, the panic hook and the startup errors have no Tauri app to hold a runtime, so they append
//! synchronously to the same file under the same persisted diagnostics gate.
use rightkit_logs::Level;
use rightkit_tauri_shell::host::{CrashHostService, HostServicesBuilder, ServiceTrust};
use rightkit_tauri_shell::logs_commands::{LogsConfig, NativeLog};
use serde_json::Value;
use std::path::PathBuf;
use tauri::{AppHandle, Wry};

use crate::app_paths::app_data_namespace;

const MAX_LOG_BYTES: u64 = 4 * 1024 * 1024;
const WRITER_QUEUE: usize = 1024;

pub fn log_path() -> PathBuf {
    crate::app_paths::root_path()
        .unwrap_or_else(|| PathBuf::from(".").join(app_data_namespace()))
        .join("logs")
        .join("events.jsonl")
}

fn load_persisted_enabled() -> bool {
    // The settings document is the one source of the diagnostics choice; no database is opened.
    crate::settings_host::persisted_diagnostics_enabled()
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

/// The shell's native records: appended to the file before `setup`, through the runtime after it,
/// under the persisted diagnostics choice.
static LOG: NativeLog = NativeLog::new(
    log_path,
    MAX_LOG_BYTES,
    load_persisted_enabled,
    "ViewRight: ",
);

/// Create the shell's logs runtime for this app and make native records use it. Call once in
/// `setup`, before the first native record that should go through the writer. The runtime's gate
/// starts from the persisted diagnostics choice.
pub fn install(app: &AppHandle<Wry>) -> Result<(), String> {
    let mut config = LogsConfig::new("ViewRight", env!("CARGO_PKG_VERSION"), log_path());
    config.build = "release".to_string();
    config.max_file_bytes = MAX_LOG_BYTES;
    config.queue_capacity = WRITER_QUEUE;
    // The shell's suite fragments are path, root, url, query, text, output; keep ViewRight's
    // earlier `html` fragment so a bundle never carries a document body field.
    config
        .redaction
        .additional_key_fragments
        .insert("html".to_string());
    LOG.install(app, config)
}

/// Register the caller policy of the shell's log and renderer-crash commands: the main window only
/// (the only window whose capability grants them). Add to the one `HostServices` builder.
pub fn register_host_services(builder: HostServicesBuilder) -> HostServicesBuilder {
    builder.logs(ServiceTrust::for_labels(["main"])).crash(
        ServiceTrust::for_labels(["main"]),
        CrashHostService::new(crash_config()),
    )
}

/// Update the native logging gate after renderer settings mirror writes. Startup reads the same
/// persisted mirror before first native event, so off survives relaunch.
pub fn set_enabled(enabled: bool) {
    LOG.set_enabled(enabled);
}

pub fn record(event: impl Into<String>, level: Level) {
    LOG.record(event, level);
}

/// Log a step whose failure changes nothing for the caller.
pub fn note_failure<T, E: std::fmt::Display>(event: &str, result: Result<T, E>) {
    LOG.note_failure(event, result);
}

/// Record an event with a free-form detail field. Used for startup errors and
/// panic hooks where the message carries diagnostic context (error text, panic
/// location) that a bare event name can't convey.
pub fn record_detail(event: impl Into<String>, level: Level, detail: impl Into<String>) {
    LOG.record_detail(event, level, detail);
}

/// The one crash configuration: `lib.rs` installs the panic hook with it and the shell's renderer
/// crash service records window errors through it, so both paths share the scrub and the log sink.
/// Only the message and location reach the log: no backtrace, stack, thread or process id.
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
