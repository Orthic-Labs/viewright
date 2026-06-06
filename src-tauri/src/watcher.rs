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
/// MODEL (active-context, by design): ViewRight watches exactly one *context* at a time — re-armed
/// on each tab activation / HTML in-tab navigation. For most formats that context is a single file;
/// for an HTML site session it's the whole set the tab has visited (entry + sub-pages), so editing a
/// sub-page in another program still prompts. Switching tabs re-arms on the new context and stops
/// watching the previous one, keeping the watcher cost bounded regardless of how many tabs are open.
#[derive(Default)]
pub struct WatcherState(pub Mutex<Option<RecommendedWatcher>>);

/// Watch one or more files; on external modification emit `file-changed` with the *specific* changed
/// path (mapped back to the display string the caller passed, so the renderer recognizes it). Events
/// are debounced 100ms (trailing) so a multi-write save fires one reload per file. Re-arms on each
/// call (drops the previous watcher).
pub fn watch_many(app: &AppHandle, state: &WatcherState, paths: &[String]) -> Result<(), String> {
    let (tx, rx) = mpsc::channel::<PathBuf>();

    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            if matches!(event.kind, EventKind::Modify(_) | EventKind::Create(_)) {
                for p in event.paths {
                    let _ = tx.send(p);
                }
            }
        }
    })
    .map_err(|e| e.to_string())?;

    // Map canonical path → the display string the caller passed, so the emitted path matches what the
    // renderer keys its open docs / session buffers by (notify can report a differently-formatted path).
    let mut canon_to_display: HashMap<PathBuf, String> = HashMap::new();
    for path in paths {
        watcher
            .watch(Path::new(path), RecursiveMode::NonRecursive)
            .map_err(|e| e.to_string())?;
        if let Ok(canon) = std::fs::canonicalize(path) {
            canon_to_display.insert(canon, path.clone());
        }
    }

    // Debounce thread: collect the set of changed paths during a 100ms quiet window, then emit each
    // once. Exits when the watcher (and its sender) is dropped on the next re-arm.
    let app = app.clone();
    thread::spawn(move || {
        // Outer: block for the first change; `while let` exits when the watcher (sender) is dropped.
        while let Ok(first) = rx.recv() {
            let mut changed: HashSet<PathBuf> = HashSet::new();
            changed.insert(first);
            // Inner: keep absorbing changes until DEBOUNCE of quiet, then fire the batch.
            loop {
                match rx.recv_timeout(DEBOUNCE) {
                    Ok(p) => {
                        changed.insert(p);
                    }
                    Err(RecvTimeoutError::Timeout) => break, // quiet — fire
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            for p in changed {
                let emit = std::fs::canonicalize(&p)
                    .ok()
                    .and_then(|c| canon_to_display.get(&c).cloned())
                    .unwrap_or_else(|| path_to_string(&p));
                let _ = app.emit("file-changed", &emit);
            }
        }
    });

    *state.0.lock().unwrap() = Some(watcher);
    Ok(())
}
