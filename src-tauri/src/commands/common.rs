use crate::path_broker::{self, PathBroker};

pub(crate) fn authorize_existing_for_read(
    path: &str,
    broker: &PathBroker,
) -> Result<String, String> {
    let normalized = path_broker::normalize_existing_file(path)?;
    broker.require_granted_normalized(&normalized, "path")?;
    Ok(path_broker::path_to_string(&normalized))
}
