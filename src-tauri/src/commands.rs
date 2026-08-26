mod apple_script;
mod clipboard;
mod common;
mod dialogs;
mod document_io;
mod external;
mod html_assets;
mod library;
mod license;
mod mac_associations;
mod markdown_index;
mod markdown_resources;
// Existing-text PDF editing (`edit_pdf_text`): locates and rewrites Tj/TJ text-show operators via
// `lopdf`. Not yet wired to the frontend (src/documents/**) — that is a separate lane.
mod pdf_text_edit;
mod print;
mod print_preview;
mod settings;
mod system_fonts;

pub use clipboard::*;
pub use dialogs::*;
pub use document_io::*;
pub use external::*;
pub use html_assets::*;
pub use library::*;
pub use license::*;
pub use mac_associations::*;
pub use markdown_index::*;
pub use markdown_resources::*;
pub use pdf_text_edit::*;
pub use print::*;
pub use print_preview::*;
pub use settings::*;
pub use system_fonts::*;
