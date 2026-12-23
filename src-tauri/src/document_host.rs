//! What ViewRight tells the shared document host (`rightkit_document_workspace::tauri_host`) about
//! itself: its name and wording, home folder, site policies, log, OCR worker switch and the older
//! settings document. The commands, path broker and watchers are the package's.

use std::sync::OnceLock;

use rightkit_document_workspace::settings::SettingsStore;
use rightkit_document_workspace::tauri_host::{self, DialogLabels, DocumentHost, LogSink};

/// The product name the package puts in its user-facing wording.
pub const APP_NAME: &str = "ViewRight";

/// The older settings document (`settings.json`), only read, and the explorer record beside it.
/// Needed before a window exists (the early diagnostics choice), so it is not Tauri state.
pub(crate) fn older_settings() -> &'static SettingsStore {
    static STORE: OnceLock<SettingsStore> = OnceLock::new();
    STORE.get_or_init(|| {
        tauri_host::settings::settings_store(
            crate::app_paths::root_path(),
            crate::app_paths::app_data_namespace(),
        )
    })
}

/// Call after `app_paths::prepare` has settled the app root.
pub(crate) fn config() -> DocumentHost {
    DocumentHost {
        app_name: APP_NAME,
        // Resolved through app_paths so test and QA builds never list the real home.
        home: crate::app_paths::home_dir(),
        home_isolated: crate::app_paths::root().is_err(),
        site_policy: crate::site_root::policy().clone(),
        asset_policy: crate::site_root::asset_policy().clone(),
        explorer_record: older_settings,
        ocr_worker_arg: crate::OCR_WORKER_ARG,
        log: LogSink {
            detail: |event, level, detail| crate::logs::record_detail(event, level, detail),
            failure: |event, error| crate::logs::note_failure(event, Err::<(), _>(error)),
        },
        dialogs: DialogLabels {
            documents: "Documents",
            markdown: "Markdown",
            html: "HTML",
            word: "Word",
            pdf: "PDF",
            image: "Image",
            text: "Text and code",
            choose_site_root: "Choose site root",
        },
        write_path_header: "x-viewright-path-hex",
    }
}
