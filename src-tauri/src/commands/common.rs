use crate::path_broker::{self, PathBroker};

pub(crate) fn path_string(path: &std::path::Path) -> String {
    path_broker::path_to_string(path)
}

pub(crate) fn authorize_existing_for_read(
    path: &str,
    broker: &PathBroker,
) -> Result<String, String> {
    let normalized = path_broker::normalize_existing_file(path)?;
    if broker.is_granted_normalized(&normalized)? {
        return Ok(path_string(&normalized));
    }
    Err("path is not authorized; open it through ViewRight first".into())
}
