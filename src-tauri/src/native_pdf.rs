//! ViewRight's policy for the shell's native PDF view (`rightkit-tauri-shell` feature `pdf-host`).
//!
//! The shell owns the seven `rightkit_pdf_*` commands, the caller check, the broker-backed path
//! authority, the window-destroy cleanup, the sweep timer and the `rightkit://pdf-*` events over
//! `rightkit_pdf::host::PdfHost`. This file supplies only what the app decides: which window may
//! show documents. The keys the page keeps while the PDF view has focus are the shell's document
//! workspace set (`claim_document_keys`).
//!
//! Files come from the shell's `BrokerAuthority`. ViewRight's `PathBroker` wraps that same broker
//! (`PathBroker::shared` in `setup`), so a grant made through `authorize_existing_for_read` is the
//! grant the PDF host checks, and the check is the same one (normalize an existing file, then
//! require its exact grant). Links open through the shell's checked opener (http, https, mailto).

use rightkit_pdf::host::HostConfig;
use rightkit_tauri_shell::host::{HostServicesBuilder, ServiceTrust};
use rightkit_tauri_shell::pdf_host::{claim_document_keys, PdfHostService, PdfServiceExt};

/// The only window that shows documents.
const PDF_WINDOWS: [&str; 1] = ["main"];

/// Add the PDF service to the app's `HostServices` builder. Call from `setup`, after the shell
/// plugin and `PathBroker::shared`. A host that cannot start (no PDFKit) is registered as the
/// unsupported host, so every command answers the typed `unsupported` error instead of failing
/// the app. Only a missing shell broker leaves the service out, and that is logged.
pub fn register(builder: HostServicesBuilder, app: &tauri::AppHandle) -> HostServicesBuilder {
    let service = PdfHostService::create_or_unsupported(
        app,
        HostConfig::default(),
        claim_document_keys,
        |error| {
            crate::logs::record_detail(
                "pdf:native-host-unavailable",
                rightkit_logs::Level::Error,
                error.message.clone(),
            );
        },
    );
    match service {
        Ok(service) => builder.pdf(ServiceTrust::for_labels(PDF_WINDOWS), service),
        Err(error) => {
            crate::logs::record_detail(
                "pdf:host-not-registered",
                rightkit_logs::Level::Error,
                error.message,
            );
            builder
        }
    }
}
