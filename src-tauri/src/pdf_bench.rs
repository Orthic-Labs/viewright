#![cfg_attr(not(feature = "bench-native"), allow(dead_code))]
#[cfg(feature = "bench-native")]
use rightkit_fs::{append_record, AppendOptions};
use serde::Serialize;
#[cfg(feature = "bench-native")]
use serde_json::Value;
#[cfg(feature = "bench-native")]
use std::fs::create_dir_all;
#[cfg(feature = "bench-native")]
use std::path::Path;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use crate::app_paths::app_data_namespace;

static ENABLED: AtomicBool = AtomicBool::new(false);
static RESOURCE_BYTES: AtomicU64 = AtomicU64::new(0);
static HEAD_REQUESTS: AtomicU64 = AtomicU64::new(0);
static FULL_GET_REQUESTS: AtomicU64 = AtomicU64::new(0);
static RANGE_GET_REQUESTS: AtomicU64 = AtomicU64::new(0);
static REJECTED_RANGE_REQUESTS: AtomicU64 = AtomicU64::new(0);
static FULL_BYTES_READ: AtomicU64 = AtomicU64::new(0);
static RANGE_BYTES_READ: AtomicU64 = AtomicU64::new(0);
static MAX_RESPONSE_BYTES: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Debug, Serialize)]
pub struct PdfBenchStreamStats {
    enabled: bool,
    resource_bytes: u64,
    head_requests: u64,
    full_get_requests: u64,
    range_get_requests: u64,
    rejected_range_requests: u64,
    full_bytes_read: u64,
    range_bytes_read: u64,
    total_bytes_read: u64,
    max_response_bytes: u64,
}
#[derive(Clone, Debug, Serialize)]
pub struct PdfBenchProcessMemory {
    /// RSS of the ViewRight host process, not a system-wide or webview-only total.
    pub app_process_rss_bytes: u64,
    /// RSS summed across the ViewRight process and observed descendants. This is not a system-wide
    /// total, & helper processes used to collect the sample are excluded.
    pub app_process_tree_rss_bytes: u64,
    pub app_process_count: u64,
}

const ARTIFACT_DIR: &str = "pdf-bench";

/// Benchmark artifacts and process-memory sampling exist only in the bench-native build.
const BENCH_ENABLED: bool = cfg!(feature = "bench-native");

fn artifact_root() -> PathBuf {
    crate::app_paths::root_path()
        .unwrap_or_else(|| PathBuf::from(".").join(app_data_namespace()))
        .join(ARTIFACT_DIR)
}

fn valid_run_id(run_id: &str) -> Result<&str, String> {
    if run_id.is_empty()
        || run_id.len() > 128
        || !run_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
        || run_id == "."
        || run_id == ".."
    {
        return Err(
            "PDF benchmark run id must contain only letters, numbers, '-', '_', or '.'".into(),
        );
    }
    Ok(run_id)
}

fn artifact_path(run_id: &str) -> Result<PathBuf, String> {
    Ok(artifact_root().join(format!("{run_id}.jsonl")))
}

/// Append one complete benchmark result as one JSONL record. The returned path is deterministic
/// for `run_id`: `<app root>/pdf-bench/<run_id>.jsonl` (the ViewRightDev app root in debug builds).
#[cfg(feature = "bench-native")]
#[tauri::command]
pub fn pdf_bench_write_result(run_id: String, result: Value) -> Result<String, String> {
    if !BENCH_ENABLED {
        return Err("PDF benchmark artifacts need the bench-native build".into());
    }
    valid_run_id(&run_id)?;
    let path = artifact_path(&run_id)?;
    create_dir_all(path.parent().unwrap_or_else(|| Path::new(".")))
        .map_err(|error| format!("create PDF benchmark artifact directory: {error}"))?;
    // One record, one durable append: the line and its newline go out in a single write.
    let mut record = serde_json::to_vec(&result)
        .map_err(|error| format!("serialize PDF benchmark result: {error}"))?;
    record.push(b'\n');
    append_record(&path, &record, AppendOptions::default())
        .map_err(|error| format!("append PDF benchmark result: {error}"))?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(feature = "bench-native")]
#[tauri::command]
pub fn pdf_bench_clear_results(run_id: String) -> Result<(), String> {
    if !BENCH_ENABLED {
        return Ok(());
    }
    valid_run_id(&run_id)?;
    let path = artifact_path(&run_id)?;
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("clear PDF benchmark artifact: {error}")),
    }
}

fn recording() -> bool {
    BENCH_ENABLED && ENABLED.load(Ordering::Relaxed)
}

fn update_max_response(bytes: u64) {
    let _ = MAX_RESPONSE_BYTES.fetch_max(bytes, Ordering::Relaxed);
}

pub(crate) fn record_resource_size(bytes: u64) {
    if recording() {
        RESOURCE_BYTES.store(bytes, Ordering::Relaxed);
    }
}

pub(crate) fn record_head_request() {
    if recording() {
        HEAD_REQUESTS.fetch_add(1, Ordering::Relaxed);
    }
}

pub(crate) fn record_full_request() {
    if recording() {
        FULL_GET_REQUESTS.fetch_add(1, Ordering::Relaxed);
    }
}

pub(crate) fn record_range_request() {
    if recording() {
        RANGE_GET_REQUESTS.fetch_add(1, Ordering::Relaxed);
    }
}

pub(crate) fn record_rejected_range() {
    if recording() {
        REJECTED_RANGE_REQUESTS.fetch_add(1, Ordering::Relaxed);
    }
}

pub(crate) fn record_full_bytes(bytes: u64) {
    if recording() {
        FULL_BYTES_READ.fetch_add(bytes, Ordering::Relaxed);
        update_max_response(bytes);
    }
}

pub(crate) fn record_range_bytes(bytes: u64) {
    if recording() {
        RANGE_BYTES_READ.fetch_add(bytes, Ordering::Relaxed);
        update_max_response(bytes);
    }
}

fn reset_counters() {
    RESOURCE_BYTES.store(0, Ordering::Relaxed);
    HEAD_REQUESTS.store(0, Ordering::Relaxed);
    FULL_GET_REQUESTS.store(0, Ordering::Relaxed);
    RANGE_GET_REQUESTS.store(0, Ordering::Relaxed);
    REJECTED_RANGE_REQUESTS.store(0, Ordering::Relaxed);
    FULL_BYTES_READ.store(0, Ordering::Relaxed);
    RANGE_BYTES_READ.store(0, Ordering::Relaxed);
    MAX_RESPONSE_BYTES.store(0, Ordering::Relaxed);
}

#[cfg(feature = "bench-native")]
#[tauri::command]
pub fn pdf_bench_reset() {
    reset_counters();
    ENABLED.store(true, Ordering::Relaxed);
}

#[cfg(feature = "bench-native")]
#[tauri::command]
pub fn pdf_bench_stop() {
    ENABLED.store(false, Ordering::Relaxed);
}

#[cfg(target_os = "macos")]
pub(crate) fn activate_macos_foreground() {
    if let Some(mtm) = objc2::MainThreadMarker::new() {
        let application = objc2_app_kit::NSApplication::sharedApplication(mtm);
        application.setActivationPolicy(objc2_app_kit::NSApplicationActivationPolicy::Regular);
        #[allow(deprecated)]
        application.activateIgnoringOtherApps(true);
    }
}

#[cfg(feature = "bench-native")]
#[tauri::command]
pub fn pdf_bench_activate_foreground(_app: tauri::AppHandle) -> Result<(), String> {
    if !BENCH_ENABLED {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    _app.run_on_main_thread(activate_macos_foreground)
        .map_err(|error| format!("activate PDF benchmark window: {error}"))?;
    Ok(())
}

#[cfg(feature = "bench-native")]
#[tauri::command]
pub fn pdf_bench_stream_stats() -> PdfBenchStreamStats {
    let full_bytes = FULL_BYTES_READ.load(Ordering::Relaxed);
    let range_bytes = RANGE_BYTES_READ.load(Ordering::Relaxed);
    PdfBenchStreamStats {
        enabled: recording(),
        resource_bytes: RESOURCE_BYTES.load(Ordering::Relaxed),
        head_requests: HEAD_REQUESTS.load(Ordering::Relaxed),
        full_get_requests: FULL_GET_REQUESTS.load(Ordering::Relaxed),
        range_get_requests: RANGE_GET_REQUESTS.load(Ordering::Relaxed),
        rejected_range_requests: REJECTED_RANGE_REQUESTS.load(Ordering::Relaxed),
        full_bytes_read: full_bytes,
        range_bytes_read: range_bytes,
        total_bytes_read: full_bytes.saturating_add(range_bytes),
        max_response_bytes: MAX_RESPONSE_BYTES.load(Ordering::Relaxed),
    }
}

/// Resident memory of this process and, summed with it, its descendants. The root figure is
/// `process_usage` (resident set, working set on Windows); the tree figure is `tree_usage` over this
/// process's identity, whose members are re-verified by pid plus start time, so a pid recycled
/// during the scan counts nothing. The two reads are separate samples.
fn process_memory_impl() -> Option<PdfBenchProcessMemory> {
    let root = rightkit_child_process::AdoptedIdentity::capture(std::num::NonZeroU32::new(
        std::process::id(),
    )?)
    .ok()??;
    let own = rightkit_child_process::process_usage().ok()?;
    let tree = rightkit_child_process::tree_usage(&root).ok()?;
    Some(PdfBenchProcessMemory {
        app_process_rss_bytes: own.resident_bytes,
        app_process_tree_rss_bytes: tree.resident_bytes,
        app_process_count: tree.processes as u64,
    })
}

#[cfg(feature = "bench-native")]
#[tauri::command]
pub fn pdf_bench_process_memory() -> Option<PdfBenchProcessMemory> {
    if BENCH_ENABLED {
        process_memory_impl()
    } else {
        None
    }
}
