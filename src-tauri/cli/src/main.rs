//! `viewright-cli`: ViewRight from a terminal, `right-ctl` or another app.
//!
//! * `contract --json` prints the tool list; `info <file>` describes a file. Both work with the app
//!   closed and start nothing.
//! * `open <file>` hands the file to the running app over its local service, starting the app in the
//!   background first when it is closed.
//!
//! Exit codes: 0 done, 1 state not reached, 2 refused or bad usage, 3 no result known.

mod contract;
mod files;

use rightkit_agent_tools::contract_entry::handle_read_only_entry;
use rightkit_job_queue::{run_cli, Dispatcher};
use rightkit_sidecar::write_json_line_flush;
use serde_json::{json, Value};
use std::io::Write;
use std::sync::Arc;

const MAX_ANSWER: usize = 1024 * 1024;

fn dispatcher() -> Dispatcher {
    Dispatcher::new("viewright-cli", env!("CARGO_PKG_VERSION"))
        .without_builtin("ping")
        .without_builtin("doctor")
        .without_builtin("shutdown")
        .with_cli_target("open", "path")
        .with_cli_target("info", "path")
        .with_method_meta("open", json!("<file>  open a file in ViewRight"))
        .with_method_meta(
            "info",
            json!("<file>  format, size and modified time of a file"),
        )
        .with(Arc::new(files::Files))
}

/// The exit code for a finished call: the shared runner answers 1 for every refusal, and the
/// contract separates a refusal (2) from a result nobody knows (3).
fn exit_code(runner: i32, printed: &[u8]) -> i32 {
    if runner != 1 {
        return runner;
    }
    let code = serde_json::from_slice::<Value>(printed)
        .ok()
        .and_then(|value| value["error"]["code"].as_str().map(str::to_string));
    match code.as_deref() {
        Some("bad_input" | "not_found" | "not_a_file" | "unsupported" | "locked") => 2,
        Some("unreachable" | "unknown") => 3,
        _ => 1,
    }
}

fn run(args: &[String], mut out: &mut dyn Write) -> std::io::Result<i32> {
    if let Some(answer) = handle_read_only_entry(args, || Ok(contract::contract()), out) {
        return answer;
    }
    let mut printed = Vec::new();
    let code = run_cli(
        &dispatcher(),
        args.iter().cloned(),
        &mut std::io::stdin(),
        &mut printed,
        &mut std::io::stderr(),
    );
    // One bounded JSON line, the framing every suite helper speaks.
    match serde_json::from_slice::<Value>(&printed) {
        Ok(value) => {
            write_json_line_flush(&mut out, &value, MAX_ANSWER).map_err(std::io::Error::other)?
        }
        Err(_) => out.write_all(&printed)?,
    }
    Ok(exit_code(code, &printed))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let code = run(&args, &mut std::io::stdout()).unwrap_or_else(|error| {
        eprintln!("viewright-cli: {error}");
        3
    });
    std::process::exit(code);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(args: &[&str]) -> (i32, Value) {
        let args: Vec<String> = args.iter().map(|a| a.to_string()).collect();
        let mut out = Vec::new();
        let code = run(&args, &mut out).unwrap();
        (code, serde_json::from_slice(&out).unwrap())
    }

    #[test]
    fn the_contract_lists_exactly_the_tools_the_program_serves() {
        let (code, printed) = call(&["contract", "--json"]);
        assert_eq!(code, 0);
        let mut listed: Vec<String> = printed["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|tool| tool["name"].as_str().unwrap().to_string())
            .filter(|name| name != "contract")
            .collect();
        listed.sort();
        let mut served = dispatcher().methods();
        served.sort();
        assert_eq!(listed, served);
    }

    #[test]
    fn info_describes_a_file_and_refuses_what_is_not_one() {
        let here = concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml");
        let (code, printed) = call(&["info", here]);
        assert_eq!((code, printed["size"].as_u64().unwrap() > 0), (0, true));
        assert_eq!(call(&["info", env!("CARGO_MANIFEST_DIR")]).0, 2);
        let (code, printed) = call(&["info", "/no/such/file.md"]);
        assert_eq!((code, &printed["error"]["code"]), (2, &json!("not_found")));
        assert_eq!(call(&["info"]).0, 2);
        assert_eq!(call(&["erase", here]).0, 2);
    }
}
