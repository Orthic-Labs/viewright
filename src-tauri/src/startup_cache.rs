use std::io;

pub(crate) use rightkit_shell::startup_cache::CacheDirOutcome;

/// Ensure Tauri's HTTP cookie cache is usable before the plugin initializes.
///
/// `create_dir_all` cannot replace a dangling symlink: it returns `AlreadyExists`, which makes
/// `tauri-plugin-http` abort application startup. Cache content is disposable, so malformed cache
/// entries are removed and recreated as a local directory; that repair is the shared
/// `rightkit_shell::startup_cache::ensure_cache_dir`. The root stays `dirs::cache_dir()`, the
/// resolver Tauri itself uses, so the repaired directory is always the one the plugin opens.
pub(crate) fn ensure_http_cache_dir(identifier: &str) -> io::Result<CacheDirOutcome> {
    let cache_root = dirs::cache_dir().ok_or_else(|| {
        io::Error::new(io::ErrorKind::NotFound, "user cache directory unavailable")
    })?;
    rightkit_shell::startup_cache::ensure_cache_dir(&cache_root.join(identifier))
}
