use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

/// Upper bound on live recent-file tokens held in memory. list_recent re-mints tokens on every
/// call, so old ones are disposable; evicting the oldest past this cap bounds the blast radius
/// (and memory) without a timer. The renderer just re-lists to get fresh tokens.
const KNOWN_TOKEN_CAP: usize = 256;

#[derive(Default)]
struct KnownTokens {
    map: HashMap<String, PathBuf>,
    order: VecDeque<String>,
}

#[derive(Default)]
pub struct PathBroker {
    allowed: Mutex<HashSet<PathBuf>>,
    known_tokens: Mutex<KnownTokens>,
    token_seq: AtomicU64,
    /// The asset-protocol fs scope, injected at startup. Every broker grant is mirrored here so
    /// the webview can stream the exact granted file by URL — and only after a grant (fail-closed).
    asset_scope: Mutex<Option<tauri::scope::fs::Scope>>,
}

pub fn path_to_string(path: &Path) -> String {
    let raw = path.to_string_lossy();
    #[cfg(windows)]
    {
        if let Some(stripped) = raw.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{stripped}");
        }
        if let Some(stripped) = raw.strip_prefix(r"\\?\") {
            return stripped.to_string();
        }
    }
    raw.into_owned()
}

pub fn normalize_existing_file(path: impl AsRef<Path>) -> Result<PathBuf, String> {
    let path = path.as_ref();
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("path is not a file".into());
    }
    std::fs::canonicalize(path).map_err(|e| e.to_string())
}

pub fn normalize_write_target(path: impl AsRef<Path>) -> Result<PathBuf, String> {
    let path = path.as_ref();
    if path.as_os_str().is_empty() {
        return Err("empty path".into());
    }
    if let Ok(meta) = std::fs::metadata(path) {
        if meta.is_dir() {
            return Err("path is a directory".into());
        }
        return std::fs::canonicalize(path).map_err(|e| e.to_string());
    }
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let parent = std::fs::canonicalize(parent).map_err(|e| e.to_string())?;
    let file_name = path
        .file_name()
        .ok_or_else(|| "path has no file name".to_string())?;
    Ok(parent.join(file_name))
}

impl PathBroker {
    pub fn grant_existing_file_path(&self, path: impl AsRef<Path>) -> Result<String, String> {
        let normalized = normalize_existing_file(path)?;
        self.grant_normalized(normalized)
    }

    pub fn grant_save_target_path(&self, path: impl AsRef<Path>) -> Result<String, String> {
        let normalized = normalize_write_target(path)?;
        self.grant_normalized(normalized)
    }

    pub fn grant_normalized(&self, path: PathBuf) -> Result<String, String> {
        let display = path_to_string(&path);
        // Mirror the grant into the asset-protocol scope (if wired) so the webview can stream this
        // file by URL. If the scope rejects the file, fail the grant instead of handing the
        // renderer a path that binary viewers cannot actually load.
        if let Some(scope) = self
            .asset_scope
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .as_ref()
        {
            scope.allow_file(&path).map_err(|e| e.to_string())?;
        }
        self.allowed
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .insert(path);
        Ok(display)
    }

    /// Inject the asset-protocol scope at app startup so future grants mirror into it.
    pub fn set_asset_scope(&self, scope: tauri::scope::fs::Scope) {
        if let Ok(mut s) = self.asset_scope.lock() {
            *s = Some(scope);
        }
    }

    pub fn is_granted_normalized(&self, path: &Path) -> Result<bool, String> {
        Ok(self
            .allowed
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .contains(path))
    }

    pub fn require_existing_file(&self, path: &str) -> Result<String, String> {
        let normalized = normalize_existing_file(path)?;
        if self.is_granted_normalized(&normalized)? {
            Ok(path_to_string(&normalized))
        } else {
            Err("path is not authorized; open it through ReadRight first".into())
        }
    }

    pub fn require_write_target(&self, path: &str) -> Result<String, String> {
        let normalized = normalize_write_target(path)?;
        if self.is_granted_normalized(&normalized)? {
            Ok(path_to_string(&normalized))
        } else {
            Err("path is not authorized; choose it through ReadRight first".into())
        }
    }

    pub fn register_known_existing_path(&self, path: &str) -> Result<String, String> {
        let normalized = normalize_existing_file(path)?;
        let n = self.token_seq.fetch_add(1, Ordering::Relaxed) + 1;
        let token = format!("known:{n:x}");
        let mut tokens = self
            .known_tokens
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?;
        tokens.map.insert(token.clone(), normalized);
        tokens.order.push_back(token.clone());
        // Evict the oldest tokens past the cap so the map can't grow unbounded over a long session.
        while tokens.order.len() > KNOWN_TOKEN_CAP {
            if let Some(old) = tokens.order.pop_front() {
                tokens.map.remove(&old);
            }
        }
        Ok(token)
    }

    /// Revoke a previously-granted path — called when its last tab closes — so the authorized set
    /// shrinks as the user finishes with files. This narrows the blast radius if the renderer is
    /// later compromised: it can no longer read/write/watch a file the user already closed.
    ///
    /// Matches by display string (which is `path_to_string` of the stored canonical path), so it
    /// also revokes a file that was deleted after opening (where re-canonicalizing would now fail).
    /// The asset-protocol scope entry is intentionally left in place: Tauri's fs scope has no clean
    /// per-file removal (forbidding a path wins permanently and would break reopening the same
    /// file), and the `allowed` set checked by `require_*` is the primary command-level gate. A
    /// closed PDF/DOCX therefore remains streamable by its asset URL until app exit, but cannot be
    /// re-read, written, or watched through any command.
    pub fn revoke_path(&self, display: &str) -> Result<(), String> {
        self.allowed
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .retain(|p| path_to_string(p) != display);
        Ok(())
    }

    /// Exchange a recent-file token for a grant. One-shot: the token is consumed on use so it can't
    /// be replayed. The renderer always holds fresh tokens from the most recent list_recent call.
    pub fn grant_known_token(&self, token: &str) -> Result<String, String> {
        let normalized = self
            .known_tokens
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .map
            .remove(token)
            .ok_or_else(|| "unknown or already-used recent-file token".to_string())?;
        self.grant_normalized(normalized)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> PathBuf {
        let dir = std::env::current_dir()
            .unwrap()
            .join("target")
            .join("path-broker-tests");
        std::fs::create_dir_all(&dir).unwrap();
        dir.join(name)
    }

    #[test]
    fn denies_ungranted_existing_file() {
        let path = fixture("denied.txt");
        std::fs::write(&path, "secret").unwrap();
        let broker = PathBroker::default();
        assert!(broker
            .require_existing_file(path.to_str().unwrap())
            .is_err());
    }

    #[test]
    fn grants_and_requires_existing_file() {
        let path = fixture("allowed.txt");
        std::fs::write(&path, "ok").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&path).unwrap();
        assert_eq!(
            broker
                .require_existing_file(path.to_str().unwrap())
                .unwrap(),
            granted
        );
    }

    #[test]
    fn grants_new_save_target_by_canonical_parent() {
        let path = fixture("new-save-target.txt");
        let _ = std::fs::remove_file(&path);
        let broker = PathBroker::default();
        let granted = broker.grant_save_target_path(&path).unwrap();
        assert!(granted.ends_with("new-save-target.txt"));
        assert_eq!(
            broker.require_write_target(path.to_str().unwrap()).unwrap(),
            granted
        );
    }

    #[cfg(windows)]
    #[test]
    fn path_string_preserves_unc_share_prefix() {
        assert_eq!(
            path_to_string(&PathBuf::from(r"\\?\UNC\server\share\file.md")),
            r"\\server\share\file.md"
        );
    }

    #[test]
    fn known_token_does_not_grant_until_exchanged() {
        let path = fixture("known-token.txt");
        std::fs::write(&path, "ok").unwrap();
        let broker = PathBroker::default();
        let token = broker
            .register_known_existing_path(path.to_str().unwrap())
            .unwrap();
        assert!(broker
            .require_existing_file(path.to_str().unwrap())
            .is_err());
        let granted = broker.grant_known_token(&token).unwrap();
        assert_eq!(
            broker
                .require_existing_file(path.to_str().unwrap())
                .unwrap(),
            granted
        );
    }

    #[test]
    fn revoke_removes_authorization() {
        let path = fixture("revoke.txt");
        std::fs::write(&path, "ok").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&path).unwrap();
        assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
        broker.revoke_path(&granted).unwrap();
        assert!(broker.require_existing_file(path.to_str().unwrap()).is_err());
        // Re-granting after revoke works (revoke does not forbid the path permanently).
        broker.grant_existing_file_path(&path).unwrap();
        assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
    }

    #[test]
    fn known_token_is_one_shot() {
        let path = fixture("one-shot-token.txt");
        std::fs::write(&path, "ok").unwrap();
        let broker = PathBroker::default();
        let token = broker
            .register_known_existing_path(path.to_str().unwrap())
            .unwrap();
        assert!(broker.grant_known_token(&token).is_ok()); // first use succeeds
        assert!(broker.grant_known_token(&token).is_err()); // replay is rejected
    }
}
