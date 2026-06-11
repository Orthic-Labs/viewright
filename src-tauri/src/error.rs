use serde::Serialize;

/// Typed error codes for the frontend. Every Tauri command returns `Result<T, ViewRightError>` so the
/// frontend can distinguish error categories (e.g. "file locked" vs "broker denied" vs "unsupported
/// format") instead of pattern-matching on free-form strings.
#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(tag = "code", content = "message", rename_all = "snake_case")]
#[allow(dead_code)] // variants are API surface adopted incrementally by commands
pub enum ViewRightError {
    /// The broker denied access to the requested path.
    BrokerDenied(String),
    /// The file was not found on disk.
    FileNotFound(String),
    /// The file is locked or otherwise inaccessible.
    FileLocked(String),
    /// The file type is not supported by ViewRight.
    UnsupportedFormat(String),
    /// The document is too large to open/save safely.
    DocumentTooLarge(String),
    /// An I/O error occurred.
    Io(String),
    /// The encoding could not be determined or applied.
    Encoding(String),
    /// The clipboard operation failed.
    Clipboard(String),
    /// A dialog operation was cancelled or failed.
    Dialog(String),
    /// A generic error that doesn't fit the other categories.
    Other(String),
}

impl std::fmt::Display for ViewRightError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BrokerDenied(m) => write!(f, "access denied: {m}"),
            Self::FileNotFound(m) => write!(f, "file not found: {m}"),
            Self::FileLocked(m) => write!(f, "file locked: {m}"),
            Self::UnsupportedFormat(m) => write!(f, "unsupported format: {m}"),
            Self::DocumentTooLarge(m) => write!(f, "document too large: {m}"),
            Self::Io(m) => write!(f, "I/O error: {m}"),
            Self::Encoding(m) => write!(f, "encoding error: {m}"),
            Self::Clipboard(m) => write!(f, "clipboard error: {m}"),
            Self::Dialog(m) => write!(f, "dialog error: {m}"),
            Self::Other(m) => write!(f, "{m}"),
        }
    }
}

impl std::error::Error for ViewRightError {}

impl From<String> for ViewRightError {
    fn from(s: String) -> Self {
        Self::Other(s)
    }
}

impl From<&str> for ViewRightError {
    fn from(s: &str) -> Self {
        Self::Other(s.to_string())
    }
}

impl From<std::io::Error> for ViewRightError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e.to_string())
    }
}

impl From<rusqlite::Error> for ViewRightError {
    fn from(e: rusqlite::Error) -> Self {
        Self::Io(e.to_string())
    }
}
