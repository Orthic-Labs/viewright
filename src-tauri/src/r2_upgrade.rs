//! Brings the flat `ViewRight` data folder of the released builds into the app root, once, before
//! any store opens. The rules (the old folder is only read; an existing document is never
//! overwritten) are `import_released_data` in `rightkit-document-workspace`.
use rightkit_document_workspace::legacy_import::{
    import_released_data, released_data_folder, LegacyImport,
};
use rightkit_roots::AppRoot;
use std::time::Duration;

/// How long a launch waits for another launch that is doing the upgrade.
const OTHER_LAUNCH_WAIT: Duration = Duration::from_secs(60);

pub(crate) fn prepare(root: &AppRoot) -> Result<(), Box<dyn std::error::Error>> {
    import_released_data(
        root,
        &released_data_folder()?.join("ViewRight"),
        &LegacyImport {
            database: "viewright.db",
            marker_table: "_viewright_r2_imported",
            namespace: crate::app_paths::app_data_namespace(),
            wait: OTHER_LAUNCH_WAIT,
        },
    )
}
