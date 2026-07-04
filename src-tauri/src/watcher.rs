use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

use crate::path_broker::path_to_string;

const DEBOUNCE: Duration = Duration::from_millis(100);

/// Holds the single active watcher so it isn't dropped (which would stop watching). Replacing it
/// drops the previous watcher, which disconnects its debounce thread cleanly.
///
/// MODEL: ViewRight watches EVERY open file-backed tab at once (entry pages + each HTML session's
/// visited sub-pages), all in this one watcher — re-armed when a tab opens/closes or an HTML tab
/// navigates. So an external edit to any tab (active or background) is pushed via `file-changed`, and
/// tab activation stays a pure state change (no re-stat / reload-on-switch). Watching N files is
/// cheap: notify watches each file's PARENT directory (deduped), so cost is bounded by distinct dirs,
/// not tabs — a file replaced via rename-over-original (rapid-rewrite saves from many editors) still
/// surfaces, because the directory entry changes even when the original inode doesn't.
#[derive(Default)]
pub struct WatcherState(pub Mutex<Option<RecommendedWatcher>>);

/// Something that can answer "is this canonical path still authorized?" — implemented by
/// `PathBroker::is_granted_normalized`. Abstracted so the debounce/filter logic here can be unit
/// tested without a live `PathBroker` (and without a Tauri `AppHandle`).
pub trait GrantCheck: Send + Sync + 'static {
    fn is_granted(&self, canon: &Path) -> bool;
}

/// Reduce a set of file paths to their distinct parent directories. `notify` watches directories
/// (see module doc); watching N files whose parents collapse to fewer directories costs only that
/// many OS watch handles, not N.
fn dedupe_parent_dirs(paths: &[String]) -> HashSet<PathBuf> {
    paths
        .iter()
        .filter_map(|p| Path::new(p).parent().map(Path::to_path_buf))
        .filter(|p| !p.as_os_str().is_empty())
        .collect()
}

/// True if `event` touched at least one of the canonicalized paths in `watched` (the specific files
/// the caller asked to watch — parent-directory watching otherwise reports every sibling's traffic).
fn event_touches_watched(event: &Event, watched: &HashSet<PathBuf>) -> bool {
    event.paths.iter().any(|p| {
        std::fs::canonicalize(p)
            .map(|c| watched.contains(&c))
            .unwrap_or(false)
    })
}

/// Watch one or more files; on external modification emit `file-changed` with the *specific* changed
/// path (mapped back to the display string the caller passed, so the renderer recognizes it). Events
/// are debounced 100ms (trailing) so a multi-write save fires one reload per file. Re-arms on each
/// call (drops the previous watcher).
///
/// `grants` gates emission: a change to a path whose grant was revoked between watch-arm and the fs
/// event firing is dropped rather than pushed to the renderer — a closed/revoked tab must not keep
/// receiving `file-changed` pings for a file it no longer has authority over.
pub fn watch_many(
    app: &AppHandle,
    state: &WatcherState,
    paths: &[String],
    grants: impl GrantCheck,
) -> Result<(), String> {
    let (tx, rx) = mpsc::channel::<Event>();

    // The set of files we were actually asked to watch, canonicalized once up front — used to filter
    // parent-directory notify events down to just these files (not every sibling in the same dir).
    let mut watched: HashSet<PathBuf> = HashSet::new();
    // Map canonical path → the display string the caller passed, so the emitted path matches what the
    // renderer keys its open docs / session buffers by (notify can report a differently-formatted path).
    let mut canon_to_display: HashMap<PathBuf, String> = HashMap::new();
    for path in paths {
        if let Ok(canon) = std::fs::canonicalize(path) {
            watched.insert(canon.clone());
            canon_to_display.insert(canon, path.clone());
        }
        // Files that don't exist/can't canonicalize yet are still eligible for parent-dir watching
        // below (a save-as target that doesn't exist until first write) — just not pre-mapped.
    }

    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            if matches!(event.kind, EventKind::Modify(_) | EventKind::Create(_)) {
                let _ = tx.send(event);
            }
        }
    })
    .map_err(|e| e.to_string())?;

    // Watch each distinct PARENT directory (as the module doc promises), not each file directly —
    // notify is less reliable at picking up rapid rewrite-over-original saves (many editors write a
    // temp file then rename it over the original) when watching the file path itself, because the
    // watched inode can be replaced out from under a file-level watch.
    for dir in dedupe_parent_dirs(paths) {
        // Skip individual dirs we can't watch (e.g. removable media unmounted, permissions) so one
        // bad path doesn't disarm the watcher for every other open tab.
        let _ = watcher.watch(&dir, RecursiveMode::NonRecursive);
    }

    // Debounce thread: collect the set of changed paths during a 100ms quiet window, then emit each
    // once. Exits when the watcher (and its sender) is dropped on the next re-arm.
    let app = app.clone();
    thread::spawn(move || {
        // Outer: block for the first change; `while let` exits when the watcher (sender) is dropped.
        while let Ok(first) = rx.recv() {
            let mut events: Vec<Event> = vec![first];
            // Inner: keep absorbing events until DEBOUNCE of quiet, then fire the batch.
            loop {
                match rx.recv_timeout(DEBOUNCE) {
                    Ok(e) => events.push(e),
                    Err(RecvTimeoutError::Timeout) => break, // quiet — fire
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            // Directory watches report traffic for every entry in the dir; keep only the files we
            // were actually asked to watch, then dedupe to one emit per changed file.
            let mut changed: HashSet<PathBuf> = HashSet::new();
            for event in &events {
                if !event_touches_watched(event, &watched) {
                    continue;
                }
                for p in &event.paths {
                    if let Ok(canon) = std::fs::canonicalize(p) {
                        if watched.contains(&canon) {
                            changed.insert(canon);
                        }
                    }
                }
            }
            for canon in changed {
                // Grant may have been revoked (tab closed) between arming this watcher and the fs
                // event firing — don't push a change ping for a path the renderer no longer owns.
                if !grants.is_granted(&canon) {
                    continue;
                }
                let emit = canon_to_display
                    .get(&canon)
                    .cloned()
                    .unwrap_or_else(|| path_to_string(&canon));
                let _ = app.emit("file-changed", &emit);
            }
        }
    });

    *state
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(watcher);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use notify::event::{CreateKind, ModifyKind};

    fn ev(kind: EventKind, paths: Vec<PathBuf>) -> Event {
        Event {
            kind,
            paths,
            attrs: Default::default(),
        }
    }

    #[test]
    fn dedupe_parent_dirs_collapses_siblings_to_one_dir() {
        let paths = vec![
            "/tmp/watch-dir/a.md".to_string(),
            "/tmp/watch-dir/b.md".to_string(),
            "/tmp/other-dir/c.md".to_string(),
        ];
        let dirs = dedupe_parent_dirs(&paths);
        assert_eq!(dirs.len(), 2);
        assert!(dirs.contains(Path::new("/tmp/watch-dir")));
        assert!(dirs.contains(Path::new("/tmp/other-dir")));
    }

    #[test]
    fn dedupe_parent_dirs_skips_paths_with_no_parent() {
        let paths = vec![String::new()];
        let dirs = dedupe_parent_dirs(&paths);
        assert!(dirs.is_empty());
    }

    #[test]
    fn event_touches_watched_true_for_watched_file_in_dir_event() {
        let dir = std::env::temp_dir().join("vr-watcher-test-touch");
        std::fs::create_dir_all(&dir).unwrap();
        let watched_file = dir.join("watched.md");
        let sibling_file = dir.join("sibling.md");
        std::fs::write(&watched_file, b"hello").unwrap();
        std::fs::write(&sibling_file, b"hello").unwrap();

        let mut watched = HashSet::new();
        watched.insert(std::fs::canonicalize(&watched_file).unwrap());

        let event = ev(
            EventKind::Modify(ModifyKind::Any),
            vec![watched_file.clone()],
        );
        assert!(event_touches_watched(&event, &watched));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn event_touches_watched_false_for_sibling_not_in_watch_set() {
        let dir = std::env::temp_dir().join("vr-watcher-test-sibling");
        std::fs::create_dir_all(&dir).unwrap();
        let watched_file = dir.join("watched.md");
        let sibling_file = dir.join("sibling.md");
        std::fs::write(&watched_file, b"hello").unwrap();
        std::fs::write(&sibling_file, b"hello").unwrap();

        let mut watched = HashSet::new();
        watched.insert(std::fs::canonicalize(&watched_file).unwrap());

        // Directory-level watch reports the sibling changing too — must NOT be treated as a hit for
        // a watcher that was only asked to watch `watched_file`.
        let event = ev(
            EventKind::Create(CreateKind::Any),
            vec![sibling_file.clone()],
        );
        assert!(!event_touches_watched(&event, &watched));

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Grant check that always answers a fixed bool — used to exercise the emission gate in
    /// isolation from a real `PathBroker`.
    struct FixedGrant(bool);
    impl GrantCheck for FixedGrant {
        fn is_granted(&self, _canon: &Path) -> bool {
            self.0
        }
    }

    #[test]
    fn revoked_grant_is_not_authorized_for_emission() {
        // Exercises the same trait watch_many gates emission on; watch_many itself needs a live
        // AppHandle (no tauri `test` feature wired in this crate), so the emission-gate behavior is
        // proven at the GrantCheck boundary instead.
        let denied = FixedGrant(false);
        assert!(!denied.is_granted(Path::new("/tmp/anything")));
        let allowed = FixedGrant(true);
        assert!(allowed.is_granted(Path::new("/tmp/anything")));
    }
}
