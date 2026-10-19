#[cfg(all(vr_control_plugin, target_os = "macos"))]
use tauri::{AppHandle, Manager};

#[cfg(all(vr_control_plugin, target_os = "macos"))]
use crate::path_broker::PathBroker;

/// QA-only: the paste result for a PRIVATE named pasteboard, as JSON (the same serialisation the
/// front end receives). Registered only as a `rightkit-qa` control command (`viewright.paste_from_board`),
/// never as a Tauri command, and compiled only into debug `qa-native` and `dev-control` macOS builds
/// (the shell's `qa-probes` feature). The board is always `Board::Named`; the shared probe refuses
/// the `Apple CFPasteboard ...` system names and never falls back to the general clipboard.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
pub fn qa_paste_from_board(app: &AppHandle, raw: &str) -> Result<String, String> {
    let broker = app.state::<PathBroker>();
    let json =
        rightkit_tauri_shell::clipboard::qa::paste_from_board(broker.upstream(), "viewright", raw)?;
    // The shared probe says `none` for an empty board; ViewRight's scenarios (and its front end)
    // have always seen `empty`.
    let mut value: serde_json::Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    if value.get("kind").and_then(|k| k.as_str()) == Some("none") {
        value["kind"] = serde_json::Value::String("empty".into());
    }
    serde_json::to_string(&value).map_err(|e| e.to_string())
}

/// Prefix every QA staging board carries; `qa_stage_board` writes nothing else.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
const QA_BOARD_PREFIX: &str = "viewright-paste-qa-";

/// QA-only: put a file URL and/or the test PNG on a private board, for `viewright.stage_board`.
/// `args` is JSON `{"board": "viewright-paste-qa-...", "file": "/abs/path"?, "image": bool?}`.
/// Refuses any board name without [`QA_BOARD_PREFIX`], so it can never address a system pasteboard.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
pub fn qa_stage_board(args: &str) -> Result<String, String> {
    rightkit_tauri_shell::clipboard::qa::stage_board(args, QA_BOARD_PREFIX)
}
