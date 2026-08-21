use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use tauri::http::{header, Method, Request, Response, StatusCode};

use crate::documents::{document_mime, format_of};
use crate::path_broker::PathBroker;

const MAX_BINARY_BYTES: u64 = 150 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 50 * 1024 * 1024;

fn max_stream_bytes(path: &Path) -> Option<u64> {
    match format_of(&path.to_string_lossy()) {
        "pdf" | "docx" => Some(MAX_BINARY_BYTES),
        "image" => Some(MAX_IMAGE_BYTES),
        _ => None,
    }
}

fn token_from_request(request: &Request<Vec<u8>>) -> Option<String> {
    let token = request.uri().path().trim_start_matches('/').trim();
    (!token.is_empty()).then(|| token.to_string())
}

/// Last-resort fallback when a `Response::builder()...body(...)` call fails (a malformed header
/// value — programmer error, never expected in practice, but a release build aborts on panic, so
/// this path must not unwrap). Built directly from `Response::new`, which cannot fail.
fn internal_error_response() -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = StatusCode::INTERNAL_SERVER_ERROR;
    response
}

/// Finish a `Builder` into a `Response`, falling back to `internal_error_response()` instead of
/// panicking if construction fails (e.g. a header value that turned out not to be valid ASCII).
fn finish(builder: tauri::http::response::Builder, body: Vec<u8>) -> Response<Vec<u8>> {
    builder
        .body(body)
        .unwrap_or_else(|_| internal_error_response())
}

fn empty_response(status: StatusCode) -> Response<Vec<u8>> {
    finish(
        Response::builder()
            .status(status)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range")
            .header(
                header::ACCESS_CONTROL_EXPOSE_HEADERS,
                "Accept-Ranges, Content-Length, Content-Range",
            ),
        Vec::new(),
    )
}

fn base_builder(status: StatusCode, mime: &str, len: u64) -> tauri::http::response::Builder {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, len.to_string())
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            "Accept-Ranges, Content-Length, Content-Range",
        )
}

fn parse_range(header_value: &str, len: u64) -> Option<(u64, u64)> {
    let spec = header_value.strip_prefix("bytes=")?;
    if spec.contains(',') || len == 0 {
        return None;
    }
    let (start_raw, end_raw) = spec.split_once('-')?;
    if start_raw.is_empty() {
        let suffix = end_raw.parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = len.saturating_sub(suffix);
        return Some((start, len - 1));
    }
    let start = start_raw.parse::<u64>().ok()?;
    if start >= len {
        return None;
    }
    let end = if end_raw.is_empty() {
        len - 1
    } else {
        end_raw.parse::<u64>().ok()?.min(len - 1)
    };
    (start <= end).then_some((start, end))
}

fn read_range(path: &Path, start: u64, end: u64) -> Result<Vec<u8>, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    file.seek(SeekFrom::Start(start))
        .map_err(|e| e.to_string())?;
    let len = (end - start + 1) as usize;
    let mut buf = vec![0; len];
    file.read_exact(&mut buf).map_err(|e| e.to_string())?;
    Ok(buf)
}

/// Serve a `viewright-stream://` request. All of the validation up front (token resolution, mime,
/// stat, range parsing) is cheap and stays synchronous on the calling thread. Only the actual file
/// body — a range slice or, for non-range GETs, the whole file (up to 150 MB) — is heavy, so those
/// two branches hand off to a dedicated OS thread and call `respond` from there instead of blocking
/// the caller. `respond` is generic (not the concrete `tauri::UriSchemeResponder`, which callers
/// can't construct) so this stays unit-testable without a live Tauri app; `lib.rs` wires the real
/// responder in with `register_asynchronous_uri_scheme_protocol`.
pub fn serve_token_request<F>(broker: &PathBroker, request: &Request<Vec<u8>>, respond: F)
where
    F: FnOnce(Response<Vec<u8>>) + Send + 'static,
{
    if request.method() == Method::OPTIONS {
        return respond(empty_response(StatusCode::NO_CONTENT));
    }
    if request.method() != Method::GET && request.method() != Method::HEAD {
        return respond(empty_response(StatusCode::METHOD_NOT_ALLOWED));
    }
    let Some(token) = token_from_request(request) else {
        return respond(empty_response(StatusCode::BAD_REQUEST));
    };
    let Ok(target) = broker.resolve_stream_token(&token) else {
        return respond(empty_response(StatusCode::FORBIDDEN));
    };
    let Some(mime) = document_mime(&target.path.to_string_lossy()) else {
        return respond(empty_response(StatusCode::UNSUPPORTED_MEDIA_TYPE));
    };
    let Ok(meta) = std::fs::metadata(&target.path) else {
        return respond(empty_response(StatusCode::NOT_FOUND));
    };
    let Some(max_bytes) = max_stream_bytes(&target.path) else {
        return respond(empty_response(StatusCode::UNSUPPORTED_MEDIA_TYPE));
    };
    if !meta.is_file() || meta.len() > max_bytes {
        return respond(empty_response(StatusCode::PAYLOAD_TOO_LARGE));
    }
    let total = meta.len();
    let bench_pdf = mime == "application/pdf";
    if bench_pdf {
        crate::pdf_bench::record_resource_size(total);
    }
    let is_head = request.method() == Method::HEAD;
    let path = target.path;

    if let Some(range_header) = request.headers().get(header::RANGE) {
        if bench_pdf {
            if is_head {
                crate::pdf_bench::record_head_request();
            } else {
                crate::pdf_bench::record_range_request();
            }
        }
        let Ok(range_text) = range_header.to_str() else {
            if bench_pdf {
                crate::pdf_bench::record_rejected_range();
            }
            return respond(empty_response(StatusCode::RANGE_NOT_SATISFIABLE));
        };
        let Some((start, end)) = parse_range(range_text, total) else {
            if bench_pdf {
                crate::pdf_bench::record_rejected_range();
            }
            return respond(finish(
                Response::builder()
                    .status(StatusCode::RANGE_NOT_SATISFIABLE)
                    .header(header::CONTENT_RANGE, format!("bytes */{total}"))
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .header(
                        header::ACCESS_CONTROL_EXPOSE_HEADERS,
                        "Accept-Ranges, Content-Length, Content-Range",
                    ),
                Vec::new(),
            ));
        };
        if is_head {
            return respond(finish(
                base_builder(StatusCode::PARTIAL_CONTENT, mime, end - start + 1).header(
                    header::CONTENT_RANGE,
                    format!("bytes {start}-{end}/{total}"),
                ),
                Vec::new(),
            ));
        }
        std::thread::spawn(move || {
            let response = match read_range(&path, start, end) {
                Ok(bytes) => {
                    crate::pdf_bench::record_range_bytes(bytes.len() as u64);
                    finish(
                        base_builder(StatusCode::PARTIAL_CONTENT, mime, end - start + 1).header(
                            header::CONTENT_RANGE,
                            format!("bytes {start}-{end}/{total}"),
                        ),
                        bytes,
                    )
                }
                Err(_) => empty_response(StatusCode::NOT_FOUND),
            };
            respond(response);
        });
        return;
    }

    if is_head {
        if bench_pdf {
            crate::pdf_bench::record_head_request();
        }
        return respond(finish(
            base_builder(StatusCode::OK, mime, total),
            Vec::new(),
        ));
    }
    if bench_pdf {
        crate::pdf_bench::record_full_request();
    }
    std::thread::spawn(move || {
        let response = match std::fs::read(&path) {
            Ok(bytes) => {
                if bench_pdf {
                    crate::pdf_bench::record_full_bytes(bytes.len() as u64);
                }
                finish(base_builder(StatusCode::OK, mime, total), bytes)
            }
            Err(_) => empty_response(StatusCode::NOT_FOUND),
        };
        respond(response);
    });
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use tauri::http::{header, Request, StatusCode};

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
    fn full_request_serves_token_target_with_binary_headers() {
        let path = fixture("full.pdf", b"0123456789");
        let (broker, _granted, token) = granted_token(&path);
        let req = Request::builder()
            .uri(format!("viewright-stream://localhost/{token}"))
            .body(Vec::new())
            .unwrap();

        let res = serve_sync(&broker, &req);

        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(
            res.headers().get(header::CONTENT_TYPE).unwrap(),
            "application/pdf"
        );
        assert_eq!(res.headers().get(header::ACCEPT_RANGES).unwrap(), "bytes");
        assert_eq!(res.headers().get(header::CONTENT_LENGTH).unwrap(), "10");
        assert_eq!(res.body(), b"0123456789");
    }

    #[test]
    fn range_request_serves_206_slice_for_pdfjs() {
        let path = fixture("range.pdf", b"0123456789");
        let (broker, _granted, token) = granted_token(&path);
        let req = Request::builder()
            .uri(format!("viewright-stream://localhost/{token}"))
            .header(header::RANGE, "bytes=2-5")
            .body(Vec::new())
            .unwrap();

        let res = serve_sync(&broker, &req);

        assert_eq!(res.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(
            res.headers().get(header::CONTENT_RANGE).unwrap(),
            "bytes 2-5/10"
        );
        assert_eq!(res.headers().get(header::CONTENT_LENGTH).unwrap(), "4");
        assert_eq!(res.body(), b"2345");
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
