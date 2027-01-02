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
