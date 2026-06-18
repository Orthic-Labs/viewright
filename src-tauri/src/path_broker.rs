use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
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
    stream_tokens: Mutex<HashMap<String, PathBuf>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StreamTarget {
    pub path: PathBuf,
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

fn display_matches(path: &Path, display: &str) -> bool {
    let normalized = path_to_string(path);
    #[cfg(windows)]
    {
        normalized.to_lowercase() == display.to_lowercase()
    }
    #[cfg(not(windows))]
    {
        normalized == display
    }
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

fn random_token(prefix: &str) -> Result<String, String> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    let mut token = String::with_capacity(prefix.len() + 32);
    token.push_str(prefix);
    for byte in bytes {
        use std::fmt::Write;
        write!(&mut token, "{byte:02x}").map_err(|e| e.to_string())?;
    }
    Ok(token)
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
        self.allowed
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .insert(path);
        Ok(display)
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
            Err("path is not authorized; open it through ViewRight first".into())
        }
    }

    pub fn require_write_target(&self, path: &str) -> Result<String, String> {
        let normalized = normalize_write_target(path)?;
        if self.is_granted_normalized(&normalized)? {
            Ok(path_to_string(&normalized))
        } else {
            Err("path is not authorized; choose it through ViewRight first".into())
        }
    }

    #[cfg(test)]
    pub fn register_known_existing_path(&self, path: &str) -> Result<String, String> {
        let normalized = normalize_existing_file(path)?;
        self.register_known_normalized_path(normalized)
    }

    /// Register a DB-stored path. Canonicalize again because older rows, manually migrated rows, or
    /// platform spelling differences can otherwise grant a path that later read/write checks reject.
    pub fn register_known_stored_path(&self, path: &str) -> Result<String, String> {
        let normalized = normalize_existing_file(path)?;
        self.register_known_normalized_path(normalized)
    }

    fn register_known_normalized_path(&self, normalized: PathBuf) -> Result<String, String> {
        let mut tokens = self
            .known_tokens
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?;
        let token = loop {
            let token = random_token("known:")?;
            if !tokens.map.contains_key(&token) {
                break token;
            }
        };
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
    /// shrinks as the user finishes with files. This also deletes all stream tokens for that path,
    /// so old binary viewer URLs die immediately and do not revive on reopen.
    ///
    /// Matches by display string (which is `path_to_string` of the stored canonical path), so it
    /// also revokes a file that was deleted after opening (where re-canonicalizing would now fail).
    pub fn revoke_path(&self, display: &str) -> Result<(), String> {
        let mut revoked = Vec::new();
        self.allowed
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .retain(|p| {
                let keep = !display_matches(p, display);
                if !keep {
                    revoked.push(p.clone());
                }
                keep
            });
        if !revoked.is_empty() {
            self.stream_tokens
                .lock()
                .map_err(|_| "path broker lock poisoned".to_string())?
                .retain(|_, path| !revoked.iter().any(|r| r == path));
        }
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

    /// Mint an opaque URL token for a currently-open binary document. The token is separate from
    /// the file path, and `revoke_path` removes all tokens for that file so old URLs do not revive
    /// when the same document is reopened later in the session.
    pub fn grant_stream_token(&self, display: &str) -> Result<String, String> {
        let normalized = normalize_existing_file(display)?;
        let allowed = self
            .allowed
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?;
        if !allowed.contains(&normalized) {
            return Err("path is not authorized; open it through ViewRight first".into());
        }
        let mut tokens = self
            .stream_tokens
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?;
        // One live stream token per file: drop any prior tokens for this same path before minting a
        // new one. Re-reading the same document (e.g. a PDF) otherwise accumulated dead tokens until
        // the tab closed (revoke_path). Bounds memory to the count of distinct open files.
        tokens.retain(|_, p| p != &normalized);
        let token = loop {
            let token = random_token("stream-")?;
            if !tokens.contains_key(&token) {
                break token;
            }
        };
        tokens.insert(token.clone(), normalized);
        Ok(token)
    }

    /// Resolve an opaque stream token to its current target. This is intentionally independent of
    /// re-opening the path: once `revoke_path` deletes a token, the same token never becomes valid
    /// again.
    pub fn resolve_stream_token(&self, token: &str) -> Result<StreamTarget, String> {
        let path = self
            .stream_tokens
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .get(token)
            .cloned()
            .ok_or_else(|| "unknown or revoked stream token".to_string())?;
        Ok(StreamTarget { path })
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

    fn has_random_hex_suffix(token: &str, prefix: &str) -> bool {
        let Some(suffix) = token.strip_prefix(prefix) else {
            return false;
        };
        suffix.len() == 32 && suffix.chars().all(|c| c.is_ascii_hexdigit())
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
    fn stored_known_paths_are_canonicalized_before_granting() {
        let dir = fixture("known-canonical-dir");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("known-canonical.txt");
        std::fs::write(&path, "ok").unwrap();
        let non_canonical = dir
            .join("..")
            .join("known-canonical-dir")
            .join("known-canonical.txt");
        let broker = PathBroker::default();

        let token = broker
            .register_known_stored_path(non_canonical.to_str().unwrap())
            .unwrap();
        let granted = broker.grant_known_token(&token).unwrap();

        assert_eq!(
            broker
                .require_existing_file(path.to_str().unwrap())
                .unwrap(),
            granted
        );
    }

    #[test]
    fn known_tokens_are_random_not_sequential() {
        let path = fixture("known-random-token.txt");
        std::fs::write(&path, "ok").unwrap();
        let broker = PathBroker::default();
        let first = broker
            .register_known_existing_path(path.to_str().unwrap())
            .unwrap();
        let second = broker
            .register_known_existing_path(path.to_str().unwrap())
            .unwrap();
        assert_ne!(first, second);
        assert!(has_random_hex_suffix(&first, "known:"));
        assert!(has_random_hex_suffix(&second, "known:"));
    }

    #[test]
    fn revoke_removes_authorization() {
        let path = fixture("revoke.txt");
        std::fs::write(&path, "ok").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&path).unwrap();
        assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
        broker.revoke_path(&granted).unwrap();
        assert!(broker
            .require_existing_file(path.to_str().unwrap())
            .is_err());
        // Re-granting after revoke works (revoke does not forbid the path permanently).
        broker.grant_existing_file_path(&path).unwrap();
        assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
    }

    #[cfg(windows)]
    #[test]
    fn revoke_matches_windows_case_variants() {
        let path = fixture("revoke-case.txt");
        std::fs::write(&path, "ok").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&path).unwrap();
        let variant = granted.to_uppercase();
        broker.revoke_path(&variant).unwrap();
        assert!(broker
            .require_existing_file(path.to_str().unwrap())
            .is_err());
    }

    #[test]
    fn stream_token_is_revoked_with_path_and_not_revived_by_reopen() {
        let path = fixture("stream-token.pdf");
        std::fs::write(&path, "%PDF-1.7\n").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&path).unwrap();
        let token = broker.grant_stream_token(&granted).unwrap();
        assert_eq!(
            broker.resolve_stream_token(&token).unwrap().path,
            std::fs::canonicalize(&path).unwrap()
        );

        broker.revoke_path(&granted).unwrap();
        assert!(broker.resolve_stream_token(&token).is_err());

        broker.grant_existing_file_path(&path).unwrap();
        assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
        assert!(broker.resolve_stream_token(&token).is_err());
    }

    #[test]
    fn stream_token_requires_a_live_broker_grant() {
        let path = fixture("ungranted-stream-token.pdf");
        std::fs::write(&path, "%PDF-1.7\n").unwrap();
        let broker = PathBroker::default();
        assert!(broker.grant_stream_token(path.to_str().unwrap()).is_err());
    }

    #[test]
    fn stream_tokens_are_random_not_sequential() {
        let path = fixture("stream-random-token.pdf");
        std::fs::write(&path, "%PDF-1.7\n").unwrap();
        let broker = PathBroker::default();
        let granted = broker.grant_existing_file_path(&path).unwrap();
        let first = broker.grant_stream_token(&granted).unwrap();
        let second = broker.grant_stream_token(&granted).unwrap();
        assert_ne!(first, second);
        assert!(has_random_hex_suffix(&first, "stream-"));
        assert!(has_random_hex_suffix(&second, "stream-"));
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
