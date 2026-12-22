use tauri::{AppHandle, Manager};

use super::common::blocking;
use crate::path_broker::PathBroker;
use rightkit_document_workspace::{broker_error, WorkspaceError as ViewRightError};

const EDITABLE_IMAGE_EXTENSIONS: &[&str] =
    &["png", "jpg", "jpeg", "gif", "bmp", "webp", "tif", "tiff"];

/// Only brokered image files may reach the OS opener; a granted non-image (script, app bundle,
/// shortcut) must never be launched through "edit image".
fn is_editable_image_path(path: &str) -> bool {
    std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| {
            EDITABLE_IMAGE_EXTENSIONS
                .iter()
                .any(|x| e.eq_ignore_ascii_case(x))
        })
        .unwrap_or(false)
}

/// Paint inside the Windows system folder, resolved from the OS known-folder API rather than the
/// process-controlled `SystemRoot` environment variable.
#[cfg(target_os = "windows")]
fn system_mspaint_path() -> Option<std::path::PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{FOLDERID_System, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let pwstr = SHGetKnownFolderPath(&FOLDERID_System, KF_FLAG_DEFAULT, None).ok()?;
        let dir = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.0 as *const _));
        let exe = std::path::PathBuf::from(dir?).join("mspaint.exe");
        exe.is_file().then_some(exe)
    }
}

/// Runs on the blocking pool: the OS launcher can take seconds, and a sync command would hold the
/// main thread for that time.
#[tauri::command]
pub async fn edit_image_external(path: String, app: AppHandle) -> Result<(), ViewRightError> {
    blocking(move || {
        let broker = app.state::<PathBroker>();
        let path = broker.require_existing_file(&path).map_err(broker_error)?;
        if !is_editable_image_path(&path) {
            return Err(ViewRightError::Other(
                "blocked: only image files open in an external editor".into(),
            ));
        }
        #[cfg(target_os = "windows")]
        {
            if let Some(mspaint) = system_mspaint_path() {
                let mut paint = rightkit_child_process::OwnedCommand::new(&mspaint);
                paint.command_mut().arg(&path);
                // Detached launch: Paint outlives the call and is never killed when the handle drops.
                if paint.spawn_uncontained_detached().is_ok() {
                    return Ok(());
                }
            }
        }
        open_with_default_handler(&path)
    })
    .await
}

/// The authorized path, as the only root of a reveal/open scope: the shared helper canonicalises it,
/// refuses anything that resolves elsewhere, and (for `open`) refuses a file the system would run.
fn exact_scope(path: &str) -> Result<rightkit_child_process::reveal::PathScope, ViewRightError> {
    rightkit_child_process::reveal::PathScope::new([path])
        .map_err(|e| ViewRightError::Other(e.to_string()))
}

fn open_with_default_handler(path: &str) -> Result<(), ViewRightError> {
    rightkit_child_process::reveal::open(std::path::Path::new(path), &exact_scope(path)?)
        .map_err(|e| ViewRightError::Other(e.to_string()))
}

/// Runs on the blocking pool for the same reason as `edit_image_external`.
#[tauri::command]
pub async fn reveal_in_file_explorer(path: String, app: AppHandle) -> Result<(), ViewRightError> {
    blocking(move || {
        let broker = app.state::<PathBroker>();
        let path = broker.require_existing_file(&path).map_err(broker_error)?;
        rightkit_child_process::reveal::reveal(std::path::Path::new(&path), &exact_scope(&path)?)
            .map_err(|e| ViewRightError::Other(e.to_string()))
    })
    .await
}
