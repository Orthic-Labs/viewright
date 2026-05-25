use std::path::Path;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

const DEBOUNCE: Duration = Duration::from_millis(100);

/// Holds the single active file watcher so it isn't dropped (which would stop watching).
/// Replacing it drops the previous watcher, which disconnects its debounce thread cleanly.
///
/// MODEL (active-file-only, by design): ViewRight watches exactly one file at a time — the one
/// activated most recently. Switching tabs re-arms the watcher on the new file and stops watching
/// the previous one, so a background tab whose file changes on disk won't prompt until you return
/// to it. This keeps the watcher cost flat regardless of how many tabs are open. Multi-file
/// watching would need a Map<path, watcher> here and per-path emit routing.
#[derive(Default)]
pub struct WatcherState(pub Mutex<Option<RecommendedWatcher>>);

/// Watch one file; on external modification, emit `file-changed` with the path to the webview.
/// Events are debounced 100ms (trailing) so a multi-write save fires exactly one reload.
/// Re-arms on each call (ViewRight watches the file currently open).
pub fn watch(app: &AppHandle, state: &WatcherState, path: &str) -> Result<(), String> {
    let (tx, rx) = mpsc::channel::<()>();

    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            if matches!(event.kind, EventKind::Modify(_) | EventKind::Create(_)) {
                let _ = tx.send(());
            }
        }
    })
    .map_err(|e| e.to_string())?;

    watcher
        .watch(Path::new(path), RecursiveMode::NonRecursive)
        .map_err(|e| e.to_string())?;

    // Debounce thread: wake on the first event, then wait for a 100ms quiet window before
    // emitting once. Exits when the watcher (and its sender) is dropped on the next open.
    let app = app.clone();
    let watched = path.to_string();
    thread::spawn(move || loop {
        if rx.recv().is_err() {
            break; // watcher dropped → done
        }
        loop {
            match rx.recv_timeout(DEBOUNCE) {
                Ok(()) => continue,                      // more writes — keep waiting
                Err(RecvTimeoutError::Timeout) => break, // quiet — fire
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
        let _ = app.emit("file-changed", &watched);
    });

    *state.0.lock().unwrap() = Some(watcher);
    Ok(())
}
