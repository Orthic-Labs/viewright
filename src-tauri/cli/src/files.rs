//! The two file commands: `info` answers here, `open` is the running app's work. The open client
//! and the path checks are `rightkit-agent-tools` `file_open`; this file holds ViewRight's names and wording.

use rightkit_agent_tools::file_open::{existing_file, OpenClient, OpenError, Wording};
use rightkit_job_queue::{CommandSet, JobError, JobResult, Sink};
use serde_json::{json, Value};
use std::time::Duration;

/// The app's local service and the name this program calls it by (`src/command_service.rs`).
const SERVICE: &str = "control-viewright";
const CALLER: &str = "viewright-cli";
/// The app executable beside this program off macOS.
const EXE: &str = if cfg!(windows) {
    "viewright.exe"
} else {
    "viewright"
};

const WORDING: Wording<'static> = Wording {
    name_one_file: "name one file",
    file_missing: "that file does not exist or cannot be read",
    not_a_file: "that path is not a file",
    not_unicode: "the path is not valid Unicode",
    unsupported: "ViewRight does not open this format",
    app_not_found: "ViewRight was not found beside this program",
    app_not_started: "ViewRight could not be started",
};

/// How `open` waits for the app it started to answer.
const OPEN: OpenClient<'static> = OpenClient {
    service: SERVICE,
    caller: CALLER,
    app_refusals: &["locked", "not_found", "unsupported"],
    start_wait: Duration::from_secs(30),
    retry_every: Duration::from_millis(250),
    wording: WORDING,
};

pub struct Files;

impl CommandSet for Files {
    fn methods(&self) -> Vec<String> {
        vec!["info".into(), "open".into()]
    }

    fn call(&self, method: &str, params: &Value, _dry: bool, _emit: &Sink) -> JobResult<Value> {
        let path = existing_file(params["path"].as_str(), &WORDING).map_err(job_error)?;
        match method {
            "info" => info(&path),
            _ => OPEN
                .open(&path, EXE, rightkit_docs::files::is_openable_format)
                .map_err(job_error),
        }
    }
}

fn job_error(error: OpenError) -> JobError {
    JobError::new(error.code, error.message)
}

fn info(path: &str) -> JobResult<Value> {
    let print = rightkit_docs::files::fingerprint(path)
        .map_err(|error| JobError::new("not_found", error))?;
    Ok(json!({
        "path": path,
        "format": rightkit_docs::files::format_of(path),
        "opens": rightkit_docs::files::is_openable_format(path),
        "size": print.size,
        "modified_ms": print.mtime_ms,
    }))
}
