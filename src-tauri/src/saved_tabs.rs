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

#[cfg(test)]
mod tests {
    use super::openable;

    fn tabs(saved: &[(&str, bool)]) -> Vec<(String, bool)> {
        saved
            .iter()
            .map(|(path, active)| (path.to_string(), *active))
            .collect()
    }

    #[test]
    fn a_script_tab_goes_and_the_last_document_left_opens() {
        let saved = tabs(&[("a.md", false), ("b.html", false), ("run.cmd", true)]);
        assert_eq!(openable(&saved), [("a.md", false), ("b.html", true)]);
    }

    #[test]
    fn the_open_document_stays_open_and_the_order_is_kept() {
        let saved = tabs(&[("a.md", true), ("run.cmd", false), ("b.pdf", false)]);
        assert_eq!(openable(&saved), [("a.md", true), ("b.pdf", false)]);
    }

    #[test]
    fn script_tabs_alone_leave_nothing() {
        assert!(openable(&tabs(&[("run.cmd", true)])).is_empty());
    }
}
