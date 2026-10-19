//! Path grants: which file paths the webview may read or write. This is the app's security
//! boundary, so its rules (canonicalized exact-path grants, save-target ring, one-shot recent-file
//! tokens, one stable stream token per file, per-tab site roots, revocation that kills stream
//! tokens for good) live in `rightkit_tauri_shell::broker`, where they are shared and tested.
//!
//! This adapter only keeps ViewRight's method names, `String` errors and denial wording, so no
//! command changes. It adds no rule of its own: every grant, check and revocation is the upstream
//! one. Use [`PathBroker::upstream`] where a `rightkit_tauri_shell` helper wants the shared type.

use std::path::{Path, PathBuf};

use rightkit_tauri_shell::broker as rk;
use rightkit_tauri_shell::ShellError;

pub use rk::path_to_string;
#[cfg(test)]
pub use rk::StreamTarget;

/// The upstream broker is built `with_app_name("ViewRight")`, so its denials already say
/// "through ViewRight first".
fn text(error: ShellError) -> String {
    error.message().to_string()
}

/// A denied lookup keeps ViewRight's "token" wording (upstream says "id"); any other failure
/// (a poisoned lock) passes through unchanged.
fn denied_as(error: ShellError, message: &str) -> String {
    match error {
        ShellError::BrokerDenied(_) => message.to_string(),
        other => text(other),
    }
}

pub fn normalize_existing_file(path: impl AsRef<Path>) -> Result<PathBuf, String> {
    rk::normalize_existing_file(path).map_err(text)
}

pub struct PathBroker(std::sync::Arc<rk::PathBroker>);

impl Default for PathBroker {
    fn default() -> Self {
        Self(std::sync::Arc::new(rk::PathBroker::with_app_name(
            "ViewRight",
        )))
    }
}

impl PathBroker {
    /// Wraps the broker the shell owns, so shell commands (recovery, clipboard) and ViewRight's own
    /// commands share one set of grants.
    pub fn shared(upstream: std::sync::Arc<rk::PathBroker>) -> Self {
        Self(upstream)
    }

    /// The shared broker, for `rightkit_tauri_shell` helpers (site scheme, recovery) that take one.
    pub fn upstream(&self) -> &rk::PathBroker {
        &self.0
    }

    pub fn grant_existing_file_path(&self, path: impl AsRef<Path>) -> Result<String, String> {
        self.0.grant_file(path).map_err(text)
    }

    /// Grant every path that still resolves to an existing file; failures are dropped.
    pub fn grant_existing_files<I, P>(&self, paths: I) -> Vec<String>
    where
        I: IntoIterator<Item = P>,
        P: AsRef<Path>,
    {
        paths
            .into_iter()
            .filter_map(|p| self.grant_existing_file_path(p).ok())
            .collect()
    }

    pub fn grant_save_target_path(&self, path: impl AsRef<Path>) -> Result<String, String> {
        self.0.grant_save_target(path).map_err(text)
    }

    pub fn grant_normalized(&self, path: PathBuf) -> Result<String, String> {
        self.0.grant_normalized(path).map_err(text)
    }

    pub fn is_granted_normalized(&self, path: &Path) -> Result<bool, String> {
        self.0.is_granted_normalized(path).map_err(text)
    }

    /// The one grant check: `Ok` when the normalized path is granted, else the shared denial
    /// wording ("<what> is not authorized; ..."). Callers with `ViewRightError` map it through
    /// `broker_error`, which classifies it as `BrokerDenied`.
    pub fn require_granted_normalized(&self, path: &Path, what: &str) -> Result<(), String> {
        if self.is_granted_normalized(path)? {
            Ok(())
        } else {
            Err(format!(
                "{what} is not authorized; open it through ViewRight first"
            ))
        }
    }

    pub fn require_existing_file(&self, path: &str) -> Result<String, String> {
        self.0.require_file(path).map_err(text)
    }

    pub fn require_write_target(&self, path: &str) -> Result<String, String> {
        self.0.require_write_target(path).map_err(text)
    }

    /// Record a path that was just written by `write_document`/`write_document_base64`.
    /// `regrant_saved_target` is the only reader.
    pub fn record_write_target(&self, path: &Path) -> Result<(), String> {
        self.0.record_write_target(path).map_err(text)
    }

    pub fn was_recently_written(&self, path: &Path) -> Result<bool, String> {
        self.0.was_recently_written(path).map_err(text)
    }

    #[cfg(test)]
    pub fn register_known_existing_path(&self, path: &str) -> Result<String, String> {
        self.register_known_stored_path(path)
    }

    /// Register a DB-stored path. It is canonicalized again, so older rows or platform spelling
    /// differences cannot grant a path that later read/write checks reject.
    pub fn register_known_stored_path(&self, path: &str) -> Result<String, String> {
        self.0.register_known_path(path).map_err(text)
    }

    /// Revoke a previously-granted path (its last tab closed); stream tokens for it die with it.
    pub fn revoke_path(&self, display: &str) -> Result<(), String> {
        // Upstream matches the display string case-insensitively on macOS and Windows.
        self.0.revoke_path(display).map_err(text)
    }

    /// Exchange a recent-file token for a grant. One-shot: the token is consumed on use.
    pub fn grant_known_token(&self, token: &str) -> Result<String, String> {
        self.0
            .grant_known(token)
            .map_err(|e| denied_as(e, "unknown or already-used recent-file token"))
    }

    /// Mint (or return the stable) opaque URL token for a granted binary document.
    pub fn grant_stream_token(&self, display: &str) -> Result<String, String> {
        self.0.grant_stream(display).map_err(text)
    }

    /// Mint an opaque token for a *directory* the HTML preview may read subresources from. It
    /// authorizes only the containment-checked, MIME-allowlisted `viewright-site://` reads, never
    /// the general document commands.
    pub fn grant_site_root(&self, dir: impl AsRef<Path>) -> Result<String, String> {
        self.0.grant_site_root(dir).map_err(text)
    }

    pub fn resolve_site_root(&self, token: &str) -> Result<PathBuf, String> {
        self.0
            .resolve_site_root(token)
            .map_err(|e| denied_as(e, "unknown or revoked site root token"))
    }

    /// Drop a site-root grant when its tab closes. Idempotent.
    pub fn revoke_site_root(&self, token: &str) -> Result<(), String> {
        self.0.revoke_site_root(token).map_err(text)
    }

    /// Production serving resolves tokens inside `rightkit_tauri_shell::stream::serve`; the authority
    /// test still asks the broker directly.
    #[cfg(test)]
    pub fn resolve_stream_token(&self, token: &str) -> Result<StreamTarget, String> {
        self.0
            .resolve_stream(token)
            .map_err(|e| denied_as(e, "unknown or revoked stream token"))
    }
}

#[cfg(test)]
mod tests;
