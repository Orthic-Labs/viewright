use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use rightkit_file_watch::{
    DirWatchSet, EventFilter, FileChangeKind, FileSetWatcher, WatchEventKind, WatchOptions,
};
use tauri::{AppHandle, Emitter, Manager};

use crate::path_broker::{path_to_string, PathBroker};

const DEBOUNCE: Duration = Duration::from_millis(100);

/// Upper bound on how long a continuous write storm may defer a flush. ViewRight's document
/// watcher has always been trailing-quiet only (one reload after the writes stop), so the cap is
/// set far beyond any real save.
const STORM_CAP: Duration = Duration::from_secs(60 * 60);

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
/// drops the previous watcher, which stops its debounce thread.
///
/// MODEL: ViewRight watches EVERY open file-backed tab at once (entry pages + each HTML session's
/// visited sub-pages), all in this one watcher — re-armed when a tab opens/closes or an HTML tab
/// navigates. So an external edit to any tab (active or background) is pushed via `file-changed`, and
/// tab activation stays a pure state change (no re-stat / reload-on-switch). Watching N files is
/// cheap: `rightkit-file-watch` watches each file's PARENT directory (deduped), so cost is bounded by
/// distinct dirs, not tabs — a file replaced via rename-over-original (rapid-rewrite saves from many
/// editors) still surfaces, because the directory entry changes even when the original inode doesn't.
#[derive(Default)]
pub struct WatcherState(pub Mutex<Option<FileSetWatcher>>);

/// Watch one or more files; on external modification emit `file-changed` with the *specific* changed
/// path (the display string the caller passed, so the renderer recognizes it). Events are debounced
/// 100ms (trailing) so a multi-write save fires one reload per file. Re-arms on each call (drops the
/// previous watcher). Debounce, parent-directory arming and per-file filtering are `rightkit-file-watch`'s
/// `FileSetWatcher`.
///
/// Emission is gated on the managed `PathBroker`: a change to a path whose grant was revoked between
/// watch-arm and the fs event firing is dropped rather than pushed to the renderer — a closed/revoked
/// tab must not keep receiving `file-changed` pings for a file it no longer has authority over.
pub fn watch_many(app: &AppHandle, state: &WatcherState, paths: &[String]) -> Result<(), String> {
    // Directories that can't be watched (removable media unmounted, permissions) are skipped by the
    // watcher; when none of them is even present there is nothing to arm, which is not an error.
    let any_parent = paths
        .iter()
        .filter_map(|p| Path::new(p).parent())
        .any(Path::is_dir);
    if !any_parent {
        replace_watcher(state, None);
        return Ok(());
    }

    let targets: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
    let grants = {
        let app = app.clone();
        // Look the broker up fresh on every check so a revocation after arming is honoured.
        move |canonical: &Path| {
            app.try_state::<PathBroker>()
                .map(|broker| broker.is_granted_normalized(canonical).unwrap_or(false))
                .unwrap_or(false)
        }
    };
    let emitter = app.clone();
    let watcher = FileSetWatcher::watch(&targets, DEBOUNCE, STORM_CAP, grants, move |changes| {
        for change in changes {
            // A deleted file has never produced `file-changed`; only content arriving does.
            if change.kind == FileChangeKind::Changed {
                let _ = emitter.emit("file-changed", change.path.to_string_lossy());
            }
        }
    })
    .map_err(|e| e.to_string())?;

    replace_watcher(state, Some(watcher));
    Ok(())
}

/// Swap in the new watcher, then drop the previous one outside the lock (dropping joins its
/// debounce thread). Arming before the swap leaves no window in which nothing is watching.
fn replace_watcher(state: &WatcherState, next: Option<FileSetWatcher>) {
    let previous = {
        let mut guard = state
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        std::mem::replace(&mut *guard, next)
    };
    drop(previous);
}

struct ExplorerWatchMap {
    watches: DirWatchSet,
    // Preserve display-key lookup after deletion, including Windows paths whose display
    // spelling strips the canonical \\?\ prefix and whose parents no longer resolve.
    keys: HashMap<String, PathBuf>,
}

fn explorer_dir_watch_set() -> DirWatchSet {
    DirWatchSet::with_options(
        EXPLORER_WATCH_CAP,
        false,
        WatchOptions {
            filter: EventFilter::new([
                WatchEventKind::Create,
                WatchEventKind::Modify,
                WatchEventKind::Delete,
                WatchEventKind::Rename,
            ]),
            quiet: EXPLORER_DEBOUNCE,
            max_wait: None,
            tolerate_arm_failures: false,
            discard_on_disconnect: true,
            reconcile: false,
            coalesce: true,
        },
    )
}

impl Default for ExplorerWatchMap {
    fn default() -> Self {
        Self {
            watches: explorer_dir_watch_set(),
            keys: HashMap::new(),
        }
    }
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

/// Watch `canon_dir` (canonicalized by the caller) non-recursively; each non-empty net
/// batch emits `explorer:changed` with `{"dir": display_dir}` — the exact string the renderer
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
    let app = app.clone();
    let dir = display_dir.to_string();
    let result = guard.watches.watch(canon_dir, move |batch| {
        if !batch.is_empty() {
            let _ = app.emit(
                "explorer:changed",
                serde_json::json!({ "dir": dir.as_str() }),
            );
        }
    });
    // Pruning and eviction happen before arming, even if registration fails.
    let ExplorerWatchMap { watches, keys } = &mut *guard;
    keys.retain(|_, dir| watches.is_watching(dir));
    result.map_err(|error| error.to_string())?;
    keys.entry(key).or_insert_with(|| canon_dir.to_path_buf());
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
        if let Some(dir) = guard.keys.remove(key) {
            guard.watches.unwatch(&dir);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Instant;

    fn scratch(name: &str) -> PathBuf {
        let dir = crate::app_paths::test_root().join("watcher").join(name);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::canonicalize(&dir).unwrap()
    }

    /// Atomic save as other editors do it: write a sibling temp file, rename over the target.
    fn atomic_write(target: &Path, bytes: &[u8]) {
        let tmp = target.with_extension("tmp-editor");
        std::fs::write(&tmp, bytes).unwrap();
        std::fs::rename(&tmp, target).unwrap();
    }

    #[test]
    fn explorer_parent_watch_reports_sibling_create_and_rename() {
        let dir = scratch("explorer-parent");
        let set = explorer_dir_watch_set();
        let (tx, rx) = mpsc::channel();
        set.watch(&dir, move |batch| {
            let _ = tx.send(batch);
        })
        .unwrap();

        std::fs::write(dir.join("sibling.md"), b"a").unwrap();
        let batch = rx.recv_timeout(Duration::from_secs(10)).expect("create batch");
        assert!(!batch.is_empty(), "sibling create must produce a batch");

        std::fs::rename(dir.join("sibling.md"), dir.join("renamed.md")).unwrap();
        let batch = rx.recv_timeout(Duration::from_secs(10)).expect("rename batch");
        assert!(!batch.is_empty(), "sibling rename must produce a batch");
    }

    /// Wait until a `Changed` event for `target` arrives.
    fn wait_changed(rx: &mpsc::Receiver<FileChange>, target: &Path) -> bool {
        let deadline = Instant::now() + Duration::from_secs(10);
        while let Some(left) = deadline.checked_duration_since(Instant::now()) {
            match rx.recv_timeout(left) {
                Ok(c) if c.kind == FileChangeKind::Changed && c.path == target => return true,
                Ok(_) => {}
                Err(_) => return false,
            }
        }
        false
    }

    #[test]
    fn document_watch_surfaces_atomic_rename_and_two_writer_race() {
        let dir = scratch("two-writer");
        let target = dir.join("doc.md");
        std::fs::write(&target, b"v0").unwrap();
        let (tx, rx) = mpsc::channel::<FileChange>();
        let _watcher = FileSetWatcher::watch(
            &[target.clone()],
            Duration::from_millis(50),
            Duration::from_secs(5),
            |_: &Path| true,
            move |changes| {
                for c in changes {
                    let _ = tx.send(c);
                }
            },
        )
        .unwrap();

        // Another editor replaces the file by rename-over-original.
        atomic_write(&target, b"external-1");
        assert!(wait_changed(&rx, &target), "atomic-rename save must surface");

        // Two writers: our own save, then an external write inside the app's 500 ms echo window.
        // The Rust layer must deliver an event for the external write; it suppresses nothing.
        std::fs::write(&target, b"ours").unwrap();
        assert!(wait_changed(&rx, &target), "own save echo");
        atomic_write(&target, b"external-2");
        assert!(
            wait_changed(&rx, &target),
            "external write right after our save must still be delivered"
        );
        assert_eq!(std::fs::read(&target).unwrap(), b"external-2");
    }
}
