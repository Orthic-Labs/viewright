//! Helpers shared by the `viewright-stream://` ([`crate::binary_stream`]) and
//! `viewright-site://` ([`crate::site_root`]) custom protocol handlers.
//!
//! Both handlers serve ranged binary responses over Tauri's URI-scheme protocol and previously
//! carried identical copies of these functions. Keeping one copy means the range parser and the
//! fallible-builder fallback stay in lockstep across both schemes.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use tauri::http::response::Builder;
use tauri::http::{header, Method, Response, StatusCode};

/// Last-resort fallback when a `Response::builder()...body(...)` call fails (a malformed header
/// value — programmer error, never expected in practice, but a release build aborts on panic, so
/// this path must not unwrap). Built directly from `Response::new`, which cannot fail.
pub(crate) fn internal_error_response() -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = StatusCode::INTERNAL_SERVER_ERROR;
    response
}

/// Finish a `Builder` into a `Response`, falling back to [`internal_error_response`] instead of
/// panicking if construction fails (e.g. a header value that turned out not to be valid ASCII).
pub(crate) fn finish(builder: Builder, body: Vec<u8>) -> Response<Vec<u8>> {
    builder
        .body(body)
        .unwrap_or_else(|_| internal_error_response())
}

/// Shared method gate for both protocols: OPTIONS short-circuits and anything other than
/// GET/HEAD is refused. Returns the status to answer with, or `None` to keep handling.
pub(crate) fn method_gate_status(method: &Method) -> Option<StatusCode> {
    if method == Method::OPTIONS {
        return Some(StatusCode::NO_CONTENT);
    }
    if method != Method::GET && method != Method::HEAD {
        return Some(StatusCode::METHOD_NOT_ALLOWED);
    }
    None
}

/// The CORS headers both protocols emit on every response, errors included. Returns the builder
/// so a caller can layer protocol-specific headers on top before [`finish`].
pub(crate) fn cors_builder(status: StatusCode) -> Builder {
    Response::builder()
        .status(status)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
        .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range")
}

/// The shared body-response header set: mime, length, range support, no caching, and the
/// `Access-Control-Expose-Headers` list pdf.js needs to read `Content-Range` back.
pub(crate) fn ranged_builder(status: StatusCode, mime: &str, len: u64) -> Builder {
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

/// Parse a single `bytes=start-end` / `bytes=start-` / `bytes=-suffix` Range header against a
/// known total `len`, returning inclusive `(start, end)`. Multi-range requests and empty bodies
/// are refused (`None`).
pub(crate) fn parse_range(header_value: &str, len: u64) -> Option<(u64, u64)> {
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
        return Some((len.saturating_sub(suffix), len - 1));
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

/// Read the inclusive `[start, end]` slice of `path`.
pub(crate) fn read_range(path: &Path, start: u64, end: u64) -> Result<Vec<u8>, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    file.seek(SeekFrom::Start(start))
        .map_err(|e| e.to_string())?;
    let len = (end - start + 1) as usize;
    let mut buf = vec![0; len];
    file.read_exact(&mut buf).map_err(|e| e.to_string())?;
    Ok(buf)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_prefix_suffix_and_open_ranges() {
        assert_eq!(parse_range("bytes=2-5", 10), Some((2, 5)));
        assert_eq!(parse_range("bytes=8-", 10), Some((8, 9)));
        assert_eq!(parse_range("bytes=-4", 10), Some((6, 9)));
        assert_eq!(parse_range("bytes=2-999", 10), Some((2, 9)));
    }

    #[test]
    fn rejects_malformed_and_unsatisfiable_ranges() {
        assert_eq!(parse_range("items=0-1", 10), None);
        assert_eq!(parse_range("bytes=0-1,4-5", 10), None);
        assert_eq!(parse_range("bytes=5-2", 10), None);
        assert_eq!(parse_range("bytes=10-", 10), None);
        assert_eq!(parse_range("bytes=-0", 10), None);
        assert_eq!(parse_range("bytes=0-1", 0), None);
        assert_eq!(parse_range("bytes=", 10), None);
    }
}
