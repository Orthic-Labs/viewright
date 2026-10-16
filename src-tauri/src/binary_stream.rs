use std::sync::OnceLock;

use rightkit_tauri_shell::stream::{self, StreamEvent, StreamEventKind, StreamPolicy};
use tauri::http::{Request, Response};

use crate::documents::{document_mime, openable_extensions};
use crate::path_broker::PathBroker;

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

/// Feed the debug-only PDF benchmark counters (`pdf_bench_stream_stats`) from the shared stream's
/// events. Resource size, HEAD, range, full and rejected-range counts are PDF-only; ranged bytes
/// were never PDF-gated, so they are not now.
fn record_bench(event: &StreamEvent) {
    use StreamEventKind::*;
    let pdf = event.mime == "application/pdf";
    match event.kind {
        Resolved { size } if pdf => crate::pdf_bench::record_resource_size(size),
        Head { .. } if pdf => crate::pdf_bench::record_head_request(),
        RangeServed { .. } if pdf => crate::pdf_bench::record_range_request(),
        FullServed { .. } if pdf => crate::pdf_bench::record_full_request(),
        RangeRejected { .. } if pdf => {
            // A rejected range was also counted as a range request (GET) before it was parsed; the
            // event carries no method, so a rejected HEAD range is counted as a GET here.
            crate::pdf_bench::record_range_request();
            crate::pdf_bench::record_rejected_range();
        }
        BytesRead { bytes, ranged } if ranged => crate::pdf_bench::record_range_bytes(bytes),
        BytesRead { bytes, .. } if pdf => crate::pdf_bench::record_full_bytes(bytes),
        _ => {}
    }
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
        .observer(record_bench)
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

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use tauri::http::{Request, StatusCode};

    use crate::path_broker::PathBroker;

    fn fixture(name: &str, bytes: &[u8]) -> PathBuf {
        let dir = std::env::current_dir()
            .unwrap()
            .join("target")
            .join("binary-stream-tests");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(name);
        std::fs::write(&path, bytes).unwrap();
        path
    }

    fn granted_token(path: &PathBuf) -> (PathBroker, String, String) {
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(path).unwrap();
        let token = broker.grant_stream_token(&granted).unwrap();
        (broker, granted, token)
    }

    /// `serve_token_request` is callback-based now (the real caller is an async uri-scheme responder
    /// that can fire from a background thread). Tests don't care which thread `respond` runs on, only
    /// that it eventually runs exactly once — a channel captures that synchronously either way.
    fn serve_sync(
        broker: &PathBroker,
        req: &tauri::http::Request<Vec<u8>>,
    ) -> tauri::http::Response<Vec<u8>> {
        let (tx, rx) = std::sync::mpsc::channel();
        super::serve_token_request(broker, req, move |response| {
            let _ = tx.send(response);
        });
        rx.recv()
            .expect("serve_token_request should always respond exactly once")
    }

    #[test]
    fn pdf_over_generic_cap_is_servable_by_range() {
        assert!(super::pdf_cap() > super::MAX_BINARY_BYTES);
        let path = fixture("ranged.pdf", b"0123456789");
        let (broker, _granted, token) = granted_token(&path);
        let req = Request::builder()
            .uri(format!("viewright-stream://localhost/{token}"))
            .header("Range", "bytes=2-5")
            .body(Vec::new())
            .unwrap();
        let res = serve_sync(&broker, &req);
        assert_eq!(res.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(res.body().as_slice(), b"2345");
        assert_eq!(res.headers().get("content-range").unwrap(), "bytes 2-5/10");
    }

    #[test]
    fn out_of_bounds_range_is_416() {
        let path = fixture("oob.pdf", b"0123456789");
        let (broker, _g, token) = granted_token(&path);
        let req = Request::builder()
            .uri(format!("viewright-stream://localhost/{token}"))
            .header("Range", "bytes=50-60")
            .body(Vec::new())
            .unwrap();
        assert_eq!(
            serve_sync(&broker, &req).status(),
            StatusCode::RANGE_NOT_SATISFIABLE
        );
    }

    #[test]
    fn revoked_token_is_denied_even_if_path_reopens() {
        let path = fixture("revoked.pdf", b"0123456789");
        let (broker, granted, token) = granted_token(&path);
        broker.revoke_path(&granted).unwrap();
        broker.grant_existing_file_path(&path).unwrap();
        let req = Request::builder()
            .uri(format!("viewright-stream://localhost/{token}"))
            .body(Vec::new())
            .unwrap();

        let res = serve_sync(&broker, &req);

        assert_eq!(res.status(), StatusCode::FORBIDDEN);
        assert!(res.body().is_empty());
    }
}
