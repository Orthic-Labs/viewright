use tauri::{AppHandle, Manager};

/// True when this process was launched by the NSIS installer with `--restore-setup` (the
/// post-install recovery step). Used by `src/app/useReadyShow.ts` to defer the webview's auto-show
/// until the installer finishes its Finish page — Tauri's single-instance handler brings the window
/// up once the second-instance launch (also from the installer's Finish handler) wakes the existing
/// process, so the user never sees the window pop up while the wizard is still on screen.
#[derive(Default, Clone, Copy)]
pub struct SetupRestoreActive(pub bool);

/// Tauri command for the webview: returns true iff this process is the installer's recovery launch.
/// Exposed here so the frontend doesn't need to parse argv itself (plugin-process doesn't expose argv
/// on v2 — only `exit` / `relaunch`). The flag is set once at setup time; the result is stable.
#[tauri::command]
pub fn is_setup_restore_active(app: AppHandle) -> bool {
    app.try_state::<SetupRestoreActive>()
        .map(|f| f.0)
        .unwrap_or(false)
}
