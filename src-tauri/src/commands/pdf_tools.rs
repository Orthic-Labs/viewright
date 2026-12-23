//! Tauri commands for the PDF page organiser, form filling, redaction and the searchable copy.
//!
//! Each prepare command follows `prepare_pdf_save`: the path is authorised through `PathBroker`
//! before any work, the file is read and its digest checked against what the webview edited, the
//! work runs on the blocking pool, and the candidate is staged under a single-use token. Nothing
//! here writes to disk. The write is `commit_pdf_save`, and a split or a redaction is marked
//! new-file-only so its commit can never replace the file it was made from.
//!
//! Every failure is a [`ToolFailure`] with a stable `code` and a plain `message`.

use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::path_broker::PathBroker;

use rightkit_document_workspace::authorize_existing_for_read;

use rightkit_pdf::forms::{FormField, FormOptions};
use rightkit_pdf::host::forms_fill::{self, FormFieldInput, FormFillReport, FormsHostError};
use rightkit_pdf::host::pages::{self, PageEditError, PageEditFailure, PageLayout};
use rightkit_pdf::host::redact_apply::{self, RedactAreaInput};
use rightkit_pdf::host::searchable_layer::{self, SearchablePage, SearchableReport};
use rightkit_pdf::model::{document_sha256, PdfEditError};
use rightkit_pdf::redact::{RedactError, RedactReport};
use rightkit_pdf::save::{
    stage_prepared_save, stage_prepared_save_against_base, PdfSaveTokenStore, PreparedPdfSaveMeta,
};

/// A refusal from one of these commands. `code` is stable; `message` is plain English.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolFailure {
    pub code: String,
    pub message: String,
}

impl From<PdfEditError> for ToolFailure {
    fn from(error: PdfEditError) -> Self {
        ToolFailure {
            code: error.code().to_string(),
            message: error.to_string(),
        }
    }
}

impl From<&PageEditError> for ToolFailure {
    fn from(error: &PageEditError) -> Self {
        let failure = PageEditFailure::from(error);
        ToolFailure {
            code: failure.code.to_string(),
            message: failure.message,
        }
    }
}

impl From<FormsHostError> for ToolFailure {
    fn from(error: FormsHostError) -> Self {
        ToolFailure {
            code: error.code().to_string(),
            message: error.to_string(),
        }
    }
}

impl From<RedactError> for ToolFailure {
    fn from(error: RedactError) -> Self {
        ToolFailure {
            code: error.code().to_string(),
            message: error.to_string(),
        }
    }
}

impl From<rightkit_pdf::host::searchable_layer::SearchableError> for ToolFailure {
    fn from(error: rightkit_pdf::host::searchable_layer::SearchableError) -> Self {
        ToolFailure {
            code: error.code().to_string(),
            message: error.to_string(),
        }
    }
}

/// What the webview receives for a staged save: the token and hash for `commit_pdf_save`, the
/// pages the change touches, and the report for the screen. The candidate bytes stay in the store.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StagedToolSave<R: Serialize> {
    pub token: String,
    pub candidate_sha256: String,
    pub affected_pages: Vec<u32>,
    pub report: R,
}

fn staged<R: Serialize>(meta: PreparedPdfSaveMeta, report: R) -> StagedToolSave<R> {
    StagedToolSave {
        token: meta.token,
        candidate_sha256: meta.candidate_sha256,
        affected_pages: meta.affected_pages,
        report,
    }
}

/// Refuses a source whose bytes no longer hash to what the webview edited.
fn require_current(source: &[u8], expected_source_sha256: &str) -> Result<String, ToolFailure> {
    let actual = document_sha256(source);
    if actual != expected_source_sha256 {
        return Err(PdfEditError::StaleSource.into());
    }
    Ok(actual)
}

fn unreadable() -> ToolFailure {
    PdfEditError::MalformedContent.into()
}

// ---------------------------------------------------------------------------------------------
// Page organiser
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparePageLayoutRequest {
    pub source_path: String,
    pub expected_source_sha256: String,
    pub layout: PageLayout,
    /// PDF to merge in, read through the broker. `None` when the layout has no merge block.
    pub merge_path: Option<String>,
}

/// Applies a page layout (turns, deletions, order, merge) and stages the result.
#[tauri::command]
pub async fn prepare_pdf_page_layout(
    request: PreparePageLayoutRequest,
    broker: State<'_, PathBroker>,
    app: AppHandle,
) -> Result<PreparedPdfSaveMeta, ToolFailure> {
    let read_path = authorize_existing_for_read(&request.source_path, broker.inner())
        .map_err(|_| unreadable())?;
    let merge_path = match request.merge_path.as_deref() {
        Some(path) => {
            Some(authorize_existing_for_read(path, broker.inner()).map_err(|_| unreadable())?)
        }
        None => None,
    };
    let PreparePageLayoutRequest {
        source_path,
        expected_source_sha256,
        layout,
        ..
    } = request;
    tauri::async_runtime::spawn_blocking(move || -> Result<PreparedPdfSaveMeta, ToolFailure> {
        let tokens = app.state::<PdfSaveTokenStore>();
        let source = std::fs::read(&read_path).map_err(|_| unreadable())?;
        let actual = require_current(&source, &expected_source_sha256)?;
        let other = match merge_path {
            Some(path) => Some(std::fs::read(&path).map_err(|_| unreadable())?),
            None => None,
        };
        let candidate = pages::prepare_layout(&source, &layout, other.as_deref())
            .map_err(|error| ToolFailure::from(&error))?;
        let meta = stage_prepared_save(
            &tokens,
            &source_path,
            &expected_source_sha256,
            &actual,
            candidate.bytes,
            candidate.affected_pages,
            Vec::new(),
        )?;
        Ok(meta)
    })
    .await
    .map_err(|_| ToolFailure::from(PdfEditError::VerificationFailed))?
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparePageSplitRequest {
    pub source_path: String,
    pub expected_source_sha256: String,
    /// 1-based pages to copy into the new document, in the order wanted.
    pub pages: Vec<u32>,
}

/// Builds a new document from the selected pages and stages it. The token is restricted to a new
/// file before it is returned, so committing it over the source is refused.
#[tauri::command]
pub async fn prepare_pdf_page_split(
    request: PreparePageSplitRequest,
    broker: State<'_, PathBroker>,
    app: AppHandle,
) -> Result<PreparedPdfSaveMeta, ToolFailure> {
    let read_path = authorize_existing_for_read(&request.source_path, broker.inner())
        .map_err(|_| unreadable())?;
    let PreparePageSplitRequest {
        source_path,
        expected_source_sha256,
        pages: selected,
    } = request;
    tauri::async_runtime::spawn_blocking(move || -> Result<PreparedPdfSaveMeta, ToolFailure> {
        let tokens = app.state::<PdfSaveTokenStore>();
        let source = std::fs::read(&read_path).map_err(|_| unreadable())?;
        let actual = require_current(&source, &expected_source_sha256)?;
        let candidate =
            pages::split_pages(&source, &selected).map_err(|error| ToolFailure::from(&error))?;
        let meta = stage_prepared_save(
            &tokens,
            &source_path,
            &expected_source_sha256,
            &actual,
            candidate.bytes,
            candidate.affected_pages,
            Vec::new(),
        )?;
        if !tokens.restrict_to_new_file(&meta.token) {
            return Err(PdfEditError::WriteConflict.into());
        }
        Ok(meta)
    })
    .await
    .map_err(|_| ToolFailure::from(PdfEditError::VerificationFailed))?
}

// ---------------------------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------------------------

/// Lists the fields of a form. Read-only.
#[tauri::command]
pub async fn pdf_forms_list(
    path: String,
    broker: State<'_, PathBroker>,
) -> Result<Vec<FormField>, ToolFailure> {
    let read_path = authorize_existing_for_read(&path, broker.inner()).map_err(|_| unreadable())?;
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<FormField>, ToolFailure> {
        let bytes = std::fs::read(&read_path).map_err(|_| unreadable())?;
        Ok(forms_fill::list_fields(&bytes)?)
    })
    .await
    .map_err(|_| ToolFailure::from(PdfEditError::VerificationFailed))?
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfFormsPrepareRequest {
    pub source_path: String,
    pub expected_source_sha256: String,
    pub inputs: Vec<FormFieldInput>,
}

/// Fills the given fields and stages the result. XFA and signed files are refused by the engine.
#[tauri::command]
pub async fn pdf_forms_prepare_save(
    request: PdfFormsPrepareRequest,
    broker: State<'_, PathBroker>,
    app: AppHandle,
) -> Result<StagedToolSave<FormFillReport>, ToolFailure> {
    let read_path = authorize_existing_for_read(&request.source_path, broker.inner())
        .map_err(|_| unreadable())?;
    let PdfFormsPrepareRequest {
        source_path,
        expected_source_sha256,
        inputs,
    } = request;
    tauri::async_runtime::spawn_blocking(
        move || -> Result<StagedToolSave<FormFillReport>, ToolFailure> {
            let tokens = app.state::<PdfSaveTokenStore>();
            let source = std::fs::read(&read_path).map_err(|_| unreadable())?;
            let actual = require_current(&source, &expected_source_sha256)?;
            let outcome = forms_fill::fill(&source, &inputs, &FormOptions::default())?;
            let report = FormFillReport::from(&outcome);
            let meta = stage_prepared_save_against_base(
                &tokens,
                &source_path,
                &expected_source_sha256,
                &actual,
                &source,
                outcome.bytes,
                Vec::new(),
                Vec::new(),
            )?;
            Ok(staged(meta, report))
        },
    )
    .await
    .map_err(|_| ToolFailure::from(PdfEditError::VerificationFailed))?
}

// ---------------------------------------------------------------------------------------------
// Redaction
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfRedactPrepareRequest {
    pub source_path: String,
    pub expected_source_sha256: String,
    pub areas: Vec<RedactAreaInput>,
}

/// Removes the content under the areas, verifies the candidate, and stages it. A candidate that
/// fails verification is never staged.
#[tauri::command]
pub async fn pdf_redact_prepare_save(
    request: PdfRedactPrepareRequest,
    broker: State<'_, PathBroker>,
    app: AppHandle,
) -> Result<StagedToolSave<RedactReport>, ToolFailure> {
    let read_path = authorize_existing_for_read(&request.source_path, broker.inner())
        .map_err(|_| unreadable())?;
    let PdfRedactPrepareRequest {
        source_path,
        expected_source_sha256,
        areas,
    } = request;
    tauri::async_runtime::spawn_blocking(
        move || -> Result<StagedToolSave<RedactReport>, ToolFailure> {
            let tokens = app.state::<PdfSaveTokenStore>();
            let source = std::fs::read(&read_path).map_err(|_| unreadable())?;
            let actual = require_current(&source, &expected_source_sha256)?;
            let outcome = redact_apply::apply(&source, &areas)?;
            redact_apply::verify_saved(&outcome.bytes, &areas)?;
            let report = outcome.report;
            let meta = stage_prepared_save_against_base(
                &tokens,
                &source_path,
                &expected_source_sha256,
                &actual,
                &source,
                outcome.bytes,
                report.pages.clone(),
                Vec::new(),
            )?;
            if !tokens.restrict_to_new_file(&meta.token) {
                return Err(PdfEditError::WriteConflict.into());
            }
            Ok(staged(meta, report))
        },
    )
    .await
    .map_err(|_| ToolFailure::from(PdfEditError::VerificationFailed))?
}

/// Reads the saved file back and checks that no content remains under any area.
#[tauri::command]
pub async fn pdf_redact_verify_file(
    path: String,
    areas: Vec<RedactAreaInput>,
    broker: State<'_, PathBroker>,
) -> Result<(), ToolFailure> {
    let read_path = authorize_existing_for_read(&path, broker.inner()).map_err(|_| unreadable())?;
    tauri::async_runtime::spawn_blocking(move || -> Result<(), ToolFailure> {
        let bytes = std::fs::read(Path::new(&read_path)).map_err(|_| unreadable())?;
        redact_apply::verify_saved(&bytes, &areas)?;
        Ok(())
    })
    .await
    .map_err(|_| ToolFailure::from(PdfEditError::VerificationFailed))?
}

// ---------------------------------------------------------------------------------------------
// Searchable copy
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfSearchablePrepareRequest {
    pub source_path: String,
    pub expected_source_sha256: String,
    pub pages: Vec<SearchablePage>,
}

/// Writes the recognised lines as an invisible text layer and stages the result.
#[tauri::command]
pub async fn pdf_searchable_prepare_save(
    request: PdfSearchablePrepareRequest,
    broker: State<'_, PathBroker>,
    app: AppHandle,
) -> Result<StagedToolSave<SearchableReport>, ToolFailure> {
    let read_path = authorize_existing_for_read(&request.source_path, broker.inner())
        .map_err(|_| unreadable())?;
    let PdfSearchablePrepareRequest {
        source_path,
        expected_source_sha256,
        pages,
    } = request;
    tauri::async_runtime::spawn_blocking(
        move || -> Result<StagedToolSave<SearchableReport>, ToolFailure> {
            let tokens = app.state::<PdfSaveTokenStore>();
            let source = std::fs::read(&read_path).map_err(|_| unreadable())?;
            let actual = require_current(&source, &expected_source_sha256)?;
            let outcome = searchable_layer::add_text_layer(&source, &pages)?;
            let report = outcome.report;
            let meta = stage_prepared_save_against_base(
                &tokens,
                &source_path,
                &expected_source_sha256,
                &actual,
                &source,
                outcome.bytes,
                report.pages.clone(),
                Vec::new(),
            )?;
            Ok(staged(meta, report))
        },
    )
    .await
    .map_err(|_| ToolFailure::from(PdfEditError::VerificationFailed))?
}
