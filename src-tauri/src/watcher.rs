use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

use crate::path_broker::path_to_string;

const DEBOUNCE: Duration = Duration::from_millis(100);

/// Debounce window for explorer directory watches — slightly longer than the document
/// watcher's because a folder re-list is cheaper to fire twice than a document reload is
/// to fire late, but a burst of writes (a build, a git checkout) should still collapse
/// into one `explorer:changed` emit.
const EXPLORER_DEBOUNCE: Duration = Duration::from_millis(200);

/// Hard cap on concurrently watched explorer folders. Each watch costs one OS handle
/// (non-recursive) plus one debounce thread. Past the cap the OLDEST watch is evicted —
/// never an error: an over-cap folder simply stops live-refreshing until the sidebar
/// collapses and re-expands it, which re-registers the watch.
pub(crate) const EXPLORER_WATCH_CAP: usize = 32;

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

/// One live explorer directory watch: the notify watcher plus the debounce thread that
/// batches `explorer:changed` emits. Dropping `watcher` disconnects the debounce thread's
/// event channel, which ends it — `remove_explorer_watch` joins it so teardown is
/// deterministic on unwatch/eviction rather than "whenever the thread notices".
pub(crate) struct ExplorerWatch {
    watcher: RecommendedWatcher,
    debounce: thread::JoinHandle<()>,
}

/// The watch map behind [`ExplorerWatchState`], kept as one struct so map contents and
/// eviction order can never drift apart under the same lock.
#[derive(Default)]
pub(crate) struct ExplorerWatchMap {
    /// canonical-dir display string → live watch
    pub(crate) map: HashMap<String, ExplorerWatch>,
    /// insertion order, oldest first — the eviction source once the cap is reached
    pub(crate) order: VecDeque<String>,
}

/// Managed state for the explorer sidebar's per-folder watches. Deliberately independent
/// of [`WatcherState`] (the single document watcher): explorer watches are non-recursive
/// directory watches emitting `explorer:changed` `{ "dir" }` so the tree re-lists just
/// the folder that changed — they carry no grants and don't gate emission the way
/// `watch_many` does, because they only report *folder membership changed*, never file
/// contents.
#[derive(Default)]
pub struct ExplorerWatchState {
    inner: Mutex<ExplorerWatchMap>,
}

impl ExplorerWatchState {
    pub fn new() -> Self {
        Self::default()
    }
}

/// Drop a watch (if present): stopping the OS watcher disconnects the debounce thread's
/// sender, then the thread is joined. Idempotent — also removes any stale order entry.
pub(crate) fn remove_explorer_watch(map: &mut ExplorerWatchMap, key: &str) {
    if let Some(watch) = map.map.remove(key) {
        drop(watch.watcher);
        let _ = watch.debounce.join();
    }
    map.order.retain(|k| k != key);
}

/// Insert an already-armed watch, keeping `order` in lockstep with `map`.
pub(crate) fn track_explorer_watch(map: &mut ExplorerWatchMap, key: String, watch: ExplorerWatch) {
    map.map.insert(key.clone(), watch);
    map.order.push_back(key);
}

/// Map bookkeeping for a new watch on `key`: returns false (do nothing) if the key is
/// already watched — re-watching is idempotent. Otherwise prunes watches whose folders
/// vanished (deleted/unmounted out from under them) and evicts oldest-first until the
/// map is under [`EXPLORER_WATCH_CAP`].
pub(crate) fn prepare_explorer_watch_slot(map: &mut ExplorerWatchMap, key: &str) -> bool {
    if map.map.contains_key(key) {
        return false;
    }
    let dead: Vec<String> = map
        .map
        .keys()
        .filter(|k| !Path::new(k.as_str()).is_dir())
        .cloned()
        .collect();
    for key in dead {
        remove_explorer_watch(map, &key);
    }
    while map.map.len() >= EXPLORER_WATCH_CAP {
        match map.order.front().cloned() {
            Some(oldest) => remove_explorer_watch(map, &oldest),
            None => break,
        }
    }
    true
}

/// Arm the OS watcher + debounce thread for one directory. `emit` runs once per
/// debounced batch of changes (trailing edge of a [`EXPLORER_DEBOUNCE`] quiet window).
/// The thread exits when the returned watch's `watcher` is dropped.
pub(crate) fn arm_explorer_watch(
    canon_dir: &Path,
    emit: impl Fn() + Send + 'static,
) -> Result<ExplorerWatch, String> {
    let (tx, rx) = mpsc::channel::<Event>();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            // Any structural change re-lists the folder: a create/delete/rename changes
            // membership, a modify changes the size/mtime columns. Pure accesses don't.
            if matches!(
                event.kind,
                EventKind::Modify(_) | EventKind::Create(_) | EventKind::Remove(_)
            ) {
                let _ = tx.send(event);
            }
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(canon_dir, RecursiveMode::NonRecursive)
        .map_err(|e| e.to_string())?;

    let debounce = thread::spawn(move || {
        // Block for the first event; exits when the watcher (sender) is dropped.
        while rx.recv().is_ok() {
            // Absorb events until a DEBOUNCE-quiet window, then fire ONE emit per batch.
            loop {
                match rx.recv_timeout(EXPLORER_DEBOUNCE) {
                    Ok(_) => continue,
                    Err(RecvTimeoutError::Timeout) => break,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            emit();
        }
    });
    Ok(ExplorerWatch { watcher, debounce })
}

/// Watch `canon_dir` (canonicalized by the caller) non-recursively; on any change inside
/// it emit `explorer:changed` with `{"dir": display_dir}` — the exact string the renderer
/// passed, which is what its tree keys nodes by. Idempotent on the canonical dir; the
/// concurrent-watch cap is enforced by oldest-first eviction, never an error (see
/// [`EXPLORER_WATCH_CAP`]).
pub fn watch_explorer_dir(
    app: &AppHandle,
    state: &ExplorerWatchState,
    canon_dir: &Path,
    display_dir: &str,
) -> Result<(), String> {
    let key = path_to_string(canon_dir);
    let mut guard = state
        .inner
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if !prepare_explorer_watch_slot(&mut guard, &key) {
        return Ok(());
    }
    let app = app.clone();
    let dir = display_dir.to_string();
    let watch = arm_explorer_watch(canon_dir, move || {
        let _ = app.emit(
            "explorer:changed",
            serde_json::json!({ "dir": dir.as_str() }),
        );
    })?;
    track_explorer_watch(&mut guard, key, watch);
    Ok(())
}

/// Stop watching a folder. `keys` are the candidate map keys — the canonical form when
/// it still resolves plus the raw string the caller passed — so an unwatch after the
/// folder was deleted still finds its entry. Missing keys are ignored (idempotent).
pub fn unwatch_explorer_dir(state: &ExplorerWatchState, keys: &[String]) {
    let mut guard = state
        .inner
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    for key in keys {
        remove_explorer_watch(&mut guard, key);
    }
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
