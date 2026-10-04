mod apple_script;
mod clipboard;
pub(crate) mod common;
mod dialogs;
mod document_io;
mod explorer;
mod external;
mod html_assets;
mod library;
mod license;
mod mac_associations;
mod markdown_index;
mod markdown_resources;
mod ocr;
// PDF-editor Tauri adapters. All PDF logic lives in the `viewright-pdf` crate
// (src-tauri/crates/pdf); this module only does PathBroker authorization, State extraction,
// and the atomic write. See docs/PDF-EDITOR-NOW.md and docs/PDF-EDITOR-DISPATCH.md.
mod pdf_adapter;
mod print;
mod print_preview;
mod settings;
mod system_fonts;

pub use clipboard::*;
pub use dialogs::*;
pub use document_io::*;
pub use explorer::*;
pub use external::*;
pub use html_assets::*;
pub use library::*;
pub use license::*;
pub use mac_associations::*;
pub use markdown_index::*;
pub use markdown_resources::*;
pub use ocr::*;
pub use pdf_adapter::*;
pub use print::*;
pub use print_preview::*;
pub use settings::*;
pub use system_fonts::*;
