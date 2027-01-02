//! Answers calls into the app's own code, for the Go tests in `qa/go/engine`. They hold the cases and
//! the expected results; this only calls and reports.
//!
//! `viewright-dev --engine` reads one JSON request a line, `{"call": "text.below", "args": {...}}`, and
//! prints one JSON reply a line: `{"ok": ...}`, or `{"err": {"code": ..., "message": ...}}`. It opens no
//! window and none of the user's data: a test names the files it made. It ends with its input.

mod documents;
mod folders;
mod host;
mod pictures;

use std::cell::RefCell;
use std::io::{BufRead, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};

use rightkit_document_workspace::markdown_resources::MarkdownAssetTransactions;
use rightkit_document_workspace::remote_images::RemoteImages;
use rightkit_document_workspace::settings::SettingsStore;
use rightkit_document_workspace::tauri_host::path_broker::PathBroker;
use rightkit_document_workspace::{Db, ExplorerWatchState, WorkspaceError};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};

pub const FLAG: &str = "--engine";
const APP: &str = "ViewRight";

/// Why a call was refused: the code and message the page would get.
pub struct Refusal(Value);

impl Refusal {
    fn coded(code: &str, message: impl std::fmt::Display) -> Self {
        Self(json!({ "code": code, "message": message.to_string() }))
    }
}

impl From<WorkspaceError> for Refusal {
    fn from(error: WorkspaceError) -> Self {
        Self(json!(error))
    }
}

impl From<String> for Refusal {
    fn from(message: String) -> Self {
        Self::coded("text", message)
    }
}

type Reply = Result<Value, Refusal>;

/// The app's own parts, as one window of the app holds them.
struct Engine {
    broker: PathBroker,
    db: Option<Db>,
    reader: Option<rightkit_db::rusqlite::Connection>,
    watches: ExplorerWatchState,
    changes: Arc<Mutex<Vec<String>>>,
    /// The folders a watch was started for.
    watched: RefCell<Vec<String>>,
    assets: MarkdownAssetTransactions,
    images: RemoteImages,
    settings: Option<SettingsStore>,
}

impl Engine {
    fn new() -> Self {
        let upstream = rightkit_tauri_shell::broker::PathBroker::with_app_name(APP);
        Self {
            broker: PathBroker::shared(Arc::new(upstream), APP),
            db: None,
            reader: None,
            watches: ExplorerWatchState::new(),
            changes: Arc::default(),
            watched: RefCell::default(),
            assets: MarkdownAssetTransactions::default(),
            images: RemoteImages::default(),
            settings: None,
        }
    }

    fn db(&self) -> Result<&Db, Refusal> {
        self.db
            .as_ref()
            .ok_or_else(|| Refusal::coded("request", "call store.open first"))
    }

    fn answer(&mut self, call: &str, args: &Value) -> Reply {
        let area = call.split_once('.').map_or(call, |(area, _)| area);
        match area {
            "store" | "library" | "explorer" | "search" | "text" => {
                folders::answer(self, call, args)
            }
            "document" | "markdown" | "settings" | "error" | "path" => {
                documents::answer(self, call, args)
            }
            "image" | "remote" => pictures::answer(self, call, args),
            _ => host::answer(self, call, args),
        }
    }
}

fn unknown(call: &str) -> Reply {
    Err(Refusal::coded("request", format!("no call named {call}")))
}

/// One argument of a call. A missing one reads as `null`, which an `Option` takes.
fn arg<T: DeserializeOwned>(args: &Value, name: &str) -> Result<T, Refusal> {
    serde_json::from_value(args.get(name).cloned().unwrap_or(Value::Null))
        .map_err(|error| Refusal::coded("request", format!("'{name}': {error}")))
}

fn file_bytes(path: &str) -> Result<Vec<u8>, Refusal> {
    std::fs::read(Path::new(path)).map_err(|error| Refusal::coded("request", error))
}

/// Serve requests until the input ends. The answer is whether every line could be read and written.
pub fn serve() -> std::io::Result<()> {
    let mut engine = Engine::new();
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        let line = line?;
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(request) => {
                let call = request["call"].as_str().unwrap_or_default();
                engine.answer(call, &request["args"])
            }
            Err(error) => Err(Refusal::coded("request", error)),
        };
        let reply = match reply {
            Ok(value) => json!({ "ok": value }),
            Err(refusal) => json!({ "err": refusal.0 }),
        };
        writeln!(out, "{reply}")?;
        out.flush()?;
    }
    Ok(())
}
