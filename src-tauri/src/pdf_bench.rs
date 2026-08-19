use serde::Serialize;
use std::collections::HashSet;
use std::process::Command;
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
    root_rss_bytes: u64,
    tree_rss_bytes: u64,
    process_count: u64,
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
    let output = Command::new("ps")
        .args(["-axo", "pid=,ppid=,rss="])
        .output()
        .ok()?;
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
    let mut members = HashSet::from([root]);
    loop {
        let mut changed = false;
        for (pid, ppid, _) in &rows {
            if members.contains(ppid) && members.insert(*pid) {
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
        root_rss_bytes: root_rss,
        tree_rss_bytes: tree_rss,
        process_count: count,
    })
}

#[cfg(target_os = "windows")]
fn process_memory_impl() -> Option<PdfBenchProcessMemory> {
    // Snapshot the descendant tree because WebView2 renderer/GPU processes carry a large share of
    // PDF memory. This is benchmark-only work, so use the OS shell rather than add a runtime crate.
    let script = r#"
$root = __PID__
$rows = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId
$ids = New-Object 'System.Collections.Generic.HashSet[int]'
[void]$ids.Add([int]$root)
do {
  $changed = $false
  foreach ($row in $rows) {
    if ($ids.Contains([int]$row.ParentProcessId) -and -not $ids.Contains([int]$row.ProcessId)) {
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

    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }

    let text = String::from_utf8(output.stdout).ok()?;
    let mut values = text.trim().split(',');
    Some(PdfBenchProcessMemory {
        root_rss_bytes: values.next()?.trim().parse().ok()?,
        tree_rss_bytes: values.next()?.trim().parse().ok()?,
        process_count: values.next()?.trim().parse().ok()?,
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
        assert!(snapshot.root_rss_bytes > 0);
        assert!(snapshot.tree_rss_bytes >= snapshot.root_rss_bytes);
        assert!(snapshot.process_count >= 1);
    }
}
