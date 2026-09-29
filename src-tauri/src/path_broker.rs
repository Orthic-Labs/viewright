use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Upper bound on live recent-file tokens held in memory. list_recent re-mints tokens on every
/// call, so old ones are disposable; evicting the oldest past this cap bounds the blast radius
/// (and memory) without a timer. The renderer just re-lists to get fresh tokens.
const KNOWN_TOKEN_CAP: usize = 256;

/// Ring size for recently-written save targets (see `record_write_target` /
/// `was_recently_written`). Bounds the re-grant window to the last N writes rather than growing
/// unboundedly over a long session; a handful of in-flight save-as/duplicate operations is the
/// only legitimate use, so 8 is generous headroom.
const WRITE_TARGET_RING_CAP: usize = 8;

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
    /// Opaque per-tab grants over a *directory* tree, backing the `viewright-site://` protocol.
    /// Distinct from `allowed` (which holds individual files) because an HTML site legitimately
    /// reads many files the user never opened by name; see `crate::site_root`.
    site_roots: Mutex<HashMap<String, PathBuf>>,
    /// Ring of the last `WRITE_TARGET_RING_CAP` paths written via `write_document(_base64)`. Lets
    /// `regrant_saved_target` re-grant a save-as/duplicate target without handing the renderer a
    /// generic "grant any existing path" command.
    recent_write_targets: Mutex<VecDeque<PathBuf>>,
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

/// Mint a random `prefix`-ed token that is not already a key in `map`, retrying on the
/// (astronomically unlikely) collision.
fn mint_unique_token<V>(map: &HashMap<String, V>, prefix: &str) -> Result<String, String> {
    loop {
        let token = random_token(prefix)?;
        if !map.contains_key(&token) {
            return Ok(token);
        }
    }
}

/// Strip the macOS quarantine attribute so Gatekeeper doesn't block subsequent
/// opens of a file the user explicitly chose to open in ViewRight. Best-effort:
/// the attribute may not exist, and failure is harmless.
///
/// In-process `removexattr(2)` rather than spawning `xattr -d` — a fork/exec per grant cost
/// ~3–10 ms, paid once per image by `list_sibling_images` and on the main thread for drag-drop.
/// `XATTR_NOFOLLOW` acts on the path itself; grants are already canonicalized, so that is the
/// resolved file, and a symlink is never followed to an unexpected target.
#[cfg(target_os = "macos")]
fn clear_quarantine(path: &Path) {
    use std::os::unix::ffi::OsStrExt;

    // A path with an interior NUL cannot name a file; nothing to clear.
    let Ok(path_c) = std::ffi::CString::new(path.as_os_str().as_bytes()) else {
        return;
    };
    // SAFETY: both pointers are valid NUL-terminated C strings that outlive the call; the return
    // value (e.g. -1/ENOATTR when the file was never quarantined) is intentionally ignored.
    unsafe {
        libc::removexattr(
            path_c.as_ptr(),
            c"com.apple.quarantine".as_ptr(),
            libc::XATTR_NOFOLLOW,
        );
    }
}

impl PathBroker {
    pub fn grant_existing_file_path(&self, path: impl AsRef<Path>) -> Result<String, String> {
        let normalized = normalize_existing_file(path)?;
        #[cfg(target_os = "macos")]
        clear_quarantine(&normalized);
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

    /// Record a path that was just written by `write_document`/`write_document_base64`, evicting
    /// the oldest entry past the ring cap. `regrant_saved_target` is the only reader.
    pub fn record_write_target(&self, path: &Path) -> Result<(), String> {
        let mut ring = self
            .recent_write_targets
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?;
        ring.retain(|p| p != path); // idempotent: don't double-track the same target
        ring.push_back(path.to_path_buf());
        while ring.len() > WRITE_TARGET_RING_CAP {
            ring.pop_front();
        }
        Ok(())
    }

    /// True if `path` (already normalized) was written within the last `WRITE_TARGET_RING_CAP`
    /// writes. Does not consume the entry — a save-as flow may legitimately re-read the same
    /// just-written target more than once (e.g. re-grant then read-back).
    pub fn was_recently_written(&self, path: &Path) -> Result<bool, String> {
        Ok(self
            .recent_write_targets
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .iter()
            .any(|p| p == path))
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
        let token = mint_unique_token(&tokens.map, "known:")?;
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
        // Keep one stable live stream token per file. Re-reading after an atomic PDF edit can overlap
        // the viewer's range requests; rotating here revoked the URL still being loaded and produced
        // an HTTP 403. `revoke_path` remains the lifetime boundary, so memory stays bounded by open
        // files and reopening a closed path still receives a fresh token.
        if let Some((token, _)) = tokens.iter().find(|(_, path)| *path == &normalized) {
            return Ok(token.clone());
        }
        let token = mint_unique_token(&tokens, "stream-")?;
        tokens.insert(token.clone(), normalized);
        Ok(token)
    }

    /// Mint an opaque token for a *directory* the preview may read subresources from.
    ///
    /// Unlike `grant_normalized`, this does not add anything to `allowed`: a site root authorizes
    /// only the containment-checked, MIME-allowlisted reads that `crate::site_root` performs, never
    /// the general document read/write commands. Callers must pass a directory that
    /// `site_root::infer_site_root` produced, so the breadth limits there apply to every grant.
    pub fn grant_site_root(&self, dir: impl AsRef<Path>) -> Result<String, String> {
        let dir = std::fs::canonicalize(dir.as_ref()).map_err(|e| e.to_string())?;
        if !dir.is_dir() {
            return Err("site root is not a directory".into());
        }
        let mut roots = self
            .site_roots
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?;
        // Each grant gets its own token, deliberately NOT deduplicated by directory. Two tabs open
        // on files under the same project would otherwise share one token, and the first tab to
        // close would revoke the second tab's live preview out from under it. The map stays bounded
        // because exactly one grant is minted per open HTML tab.
        let token = mint_unique_token(&roots, "site-")?;
        roots.insert(token.clone(), dir);
        Ok(token)
    }

    /// Resolve a site-root token to its granted directory. Returns `Err` for a token that was never
    /// minted or has since been revoked, so a stale preview URL cannot revive a closed tab's grant.
    pub fn resolve_site_root(&self, token: &str) -> Result<PathBuf, String> {
        self.site_roots
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .get(token)
            .cloned()
            .ok_or_else(|| "unknown or revoked site root token".to_string())
    }

    /// Drop a site-root grant when its tab closes. Idempotent.
    pub fn revoke_site_root(&self, token: &str) -> Result<(), String> {
        self.site_roots
            .lock()
            .map_err(|_| "path broker lock poisoned".to_string())?
            .remove(token);
        Ok(())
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

/// Look up the managed `PathBroker` fresh on every check via the `AppHandle` (cheap: `AppHandle` is a
/// `Clone + 'static` handle, not the broker itself) — lets the watcher's debounce thread hold a
/// `'static` grant-check without needing `PathBroker` to be `Arc`-wrapped by the Tauri state system.
impl crate::watcher::GrantCheck for tauri::AppHandle {
    fn is_granted(&self, canon: &Path) -> bool {
        use tauri::Manager;
        self.try_state::<PathBroker>()
            .map(|broker| broker.is_granted_normalized(canon).unwrap_or(false))
            .unwrap_or(false)
    }
}

#[cfg(test)]
mod tests;
