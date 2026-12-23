use std::sync::OnceLock;

use rightkit_tauri_shell::site::{self, SitePolicy};
use tauri::State;

use crate::path_broker::{self, PathBroker};
use rightkit_docs::files as documents;
use rightkit_document_workspace::inline_assets::{self, InlineAsset};
use rightkit_document_workspace::{broker_error, WorkspaceError as ViewRightError};

#[derive(serde::Serialize)]
pub struct SiteRootGrant {
    token: String,
    root: String,
    #[serde(rename = "markerFound")]
    marker_found: bool,
}
/// Containment policy shared with the site protocol: the upstream credential deny list plus the
/// dotfiles `is_safe_relative_document_link` already refused.
fn asset_policy() -> &'static SitePolicy {
    static POLICY: OnceLock<SitePolicy> = OnceLock::new();
    POLICY.get_or_init(|| {
        SitePolicy::default()
            .deny(".gitignore")
            .deny(".gitattributes")
            .deny(".editorconfig")
    })
}

/// Shared site containment for a relative reference, `..` folded below `containment_dir`.
fn resolve_contained_asset(
    base_dir: &std::path::Path,
    rel: &str,
    containment_dir: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    site::resolve_relative_in_root(containment_dir, base_dir, rel, asset_policy())
        .map_err(|e| e.message().to_string())
}

/// Authorize a relative link/script/asset reference: confirm the doc is broker-granted and
/// return the (base_dir, root_dir) pair used by the per-kind resolvers.
fn authorize_relative_doc(
    doc_path: &str,
    root_path: Option<&str>,
    site_token: Option<&str>,
    broker: &PathBroker,
) -> Result<(std::path::PathBuf, std::path::PathBuf), ViewRightError> {
    site::authorize_relative_document(
        broker.upstream(),
        "ViewRight",
        doc_path,
        root_path,
        site_token,
    )
    .map_err(|e| broker_error(e.message().to_string()))
}

/// The open document `doc_path` names. The broker refuses a network path that is not open by its
/// text, before anything looks at it and so contacts its server.
fn granted_document(
    broker: &PathBroker,
    doc_path: &str,
) -> Result<std::path::PathBuf, ViewRightError> {
    broker
        .require_existing_file(doc_path)
        .map(std::path::PathBuf::from)
        .map_err(broker_error)
}

/// Infer and grant this tab's site root, returning an opaque token plus the granted directory for
/// display. Called once when an HTML tab opens; the token backs both `viewright-site://` URLs and
/// the widened containment used by the relative-read commands below.
#[tauri::command]
pub fn grant_site_root(
    doc_path: String,
    broker: State<PathBroker>,
) -> Result<SiteRootGrant, ViewRightError> {
    let html = granted_document(&broker, &doc_path)?;
    let (root, marker_found) = crate::site_root::infer_site_root(&html)
        .ok_or_else(|| ViewRightError::FileNotFound("document has no parent directory".into()))?;
    let token = broker.grant_site_root(&root).map_err(broker_error)?;
    Ok(SiteRootGrant {
        token,
        root: path_broker::path_to_string(&root),
        marker_found,
    })
}

/// Grant a user-chosen directory as this document's site root. Shared by `choose_site_root` after
/// the native picker returns; refuses any directory that does not contain the (already brokered)
/// document, so the grant can never cover folders unrelated to the open file.
pub(crate) fn grant_chosen_site_root(
    broker: &PathBroker,
    doc_path: &str,
    chosen: &std::path::Path,
) -> Result<SiteRootGrant, ViewRightError> {
    let html = granted_document(broker, doc_path)?;
    // The document rule keeps the picker from widening access to unrelated folders.
    let root = site::validate_site_root_for_document(chosen, &html)
        .map_err(|e| ViewRightError::BrokerDenied(e.message().to_string()))?;
    let token = broker.grant_site_root(&root).map_err(broker_error)?;
    Ok(SiteRootGrant {
        token,
        root: path_broker::path_to_string(&root),
        marker_found: true,
    })
}

/// Release a site-root grant when its tab closes. Best-effort and idempotent.
#[tauri::command]
pub fn revoke_site_root(token: String, broker: State<PathBroker>) -> Result<(), ViewRightError> {
    broker.revoke_site_root(&token).map_err(broker_error)
}

pub(crate) fn is_safe_relative_document_link(path: &std::path::Path) -> bool {
    site::is_safe_document_link(path, asset_policy(), documents::is_openable_format)
}

#[tauri::command]
pub fn grant_relative_file(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    site_token: Option<String>,
    broker: State<PathBroker>,
) -> Result<String, ViewRightError> {
    let (base_dir, root_dir) = authorize_relative_doc(
        &doc_path,
        root_path.as_deref(),
        site_token.as_deref(),
        &broker,
    )?;
    let target = site::resolve_link_in_root(&root_dir, &base_dir, &rel, asset_policy())
        .map_err(|e| broker_error(e.message().to_string()))?;
    if !is_safe_relative_document_link(&target) {
        return Err(ViewRightError::UnsupportedFormat(
            "linked file type is not openable in ViewRight".into(),
        ));
    }
    broker.grant_normalized(target).map_err(broker_error)
}

#[tauri::command]
pub async fn read_relative_asset(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    site_token: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<InlineAsset, ViewRightError> {
    let (base_dir, root_dir) = authorize_relative_doc(
        &doc_path,
        root_path.as_deref(),
        site_token.as_deref(),
        &broker,
    )?;
    // Authorization above is a cheap broker/path check; the resolve (canonicalize) + capped read
    // is the heavy part and runs off the IPC thread.
    tauri::async_runtime::spawn_blocking(move || {
        let target = resolve_contained_asset(&base_dir, &rel, &root_dir).map_err(broker_error)?;
        inline_assets::read_inline_asset(&target)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[tauri::command]
pub async fn read_relative_script(
    doc_path: String,
    rel: String,
    root_path: Option<String>,
    site_token: Option<String>,
    broker: State<'_, PathBroker>,
) -> Result<String, ViewRightError> {
    let (base_dir, root_dir) = authorize_relative_doc(
        &doc_path,
        root_path.as_deref(),
        site_token.as_deref(),
        &broker,
    )?;
    // Same split as read_relative_asset: authorization stays on the caller, resolve + read moves
    // off the IPC thread.
    tauri::async_runtime::spawn_blocking(move || {
        let target = resolve_contained_asset(&base_dir, &rel, &root_dir).map_err(broker_error)?;
        inline_assets::read_inline_script(&target)
    })
    .await
    .map_err(|e| ViewRightError::Other(e.to_string()))?
}

#[cfg(test)]
mod network_tests {
    use super::*;

    #[test]
    fn an_unopened_network_document_is_refused_before_the_disk_is_asked() {
        let broker = PathBroker::shared(Default::default());
        for path in [r"\\server\share\a.html", "//server/share/a.html"] {
            let refused = granted_document(&broker, path);
            assert!(
                matches!(refused, Err(ViewRightError::BrokerDenied(_))),
                "{path}"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;
    use std::sync::Arc;

    #[test]
    fn a_chosen_site_root_must_hold_the_open_document() {
        let started = std::time::SystemTime::UNIX_EPOCH
            .elapsed()
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("viewright-chosen-root-{started}"));
        std::fs::create_dir_all(dir.join("site")).unwrap();
        std::fs::create_dir_all(dir.join("other")).unwrap();
        let root = std::fs::canonicalize(&dir).unwrap();
        let site = root.join("site");
        let doc = site.join("a.html");
        std::fs::write(&doc, b"x").unwrap();
        let doc_path = doc.to_string_lossy().to_string();
        let broker = PathBroker::shared(Arc::new(
            rightkit_tauri_shell::broker::PathBroker::with_app_name("ViewRight"),
        ));

        assert!(
            grant_chosen_site_root(&broker, &doc_path, &site).is_err(),
            "a document that is not open grants nothing"
        );
        broker.grant_existing_file_path(&doc).unwrap();

        for chosen in [&site, &root] {
            let granted = grant_chosen_site_root(&broker, &doc_path, chosen).unwrap();
            assert_eq!(granted.root, path_broker::path_to_string(chosen));
        }
        for refused in [
            root.join("other").as_path(),
            doc.as_path(),
            site.join("missing").as_path(),
            Path::new("/"),
        ] {
            assert!(
                grant_chosen_site_root(&broker, &doc_path, refused).is_err(),
                "{}",
                refused.display()
            );
        }
    }
}
