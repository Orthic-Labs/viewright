use std::{fs, io, path::Path};

/// Ensure Tauri's HTTP cookie cache is usable before the plugin initializes.
///
/// `create_dir_all` cannot replace a dangling symlink: it returns `AlreadyExists`, which makes
/// `tauri-plugin-http` abort application startup. Cache content is disposable, so malformed cache
/// entries are removed and recreated as a local directory.
pub(crate) fn ensure_http_cache_dir(identifier: &str) -> io::Result<bool> {
    let cache_root = dirs::cache_dir().ok_or_else(|| {
        io::Error::new(io::ErrorKind::NotFound, "user cache directory unavailable")
    })?;
    ensure_cache_dir(&cache_root.join(identifier))
}

fn ensure_cache_dir(path: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_dir() => return Ok(false),
        Ok(metadata) if metadata.file_type().is_symlink() => {
            if fs::metadata(path).is_ok_and(|target| target.is_dir()) {
                return Ok(false);
            }
            fs::remove_file(path)?;
        }
        Ok(_) => fs::remove_file(path)?,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }

    fs::create_dir_all(path)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::ensure_cache_dir;
    use std::{
        fs,
        path::PathBuf,
        time::{SystemTime, UNIX_EPOCH},
    };

    fn test_root(name: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock must be after Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!("viewright-{name}-{}-{nonce}", std::process::id()))
    }

    #[test]
    fn creates_missing_cache_directory() {
        let root = test_root("missing-cache");
        let cache = root.join("app.viewright");

        assert!(ensure_cache_dir(&cache).expect("missing cache should be created"));
        assert!(cache.is_dir());

        fs::remove_dir_all(root).expect("test cache should clean up");
    }

    #[cfg(unix)]
    #[test]
    fn replaces_dangling_cache_symlink_with_local_directory() {
        use std::os::unix::fs::symlink;

        let root = test_root("dangling-cache");
        fs::create_dir_all(&root).expect("test root should exist");
        let cache = root.join("app.viewright");
        symlink(root.join("missing-external-cache"), &cache).expect("symlink should be created");

        assert!(ensure_cache_dir(&cache).expect("dangling cache should be repaired"));
        assert!(cache.is_dir());
        assert!(!fs::symlink_metadata(&cache)
            .expect("cache metadata should exist")
            .file_type()
            .is_symlink());

        fs::remove_dir_all(root).expect("test cache should clean up");
    }

    #[test]
    fn preserves_existing_cache_directory() {
        let root = test_root("existing-cache");
        let cache = root.join("app.viewright");
        fs::create_dir_all(&cache).expect("cache should exist");

        assert!(!ensure_cache_dir(&cache).expect("existing cache should remain"));
        assert!(cache.is_dir());

        fs::remove_dir_all(root).expect("test cache should clean up");
    }
}
