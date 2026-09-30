//! One-shot native OCR worker process.
//!
//! Subsequent accurate requests on the target Mac fail with precompiled-operation errors in the
//! same process. ViewRight therefore runs one encoded request per short-lived child. The protocol is
//! deliberately raw PNG on stdin and one bounded JSON result on stdout: no document paths,
//! environment values, or recognized text are written to lifecycle logs.

use serde::{Deserialize, Serialize};
use std::io::{self, Read, Write};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

pub(crate) const WORKER_ARG: &str = "--viewright-ocr-worker";
pub(crate) const MAX_INPUT_BYTES: usize = 32 * 1024 * 1024;
pub(crate) const MAX_OUTPUT_BYTES: usize = 8 * 1024 * 1024;
const MAX_STDERR_BYTES: usize = 1024 * 1024;
pub(crate) const WORKER_DEADLINE: Duration = Duration::from_secs(90);

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct WorkerResponse {
    pub(crate) ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) lines: Option<Vec<viewright_ocr::OcrLine>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) error: Option<String>,
}

#[derive(Debug)]
struct CapturedOutput {
    bytes: Vec<u8>,
    exceeded: bool,
}

/// Return true when argv requests the private worker, before Tauri or its single-instance plugin
/// can initialize. The worker never creates a window.
pub fn run_if_requested() -> bool {
    if std::env::args().nth(1).as_deref() != Some(WORKER_ARG) {
        return false;
    }
    run_worker_process();
}

fn run_worker_process() -> ! {
    worker_event("start", "stdin");
    // Parent may quit/crash while Vision is inside its synchronous call. Bound the child
    // independently so losing the supervising app cannot leave recognition running forever.
    thread::spawn(|| {
        thread::sleep(WORKER_DEADLINE);
        worker_event("timeout", "self-deadline");
        std::process::exit(124);
    });
    let result = read_worker_input()
        .and_then(|bytes| {
            worker_event("start", "recognize");
            viewright_ocr::recognize_encoded_once(&bytes).map(|lines| WorkerResponse {
                ok: true,
                lines: Some(lines),
                error: None,
            })
        })
        .unwrap_or_else(|error| WorkerResponse {
            ok: false,
            lines: None,
            error: Some(error),
        });

    let success = result.ok;
    worker_event(if success { "success" } else { "failure" }, "recognize");
    let exit_code = write_worker_response(result);
    std::process::exit(exit_code);
}

fn read_worker_input() -> Result<Vec<u8>, String> {
    read_worker_input_from(io::stdin())
}

fn read_worker_input_from(reader: impl Read) -> Result<Vec<u8>, String> {
    let mut input = Vec::new();
    reader
        .take((MAX_INPUT_BYTES + 1) as u64)
        .read_to_end(&mut input)
        .map_err(|_| "OCR worker could not read request".to_string())?;
    if input.len() > MAX_INPUT_BYTES {
        return Err("OCR worker request exceeds the 32 MiB limit".to_string());
    }
    Ok(input)
}

fn write_worker_response(response: WorkerResponse) -> i32 {
    let mut encoded = match serde_json::to_vec(&response) {
        Ok(bytes) => bytes,
        Err(_) => return 1,
    };
    if encoded.len() > MAX_OUTPUT_BYTES {
        encoded = serde_json::to_vec(&WorkerResponse {
            ok: false,
            lines: None,
            error: Some("OCR worker result exceeds the 8 MiB limit".to_string()),
        })
        .expect("fixed worker error must serialize");
    }
    encoded.push(b'\n');
    if io::stdout().write_all(&encoded).is_err() {
        worker_event("failure", "stdout");
        return 1;
    }
    0
}

fn worker_event(event: &str, stage: &str) {
    eprintln!(
        "ocr_worker event={event} pid={} stage={stage}",
        std::process::id()
    );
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

fn spawn_reader<R: Read + Send + 'static>(
    mut reader: R,
    limit: usize,
    exceeded: Arc<AtomicBool>,
) -> JoinHandle<CapturedOutput> {
    thread::spawn(move || {
        let mut bytes = Vec::new();
        let read_result = reader
            .by_ref()
            .take((limit + 1) as u64)
            .read_to_end(&mut bytes);
        if read_result.is_err() || bytes.len() > limit {
            exceeded.store(true, Ordering::Release);
        }
        let was_exceeded = bytes.len() > limit;
        CapturedOutput {
            bytes,
            exceeded: was_exceeded,
        }
    })
}

fn spawn_stdin_writer(
    mut stdin: impl Write + Send + 'static,
    bytes: Vec<u8>,
) -> JoinHandle<Result<(), String>> {
    thread::spawn(move || {
        stdin
            .write_all(&bytes)
            .map_err(|_| "OCR worker request write failed".to_string())
    })
}

fn wait_for_child_with_deadline(
    child: &mut Child,
    exceeded: &AtomicBool,
    deadline_duration: Duration,
) -> Result<ExitStatus, String> {
    let deadline = Instant::now() + deadline_duration;
    loop {
        if exceeded.load(Ordering::Acquire) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("OCR worker output exceeds the bounded protocol limit".to_string());
        }
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("OCR worker exceeded its deadline".to_string());
            }
            Ok(None) => thread::sleep(Duration::from_millis(10)),
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("OCR worker process wait failed".to_string());
            }
        }
    }
}

fn reap_failed_setup<T>(child: &mut Child, error: &'static str) -> Result<T, String> {
    let _ = child.kill();
    let _ = child.wait();
    Err(error.to_string())
}

fn parse_worker_response(
    stdout: &[u8],
    child_succeeded: bool,
) -> Result<Vec<viewright_ocr::OcrLine>, String> {
    if stdout.len() > MAX_OUTPUT_BYTES {
        return Err("OCR worker stdout exceeds the 8 MiB limit".to_string());
    }
    let response: WorkerResponse = serde_json::from_slice(stdout)
        .map_err(|_| "OCR worker returned malformed JSON".to_string())?;
    if !child_succeeded {
        return Err("OCR worker exited with a failure status".to_string());
    }
    if response.ok {
        response
            .lines
            .ok_or_else(|| "OCR worker success response omitted lines".to_string())
    } else {
        Err(response
            .error
            .unwrap_or_else(|| "OCR worker returned an unspecified error".to_string()))
    }
}

/// Invoke one isolated native recognition request. Caller owns any higher-level blank-page
/// health check and must invoke this function again with the canary in a fresh child.
pub(crate) fn run_isolated(bytes: &[u8]) -> Result<Vec<viewright_ocr::OcrLine>, String> {
    run_isolated_with_deadline(bytes, WORKER_DEADLINE)
}

pub(crate) fn run_isolated_with_deadline(
    bytes: &[u8],
    deadline: Duration,
) -> Result<Vec<viewright_ocr::OcrLine>, String> {
    if bytes.len() > MAX_INPUT_BYTES {
        return Err("OCR worker request exceeds the 32 MiB limit".to_string());
    }
    #[cfg(not(test))]
    let executable = std::env::current_exe()
        .map_err(|_| "OCR worker executable path unavailable".to_string())?;
    #[cfg(test)]
    let executable = std::env::var_os("VIEWRIGHT_OCR_TEST_EXECUTABLE")
        .map(std::path::PathBuf::from)
        .or_else(|| native_test_path("executable"))
        .ok_or_else(|| "OCR native test requires managed helper executable".to_string())?;
    let mut child = Command::new(executable)
        .arg(WORKER_ARG)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| "OCR worker process could not start".to_string())?;
    let pid = Some(child.id());
    parent_event("start", pid, "spawn");

    let stdin = match child.stdin.take() {
        Some(stdin) => stdin,
        None => return reap_failed_setup(&mut child, "OCR worker stdin unavailable"),
    };
    let stdout = match child.stdout.take() {
        Some(stdout) => stdout,
        None => return reap_failed_setup(&mut child, "OCR worker stdout unavailable"),
    };
    let stderr = match child.stderr.take() {
        Some(stderr) => stderr,
        None => return reap_failed_setup(&mut child, "OCR worker stderr unavailable"),
    };

    let exceeded = Arc::new(AtomicBool::new(false));
    let stdout_reader = spawn_reader(stdout, MAX_OUTPUT_BYTES, exceeded.clone());
    let stderr_reader = spawn_reader(stderr, MAX_STDERR_BYTES, exceeded.clone());
    let stdin_writer = spawn_stdin_writer(stdin, bytes.to_vec());

    let status = wait_for_child_with_deadline(&mut child, &exceeded, deadline);
    let stdin_result = stdin_writer
        .join()
        .unwrap_or(Err("OCR worker request writer panicked".to_string()));
    let stdout_join = stdout_reader.join();
    let stderr_join = stderr_reader.join();
    let stdout_capture =
        stdout_join.map_err(|_| "OCR worker stdout reader panicked".to_string())?;
    let stderr_capture =
        stderr_join.map_err(|_| "OCR worker stderr reader panicked".to_string())?;
    let _ = stderr_capture;

    let status = match status {
        Ok(status) => status,
        Err(error) => {
            parent_event(
                if error.contains("deadline") {
                    "timeout"
                } else {
                    "failure"
                },
                pid,
                "wait",
            );
            return Err(error);
        }
    };
    if worker_self_deadline(status.code()) {
        parent_event("timeout", pid, "self-deadline");
        return Err("OCR worker exceeded its deadline".to_string());
    }
    if let Err(error) = stdin_result {
        parent_event("failure", pid, "stdin");
        return Err(error);
    }
    if stdout_capture.exceeded || stderr_capture.exceeded {
        parent_event("failure", pid, "output");
        return Err("OCR worker output exceeds the bounded protocol limit".to_string());
    }
    let result = parse_worker_response(&stdout_capture.bytes, status.success());
    parent_event(
        if result.is_ok() { "success" } else { "failure" },
        pid,
        "response",
    );
    result
}

fn worker_self_deadline(exit_code: Option<i32>) -> bool {
    exit_code == Some(124)
}

#[cfg(test)]
pub(crate) fn native_test_path(key: &str) -> Option<std::path::PathBuf> {
    // Managed builds filter arbitrary environment variables. Bind live acceptance inputs to
    // compiler-reported artifact paths in an ignored local config instead of changing broker policy.
    let config = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../.cache/ocr-worker-acceptance.json");
    let data: serde_json::Value = serde_json::from_slice(&std::fs::read(config).ok()?).ok()?;
    data.get(key)?.as_str().map(std::path::PathBuf::from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn self_deadline_status_is_classified_before_response_parsing() {
        assert!(worker_self_deadline(Some(124)));
        assert!(!worker_self_deadline(Some(0)));
        assert!(!worker_self_deadline(Some(1)));
        assert!(!worker_self_deadline(None));
    }

    #[test]
    fn protocol_rejects_malformed_json() {
        let error = parse_worker_response(b"not-json", true).unwrap_err();
        assert_eq!(error, "OCR worker returned malformed JSON");
    }

    #[test]
    fn protocol_rejects_oversized_stdout() {
        let error = parse_worker_response(&vec![b'x'; MAX_OUTPUT_BYTES + 1], true).unwrap_err();
        assert_eq!(error, "OCR worker stdout exceeds the 8 MiB limit");
    }

    #[test]
    fn protocol_rejects_nonzero_child() {
        let output = serde_json::to_vec(&WorkerResponse {
            ok: true,
            lines: Some(Vec::new()),
            error: None,
        })
        .unwrap();
        let error = parse_worker_response(&output, false).unwrap_err();
        assert_eq!(error, "OCR worker exited with a failure status");
    }

    #[test]
    fn protocol_rejects_oversized_stdin() {
        let error = read_worker_input_from(std::io::Cursor::new(vec![b'x'; MAX_INPUT_BYTES + 1]))
            .unwrap_err();
        assert_eq!(error, "OCR worker request exceeds the 32 MiB limit");
    }

    #[cfg(unix)]
    #[test]
    fn deadline_kills_and_reaps_child() {
        let mut child = Command::new("sh")
            .args(["-c", "sleep 2"])
            .spawn()
            .expect("test shell must start");
        let exceeded = AtomicBool::new(false);
        let error = wait_for_child_with_deadline(&mut child, &exceeded, Duration::from_millis(20))
            .unwrap_err();
        assert!(error.contains("deadline"));
        assert!(child.try_wait().expect("child wait must work").is_some());
    }

    #[test]
    fn bounded_reader_flags_oversized_output_without_unbounded_growth() {
        let exceeded = Arc::new(AtomicBool::new(false));
        let reader = spawn_reader(
            std::io::Cursor::new(vec![b'x'; MAX_OUTPUT_BYTES + 1]),
            MAX_OUTPUT_BYTES,
            exceeded.clone(),
        );
        let captured = reader.join().expect("reader must finish");
        assert!(captured.exceeded);
        assert!(exceeded.load(Ordering::Acquire));
        assert_eq!(captured.bytes.len(), MAX_OUTPUT_BYTES + 1);
    }
}
