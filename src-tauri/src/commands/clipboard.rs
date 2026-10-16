use rightkit_tauri_shell::clipboard::{
    clipboard_temp_dir, take_item_from_with, Board, ClipboardItem, ClipboardOptions,
    ClipboardPolicy, ImagePreference,
};
use tauri::{AppHandle, Manager};

use crate::error::ViewRightError;
use crate::path_broker::PathBroker;

/// What "Open from clipboard" / paste found on the clipboard. Tagged for the frontend: copied files
/// (CF_HDROP) win, then a bitmap (CF_DIB -> temp `.bmp`), then plain text (CF_UNICODETEXT).
#[derive(serde::Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ClipboardContent {
    /// Files copied in Explorer - granted paths the frontend opens like drag-drop.
    Files { paths: Vec<String> },
    /// A bitmap (e.g. a screenshot) written to a granted temp `.bmp` the frontend opens as an image.
    Image { path: String },
    /// Plain Unicode text - the frontend drops it into a new untitled draft.
    Text { text: String },
    /// Nothing we can open.
    Empty,
}

/// The shared reader says `none` for an empty clipboard; the frontend has always been sent `empty`.
impl From<ClipboardItem> for ClipboardContent {
    fn from(item: ClipboardItem) -> Self {
        match item {
            ClipboardItem::Files { paths } => Self::Files { paths },
            ClipboardItem::Image { path } => Self::Image { path },
            ClipboardItem::Text { text } => Self::Text { text },
            ClipboardItem::None => Self::Empty,
        }
    }
}

/// Turns what is on `board` into ViewRight's paste result. The one place that decides how a
/// pasteboard item becomes a `ClipboardContent`: `read_clipboard_content` calls it with
/// `Board::General` (the user's clipboard), and the debug-only QA path with a private named board.
fn read_board(app: &AppHandle, board: &Board) -> Result<ClipboardContent, ViewRightError> {
    let broker = app.state::<PathBroker>();
    let options = ClipboardOptions {
        image_preference: ImagePreference::DibFirst,
        ..ClipboardOptions::default()
    };
    take_item_from_with(
        board,
        broker.upstream(),
        &clipboard_temp_dir("viewright"),
        ClipboardPolicy::default(),
        &options,
    )
    .map(ClipboardContent::from)
    .map_err(|e| ViewRightError::Clipboard(e.message().to_string()))
}

/// "Open from clipboard" / paste: inspect the platform clipboard and return the richest thing we can
/// open - files, then a bitmap/image, then text. The read, the temp-file write and the grants are
/// `rightkit_tauri_shell::clipboard::take_item_from_with` on the general board (see `read_board`); ViewRight keeps its temp folder
/// (`<temp>/viewright-clipboard`, purged after an hour) and its Windows preference for `CF_DIB`
/// (every copier offers it). Unknown pasteboard types are not copied (`custom_max_bytes` stays unset).
///
/// The whole native-clipboard round trip (macOS: NSPasteboard plus an `osascript` fallback; Windows:
/// OpenClipboard + GlobalLock + copying the blobs) runs inside one `spawn_blocking` closure, off the
/// IPC thread. `PathBroker` state can't be moved into a `'static` blocking closure, so the closure
/// re-resolves it from the cloned `AppHandle` instead of capturing the `State<'_, PathBroker>`
/// extractor.
#[tauri::command]
pub async fn read_clipboard_content(app: AppHandle) -> Result<ClipboardContent, ViewRightError> {
    tauri::async_runtime::spawn_blocking(move || -> Result<ClipboardContent, ViewRightError> {
        read_board(&app, &Board::General)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

/// QA-only: the paste result for a PRIVATE named pasteboard, as JSON (the same serialisation the
/// front end receives). Registered only as a `rightkit-qa` control command (`viewright.paste_from_board`),
/// never as a Tauri command, and compiled only into debug `qa-native` and `dev-control` macOS builds. The board is
/// always `Board::Named`; `take_item_from_with` refuses the `Apple CFPasteboard ...` system names
/// and never falls back to the general clipboard.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
pub fn qa_paste_from_board(app: &AppHandle, raw: &str) -> Result<String, String> {
    let board_name = qa_control_args(raw);
    let content = read_board(app, &Board::Named(board_name)).map_err(|e| e.to_string())?;
    serde_json::to_string(&content).map_err(|e| e.to_string())
}

/// A control command handler receives the whole request (`{"name": .., "args": ".."}`), not the
/// bare argument string. Return the `args` text, or the input unchanged when it is not that shape.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
fn qa_control_args(raw: &str) -> String {
    serde_json::from_str::<serde_json::Value>(raw)
        .ok()
        .and_then(|v| v.get("args").and_then(|a| a.as_str()).map(str::to_owned))
        .unwrap_or_else(|| raw.to_owned())
}

/// Prefix every QA staging board carries; `qa_stage_board` writes nothing else.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
const QA_BOARD_PREFIX: &str = "viewright-paste-qa-";

/// A valid 1x1 RGBA PNG built in code (stored deflate block, computed CRC32 and Adler-32), so no
/// hand-typed checksum can be wrong.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
fn qa_png() -> Vec<u8> {
    fn crc32(data: &[u8]) -> u32 {
        let mut crc = 0xFFFF_FFFFu32;
        for &b in data {
            crc ^= u32::from(b);
            for _ in 0..8 {
                crc = if crc & 1 != 0 {
                    (crc >> 1) ^ 0xEDB8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }
    fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        let mut body = kind.to_vec();
        body.extend_from_slice(data);
        out.extend_from_slice(&body);
        out.extend_from_slice(&crc32(&body).to_be_bytes());
    }
    let mut out = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
    // 1x1, 8-bit, colour type 6 (RGBA).
    chunk(&mut out, b"IHDR", &[0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
    // One scanline: filter byte 0 then one opaque pixel.
    let raw = [0u8, 0x20, 0x40, 0x80, 0xFF];
    let (mut a, mut b) = (1u32, 0u32);
    for &x in &raw {
        a = (a + u32::from(x)) % 65521;
        b = (b + a) % 65521;
    }
    let mut z = vec![
        0x78,
        0x01,
        0x01,
        raw.len() as u8,
        0,
        !(raw.len() as u8),
        0xFF,
    ];
    z.extend_from_slice(&raw);
    z.extend_from_slice(&((b << 16) | a).to_be_bytes());
    chunk(&mut out, b"IDAT", &z);
    chunk(&mut out, b"IEND", &[]);
    out
}

/// QA-only: put a file URL and/or the test PNG on a private board, for `viewright.stage_board`.
/// `args` is JSON `{"board": "viewright-paste-qa-...", "file": "/abs/path"?, "image": bool?}`.
/// Refuses any board name without [`QA_BOARD_PREFIX`], so it can never address a system pasteboard;
/// it uses `Board::Named` only and never `Board::General`.
#[cfg(all(vr_control_plugin, target_os = "macos"))]
pub fn qa_stage_board(args: &str) -> Result<String, String> {
    use rightkit_tauri_shell::clipboard::{write, ClipboardContent};
    let args = &qa_control_args(args);
    let v: serde_json::Value = serde_json::from_str(args).map_err(|e| e.to_string())?;
    let name = v
        .get("board")
        .and_then(|b| b.as_str())
        .filter(|n| n.starts_with(QA_BOARD_PREFIX))
        .ok_or_else(|| {
            format!(
                "stage_board needs a board name starting with {QA_BOARD_PREFIX}; got {args:.200}"
            )
        })?;
    let mut content = ClipboardContent::default();
    if let Some(file) = v.get("file").and_then(|f| f.as_str()) {
        content.files.push(file.to_owned());
    }
    if v.get("image").and_then(|i| i.as_bool()).unwrap_or(false) {
        content.png = Some(qa_png());
    }
    write(&Board::Named(name.to_owned()), &content)?;
    Ok(serde_json::json!({ "staged": name }).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn json(content: ClipboardContent) -> serde_json::Value {
        serde_json::to_value(content).expect("serialize")
    }

    #[test]
    fn files_serialize_with_kind_tag() {
        let v = json(ClipboardContent::Files {
            paths: vec!["/a/b.txt".into(), "/c.md".into()],
        });
        assert_eq!(v["kind"], "files");
        assert_eq!(v["paths"][1], "/c.md");
    }

    #[test]
    fn image_text_and_empty_serialize_with_kind_tag() {
        let v = json(ClipboardContent::Image { path: "/t/x.bmp".into() });
        assert_eq!(v["kind"], "image");
        assert_eq!(v["path"], "/t/x.bmp");
        let v = json(ClipboardContent::Text { text: "hi".into() });
        assert_eq!(v["kind"], "text");
        assert_eq!(v["text"], "hi");
        let v = json(ClipboardContent::Empty);
        assert_eq!(v, serde_json::json!({ "kind": "empty" }));
    }

    #[test]
    fn clipboard_item_none_maps_to_empty() {
        let v = json(ClipboardItem::None.into());
        assert_eq!(v["kind"], "empty");
    }

    #[test]
    fn clipboard_item_variants_map_through() {
        let v = json(ClipboardItem::Files { paths: vec!["/p".into()] }.into());
        assert_eq!((v["kind"].as_str(), v["paths"][0].as_str()), (Some("files"), Some("/p")));
        let v = json(ClipboardItem::Image { path: "/i.bmp".into() }.into());
        assert_eq!((v["kind"].as_str(), v["path"].as_str()), (Some("image"), Some("/i.bmp")));
        let v = json(ClipboardItem::Text { text: "t".into() }.into());
        assert_eq!((v["kind"].as_str(), v["text"].as_str()), (Some("text"), Some("t")));
    }

    #[cfg(all(vr_control_plugin, target_os = "macos"))]
    #[test]
    fn qa_control_args_extracts_args_or_passes_through() {
        assert_eq!(qa_control_args(r#"{"name":"x","args":"board-1"}"#), "board-1");
        assert_eq!(qa_control_args("plain-board"), "plain-board");
        assert_eq!(qa_control_args(r#"{"name":"x"}"#), r#"{"name":"x"}"#);
    }

    #[cfg(all(vr_control_plugin, target_os = "macos"))]
    #[test]
    fn qa_stage_board_refuses_non_qa_names() {
        for args in [
            r#"{"board":"Apple CFPasteboard general"}"#,
            r#"{"board":"other"}"#,
            r#"{}"#,
            "not json",
        ] {
            assert!(qa_stage_board(args).is_err(), "{args}");
        }
    }

    #[cfg(all(vr_control_plugin, target_os = "macos"))]
    #[test]
    fn qa_png_has_signature_and_iend() {
        let png = qa_png();
        assert_eq!(&png[..8], &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]);
        assert_eq!(&png[png.len() - 8..png.len() - 4], b"IEND");
    }
}
