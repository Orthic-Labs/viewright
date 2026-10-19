use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::documents;
use crate::error::{broker_error, ViewRightError};
use crate::path_broker::PathBroker;

/// Open-path queue (restored app code, rightkit#386/#670 phase: the published
/// `rightkit-tauri-shell` 0.4.0 has no `open_paths` queue). Managed from `lib.rs` as
/// `commands::PendingOpenPaths::from_env()`.
#[derive(Default)]
struct PendingOpenState {
    paths: VecDeque<PathBuf>,
    renderer_ready: bool,
}
#[derive(Default)]
pub struct PendingOpenPaths(Mutex<PendingOpenState>);

impl PendingOpenPaths {
    pub fn from_env() -> Self {
        let args = std::env::args_os().skip(1);
        // rightkit-qa cannot pass argv to the app it launches (macOS `open` carries only
        // RIGHTKIT_* environment), so a debug qa-native build, or a dev-control build running in
        // test mode, also takes one path from this key. A dev-control build outside test mode
        // ignores it.
        #[cfg(vr_control_plugin)]
        let args = args.chain(
            crate::qa_surface_enabled()
                .then(|| std::env::var_os("RIGHTKIT_VIEWRIGHT_QA_OPEN"))
                .flatten(),
        );
        Self::from_args(args)
    }

    fn from_args<I, S>(args: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<std::ffi::OsString>,
    {
        let paths = args
            .into_iter()
            .map(Into::into)
            .filter(|arg| !arg.to_string_lossy().starts_with('-'))
            .map(PathBuf::from)
            .collect();
        Self(Mutex::new(PendingOpenState {
            paths,
            renderer_ready: false,
        }))
    }

    fn mark_renderer_ready_and_drain(&self) -> Result<Vec<PathBuf>, String> {
        let mut state = self
            .0
            .lock()
            .map_err(|_| "pending open path lock poisoned".to_string())?;
        state.renderer_ready = true;
        Ok(state.paths.drain(..).collect())
    }

    fn queue_or_take(&self, paths: Vec<PathBuf>) -> Result<Vec<PathBuf>, String> {
        let mut state = self
            .0
            .lock()
            .map_err(|_| "pending open path lock poisoned".to_string())?;
        if state.renderer_ready {
            Ok(paths)
        } else {
            state.paths.extend(paths);
            Ok(Vec::new())
        }
    }
}

#[tauri::command]
pub fn initial_open_paths(
    pending: State<PendingOpenPaths>,
    broker: State<PathBroker>,
) -> Result<Vec<String>, ViewRightError> {
    grant_pending_open_paths(&pending, &broker)
}

fn grant_pending_open_paths(
    pending: &PendingOpenPaths,
    broker: &PathBroker,
) -> Result<Vec<String>, ViewRightError> {
    let paths = pending
        .mark_renderer_ready_and_drain()
        .map_err(ViewRightError::Other)?;
    Ok(grant_existing_paths(broker, paths))
}

fn grant_existing_paths(broker: &PathBroker, paths: Vec<PathBuf>) -> Vec<String> {
    paths
        .into_iter()
        .filter_map(|path| broker.grant_existing_file_path(path).ok())
        .collect()
}

/// Queue OS-opened files until the renderer's initial handoff command runs. After that command
/// atomically marks the renderer ready, future files are brokered and emitted immediately. This
/// prevents both macOS `RunEvent::Opened` and rapid second-instance launches from racing the
/// renderer's asynchronous `open-file` listener registration.
pub fn route_open_paths(app: &AppHandle, paths: Vec<PathBuf>) {
    if paths.is_empty() {
        return;
    }
    let (Some(pending), Some(broker)) = (
        app.try_state::<PendingOpenPaths>(),
        app.try_state::<PathBroker>(),
    ) else {
        return;
    };
    let Ok(paths) = pending.queue_or_take(paths) else {
        return;
    };
    for path in grant_existing_paths(&broker, paths) {
        let _ = app.emit("open-file", path);
    }
}

#[tauri::command]
pub async fn open_file_dialog(
    app: AppHandle,
    broker: State<'_, PathBroker>,
) -> Result<Option<String>, ViewRightError> {
    let dialog_app = app.clone();
    let selected = tauri::async_runtime::spawn_blocking(move || {
        dialog_app
            .dialog()
            .file()
            .add_filter("Documents", documents::openable_extensions())
            .blocking_pick_file()
    })
    .await
    .map_err(|e| ViewRightError::Dialog(e.to_string()))?;
    match selected {
        Some(path) => broker
            .grant_existing_file_path(
                path.into_path()
                    .map_err(|e| ViewRightError::Dialog(e.to_string()))?,
            )
            .map(Some)
            .map_err(broker_error),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn save_file_dialog(
    app: AppHandle,
    default_name: Option<String>,
    format: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<Option<String>, ViewRightError> {
    let mut dialog = app.dialog().file();
    dialog = match format.as_deref() {
        Some("md") | Some("mdx") => dialog.add_filter("Markdown", &["md", "mdx", "markdown"]),
        Some("html") => dialog.add_filter("HTML", &["html", "htm"]),
        Some("docx") => dialog.add_filter("Word", &["docx"]),
        Some("image") => dialog.add_filter("Image", &["png", "jpg", "jpeg", "webp"]),
        _ => dialog.add_filter("Text and code", documents::text_extensions()),
    };
    if let Some(name) = default_name {
        dialog = dialog.set_file_name(name);
    }
    let picked = tauri::async_runtime::spawn_blocking(move || dialog.blocking_save_file())
        .await
        .map_err(|e| ViewRightError::Dialog(e.to_string()))?;
    match picked {
        Some(path) => broker
            .grant_save_target_path(
                path.into_path()
                    .map_err(|e| ViewRightError::Dialog(e.to_string()))?,
            )
            .map(Some)
            .map_err(broker_error),
        None => Ok(None),
    }
}

/// Let the user pick the site root for an HTML document when no project marker was found. The
/// native directory dialog runs off the IPC thread; the pick is only granted when it contains
/// `doc_path` (see `grant_chosen_site_root`). Returns `None` when the dialog is cancelled.
#[tauri::command]
pub async fn choose_site_root(
    app: AppHandle,
    doc_path: String,
    broker: State<'_, PathBroker>,
) -> Result<Option<super::html_assets::SiteRootGrant>, ViewRightError> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Choose site root")
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| ViewRightError::Dialog(e.to_string()))?;
    match picked {
        Some(dir) => {
            let dir = dir
                .into_path()
                .map_err(|e| ViewRightError::Dialog(e.to_string()))?;
            super::html_assets::grant_chosen_site_root(&broker, &doc_path, &dir).map(Some)
        }
        None => Ok(None),
    }
}

#[tauri::command]
pub fn grant_known_file_token(
    token: String,
    broker: State<PathBroker>,
) -> Result<Option<String>, ViewRightError> {
    broker
        .grant_known_token(&token)
        .map(Some)
        .map_err(broker_error)
}

/// Grant a path the user referenced from ViewRight itself, instead of exposing a generic
/// "grant any existing path" command to the renderer.
///
/// `from`, when present, must already be a granted path (an open document) and `target` must be a
/// sibling or descendant of that document's granted site root (its inferred project root, else its
/// own folder) — "open a link found in something you already opened" never reaches outside the
/// tree the document was granted. When `from` is absent, `target` is a path the user explicitly
/// typed or pasted into a ViewRight-owned surface (the Open URL dialog, or an open-from-clipboard
/// paste) — the same trust level as picking it from the native open-file dialog. In every case
/// `target` must be an existing file of a format ViewRight opens.
///
/// A request that arrives from an opaque (`null`) origin — i.e. from the sandboxed preview frame,
/// never from the app shell — is script-issued, so it is granted only after the user confirms the
/// exact path in a native dialog (`confirm`). Shell-issued requests are never prompted.
fn open_linked_document_impl(
    broker: &PathBroker,
    from: Option<String>,
    target: String,
    null_origin: bool,
    confirm: impl FnOnce(&std::path::Path) -> bool,
) -> Result<Option<String>, ViewRightError> {
    let target_path = crate::path_broker::normalize_existing_file(&target).map_err(broker_error)?;
    if !super::html_assets::is_safe_relative_document_link(&target_path) {
        return Err(ViewRightError::UnsupportedFormat(
            "linked file type is not openable in ViewRight".into(),
        ));
    }
    if let Some(from) = from {
        let normalized_from =
            crate::path_broker::normalize_existing_file(&from).map_err(broker_error)?;
        broker
            .require_granted_normalized(&normalized_from, "source document")
            .map_err(broker_error)?;
        let root = crate::site_root::infer_site_root(&normalized_from)
            .map(|(root, _)| root)
            .or_else(|| normalized_from.parent().map(std::path::Path::to_path_buf))
            .ok_or_else(|| {
                ViewRightError::FileNotFound("source document has no parent directory".into())
            })?;
        if !target_path.starts_with(&root) {
            return Err(ViewRightError::BrokerDenied(
                "linked document is outside the source document's site root".into(),
            ));
        }
    }
    if null_origin && !confirm(&target_path) {
        return Err(ViewRightError::BrokerDenied(
            "the user declined to open the linked document".into(),
        ));
    }
    broker
        .grant_normalized(target_path)
        .map(Some)
        .map_err(broker_error)
}

/// True when the IPC request was issued from an opaque origin (`Origin: null`), which is what a
/// `sandbox="allow-scripts"` preview iframe without `allow-same-origin` sends.
fn is_null_origin(headers: &tauri::http::HeaderMap) -> bool {
    headers
        .get("origin")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.trim().eq_ignore_ascii_case("null"))
}

#[tauri::command]
pub async fn open_linked_document(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
    broker: State<'_, PathBroker>,
    from: Option<String>,
    target: String,
) -> Result<Option<String>, ViewRightError> {
    let null_origin = is_null_origin(request.headers());
    // Async commands run off the main thread, so the blocking native confirm cannot deadlock IPC.
    open_linked_document_impl(&broker, from, target, null_origin, |path| {
        app.dialog()
            .message(format!(
                "A page in the preview wants ViewRight to open this file:\n\n{}\n\nOnly continue if you expected this.",
                path.display()
            ))
            .title("Open linked document?")
            .kind(tauri_plugin_dialog::MessageDialogKind::Warning)
            .buttons(tauri_plugin_dialog::MessageDialogButtons::OkCancelCustom(
                "Open".into(),
                "Cancel".into(),
            ))
            .blocking_show()
    })
}

/// Re-grant a path that was just written by `write_document`/`write_document_base64` (save-as,
/// duplicate, or DOCX save-as). Refuses any path that isn't in the recent-write ring, so this
/// cannot be used as a general-purpose file-grant command.
fn regrant_saved_target_impl(
    broker: &PathBroker,
    path: String,
) -> Result<Option<String>, ViewRightError> {
    let normalized = crate::path_broker::normalize_existing_file(&path).map_err(broker_error)?;
    if !broker
        .was_recently_written(&normalized)
        .map_err(broker_error)?
    {
        return Err(ViewRightError::BrokerDenied(
            "path was not just written by ViewRight; save it through ViewRight first".into(),
        ));
    }
    broker
        .grant_normalized(normalized)
        .map(Some)
        .map_err(broker_error)
}

#[tauri::command]
pub fn regrant_saved_target(
    path: String,
    broker: State<PathBroker>,
) -> Result<Option<String>, ViewRightError> {
    regrant_saved_target_impl(&broker, path)
}

#[cfg(test)]
mod linked_document_tests {
    use super::*;

    #[test]
    fn linked_document_is_confined_to_site_root_and_prompts_for_null_origin() {
        let base = std::env::temp_dir().join(format!("vr-linked-{}", std::process::id()));
        let site = base.join("site");
        let outside = base.join("outside");
        std::fs::create_dir_all(site.join("sub")).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(site.join(".viewright-site-root"), "").unwrap();
        let entry = site.join("index.html");
        let sibling = site.join("sub").join("page.html");
        let secret = outside.join("secret.html");
        let unsupported = site.join("tool.exe");
        for p in [&entry, &sibling, &secret, &unsupported] {
            std::fs::write(p, "x").unwrap();
        }
        let broker = PathBroker::default();
        let from = broker.grant_existing_file_path(&entry).unwrap();
        let s = |p: &std::path::Path| p.to_string_lossy().to_string();

        // Shell-issued: descendant ok, outside denied, unsupported denied; never prompts.
        assert!(open_linked_document_impl(
            &broker,
            Some(from.clone()),
            s(&sibling),
            false,
            |_| panic!("no prompt")
        )
        .is_ok());
        assert!(
            open_linked_document_impl(&broker, Some(from.clone()), s(&secret), false, |_| true)
                .is_err()
        );
        assert!(open_linked_document_impl(
            &broker,
            Some(from.clone()),
            s(&unsupported),
            false,
            |_| true
        )
        .is_err());
        // Null-origin: granted only when the user confirms; declining denies even in-tree.
        assert!(
            open_linked_document_impl(&broker, Some(from.clone()), s(&sibling), true, |_| false)
                .is_err()
        );
        assert!(
            open_linked_document_impl(&broker, Some(from), s(&sibling), true, |_| true).is_ok()
        );
        // No source document + null origin still needs confirmation.
        assert!(open_linked_document_impl(&broker, None, s(&secret), true, |_| false).is_err());
        let _ = std::fs::remove_dir_all(&base);
    }
}
