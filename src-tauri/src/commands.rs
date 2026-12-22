mod clipboard;
pub(crate) mod common;
mod dialogs;
mod document_io;
mod explorer;
mod external;
pub(crate) mod file_associations;
mod folder_search;
mod html_assets;
mod image_viewer;
mod library;
mod markdown;
mod ocr;
mod persistence_status;
// PDF-editor Tauri adapters. All PDF logic lives in the published `rightkit-pdf` crate;
// this module only does PathBroker authorization, State extraction,
// and the atomic write. See docs/PDF-EDITOR-NOW.md and docs/PDF-EDITOR-DISPATCH.md.
mod pdf_adapter;
mod pdf_tools;
mod print_preview;
mod save_page_as_pdf;
pub(crate) mod settings;
mod system_fonts;

// Every clipboard item is a QA control command, compiled only into qa-native macOS builds.
#[cfg(all(feature = "qa-native", target_os = "macos"))]
pub use clipboard::*;
pub use dialogs::*;
pub use document_io::*;
pub use explorer::*;
pub use external::*;
pub use folder_search::*;
pub use html_assets::*;
pub use image_viewer::*;
pub use library::*;
pub use markdown::*;
pub use ocr::*;
pub use pdf_adapter::*;
pub use pdf_tools::*;
pub use persistence_status::*;
pub use print_preview::*;
pub use save_page_as_pdf::*;
pub use settings::*;
pub use system_fonts::*;
