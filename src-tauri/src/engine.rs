//! Decisions of the app that `viewright-dev --engine` answers for, by name. Nothing here is test code.

pub use crate::commands::file_associations::spec as file_types;
pub use crate::html_devtools::CONTENT_LABEL as PAGE_TOOLS_WINDOW;
pub use crate::legal_host::{service_at as terms_at, shipped as shipped_terms};
pub use crate::preview_protocol::{new_store as preview_store, trust as preview_trust};
pub use crate::saved_tabs::forget_unopenable;
pub use crate::site_root::policy as site_policy;
#[cfg(windows)]
pub use crate::webview2_env::first_paint;

/// Where a link in the main window may go.
pub fn link_policy() -> rightkit_tauri_shell::nav::NavPolicy {
    crate::nav_policy()
}
