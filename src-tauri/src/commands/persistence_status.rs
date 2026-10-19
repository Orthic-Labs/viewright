use rightkit_db::Degraded;
use serde::Serialize;
use tauri::State;

/// Whether this session fell back to the in-memory database (`Degraded::in_memory`, managed as
/// the `Option<Degraded>` returned by `Db::open`). A quarantined-and-recreated database still
/// persists, so it does not count.
#[derive(Serialize)]
pub struct PersistenceStatus {
    pub degraded: bool,
}

#[tauri::command]
pub fn persistence_status(state: State<'_, Option<Degraded>>) -> PersistenceStatus {
    PersistenceStatus {
        degraded: state.as_ref().is_some_and(|degraded| degraded.in_memory),
    }
}
