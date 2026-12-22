//! "Save as PDF": writes the calling window's page, laid out by its print CSS, to a file.
//!
//! The engine work is the shell's (`rightkit_tauri_shell::save_pdf`). What stays here is the
//! authorization: the target must be a path the user picked in the save dialog
//! (`save_file_dialog` grants it), and it must end in `.pdf`.

use rightkit_tauri_shell::save_pdf::{save_webview_pdf, PdfPageOptions};
use tauri::{AppHandle, Manager, WebviewWindow};

use super::common::blocking;
use crate::path_broker::PathBroker;
use rightkit_document_workspace::WorkspaceError as ViewRightError;

#[tauri::command]
pub async fn save_page_as_pdf(
    target_path: String,
    window: WebviewWindow,
    app: AppHandle,
) -> Result<(), ViewRightError> {
    blocking(move || {
        let broker = app.state::<PathBroker>();
        let target = broker
            .require_write_target(&target_path)
            .map_err(ViewRightError::Dialog)?;
        let target = std::path::PathBuf::from(target);
        if !target
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
        {
            return Err(ViewRightError::Dialog(
                "Choose a file name that ends in .pdf".into(),
            ));
        }
        save_webview_pdf(&window, &target, PdfPageOptions::default())
            .map_err(|error| ViewRightError::Dialog(error.to_string()))?;
        crate::logs::note_failure(
            "pdf_write_target_not_recorded",
            broker.record_write_target(&target),
        );
        Ok(())
    })
    .await
}
