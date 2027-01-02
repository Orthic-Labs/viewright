//! What ViewRight tells the shared document host (`rightkit_document_workspace::tauri_host`) about
//! itself: its name and wording, home folder, site policies, log, OCR worker switch and the older
//! settings document. The commands, path broker and watchers are the package's.

use std::sync::OnceLock;

use rightkit_agent_tools::file_open::{OpenService, Wording};

use rightkit_document_workspace::settings::SettingsStore;
use rightkit_document_workspace::tauri_host::{self, DialogLabels, DocumentHost, LogSink};

/// The product name the package puts in its user-facing wording.
pub const APP_NAME: &str = "ViewRight";

/// The local service `viewright-cli` and `right-ctl` open files through (docs/contracts/cli-contract.md
/// C3, C7). The package serves it; this is ViewRight's name, callers and wording.
pub(crate) const OPEN_SERVICE: OpenService = OpenService {
    app: "viewright",
    version: env!("CARGO_PKG_VERSION"),
    callers: &["right-ctl", "viewright-cli"],
    locked: "open ViewRight and accept its terms first",
    // A caller reads the refusal text as the command's answer.
    wording: Wording {
        name_one_file: "name one file",
        file_missing: "that file does not exist",
        not_a_file: "that path is not a file",
        not_unicode: "the path is not valid Unicode",
        unsupported: "ViewRight does not open this format",
        app_not_found: "ViewRight was not found beside this program",
        app_not_started: "ViewRight could not be started",
    },
};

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
        private_qa: crate::app_paths::on_test_profile(),
        site_policy: crate::site_root::policy().clone(),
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
