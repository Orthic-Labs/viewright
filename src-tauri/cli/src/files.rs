//! The two file commands: `info` answers here, `open` is the running app's work. The command set,
//! the open client, the path checks and the published contract are `rightkit-agent-tools`; this file
//! holds ViewRight's identity, names and wording.

use rightkit_agent_tools::file_commands::{CliDeclaration, CliNames, FileCommands};
use rightkit_agent_tools::file_open::{OpenClient, Wording};
use std::time::Duration;

/// The app's local service and the name this program calls it by (`src/document_host.rs`).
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

pub const NAMES: CliNames = CliNames {
    program: "viewright-cli",
    version: env!("CARGO_PKG_VERSION"),
    product: "ViewRight",
};

pub const DECLARATION: CliDeclaration = CliDeclaration {
    app: "viewright",
    bundle_id: "app.viewright",
    platforms: &["macos", "windows"],
    contract_summary: "Print this tool list",
    info_summary: "Format, size and modified time of a file, without opening the app",
    open_summary: "Open a file in ViewRight, starting the app in the background when it is closed",
};

pub const FILES: FileCommands = FileCommands {
    open: OPEN,
    exe_name: EXE,
};
