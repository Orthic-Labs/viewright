//! `viewright-cli`: ViewRight from a terminal, `right-ctl` or another app.
//!
//! * `contract --json` prints the tool list; `info <file>` describes a file. Both work with the app
//!   closed and start nothing.
//! * `open <file>` hands the file to the running app over its local service, starting the app in the
//!   background first when it is closed.
//!
//! Exit codes: 0 done, 1 state not reached, 2 refused or bad usage, 3 no result known.

mod files;

use std::io::Write;

fn run(args: &[String], out: &mut dyn Write) -> std::io::Result<i32> {
    files::FILES.run_cli(files::NAMES, files::DECLARATION, args, out)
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
    use serde_json::{json, Value};

    fn call(args: &[&str]) -> (i32, Value) {
        let args: Vec<String> = args.iter().map(|a| a.to_string()).collect();
        let mut out = Vec::new();
        let code = run(&args, &mut out).unwrap();
        (code, serde_json::from_slice(&out).unwrap())
    }

    /// Other programs read this output, so it is pinned to the byte.
    #[test]
    fn the_printed_contract_is_the_published_one() {
        let published = include_str!("contract.golden.txt")
            .trim_end()
            .replace("{version}", env!("CARGO_PKG_VERSION"));
        let args = ["contract".to_string(), "--json".to_string()];
        let mut out = Vec::new();
        assert_eq!(run(&args, &mut out).unwrap(), 0);
        assert_eq!(String::from_utf8(out).unwrap(), published);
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
