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

#[cfg(test)]
mod tests {
    use super::{ensure_cache_dir, CacheDirOutcome};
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

        assert_eq!(
            ensure_cache_dir(&cache).expect("missing cache should be created"),
            CacheDirOutcome::Created
        );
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

        assert_eq!(
            ensure_cache_dir(&cache).expect("dangling cache should be repaired"),
            CacheDirOutcome::Repaired
        );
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

        assert_eq!(
            ensure_cache_dir(&cache).expect("existing cache should remain"),
            CacheDirOutcome::Existing
        );
        assert!(cache.is_dir());

        fs::remove_dir_all(root).expect("test cache should clean up");
    }

    #[test]
    fn replaces_regular_file_with_cache_directory_as_repaired() {
        let root = test_root("file-cache");
        fs::create_dir_all(&root).expect("test root should exist");
        let cache = root.join("app.viewright");
        fs::write(&cache, b"stale cache marker").expect("cache file should exist");

        assert_eq!(
            ensure_cache_dir(&cache).expect("cache file should be repaired"),
            CacheDirOutcome::Repaired
        );
        assert!(cache.is_dir());

        fs::remove_dir_all(root).expect("test cache should clean up");
    }
}
