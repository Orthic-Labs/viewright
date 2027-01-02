//! The tabs saved by an earlier version, checked before the page restores them.

use rightkit_docs::files::is_openable_format;
use rightkit_document_workspace::Db;

/// Forget saved tabs of a file type this version no longer opens. The page would otherwise try each one at
/// every start and show an error for it.
pub fn forget_unopenable(db: &Db) -> Result<(), String> {
    let saved = db.load_session().map_err(|error| error.to_string())?;
    let kept = openable(&saved);
    if kept.len() == saved.len() {
        return Ok(());
    }
    db.save_session(&kept).map_err(|error| error.to_string())
}

/// The tabs that still open, in their order. If the open tab went, the last one left takes its place.
fn openable(saved: &[(String, bool)]) -> Vec<(&str, bool)> {
    let mut kept: Vec<(&str, bool)> = saved
        .iter()
        .filter(|(path, _)| is_openable_format(path))
        .map(|(path, active)| (path.as_str(), *active))
        .collect();
    if !kept.iter().any(|(_, active)| *active) {
        if let Some(last) = kept.last_mut() {
            last.1 = true;
        }
    }
    kept
}
