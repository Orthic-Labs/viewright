use serde::Serialize;

/// Whether this session fell back to the in-memory database (see `persistence::persistence_degraded`).
#[derive(Serialize)]
pub struct PersistenceStatus {
    pub degraded: bool,
}

#[tauri::command]
pub fn persistence_status() -> PersistenceStatus {
    PersistenceStatus {
        degraded: crate::persistence::persistence_degraded(),
    }
}
