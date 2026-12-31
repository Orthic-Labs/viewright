//! Questions and actions the journeys need that the control service does not answer. They exist only
//! in this program, during a session.
use crate::window_checks::{failed, main_window};
use rightkit_qa_host::CommandError;
use rightkit_tauri_shell::{clipboard::qa, ShellState};
use serde_json::{json, Value};
use std::sync::mpsc;
use std::time::Duration;
use tauri::{AppHandle, Manager};

/// Every private board the journeys stage carries this prefix.
const BOARD_PREFIX: &str = "viewright-paste-qa-";

/// The settings documents of the data folder and their backups. Without them the app starts as a
/// fresh install does. The session puts the owner's data back when it closes.
const SETTINGS_FILES: [&str; 4] = [
    "settings-v2.json",
    "settings-v2.json.bak",
    "settings.json",
    "settings.json.bak",
];

fn text<'a>(args: &'a Value, name: &str) -> Result<&'a str, CommandError> {
    args.get(name)
        .and_then(Value::as_str)
        .ok_or_else(|| failed(format!("'{name}' must be a text")))
}

/// How many stored file drafts have a key ending in `path` and hold `text`. No key is returned.
pub fn drafts(app: &AppHandle, args: &Value) -> Result<Value, CommandError> {
    let (path, held) = (text(args, "path")?, text(args, "text")?);
    if path.is_empty() || held.is_empty() {
        return Err(failed("'path' and 'text' must not be empty"));
    }
    let script = format!(
        r#"(() => Object.keys(window.localStorage).filter((key) =>
  key.startsWith('vr.filedraft.')
  && key.replace(/\\/g, '/').endsWith({path})
  && String(JSON.parse(window.localStorage.getItem(key) || '{{}}').text || '').includes({held})
).length)()"#,
        path = json!(path),
        held = json!(held),
    );
    let (send, answer) = mpsc::channel();
    main_window(app)?
        .eval_with_callback(script, move |json| {
            if send.send(json).is_err() {
                eprintln!("viewright-dev: the drafts answer came too late");
            }
        })
        .map_err(failed)?;
    let reply = answer
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| failed("the page did not answer within 5 s"))?;
    let count: u64 = serde_json::from_str(&reply).map_err(failed)?;
    Ok(json!({ "drafts": count }))
}

/// The paste result of one private named pasteboard, or why it was refused.
pub fn paste_from_board(app: &AppHandle, args: &Value) -> Result<Value, CommandError> {
    let board = text(args, "board")?;
    let state = app
        .try_state::<ShellState>()
        .ok_or_else(|| failed("the shell is not set up yet"))?;
    match qa::paste_from_board(&state.broker, "viewright", board) {
        Ok(item) => serde_json::from_str(&item).map_err(failed),
        Err(why) => Ok(json!({ "refused": why })),
    }
}

/// Put a file or the test picture on a private named pasteboard, or say why it was refused.
pub fn stage_board(args: &Value) -> Result<Value, CommandError> {
    match qa::stage_board(&args.to_string(), BOARD_PREFIX) {
        Ok(staged) => serde_json::from_str(&staged).map_err(failed),
        Err(why) => Ok(json!({ "refused": why })),
    }
}

/// Open a document through the app's `OpenService::answer` path (`open_service::start` skips
/// binding `control-viewright` in a hidden QA session because `rightkit-control` owns the service).
pub fn open_file(app: &AppHandle, args: &Value) -> Result<Value, CommandError> {
    let path = args
        .as_str()
        .ok_or_else(|| failed("'open' requires a file path"))?;
    viewright_lib::startup::answer_open(app, path).map_err(|(code, message)| CommandError {
        code: match code.as_str() {
            "locked" => "locked",
            "not_found" => "not_found",
            "unsupported" => "unsupported",
            "internal" => "internal",
            _ => "command_failed",
        },
        message,
    })
}

const EXPLORER_FILES: [&str; 2] = ["explorer.json", "explorer.json.bak"];

fn remove_data_files(names: &[&str]) -> Result<(), CommandError> {
    let folder = viewright_lib::startup::data_folder().map_err(failed)?;
    for name in names {
        match std::fs::remove_file(folder.join(name)) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(failed(format!("{name}: {error}"))),
        }
    }
    Ok(())
}

/// Remove the saved settings, so the next start reads none.
pub fn forget_settings() -> Result<Value, CommandError> {
    remove_data_files(&SETTINGS_FILES)?;
    Ok(json!({ "forgotten": true }))
}

/// Reset open tabs, workspace store, saved settings, explorer state and browser storage, then reload
/// to a clean workspace without restarting the process. Keeps `legal-receipt.json` intact so a
/// shared QA suite accepts the legal gate once.
///
/// The page is cut off from the app before anything is cleared: its delayed save of the open tabs
/// otherwise landed after the clearing, and the reloaded page opened them again.
pub fn reset_workspace(app: &AppHandle) -> Result<Value, CommandError> {
    let script = r#"(() => {
  document.documentElement.setAttribute('data-vr-resetting', '1');
  window.onbeforeunload = null;
  window.addEventListener('beforeunload', (e) => { e.stopImmediatePropagation(); }, { capture: true });
  try {
    Event.prototype.preventDefault = () => {};
    if (typeof BeforeUnloadEvent !== 'undefined') {
      Object.defineProperty(BeforeUnloadEvent.prototype, 'returnValue', {
        get() { return ''; },
        set() {},
        configurable: true,
      });
    }
  } catch {}
  try {
    Object.defineProperty(window.__TAURI_INTERNALS__, 'invoke', { value: () => new Promise(() => {}) });
  } catch {
    try { window.__TAURI_INTERNALS__.invoke = () => new Promise(() => {}); } catch {}
  }
  for (const frame of document.querySelectorAll('iframe')) {
    try { frame.remove(); } catch {}
  }
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.Storage.prototype.setItem = () => {};
  } catch {}
  return true;
})()"#;
    let window = main_window(app)?;
    let (send, answer) = mpsc::channel();
    window
        .eval_with_callback(script, move |json| {
            if send.send(json).is_err() {
                eprintln!("viewright-dev: reset_workspace answer came too late");
            }
        })
        .map_err(failed)?;
    let _ = answer
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| failed("reset_workspace: the page did not answer within 5 s"))?;
    viewright_lib::startup::reset_workspace_store(app).map_err(failed)?;
    remove_data_files(&SETTINGS_FILES)?;
    remove_data_files(&EXPLORER_FILES)?;
    window.eval("window.location.reload()").map_err(failed)?;
    Ok(json!({ "reset": true }))
}
