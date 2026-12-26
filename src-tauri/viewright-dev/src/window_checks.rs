//! Fixed answers about the main window that a picture cannot give. Neither takes an argument.
use rightkit_control::CommandError;
use serde_json::{json, Value};
use std::sync::mpsc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, WebviewWindow};

const ANSWER_WAIT: Duration = Duration::from_secs(30);
const POLL: Duration = Duration::from_millis(100);

/// The page itself sends the window commands, so its own permissions decide. Maximise is sent
/// twice, which leaves the window as it was.
const SEND_COMMANDS: &str = r#"(() => {
  const invoke = window.__TAURI_INTERNALS__.invoke;
  const outcome = (sent) => sent.then(() => 'ok', (error) => 'refused: ' + String(error));
  const maximise = () => outcome(invoke('rk_shell_window', { action: 'toggle-maximize' }));
  window.__vrWindowCommands = null;
  (async () => {
    const toggleMaximize = [await maximise(), await maximise()];
    const coreMinimize = await outcome(invoke('plugin:window|minimize'));
    window.__vrWindowCommands = { toggleMaximize, coreMinimize };
  })();
})()"#;

pub(crate) fn failed(message: impl ToString) -> CommandError {
    CommandError {
        code: "command_failed",
        message: message.to_string(),
    }
}

pub(crate) fn main_window(app: &AppHandle) -> Result<WebviewWindow, CommandError> {
    app.get_webview_window("main")
        .ok_or_else(|| failed("the main window is not created yet"))
}

/// The frames of the close, minimise and zoom buttons (macOS), read without moving them.
pub fn buttons(app: &AppHandle) -> Result<Value, CommandError> {
    let frames = rightkit_tauri_shell::frameless::button_frames(&main_window(app)?)
        .map_err(|error| failed(error.message()))?;
    serde_json::from_str(&frames.to_json()).map_err(failed)
}

/// What the page gets when it sends the shell's maximise command twice and the core minimise
/// command once.
pub fn commands(app: &AppHandle) -> Result<Value, CommandError> {
    let window = main_window(app)?;
    window.eval(SEND_COMMANDS).map_err(failed)?;
    let deadline = Instant::now() + ANSWER_WAIT;
    while Instant::now() < deadline {
        std::thread::park_timeout(POLL);
        let (send, answer) = mpsc::channel();
        window
            .eval_with_callback(
                "window.__vrWindowCommands",
                move |json| {
                    if send.send(json).is_err() {}
                },
            )
            .map_err(failed)?;
        let Ok(text) = answer.recv_timeout(Duration::from_secs(5)) else {
            continue;
        };
        if let Ok(Value::Object(result)) = serde_json::from_str(&text) {
            return Ok(json!(result));
        }
    }
    Err(failed("the page did not answer within 30 s"))
}
