use rightkit_tauri_shell::opener::{ExternalOpener, SystemOpener};

/// The shell's system opener, with a failed hand-off written to the diagnostics log.
pub struct LoggingOpener;

impl ExternalOpener for LoggingOpener {
    fn open(&self, target: &str) -> Result<(), String> {
        SystemOpener.open(target).inspect_err(|error| {
            crate::logs::record_detail(
                "external_navigation_failed",
                rightkit_logs::Level::Error,
                error.clone(),
            );
        })
    }
}
