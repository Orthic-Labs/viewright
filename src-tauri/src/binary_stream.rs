use std::sync::OnceLock;

use rightkit_tauri_shell::stream::{self, StreamPolicy};
use tauri::http::{Request, Response};

use crate::path_broker::PathBroker;
use rightkit_docs::files::{document_mime, openable_extensions};

const MAX_BINARY_BYTES: u64 = 150 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 50 * 1024 * 1024;
/// PDFs are range-loaded by the renderer, so the whole-file cap does not apply; this only bounds
/// what a single token may address.
const MAX_PDF_BYTES: u64 = 8 * 1024 * 1024 * 1024;

/// Clamp a PDF stream cap request: never below the generic binary cap.
pub(crate) fn pdf_cap() -> u64 {
    MAX_PDF_BYTES.max(MAX_BINARY_BYTES)
}

/// Extensions the stream serves: exactly the document formats that have a stream MIME (PDF, DOCX
/// and the image formats), so the table in `shared/document_formats.tsv` stays the one source.
fn stream_extensions() -> Vec<String> {
    openable_extensions()
        .iter()
        .filter(|ext| document_mime(&format!("a.{ext}")).is_some())
        .map(|ext| (*ext).to_string())
        .collect()
}

/// What `viewright-stream://` serves: DOCX up to 150 MB, PDF up to 8 GiB (range-read), images up to 50 MB, nothing else.
fn policy() -> &'static StreamPolicy {
    static POLICY: OnceLock<StreamPolicy> = OnceLock::new();
    POLICY.get_or_init(|| {
        StreamPolicy {
            max_bytes: MAX_BINARY_BYTES,
            extensions: Some(stream_extensions()),
            ..StreamPolicy::default()
        }
        .with_kind_cap("image", MAX_IMAGE_BYTES)
        .with_kind_cap("pdf", pdf_cap())
    })
}

/// Serve a `viewright-stream://` request through the shared `rightkit_tauri_shell::stream::serve`: token
/// resolution, mime, stat and range parsing stay synchronous on the calling thread, and only the
/// file body (a range slice or the whole file) is read on a dedicated OS thread, which then calls
/// `respond`. `respond` is generic (not the concrete `tauri::UriSchemeResponder`, which callers
/// can't construct) so this stays unit-testable without a live Tauri app; `lib.rs` wires the real
/// responder in with `register_asynchronous_uri_scheme_protocol`.
pub fn serve_token_request<F>(broker: &PathBroker, request: &Request<Vec<u8>>, respond: F)
where
    F: FnOnce(Response<Vec<u8>>) + Send + 'static,
{
    stream::serve(broker.upstream(), policy(), request, respond);
}
