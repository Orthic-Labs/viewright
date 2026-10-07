use rightkit_db::rusqlite;
use serde::Serialize;

/// Typed error codes for frontend-facing command failures. The read/open path uses this envelope now;
/// older command groups still return strings and should be migrated when their error UX needs category
/// handling instead of a plain message.
#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(tag = "code", content = "message", rename_all = "snake_case")]
pub enum ViewRightError {
    /// The broker denied access to the requested path.
    BrokerDenied(String),
    /// The file was not found on disk.
    FileNotFound(String),
    /// The OS denied access to a location (macOS TCC, folder ACLs). The message is
    /// user-facing — it names where to grant access (System Settings ▸ Privacy & Security).
    PermissionDenied(String),
    /// The file type is not supported by ViewRight.
    UnsupportedFormat(String),
    /// The document is too large to open/save safely.
    DocumentTooLarge(String),
    /// An I/O error occurred.
    Io(String),
    /// The encoding could not be determined or applied.
    Encoding(String),
    /// The source changed after it was opened and before an in-place save committed.
    WriteConflict(String),
    /// The clipboard operation failed.
    Clipboard(String),
    /// A dialog operation was cancelled or failed.
    Dialog(String),
    /// The filesystem watcher could not be armed or torn down.
    Watch(String),
    /// The OS secure-storage (keyring / Credential Manager / Keychain) operation failed.
    Keyring(String),
    /// The local SQLite persistence layer failed (query, migration, or lock).
    Persistence(String),
    /// A generic error that doesn't fit the other categories.
    Other(String),
}
impl std::fmt::Display for ViewRightError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BrokerDenied(m) => write!(f, "access denied: {m}"),
            Self::FileNotFound(m) => write!(f, "file not found: {m}"),
            Self::PermissionDenied(m) => write!(f, "permission denied: {m}"),
            Self::UnsupportedFormat(m) => write!(f, "unsupported format: {m}"),
            Self::DocumentTooLarge(m) => write!(f, "document too large: {m}"),
            Self::Io(m) => write!(f, "I/O error: {m}"),
            Self::Encoding(m) => write!(f, "encoding error: {m}"),
            Self::WriteConflict(m) => write!(f, "write conflict: {m}"),
            Self::Clipboard(m) => write!(f, "clipboard error: {m}"),
            Self::Dialog(m) => write!(f, "dialog error: {m}"),
            Self::Watch(m) => write!(f, "watch error: {m}"),
            Self::Keyring(m) => write!(f, "secure storage error: {m}"),
            Self::Persistence(m) => write!(f, "storage error: {m}"),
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
        Self::Persistence(e.to_string())
    }
}

/// Classify a `path_broker`/`documents` string error into the right envelope variant, preserving the
/// exact message text. `path_broker` and `documents` return `Result<_, String>` (they have no
/// dependency on this crate's error type), so command sites call this at the `map_err` boundary
/// instead of relying on the blanket `From<String>` (which would flatten every broker rejection to
/// `Other` and lose the not-found/denied distinction the frontend classifier needs).
pub fn broker_error(message: String) -> ViewRightError {
    let lower = message.to_ascii_lowercase();
    if lower.contains("not authorized") || lower.contains("not just written") {
        ViewRightError::BrokerDenied(message)
    } else if lower.contains("no such file")
        || lower.contains("cannot find the path")
        || lower.contains("cannot find the file")
        || lower.contains("not a file")
    {
        ViewRightError::FileNotFound(message)
    } else {
        ViewRightError::Other(message)
    }
}
