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
use rightkit_job_queue::{run_cli_framed, Dispatcher, Framing};
use serde_json::json;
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
        .with(Arc::new(files::FILES))
}

fn run(args: &[String], out: &mut dyn Write) -> std::io::Result<i32> {
    if let Some(answer) = handle_read_only_entry(args, || Ok(contract::contract()), out) {
        return answer;
    }
    // One bounded JSON line, the framing every suite helper speaks. The contract separates a
    // refusal (2) from a result nobody knows (3).
    run_cli_framed(
        &dispatcher(),
        args.iter().cloned(),
        &mut std::io::stdin(),
        out,
        &mut std::io::stderr(),
        &Framing {
            limit: MAX_ANSWER,
            refusal_codes: &[
                "bad_input",
                "not_found",
                "not_a_file",
                "unsupported",
                "locked",
            ],
            unknown_codes: &["unreachable", "unknown"],
        },
    )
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
    use serde_json::Value;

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
