//! ViewRight's PDF editor core: the pure, Tauri-free half of the PDF edit pipeline.
//!
//! Extracted from `src-tauri/src/commands/pdf_{model,inspect,font,compose,save}.rs` so a version
//! bump or a change to app wiring does not recompile ~6,700 lines of PDF logic and its
//! `lopdf`/`fontdb`/`ttf-parser`/`subsetter`/`wuff` dependency graph.
//!
//! This crate must never depend on `tauri`. Every function here takes bytes, paths, or in-memory
//! `lopdf::Document`s and returns typed values; path authorization (`PathBroker`), Tauri `State`
//! extraction, and atomic disk writes stay in the app crate's `commands::pdf_adapter`, which is
//! the only caller of this crate in production.
//!
//! Module map (each preserves the original file's contents, tests included):
//!
//! | module    | was                          |
//! |-----------|------------------------------|
//! | `model`   | `commands/pdf_model.rs`      |
//! | `inspect` | `commands/pdf_inspect.rs`    |
//! | `font`    | `commands/pdf_font.rs`       |
//! | `compose` | `commands/pdf_compose.rs`    |
//! | `save`    | `commands/pdf_save.rs`       |

pub mod compose;
pub mod font;
pub mod inspect;
pub mod model;
pub mod save;
#[cfg(test)]
mod test_fixtures;
