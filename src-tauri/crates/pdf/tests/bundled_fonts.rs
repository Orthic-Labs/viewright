//! Installed-safe bundled-font regression guard.
//!
//! Source Serif 4 must stay user-selectable. Its WOFF2 bytes are embedded in `viewright-pdf`, so
//! discovery must work without repository paths or Tauri resource directories.

use viewright_pdf::font::FontCatalog;
use viewright_pdf::model::PdfFontSource;

#[test]
fn bundled_catalog_still_finds_source_serif_4() {
    let entries = FontCatalog::discover().list_entries();

    let bundled: Vec<_> = entries
        .iter()
        .filter(|e| matches!(e.source, PdfFontSource::Bundled))
        .collect();

    assert!(!bundled.is_empty(), "no embedded bundled fonts discovered");

    assert!(
        bundled.iter().any(|e| e.id == "source-serif-4"),
        "Source Serif 4 missing from the bundled font catalog; found ids: {:?}",
        bundled.iter().map(|e| &e.id).collect::<Vec<_>>()
    );
}
