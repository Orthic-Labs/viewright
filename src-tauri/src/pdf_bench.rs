use serde::Serialize;
use serde_json::Value;
#[cfg(unix)]
use std::collections::HashSet;
use std::fs::{create_dir_all, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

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

fn artifact_root() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(if cfg!(debug_assertions) {
            "ViewRightDev"
        } else {
            "ViewRight"
        })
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
/// for `run_id`: `<local-data>/ViewRightDev/pdf-bench/<run_id>.jsonl` in debug builds.
#[tauri::command]
pub fn pdf_bench_write_result(run_id: String, result: Value) -> Result<String, String> {
    if !cfg!(debug_assertions) {
        return Err("PDF benchmark artifacts are debug-only".into());
    }
    valid_run_id(&run_id)?;
    let path = artifact_path(&run_id)?;
    create_dir_all(path.parent().unwrap_or_else(|| Path::new(".")))
        .map_err(|error| format!("create PDF benchmark artifact directory: {error}"))?;
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|error| format!("open PDF benchmark artifact: {error}"))?;
    serde_json::to_writer(&mut file, &result)
        .map_err(|error| format!("serialize PDF benchmark result: {error}"))?;
    file.write_all(b"\n")
        .map_err(|error| format!("append PDF benchmark result: {error}"))?;
    file.sync_data()
        .map_err(|error| format!("sync PDF benchmark artifact: {error}"))?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn pdf_bench_clear_results(run_id: String) -> Result<(), String> {
    if !cfg!(debug_assertions) {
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
    cfg!(debug_assertions) && ENABLED.load(Ordering::Relaxed)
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

#[tauri::command]
pub fn pdf_bench_reset() {
    reset_counters();
    ENABLED.store(true, Ordering::Relaxed);
}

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

#[tauri::command]
pub fn pdf_bench_activate_foreground(app: tauri::AppHandle) -> Result<(), String> {
    if !cfg!(all(debug_assertions, feature = "bench-native")) {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    app.run_on_main_thread(activate_macos_foreground)
        .map_err(|error| format!("activate PDF benchmark window: {error}"))?;
    Ok(())
}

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

#[cfg(unix)]
fn process_memory_impl() -> Option<PdfBenchProcessMemory> {
    let helper = Command::new("ps")
        .args(["-axo", "pid=,ppid=,rss="])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let helper_pid = helper.id() as u64;
    let output = helper.wait_with_output().ok()?;
    if !output.status.success() {
        return None;
    }

    let text = String::from_utf8(output.stdout).ok()?;
    let rows: Vec<(u64, u64, u64)> = text
        .lines()
        .filter_map(|line| {
            let mut parts = line.split_whitespace();
            let pid = parts.next()?.parse::<u64>().ok()?;
            let ppid = parts.next()?.parse::<u64>().ok()?;
            let rss_kib = parts.next()?.parse::<u64>().ok()?;
            Some((pid, ppid, rss_kib.saturating_mul(1024)))
        })
        .collect();

    let root = std::process::id() as u64;
    let mut helper_members = HashSet::from([helper_pid]);
    loop {
        let mut changed = false;
        for (pid, ppid, _) in &rows {
            if helper_members.contains(ppid) && helper_members.insert(*pid) {
                changed = true;
            }
        }
        if !changed {
            break;
        }
    }
    let mut members = HashSet::from([root]);
    loop {
        let mut changed = false;
        for (pid, ppid, _) in &rows {
            if !helper_members.contains(pid) && members.contains(ppid) && members.insert(*pid) {
                changed = true;
            }
        }
        if !changed {
            break;
        }
    }

    let mut root_rss = 0_u64;
    let mut tree_rss = 0_u64;
    let mut count = 0_u64;
    for (pid, _, rss) in rows {
        if pid == root {
            root_rss = rss;
        }
        if members.contains(&pid) {
            tree_rss = tree_rss.saturating_add(rss);
            count += 1;
        }
    }

    Some(PdfBenchProcessMemory {
        app_process_rss_bytes: root_rss,
        app_process_tree_rss_bytes: tree_rss,
        app_process_count: count,
    })
}

#[cfg(target_os = "windows")]
fn process_memory_impl() -> Option<PdfBenchProcessMemory> {
    // Snapshot the app's observed descendant tree. This is benchmark-only work, so use the OS
    // shell rather than add a runtime crate; helper processes used for sampling are excluded.
    let script = r#"
$root = __PID__
$helper = $PID
$rows = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId
$ids = New-Object 'System.Collections.Generic.HashSet[int]'
[void]$ids.Add([int]$root)
$excluded = New-Object 'System.Collections.Generic.HashSet[int]'
[void]$excluded.Add([int]$helper)
do {
  $changed = $false
  foreach ($row in $rows) {
    if ($excluded.Contains([int]$row.ParentProcessId) -and -not $excluded.Contains([int]$row.ProcessId)) {
      [void]$excluded.Add([int]$row.ProcessId)
      $changed = $true
    }
  }
} while ($changed)
do {
  $changed = $false
  foreach ($row in $rows) {
    if (-not $excluded.Contains([int]$row.ProcessId) -and $ids.Contains([int]$row.ParentProcessId) -and -not $ids.Contains([int]$row.ProcessId)) {
      [void]$ids.Add([int]$row.ProcessId)
      $changed = $true
    }
  }
} while ($changed)
$rootWs = 0L
$treeWs = 0L
$count = 0
foreach ($id in $ids) {
  try {
    $p = Get-Process -Id $id -ErrorAction Stop
    $ws = [int64]$p.WorkingSet64
    if ($id -eq $root) { $rootWs = $ws }
    $treeWs += $ws
    $count++
  } catch {}
}
Write-Output "$rootWs,$treeWs,$count"
"#
    .replace("__PID__", &std::process::id().to_string());

    let helper = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let output = helper.wait_with_output().ok()?;
    if !output.status.success() {
        return None;
    }

    let text = String::from_utf8(output.stdout).ok()?;
    let mut values = text.trim().split(',');
    Some(PdfBenchProcessMemory {
        app_process_rss_bytes: values.next()?.trim().parse().ok()?,
        app_process_tree_rss_bytes: values.next()?.trim().parse().ok()?,
        app_process_count: values.next()?.trim().parse().ok()?,
    })
}

#[cfg(not(any(unix, target_os = "windows")))]
fn process_memory_impl() -> Option<PdfBenchProcessMemory> {
    None
}

#[tauri::command]
pub fn pdf_bench_process_memory() -> Option<PdfBenchProcessMemory> {
    if cfg!(debug_assertions) {
        process_memory_impl()
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn process_tree_memory_snapshot_includes_root() {
        let snapshot = pdf_bench_process_memory().expect("ps-based RSS snapshot should work");
        assert!(snapshot.app_process_rss_bytes > 0);
        assert!(snapshot.app_process_tree_rss_bytes >= snapshot.app_process_rss_bytes);
        assert!(snapshot.app_process_count >= 1);
    }

    #[test]
    fn artifact_writer_appends_jsonl_at_deterministic_path() {
        let run_id = format!("test-{}", std::process::id());
        let path = pdf_bench_write_result(run_id.clone(), serde_json::json!({"run": 1})).unwrap();
        let second = pdf_bench_write_result(run_id.clone(), serde_json::json!({"run": 2})).unwrap();
        assert_eq!(path, second);
        let lines = std::fs::read_to_string(&path).unwrap();
        assert_eq!(lines.lines().count(), 2);
        pdf_bench_clear_results(run_id).unwrap();
        assert!(!std::path::Path::new(&path).exists());
    }

    #[test]
    fn artifact_writer_rejects_path_traversal() {
        let error = pdf_bench_write_result("../escape".into(), serde_json::json!({})).unwrap_err();
        assert!(error.contains("run id"));
    }

    #[test]
    fn stream_counters_keep_full_and_range_bytes_separate() {
        pdf_bench_reset();
        record_resource_size(100);
        record_head_request();
        record_full_request();
        record_range_request();
        record_full_bytes(100);
        record_range_bytes(8);
        let stats = pdf_bench_stream_stats();
        assert!(stats.enabled);
        assert_eq!(stats.resource_bytes, 100);
        assert_eq!(stats.head_requests, 1);
        assert_eq!(stats.full_get_requests, 1);
        assert_eq!(stats.range_get_requests, 1);
        assert_eq!(stats.full_bytes_read, 100);
        assert_eq!(stats.range_bytes_read, 8);
        assert_eq!(stats.total_bytes_read, 108);
        assert_eq!(stats.max_response_bytes, 100);
        pdf_bench_stop();
    }
}
