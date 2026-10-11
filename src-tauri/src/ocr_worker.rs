//! One-shot native OCR worker process.
//!
//! Subsequent accurate requests on the target Mac fail with precompiled-operation errors in the
//! same process. ViewRight therefore runs one encoded request per short-lived child. The framing,
//! supervision, deadlines and kill semantics live in `rightkit_ocr::worker`; this module only
//! chooses the private argv switch, pins ViewRight's deadline and records parent-side lifecycle
//! events. No document paths, environment values, or recognized text are written to lifecycle logs.

use rightkit_ocr::worker::{WorkerCommand, WorkerEvent};
use std::time::Duration;

pub(crate) const WORKER_ARG: &str = "--viewright-ocr-worker";
/// Per-run deadline, set explicitly so a change to the crate default cannot move it. The child's own
/// watchdog is fixed at the same 90 s inside `rightkit-ocr`.
pub(crate) const WORKER_DEADLINE: Duration = Duration::from_secs(90);

/// Return true when argv requests the private worker, before Tauri or its single-instance plugin
/// can initialize. The worker never creates a window.
pub fn run_if_requested() -> bool {
    rightkit_ocr::worker::run_if_requested(WORKER_ARG)
}

fn parent_event(event: &str, pid: Option<u32>, stage: &str) {
    let detail = format!(
        "event={event} pid={} stage={stage}",
        pid.map_or_else(|| "none".to_string(), |value| value.to_string())
    );
    #[cfg(not(test))]
    crate::logs::record_detail("ocr_worker", rightkit_logs::Level::Info, detail);
    #[cfg(test)]
    eprintln!("ocr_worker {detail}");
}

/// Invoke one isolated native recognition request. Caller owns any higher-level blank-page
/// health check and must invoke this function again with the canary in a fresh child.
pub(crate) fn run_isolated(bytes: &[u8]) -> Result<Vec<rightkit_ocr::OcrLine>, String> {
    run_isolated_with_deadline(bytes, WORKER_DEADLINE)
}

pub(crate) fn run_isolated_with_deadline(
    bytes: &[u8],
    deadline: Duration,
) -> Result<Vec<rightkit_ocr::OcrLine>, String> {
    let command = WorkerCommand::current_exe(WORKER_ARG)?.with_deadline(deadline);
    let observer = |event: WorkerEvent| {
        if let WorkerEvent::Spawned { pid } = event {
            parent_event("start", Some(pid), "spawn");
        }
    };
    match command.run_observed(bytes, &observer) {
        Ok(run) => {
            parent_event("success", run.record.pid, "response");
            Ok(run.lines)
        }
        Err(failure) => {
            // A run that never spawned logged nothing before, and still does not.
            if failure.record.pid.is_some() {
                let (event, stage) = if failure.record.timed_out {
                    let self_exit = Some(rightkit_ocr::worker::SELF_DEADLINE_EXIT);
                    let stage = if failure.record.exit_code == self_exit {
                        "self-deadline"
                    } else {
                        "wait"
                    };
                    ("timeout", stage)
                } else if failure.kind == rightkit_ocr::OcrErrorKind::WorkerOutputExceeded {
                    ("failure", "output")
                } else {
                    ("failure", "response")
                };
                parent_event(event, failure.record.pid, stage);
            }
            Err(failure.message)
        }
    }
}
