use std::{fs, io, path::Path};

/// Ensure Tauri's HTTP cookie cache is usable before the plugin initializes.
///
/// `create_dir_all` cannot replace a dangling symlink: it returns `AlreadyExists`, which makes
/// `tauri-plugin-http` abort application startup. Cache content is disposable, so malformed cache
/// entries are removed and recreated as a local directory.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CacheDirOutcome {
    Existing,
    Created,
    Repaired,
}
pub(crate) fn ensure_http_cache_dir(identifier: &str) -> io::Result<CacheDirOutcome> {
    let cache_root = dirs::cache_dir().ok_or_else(|| {
        io::Error::new(io::ErrorKind::NotFound, "user cache directory unavailable")
    })?;
    ensure_cache_dir(&cache_root.join(identifier))
}

fn ensure_cache_dir(path: &Path) -> io::Result<CacheDirOutcome> {
    let mut repaired = false;
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_dir() => return Ok(CacheDirOutcome::Existing),
        Ok(metadata) if metadata.file_type().is_symlink() => {
            if fs::metadata(path).is_ok_and(|target| target.is_dir()) {
                return Ok(CacheDirOutcome::Existing);
            }
            fs::remove_file(path)?;
            repaired = true;
        }
        Ok(_) => {
            fs::remove_file(path)?;
            repaired = true;
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }

    fs::create_dir_all(path)?;
    Ok(if repaired {
        CacheDirOutcome::Repaired
    } else {
        CacheDirOutcome::Created
    })
}
