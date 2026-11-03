use rightkit_document_workspace::WorkspaceError as ViewRightError;
use rightkit_pdf::font::FontCatalog;
use rightkit_pdf::model::PdfFontSource;

/// The first call walks the host font directories (`FontCatalog::shared()` loads them once per
/// process) — filesystem work that must not run on the IPC/UI thread. Later calls hit the warm
/// shared catalog but still run on the blocking pool for symmetry.
#[tauri::command]
pub async fn list_system_fonts() -> Result<Vec<String>, ViewRightError> {
    tauri::async_runtime::spawn_blocking(|| Ok(system_font_families()))
        .await
        .map_err(|e| ViewRightError::Other(e.to_string()))?
}

/// System family names from the RightKit font catalog: deduped case-insensitively, sorted by
/// lowercase name (bundled fonts are excluded; this list is installed system fonts only).
fn system_font_families() -> Vec<String> {
    use std::collections::BTreeMap;
    let mut fonts = BTreeMap::<String, String>::new();
    for entry in FontCatalog::shared().list_entries() {
        if !matches!(entry.source, PdfFontSource::System) {
            continue;
        }
        let family = entry.family.trim();
        if family.is_empty() {
            continue;
        }
        fonts
            .entry(family.to_lowercase())
            .or_insert_with(|| family.to_string());
    }
    fonts.into_values().collect()
}

/// Populate the shared catalog on a background thread so the first real `list_system_fonts` call
/// (from Settings) doesn't pay for the directory walk.
pub fn warm_font_cache() {
    std::thread::spawn(|| {
        let _ = FontCatalog::shared();
    });
}
