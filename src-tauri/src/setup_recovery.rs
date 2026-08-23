use serde::Deserialize;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::State;

use crate::path_broker::PathBroker;

const MAX_RECOVERY_BYTES: usize = 256 * 1024 * 1024;

#[derive(Debug, Deserialize)]
struct RecoverySnapshot {
    version: u8,
    documents: Vec<RecoveryEntry>,
}

#[derive(Debug, Deserialize)]
struct RecoveryEntry {
    document: RecoveryDocument,
}

#[derive(Debug, Deserialize)]
struct RecoveryDocument {
    path: String,
}

fn recovery_namespace() -> &'static str {
    if cfg!(debug_assertions) {
        "ViewRightDev"
    } else {
        "ViewRight"
    }
}

fn recovery_path() -> PathBuf {
    std::env::temp_dir()
        .join(recovery_namespace())
        .join("setup-recovery-v1.json")
}

fn validate_snapshot(snapshot: &str) -> Result<RecoverySnapshot, String> {
    if snapshot.len() > MAX_RECOVERY_BYTES {
        return Err("setup recovery is too large".to_string());
    }
    let parsed: RecoverySnapshot =
        serde_json::from_str(snapshot).map_err(|e| format!("invalid setup recovery: {e}"))?;
    if parsed.version != 1 {
        return Err("unsupported setup recovery version".to_string());
    }
    Ok(parsed)
}

fn validate_snapshot_authority(
    snapshot: &RecoverySnapshot,
    broker: &PathBroker,
) -> Result<(), String> {
    for entry in &snapshot.documents {
        if entry.document.path.starts_with("untitled:") {
            continue;
        }
        let normalized = crate::path_broker::normalize_existing_file(&entry.document.path)?;
        if !broker.is_granted_normalized(&normalized)? {
            return Err("setup recovery path is not authorized".to_string());
        }
    }
    Ok(())
}

fn write_recovery(path: &Path, snapshot: &str) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "setup recovery path has no parent".to_string())?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let temporary = path.with_extension("json.new");
    let backup = path.with_extension("json.old");
    let _ = fs::remove_file(&temporary);
    let _ = fs::remove_file(&backup);

    let mut file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&temporary)
        .map_err(|e| e.to_string())?;
    file.write_all(snapshot.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    drop(file);

    if path.exists() {
        fs::rename(path, &backup).map_err(|e| e.to_string())?;
    }
    if let Err(error) = fs::rename(&temporary, path) {
        if backup.exists() {
            let _ = fs::rename(&backup, path);
        }
        return Err(error.to_string());
    }
    let _ = fs::remove_file(backup);
    Ok(())
}

fn remove_recovery(path: &Path) -> Result<(), String> {
    for candidate in [
        path.to_path_buf(),
        path.with_extension("json.new"),
        path.with_extension("json.old"),
    ] {
        match fs::remove_file(candidate) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.to_string()),
        }
    }
    Ok(())
}

#[tauri::command]
pub fn save_setup_recovery(snapshot: String, broker: State<'_, PathBroker>) -> Result<(), String> {
    let parsed = validate_snapshot(&snapshot)?;
    validate_snapshot_authority(&parsed, &broker)?;
    write_recovery(&recovery_path(), &snapshot)
}

#[tauri::command]
pub fn load_setup_recovery(broker: State<'_, PathBroker>) -> Result<Option<String>, String> {
    let path = recovery_path();
    let raw = match fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.to_string()),
    };
    let parsed = validate_snapshot(&raw)?;
    for entry in parsed.documents {
        if !entry.document.path.starts_with("untitled:") {
            let _ = broker.grant_existing_file_path(&entry.document.path);
        }
    }
    Ok(Some(raw))
}

#[tauri::command]
pub fn clear_setup_recovery() -> Result<(), String> {
    remove_recovery(&recovery_path())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_path(name: &str) -> PathBuf {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "viewright-setup-recovery-{name}-{}-{unique}.json",
            std::process::id(),
        ))
    }

    #[test]
    fn writes_replaces_and_removes_recovery_atomically() {
        let path = test_path("lifecycle");
        let first = r#"{"version":1,"documents":[]}"#;
        let second = r#"{"version":1,"documents":[{"document":{"path":"untitled:1"}}]}"#;
        write_recovery(&path, first).unwrap();
        write_recovery(&path, second).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), second);
        remove_recovery(&path).unwrap();
        assert!(!path.exists());
    }

    #[test]
    fn rejects_unknown_recovery_versions() {
        let error = validate_snapshot(r#"{"version":2,"documents":[]}"#).unwrap_err();
        assert_eq!(error, "unsupported setup recovery version");
    }

    #[test]
    fn debug_recovery_uses_isolated_namespace() {
        assert_eq!(recovery_namespace(), "ViewRightDev");
        assert!(recovery_path().ends_with("ViewRightDev/setup-recovery-v1.json"));
    }

    #[test]
    fn rejects_ungranted_file_paths_when_saving_recovery() {
        let path = test_path("ungranted");
        fs::write(&path, b"private").unwrap();
        let snapshot = validate_snapshot(&format!(
            r#"{{"version":1,"documents":[{{"document":{{"path":{}}}}}]}}"#,
            serde_json::to_string(&path.to_string_lossy()).unwrap(),
        ))
        .unwrap();

        let error = validate_snapshot_authority(&snapshot, &PathBroker::default()).unwrap_err();

        assert_eq!(error, "setup recovery path is not authorized");
        let _ = fs::remove_file(path);
    }
}
