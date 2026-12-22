//! Tauri commands for recognizing rendered PDF pages with the native OCR crate.
//!
//! The page image travels as raw IPC bytes so the frontend does not pay the JSON number-array
//! cost. This layer owns the encoded-payload boundary; `rightkit-ocr` owns image decoding and
//! its pixel-count guard.

use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[cfg(target_os = "macos")]
use crate::ocr_worker;

/// Keep an encoded page bounded before it enters the decoder. This limits IPC memory pressure;
/// the decoder separately enforces `rightkit_ocr::MAX_PIXELS` after inspecting the image header.
const MAX_OCR_PAGE_BYTES: usize = 32 * 1024 * 1024;

/// Upper bound on how long one `ocr_available` call waits for the backend probe. A first-call
/// Apple Vision request can compile ANE models for tens of seconds on a cold cache (~64s observed
/// for the probe's two sequential `performRequests` on macOS 27), so the bound sits above that
/// worst case; a caller that exceeds it gets an error rather than waiting forever.
const OCR_PROBE_WAIT: Duration = Duration::from_secs(90);

/// Vision/Windows OCR calls are synchronous and cannot be cancelled once entered. Keep at most
/// one page recognizer in flight process-wide so timed-out IPC callers cannot pile up native
/// workers. The permit moves into the blocking closure and is released only when it actually exits.
const OCR_PAGE_WAIT: Duration = Duration::from_secs(90);
static OCR_PAGE_BUSY: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "macos")]
static OCR_HEALTHY: AtomicBool = AtomicBool::new(false);

struct OcrPagePermit(&'static AtomicBool);

impl OcrPagePermit {
    fn try_acquire(slot: &'static AtomicBool) -> Option<Self> {
        slot.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self(slot))
    }
}

/// Wait for the slot instead of refusing: the availability probe holds it for the first seconds
/// after a scanned page comes into view, which is exactly when the user presses Recognize.
async fn wait_for_page_permit(
    slot: &'static AtomicBool,
    wait: Duration,
) -> Result<OcrPagePermit, String> {
    let acquire = async {
        loop {
            if let Some(permit) = OcrPagePermit::try_acquire(slot) {
                return permit;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    };
    tokio::time::timeout(wait, acquire).await.map_err(|_| {
        "OCR is already processing a page. Wait for it to finish before retrying.".to_string()
    })
}

impl Drop for OcrPagePermit {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

async fn wait_for_ocr_worker<T, E>(
    worker: impl Future<Output = Result<T, E>>,
    wait: Duration,
) -> Result<Result<T, E>, tokio::time::error::Elapsed> {
    tokio::time::timeout(wait, worker).await
}

/// The probe's three outcomes: `Ok` is a completed verdict (available or genuinely unavailable)
/// safe to cache; `Err` is transient — a probe that failed operationally must be retried, never
/// remembered as `false`.
type ProbeResult = Result<bool, String>;

/// Shared handle for the single in-flight/completed probe. The channel's latest value starts
/// `None` (running) and the worker `send_replace`s exactly one `Some(result)` when it finishes —
/// `send_replace` (not `send`) because the verdict must persist even when every caller has already
/// timed out and dropped its receiver.
type ProbeSlot = Mutex<Option<Arc<tokio::sync::watch::Sender<Option<ProbeResult>>>>>;

/// Process-wide OCR probe slot. A first-call Apple Vision probe can stall for tens of seconds on
/// a cold ANE cache, so the probe is shared rather than per-call: concurrent callers and callers
/// retrying after a timeout all subscribe to the same worker — **at most one blocking-pool worker
/// exists at a time**, so a stalled backend can never accumulate workers. The slot is cleared only
/// after an observed transient `Err`, which retires that probe so the next call launches a fresh
/// one. A completed `Ok` verdict stays in the slot forever and answers later calls instantly.
static OCR_AVAILABLE: ProbeSlot = Mutex::new(None);

fn copy_ocr_body(body: &tauri::ipc::InvokeBody) -> Result<Vec<u8>, String> {
    match body {
        tauri::ipc::InvokeBody::Raw(bytes) => {
            if bytes.len() > MAX_OCR_PAGE_BYTES {
                return Err(format!(
                    "OCR page image exceeds the 32 MiB limit ({} bytes)",
                    bytes.len()
                ));
            }
            Ok(bytes.clone())
        }
        tauri::ipc::InvokeBody::Json(_) => {
            Err("OCR page image must be sent as raw IPC bytes, not JSON".to_string())
        }
    }
}

fn format_ocr_error(error: String) -> String {
    // The native-backend prefixes are machine-keyable UI state. Keep those errors byte-for-byte
    // intact; only ordinary image/recognition failures benefit from command-level context.
    if rightkit_ocr::is_backend_unavailable(&error) {
        error
    } else {
        format!("OCR recognition failed: {error}")
    }
}

#[cfg(target_os = "macos")]
fn finish_macos_isolated_page(
    lines: Vec<rightkit_ocr::OcrLine>,
    canary: Result<Vec<rightkit_ocr::OcrLine>, String>,
) -> Result<Vec<rightkit_ocr::OcrLine>, String> {
    if !lines.is_empty() {
        return Ok(lines);
    }
    match canary {
        Ok(canary) if !canary.is_empty() => Ok(lines),
        Ok(_) => Err(
            "Vision returned no observations and its isolated canary returned no observations"
                .to_string(),
        ),
        Err(error) if rightkit_ocr::is_backend_unavailable(&error) => Err(error),
        Err(error) => Err(format!("Vision canary worker failed: {error}")),
    }
}

#[cfg(target_os = "macos")]
fn mark_macos_healthy() {
    OCR_HEALTHY.store(true, Ordering::Release);
}

#[cfg(target_os = "macos")]
fn recognize_macos_isolated(bytes: &[u8]) -> Result<Vec<rightkit_ocr::OcrLine>, String> {
    let started = std::time::Instant::now();
    let lines = ocr_worker::run_isolated_with_deadline(bytes, ocr_worker::WORKER_DEADLINE)?;
    if !lines.is_empty() {
        mark_macos_healthy();
        return Ok(lines);
    }
    // A blank page is valid only after a separate fresh process recognizes the embedded canary.
    // Calling `recognize_encoded` here would make Vision perform its health request in the same
    // poisoned process and recreate the failure this worker boundary removes.
    let remaining = ocr_worker::WORKER_DEADLINE.saturating_sub(started.elapsed());
    if remaining.is_zero() {
        return Err("OCR worker exceeded its deadline before canary health check".to_string());
    }
    let result = finish_macos_isolated_page(
        lines,
        ocr_worker::run_isolated_with_deadline(rightkit_ocr::canary_png(), remaining),
    );
    if result.is_ok() {
        mark_macos_healthy();
    }
    result
}

#[cfg(target_os = "macos")]
fn probe_macos_isolated() -> Result<bool, String> {
    if OCR_HEALTHY.load(Ordering::Acquire) {
        return Ok(true);
    }
    let _permit = OcrPagePermit::try_acquire(&OCR_PAGE_BUSY).ok_or_else(|| {
        "OCR is already processing a page. Wait for it to finish before retrying.".to_string()
    })?;
    match ocr_worker::run_isolated(rightkit_ocr::canary_png()) {
        Ok(lines) if !lines.is_empty() => {
            mark_macos_healthy();
            Ok(true)
        }
        Ok(_) => Err("Vision canary returned no observations".to_string()),
        Err(error) if rightkit_ocr::is_backend_unavailable(&error) => Ok(false),
        Err(error) => Err(error),
    }
}

/// Recognize a rendered PDF page PNG without blocking the IPC/UI thread: Vision and
/// Windows.Media.Ocr are synchronous native calls that can take hundreds of milliseconds.
///
/// The body must be raw bytes rather than a JSON `Vec<u8>`, and backend-unavailable errors retain
/// their crate-defined prefixes so the frontend can distinguish capability from page failures.
#[tauri::command]
pub async fn ocr_page(
    request: tauri::ipc::Request<'_>,
) -> Result<Vec<rightkit_ocr::OcrLine>, String> {
    let bytes = copy_ocr_body(request.body())?;
    let permit = wait_for_page_permit(&OCR_PAGE_BUSY, OCR_PAGE_WAIT).await?;
    let worker = tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        #[cfg(target_os = "macos")]
        let result = recognize_macos_isolated(&bytes);
        #[cfg(not(target_os = "macos"))]
        let result = crate::ocr_backend::recognize_encoded(&bytes);
        result.map_err(format_ocr_error)
    });
    match wait_for_ocr_worker(worker, OCR_PAGE_WAIT).await {
        Ok(Ok(result)) => result,
        Ok(Err(error)) => Err(format!("OCR recognition worker failed: {error}")),
        Err(_) => Err(format!(
            "OCR recognition exceeded the {}s wait limit. Native recognition may still be running; wait before retrying.",
            OCR_PAGE_WAIT.as_secs()
        )),
    }
}

/// Subscribe to the single shared probe, bounding this caller's wait to `wait`. Split from
/// `ocr_available` so the contract — bounded wait, one worker total, transient failure uncached —
/// is unit-testable without a live Vision backend.
///
/// `slot` is `&'static` because the spawned worker captures it; the real slot is a process-wide
/// static and each test supplies its own. Caller-side timeout does NOT abandon the probe: the
/// worker keeps running and stores its verdict in the channel, so a retry attaches to the same
/// in-flight probe (never spawning a second worker) and picks up the real result when it lands.
/// Only an observed transient `Err` clears the slot — the probe finished, so nothing is left
/// running, and the next call starts a fresh one.
async fn bounded_probe(
    slot: &'static ProbeSlot,
    wait: Duration,
    probe: fn() -> Result<bool, String>,
) -> Result<bool, String> {
    let tx = {
        // Short synchronous critical section: read or create the probe. No `.await` while held.
        let mut guard = slot.lock().unwrap_or_else(|e| e.into_inner());
        match guard.as_ref() {
            Some(tx) => tx.clone(),
            None => {
                let (tx, _rx) = tokio::sync::watch::channel(None);
                let tx = Arc::new(tx);
                *guard = Some(tx.clone());
                let worker_tx = tx.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    // `catch_unwind` so a panicking backend still resolves the channel —
                    // every subscriber must see a value, or retries would hang on a dead probe.
                    let verdict = std::panic::catch_unwind(std::panic::AssertUnwindSafe(probe))
                        .unwrap_or_else(|_| Err("OCR availability probe panicked".to_string()));
                    worker_tx.send_replace(Some(verdict));
                });
                tx
            }
        }
    };
    let mut rx = tx.subscribe();
    let observed = match tokio::time::timeout(wait, rx.wait_for(|v| v.is_some())).await {
        Ok(Ok(guard)) => guard
            .clone()
            .unwrap_or_else(|| Err("OCR availability is unknown".to_string())),
        Ok(Err(_)) => Err("OCR availability probe channel closed".to_string()),
        Err(_) => {
            return Err(format!(
                "OCR availability probe exceeded the {}s bound",
                wait.as_secs()
            ))
        }
    };
    match observed {
        Ok(verdict) => Ok(verdict),
        Err(error) => {
            // Transient failure: retire this probe (it has finished) so the next call launches a
            // fresh one. `ptr_eq` guards against clearing a newer probe another caller created.
            let mut guard = slot.lock().unwrap_or_else(|e| e.into_inner());
            if guard.as_ref().is_some_and(|cur| Arc::ptr_eq(cur, &tx)) {
                *guard = None;
            }
            Err(format!("OCR availability probe failed: {error}"))
        }
    }
}

/// Report whether this machine has a usable native OCR backend before the frontend offers OCR.
///
/// The macOS probe runs one canary request in an isolated child because Vision can retain a failed
/// compute operation inside the app process. It can block for tens of seconds on a cold ANE cache,
/// so it must never run on the IPC/UI thread. The probe runs inside `spawn_blocking` behind
/// [`bounded_probe`]: at most one worker exists per process, concurrent callers subscribe to the
/// same in-flight probe, and a completed verdict answers later calls without touching the blocking
/// pool. Windows keeps [`crate::ocr_backend::probe_available`].
///
/// Returns `Err` on timeout or probe failure instead of `false` so the bridge treats it as
/// transient (its rejected-promise path clears the dedup slot and retries on the next call); only
/// a probe that ran to completion caches its verdict.
#[tauri::command]
pub async fn ocr_available() -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        if OCR_HEALTHY.load(Ordering::Acquire) {
            return Ok(true);
        }
        bounded_probe(&OCR_AVAILABLE, OCR_PROBE_WAIT, probe_macos_isolated).await
    }
    #[cfg(not(target_os = "macos"))]
    bounded_probe(
        &OCR_AVAILABLE,
        OCR_PROBE_WAIT,
        crate::ocr_backend::probe_available,
    )
    .await
}
