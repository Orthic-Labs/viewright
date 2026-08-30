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
mod ocr;
// Shared PDF-editor wire/model types (Dispatch A, lane A1) — see docs/PDF-EDITOR-NOW.md §5.1/§5.2/
// §7.2/§11 and docs/PDF-EDITOR-DISPATCH.md. No #[tauri::command]s live here; later dispatches
// (pdf_inspect, pdf_font, pdf_compose, pdf_save) build on these types.
#[cfg(test)]
mod corpus_qa;
mod pdf_compose;
mod pdf_font;
mod pdf_inspect;
mod pdf_model;
mod pdf_save;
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
pub use ocr::*;
pub use pdf_compose::*;
pub use pdf_font::*;
pub use pdf_inspect::*;
pub use pdf_save::*;
pub use print::*;
pub use print_preview::*;
pub use settings::*;
pub use system_fonts::*;
