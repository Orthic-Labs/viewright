//! Tauri commands for recognizing rendered PDF pages with the native OCR crate.
//!
//! The page image travels as raw IPC bytes so the frontend does not pay the JSON number-array
//! cost. This layer owns the encoded-payload boundary; `viewright-ocr` owns image decoding and
//! its pixel-count guard.

use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[cfg(target_os = "macos")]
use crate::ocr_worker;

/// Keep an encoded page bounded before it enters the decoder. This limits IPC memory pressure;
/// the decoder separately enforces `viewright_ocr::MAX_PIXELS` after inspecting the image header.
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
    if viewright_ocr::is_backend_unavailable(&error) {
        error
    } else {
        format!("OCR recognition failed: {error}")
    }
}

#[cfg(target_os = "macos")]
fn finish_macos_isolated_page(
    lines: Vec<viewright_ocr::OcrLine>,
    canary: Result<Vec<viewright_ocr::OcrLine>, String>,
) -> Result<Vec<viewright_ocr::OcrLine>, String> {
    if !lines.is_empty() {
        return Ok(lines);
    }
    match canary {
        Ok(canary) if !canary.is_empty() => Ok(lines),
        Ok(_) => Err(
            "Vision returned no observations and its isolated canary returned no observations"
                .to_string(),
        ),
        Err(error) if viewright_ocr::is_backend_unavailable(&error) => Err(error),
        Err(error) => Err(format!("Vision canary worker failed: {error}")),
    }
}

#[cfg(target_os = "macos")]
fn mark_macos_healthy() {
    OCR_HEALTHY.store(true, Ordering::Release);
}

#[cfg(target_os = "macos")]
fn recognize_macos_isolated(bytes: &[u8]) -> Result<Vec<viewright_ocr::OcrLine>, String> {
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
        ocr_worker::run_isolated_with_deadline(viewright_ocr::canary_encoded(), remaining),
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
    match ocr_worker::run_isolated(viewright_ocr::canary_encoded()) {
        Ok(lines) if !lines.is_empty() => {
            mark_macos_healthy();
            Ok(true)
        }
        Ok(_) => Err("Vision canary returned no observations".to_string()),
        Err(error) if viewright_ocr::is_backend_unavailable(&error) => Ok(false),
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
) -> Result<Vec<viewright_ocr::OcrLine>, String> {
    let permit = OcrPagePermit::try_acquire(&OCR_PAGE_BUSY).ok_or_else(|| {
        "OCR is already processing a page. Wait for it to finish before retrying.".to_string()
    })?;
    let bytes = copy_ocr_body(request.body())?;
    let worker = tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        #[cfg(target_os = "macos")]
        let result = recognize_macos_isolated(&bytes);
        #[cfg(not(target_os = "macos"))]
        let result = viewright_ocr::recognize_encoded(&bytes);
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
        Ok(Ok(guard)) => guard.clone().expect("wait_for only passes on Some"),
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
/// pool. Windows keeps [`viewright_ocr::probe_available`].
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
        viewright_ocr::probe_available,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "macos")]
    #[test]
    #[ignore = "Live Mac acceptance: requires managed helper & blank PNG fixture"]
    fn native_isolated_blank_repeat_timeout_recovery() {
        let blank = std::fs::read(
            ocr_worker::native_test_path("blank").expect("blank fixture path required"),
        )
        .expect("blank fixture must be readable");
        OCR_HEALTHY.store(false, Ordering::Release);
        let mut failures = Vec::new();
        let started = std::time::Instant::now();
        let result = recognize_macos_isolated(&blank);
        eprintln!(
            "native_ocr stage=cold_blank elapsed_ms={} success={}",
            started.elapsed().as_millis(),
            result.as_ref().is_ok_and(Vec::is_empty)
        );
        if !result.as_ref().is_ok_and(Vec::is_empty) {
            failures.push(format!("cold blank: {result:?}"));
        }
        for stage in ["repeat_1", "repeat_2", "recovery"] {
            if stage == "recovery" {
                let started = std::time::Instant::now();
                let timeout = ocr_worker::run_isolated_with_deadline(
                    viewright_ocr::canary_encoded(),
                    Duration::from_millis(50),
                );
                let killed = timeout.as_ref().is_err_and(|e| e.contains("deadline"));
                eprintln!(
                    "native_ocr stage=forced_timeout elapsed_ms={} success={killed}",
                    started.elapsed().as_millis()
                );
                if !killed || started.elapsed() > Duration::from_secs(2) {
                    failures.push(format!("timeout cleanup: {timeout:?}"));
                }
            }
            let started = std::time::Instant::now();
            let result = recognize_macos_isolated(viewright_ocr::canary_encoded());
            let valid = result.as_ref().is_ok_and(|lines| {
                lines
                    .iter()
                    .map(|line| line.text.as_str())
                    .collect::<Vec<_>>()
                    .join(" ")
                    == "OCR 42"
                    && lines.iter().all(|line| {
                        [line.rect.x, line.rect.y, line.rect.width, line.rect.height]
                            .into_iter()
                            .all(|value| value.is_finite() && (0.0..=1.0).contains(&value))
                    })
            });
            eprintln!(
                "native_ocr stage={stage} elapsed_ms={} success={valid}",
                started.elapsed().as_millis()
            );
            if !valid {
                failures.push(format!("{stage}: {result:?}"));
            }
        }
        assert!(failures.is_empty(), "{}", failures.join("; "));
    }

    #[test]
    fn rejects_encoded_pages_over_the_ipc_byte_cap() {
        let body = tauri::ipc::InvokeBody::Raw(vec![0; MAX_OCR_PAGE_BYTES + 1]);
        let error = copy_ocr_body(&body).unwrap_err();
        assert!(error.contains("32 MiB limit"));
    }

    #[test]
    fn rejects_json_pages_instead_of_treating_them_as_image_bytes() {
        let body = tauri::ipc::InvokeBody::Json(serde_json::json!([137, 80, 78, 71]));
        let error = copy_ocr_body(&body).unwrap_err();
        assert_eq!(
            error,
            "OCR page image must be sent as raw IPC bytes, not JSON"
        );
    }

    #[test]
    fn preserves_backend_unavailable_errors_unmodified() {
        let error = format!(
            "{} language pack is missing",
            viewright_ocr::WINDOWS_OCR_UNAVAILABLE
        );
        assert_eq!(format_ocr_error(error.clone()), error);
    }

    #[test]
    fn page_worker_permit_rejects_reentry_until_native_worker_exits() {
        static SLOT: AtomicBool = AtomicBool::new(false);
        let first = OcrPagePermit::try_acquire(&SLOT).expect("first page should acquire OCR slot");
        assert!(
            OcrPagePermit::try_acquire(&SLOT).is_none(),
            "a concurrent page must not start a second native worker"
        );
        drop(first);
        assert!(
            OcrPagePermit::try_acquire(&SLOT).is_some(),
            "slot becomes available after the worker releases its permit"
        );
    }

    #[test]
    fn page_wait_timeout_returns_without_starting_a_retry_worker() {
        static SLOT: AtomicBool = AtomicBool::new(false);
        tauri::async_runtime::block_on(async {
            let permit = OcrPagePermit::try_acquire(&SLOT).expect("test owns OCR slot");
            let (release_tx, release_rx) = std::sync::mpsc::channel();
            let (started_tx, started_rx) = std::sync::mpsc::channel();
            let (finished_tx, finished_rx) = std::sync::mpsc::channel();
            let worker = tauri::async_runtime::spawn_blocking(move || {
                let _permit = permit;
                started_tx.send(()).expect("test still waiting");
                release_rx.recv().expect("test releases worker");
                drop(_permit);
                finished_tx.send(()).expect("test observes worker exit");
            });
            started_rx
                .recv_timeout(Duration::from_secs(1))
                .expect("blocking worker started");
            let result = wait_for_ocr_worker(worker, Duration::from_millis(1)).await;
            assert!(
                result.is_err(),
                "pending native work must time out promptly"
            );
            assert!(
                OcrPagePermit::try_acquire(&SLOT).is_none(),
                "timeout must not release a permit owned by still-running native work"
            );
            release_tx.send(()).expect("worker still waiting");
            finished_rx
                .recv_timeout(Duration::from_secs(1))
                .expect("timed-out worker exits after release");
            assert!(
                OcrPagePermit::try_acquire(&SLOT).is_some(),
                "the slot becomes available when timed-out work exits"
            );
        });
    }

    /// Read the slot's latest probe value, if any. `Some(Ok(_))` = cached verdict;
    /// `Some(Err(_))` = finished-but-failed (only visible until a caller retires it);
    /// `None` = probe still running or slot empty.
    fn slot_value(slot: &ProbeSlot) -> Option<ProbeResult> {
        slot.lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_ref()
            .and_then(|tx| tx.borrow().clone())
    }

    /// Fast probes resolve and cache. Uses `block_on` — the codebase's existing pattern for
    /// driving async commands in unit tests (`license.rs` does the same).
    #[test]
    fn bounded_probe_resolves_and_caches_a_fast_probe() {
        static SLOT: ProbeSlot = Mutex::new(None);
        let first =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                Ok(true)
            }));
        let second =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                Ok(false)
            }));
        assert_eq!(first, Ok(true));
        assert_eq!(second, Ok(true), "cached verdict must win over a new probe");
    }

    /// A probe that outlives `wait` surfaces `Err` and keeps running — no second worker spawns,
    /// and a retry after the worker finishes picks up its real verdict from the channel.
    #[test]
    fn timed_out_probe_is_not_cached_and_later_retry_succeeds() {
        static SLOT: ProbeSlot = Mutex::new(None);
        static CALLS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let timed_out =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_millis(20), || {
                CALLS.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                std::thread::sleep(Duration::from_millis(300));
                Ok(true)
            }));
        assert!(
            timed_out.is_err(),
            "expected timeout error, got {timed_out:?}"
        );
        assert!(
            slot_value(&SLOT).is_none(),
            "the still-running probe has no verdict yet"
        );
        std::thread::sleep(Duration::from_millis(500));
        // A retry attaches to the SAME finished probe: the verdict surfaces with no new worker.
        let retried =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                panic!("must never run — the shared probe owns the verdict")
            }));
        assert_eq!(
            retried,
            Ok(true),
            "the abandoned worker's real verdict must surface"
        );
        assert_eq!(
            CALLS.load(std::sync::atomic::Ordering::SeqCst),
            1,
            "retry after timeout must not spawn a second worker"
        );
    }

    /// Concurrent callers share the single in-flight probe rather than queueing their own.
    #[test]
    fn concurrent_callers_share_one_probe() {
        static SLOT: ProbeSlot = Mutex::new(None);
        static CALLS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        fn counting_probe() -> Result<bool, String> {
            CALLS.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            std::thread::sleep(Duration::from_millis(150));
            Ok(true)
        }
        tauri::async_runtime::block_on(async {
            let (a, b) = tokio::join!(
                bounded_probe(&SLOT, Duration::from_secs(2), counting_probe),
                bounded_probe(&SLOT, Duration::from_secs(2), counting_probe),
            );
            assert_eq!(a, Ok(true));
            assert_eq!(b, Ok(true));
        });
        assert_eq!(CALLS.load(std::sync::atomic::Ordering::SeqCst), 1);
    }

    /// A panicking probe surfaces `Err` (never `false`) and retires the slot so a retry works.
    #[test]
    fn panicking_probe_is_transient_not_cached() {
        static SLOT: ProbeSlot = Mutex::new(None);
        let failed =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                panic!("simulated backend fault");
            }));
        assert!(failed.is_err());
        let retried =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                Ok(true)
            }));
        assert_eq!(retried, Ok(true));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn blank_page_is_healthy_only_after_nonempty_fresh_canary() {
        let blank = finish_macos_isolated_page(Vec::new(), Ok(vec![test_line()]));
        assert!(blank.is_ok());

        let unavailable = finish_macos_isolated_page(
            Vec::new(),
            Err(format!(
                "{} model unavailable",
                viewright_ocr::MACOS_VISION_UNAVAILABLE
            )),
        );
        assert!(unavailable
            .unwrap_err()
            .starts_with(viewright_ocr::MACOS_VISION_UNAVAILABLE));

        let transient = finish_macos_isolated_page(Vec::new(), Err("XPC hiccup".to_string()));
        assert!(transient.unwrap_err().contains("canary worker failed"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn nonempty_page_does_not_need_canary_result() {
        let page = finish_macos_isolated_page(vec![test_line()], Err("must not be used".into()));
        assert_eq!(page.unwrap().len(), 1);
    }

    #[cfg(target_os = "macos")]
    fn test_line() -> viewright_ocr::OcrLine {
        viewright_ocr::OcrLine {
            text: "canary".to_string(),
            rect: viewright_ocr::OcrRect {
                x: 0.1,
                y: 0.1,
                width: 0.5,
                height: 0.1,
            },
            confidence: Some(0.99),
        }
    }

    /// A transient probe `Err` retires the slot: the same call returns `Err` and the next call
    /// launches a fresh probe that can succeed. A completed `false` verdict then stays cached.
    /// This is the regression guard against caching a flaky `false`.
    #[test]
    fn transient_probe_error_is_not_cached_and_recovers() {
        static SLOT: ProbeSlot = Mutex::new(None);
        let failed =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                Err("vision XPC hiccup".to_string())
            }));
        assert!(failed.is_err());
        assert!(
            slot_value(&SLOT).is_none(),
            "transient error retires the probe slot"
        );
        let retried =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                Ok(false)
            }));
        assert_eq!(
            retried,
            Ok(false),
            "retry runs a fresh probe with its own verdict"
        );
        let third =
            tauri::async_runtime::block_on(bounded_probe(&SLOT, Duration::from_secs(1), || {
                Ok(true)
            }));
        assert_eq!(
            third,
            Ok(false),
            "a completed false verdict is stable and cached"
        );
    }
}
