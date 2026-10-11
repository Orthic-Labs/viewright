use rightkit_shell::clipboard::{
    clipboard_temp_dir, take_item_with, ClipboardItem, ClipboardOptions, ClipboardPolicy,
    ImagePreference,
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

/// "Open from clipboard" / paste: inspect the platform clipboard and return the richest thing we can
/// open - files, then a bitmap/image, then text. The read, the temp-file write and the grants are
/// `rightkit_shell::clipboard::take_item_with`; ViewRight keeps its temp folder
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
        let broker = app.state::<PathBroker>();
        let options = ClipboardOptions {
            image_preference: ImagePreference::DibFirst,
            ..ClipboardOptions::default()
        };
        take_item_with(
            broker.upstream(),
            &clipboard_temp_dir("viewright"),
            ClipboardPolicy::default(),
            &options,
        )
        .map(ClipboardContent::from)
        .map_err(|e| ViewRightError::Clipboard(e.message().to_string()))
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}
