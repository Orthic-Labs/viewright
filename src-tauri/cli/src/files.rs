//! The two file commands: `info` answers here, `open` is the running app's work.

use rightkit_child_process::OwnedCommand;
use rightkit_daemon::{Client, RetryPolicy, ServiceError, Suite, ERROR_UNAVAILABLE};
use rightkit_job_queue::{CommandSet, JobError, JobResult, Sink};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// The app's local service and the name this program calls it by (`src/command_service.rs`).
const SERVICE: &str = "control-viewright";
const CALLER: &str = "viewright-cli";

/// How long `open` waits for the app it started to answer.
const START_WAIT: Duration = Duration::from_secs(30);
const RETRY_EVERY: Duration = Duration::from_millis(250);

pub struct Files;

impl CommandSet for Files {
    fn methods(&self) -> Vec<String> {
        vec!["info".into(), "open".into()]
    }

    fn call(&self, method: &str, params: &Value, _dry: bool, _emit: &Sink) -> JobResult<Value> {
        let path = existing_file(params)?;
        match method {
            "info" => info(&path),
            _ => open(&path),
        }
    }
}

/// The absolute path of the file the call names.
fn existing_file(params: &Value) -> JobResult<String> {
    let given = params["path"]
        .as_str()
        .filter(|path| !path.trim().is_empty())
        .ok_or_else(|| JobError::new("bad_input", "name one file"))?;
    let path = std::fs::canonicalize(given)
        .map_err(|_| JobError::new("not_found", "that file does not exist or cannot be read"))?;
    if !path.is_file() {
        return Err(JobError::new("not_a_file", "that path is not a file"));
    }
    path.into_os_string()
        .into_string()
        .map_err(|_| JobError::new("bad_input", "the path is not valid Unicode"))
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

fn open(path: &str) -> JobResult<Value> {
    if !rightkit_docs::files::is_openable_format(path) {
        return Err(JobError::new(
            "unsupported",
            "ViewRight does not open this format",
        ));
    }
    let suite =
        Suite::resolve().map_err(|error| JobError::new("unreachable", error.to_string()))?;
    let once = RetryPolicy {
        max_attempts: 1,
        ..RetryPolicy::default()
    };
    match ask(&suite, path, once) {
        Err(error) if error.code == ERROR_UNAVAILABLE => {
            start_app()?;
            let until_started = RetryPolicy {
                max_attempts: u32::MAX,
                backoff: RETRY_EVERY,
                give_up_after: START_WAIT,
                ..RetryPolicy::default()
            };
            ask(&suite, path, until_started).map_err(refusal)
        }
        answer => answer.map_err(refusal),
    }
}

fn ask(suite: &Suite, path: &str, policy: RetryPolicy) -> Result<Value, ServiceError> {
    let params = json!({ "name": "open", "args": path });
    Client::call_retrying(
        suite,
        SERVICE,
        CALLER,
        "command",
        params,
        policy,
        &mut |_| {},
    )
}

/// The app's own refusals keep their code; everything else means nobody knows what happened.
fn refusal(error: ServiceError) -> JobError {
    let code = match error.code.as_str() {
        "locked" | "not_found" | "unsupported" => error.code.clone(),
        ERROR_UNAVAILABLE => "unreachable".into(),
        _ => "unknown".into(),
    };
    JobError::new(code, error.message)
}

/// Start the app this program ships inside, without bringing it to the front.
fn start_app() -> JobResult<()> {
    let missing = || JobError::new("unreachable", "ViewRight was not found beside this program");
    let program = std::env::current_exe()
        .and_then(std::fs::canonicalize)
        .map_err(|_| missing())?;
    let app = app_beside(&program).ok_or_else(missing)?;
    let command = if cfg!(target_os = "macos") {
        let mut command = OwnedCommand::new("/usr/bin/open");
        command.command_mut().arg("-g").arg(&app);
        command
    } else {
        OwnedCommand::new(&app)
    };
    command
        .spawn_uncontained_detached()
        .map(|_child| ())
        .map_err(|_| JobError::new("unreachable", "ViewRight could not be started"))
}

fn app_beside(program: &Path) -> Option<PathBuf> {
    if cfg!(target_os = "macos") {
        program
            .ancestors()
            .find(|folder| folder.extension().is_some_and(|end| end == "app"))
            .map(Path::to_path_buf)
    } else {
        let name = if cfg!(windows) {
            "viewright.exe"
        } else {
            "viewright"
        };
        Some(program.with_file_name(name)).filter(|app| app.is_file())
    }
}
