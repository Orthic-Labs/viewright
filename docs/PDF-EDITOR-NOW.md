# PDF Editor — Current Implementation Contract

> Status 2026-10-12: Edit PDF mode (existing-text edit, added text, FreeText, Ink, Highlight, Stamp) is present in source 0.1.167 (`src/documents/pdf/PdfToolbar.tsx:183-194`; `src/documents/capabilities.ts:19` lists pdf as editable). The packet-gating sentence near the end of this file (do not expose the flow until packets 1 to 7 pass acceptance) is historical.
>
> 2026-09-30 release scope: scanned-image text rewriting is deferred from the UI. Manual OCR
> remains available for search/copy; existing PDF text editing & annotations remain enabled.
> Historical OCR-correction implementation details below describe retained code, not released UI.


Updated: 2026-08-28  
Status: canonical for current Setapp PDF-editing work

This document replaces prior exploratory architecture. It specifies current implementation work,
boundaries, interfaces, persistence rules, migration order, & acceptance evidence. Deferred scope
lives in [PDF Editor — Later](pending/PDF-EDITOR-LATER.md).

## 1. Required outcome

ViewRight provides one explicit **Edit PDF** mode over its existing viewer. Users can:

1. click exact visible text & edit it inline;
2. add text at a clicked page position;
3. change font family, size, & color from edit toolbar;
4. undo document edits in memory;
5. leave Edit PDF mode without writing;
6. persist complete state only through Save, Save As, or Cmd/Ctrl+S; &
7. correct recognized text on safe, near-uniform scan backgrounds; &
8. reopen saved result in ViewRight & another conforming PDF reader with expected appearance/text.

Current scope also preserves Highlight, Ink, FreeText, image Stamp, links, viewing, printing, search,
zoom, rotation, & navigation.

Deferred: objects, images as editable document objects, page operations, forms, automatic persistent
OCR layers for untouched text, replace-all, advanced typography, paragraph reflow, complex-script
shaping, exports, collaboration, & broad ONLYOFFICE parity.

## 2. Evidence & design derivation

### 2.1 ONLYOFFICE source studied

Source was inspected at immutable revisions:

- SDKJS commit
  [72b0421](https://github.com/ONLYOFFICE/sdkjs/tree/72b0421c0bbf9d01eed9cf14834ae47eb2df1b50)
- core commit
  [3250a84](https://github.com/ONLYOFFICE/core/tree/3250a848ee4ef20c2fb8c38dc86350ec579124b8)

Useful mechanisms:

- PDF edit entry scans a page, deserializes editable shapes, loads fonts/images, & recalculates:
  [document.js:6060](https://github.com/ONLYOFFICE/sdkjs/blob/72b0421c0bbf9d01eed9cf14834ae47eb2df1b50/pdf/src/document.js#L6060).
- Mutations are transaction-wrapped through shared history:
  [document.js:4093](https://github.com/ONLYOFFICE/sdkjs/blob/72b0421c0bbf9d01eed9cf14834ae47eb2df1b50/pdf/src/document.js#L4093).
- Active text properties are calculated from selection:
  [document.js:5501](https://github.com/ONLYOFFICE/sdkjs/blob/72b0421c0bbf9d01eed9cf14834ae47eb2df1b50/pdf/src/document.js#L5501).
- Text formatting is routed through one graphic-object controller:
  [GraphicObjects.js:541](https://github.com/ONLYOFFICE/sdkjs/blob/72b0421c0bbf9d01eed9cf14834ae47eb2df1b50/pdf/src/GraphicObjects.js#L541).
- Native extraction records glyph IDs, Unicode, font metrics, transforms, & geometry:
  [Page.cpp:322](https://github.com/ONLYOFFICE/core/blob/3250a848ee4ef20c2fb8c38dc86350ec579124b8/DocxRenderer/src/logic/Page.cpp#L322).
- Lines are inferred from baselines & measured gaps:
  [Page.cpp:538](https://github.com/ONLYOFFICE/core/blob/3250a848ee4ef20c2fb8c38dc86350ec579124b8/DocxRenderer/src/logic/Page.cpp#L538).
- Lines are grouped before paragraph reconstruction:
  [Page.cpp:1515](https://github.com/ONLYOFFICE/core/blob/3250a848ee4ef20c2fb8c38dc86350ec579124b8/DocxRenderer/src/logic/Page.cpp#L1515).
- Writer supports append & new-document modes:
  [PdfEditor.cpp:1933](https://github.com/ONLYOFFICE/core/blob/3250a848ee4ef20c2fb8c38dc86350ec579124b8/PdfFile/PdfEditor.cpp#L1933).

ViewRight adopts glyph-aware extraction, geometry grouping, calculated selection properties,
transactional history, measured layout, & explicit save. It rejects full-page scanned-shape
reconstruction & page-clear replacement. ONLYOFFICE itself clears recognized edited pages in some
flows ([viewer.js:4632](https://github.com/ONLYOFFICE/sdkjs/blob/72b0421c0bbf9d01eed9cf14834ae47eb2df1b50/pdf/src/viewer.js#L4632));
that strategy has a wider fidelity blast radius than current scope permits.

### 2.2 Interaction evidence

Adobe & ONLYOFFICE both expose an explicit edit mode, direct page interaction, formatting controls,
& separate save commands:

- [Adobe — Edit text in PDFs](https://helpx.adobe.com/acrobat/using/edit-text-pdfs1.html)
- [ONLYOFFICE — Edit PDF](https://helpcenter.onlyoffice.com/docs/userguides/pdf_editor/EditPDF.aspx)
- [ONLYOFFICE — Save, print, download](https://helpcenter.onlyoffice.com/docs/userguides/pdf_editor/SavePrintDownload.aspx)
- [ONLYOFFICE — Keyboard shortcuts](https://helpcenter.onlyoffice.com/docs/userguides/pdf_editor/KeyboardShortcuts.aspx)

Observed: explicit mode, page-local editing, external formatting controls, undo, & save boundary.
ViewRight-specific inference: click-away commits a draft, Done exits mode, & neither action writes
disk. This matches current app conventions & user requirement.

### 2.3 Decision summary

| Concern | Decision | Rejected |
|---|---|---|
| Editor identity | Rust source graph + stable source locators | DOM spans, visible-text occurrence |
| Existing-text unit | Same-line positioned text island | Whole paragraph/page reconstruction |
| Preview | pdf.js display + page-slot editor | Separate route or toolbar text field |
| Unsaved-edit display | in-memory candidate recompose + affected-page re-render | DOM overlay text masking |
| History | pdf.js shared command manager | Independent source-text undo stack |
| Fonts | embedded subset Type0/CID font | silent Base14 substitution |
| Mutation | sparse operand/local text-object rewrite | full-page clear/rebuild |
| Save | staged composition, render verification, atomic commit | click-time writes |
| Failure | typed, non-mutating rejection | generic “couldn’t find” |

## 3. Interaction contract

### 3.1 View mode

~~~text
[Pages] [Find] [Page] [Zoom] [Rotate] [Print]                 [Edit PDF]
~~~

Edit infrastructure may inspect lazily, but it cannot intercept ordinary viewing.

### 3.2 Edit PDF mode

~~~text
[Done] | [Edit text] [Add text] [Highlight] [Draw] [Image]
       | Font [Source Serif 4 ▾] Size [34] Color [■]
~~~

- Entering mode retains page, scroll, zoom, rotation, panels, & loaded bytes.
- **Done** commits active valid draft to memory & returns to View mode. It never saves.
- Clicking another page target commits active valid draft, then selects target.
- Clicking outside active text commits valid draft.
- Escape discards active draft without a history command.
- No checkmark or X is shown per edit.
- Cmd/Ctrl+Z inside focused text input first uses native text-input history.
- Cmd/Ctrl+Z outside text composition uses document command history.
- Formatting controls apply to active selection/draft & create document commands.
- Save is independent from edit mode.
- Committed, unsaved source edits display as edited: every source-history mutation (commit, undo,
  redo) recomposes an in-memory candidate & re-renders affected pages (§9.4). Disk bytes change
  only through Save/Save As.
- Unsupported content remains viewable & unchanged.
- “Couldn’t find text” is prohibited. UI maps a typed reason to actionable copy.
- Clicking recognized text seeds its current text & page geometry. Upright lines over a proven
  near-uniform background become `correctOcrText` commands in shared history.
- Saving recognized-text correction appends a bounded opaque cover plus embedded Type0 searchable
  text. Original scan/image objects remain untouched. Rotated, textured, out-of-page, unsupported
  glyph, & overflowing corrections reject before commit.

### 3.3 Overflow

Current release does not reflow paragraphs or neighboring objects. If changed island exceeds verified
available bounds, editor shows overflow on page & Save is disabled for that command until user
reduces text/size or cancels it. It never clips, shrinks automatically, or overlaps silently.

## 4. Runtime architecture

~~~text
fresh PDF bytes
    |
    v
Rust PDF inspector ──> PdfPageGraph ──> hit correlation with pdf.js viewport
                                             |
                                             v
pdf.js page slot <── PdfEditSession ──> shared pdf.js command history
      |                       |
      | preview               | staged source/add-text commands
      v                       v
pdf.js annotation bytes -> Rust save composer -> candidate PDF bytes
                                                |
                                   isolated pdf.js render/text check
                                                |
                                   Rust atomic Save / Save As
~~~

Boundaries:

- pdf.js owns rendering, view transforms, native annotation preview/storage, & its command manager.
- Rust owns authoritative PDF source inspection, stable locators, font catalog/embedding, sparse
  composition, structural checks, candidate tokens, & atomic writes.
- TypeScript owns mode/tool/selection/draft orchestration & maps page coordinates to viewport.
- lopdf objects never cross Tauri boundary.
- pdf.js DOM nodes never identify persistent source content.
- Committed-edit preview truth: after each source-history mutation, frontend calls
  compose_pdf_preview (§9.4) — the same composer as Save prepare, memory-only, token-free — &
  re-renders affected pages from candidate bytes. Native annotation previews stay in pdf.js DOM
  layers above the re-rendered canvas & are unaffected.
- Byte payloads never cross IPC as JSON arrays: uploaded bytes travel as the raw invoke body
  (tauri::ipc::Request), returned bytes travel as tauri::ipc::Response, with JSON metadata beside
  them. Wire structs in this document define logical shape, not JSON encoding.

## 5. Authoritative PDF source graph

### 5.1 Wire models

~~~rust
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfDocumentRevision {
    pub document_sha256: String,
    pub page_count: u32,
    pub pages: Vec<PdfPageGraph>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPageGraph {
    pub page: u32,
    pub media_box: [f64; 4],
    pub crop_box: [f64; 4],
    pub rotation: i32,
    pub islands: Vec<PdfTextIsland>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfTextIsland {
    pub id: String,
    pub text: String,
    pub quads: Vec<[f64; 8]>,
    pub baseline: [f64; 4],
    pub appearance: PdfTextAppearance,
    pub locator: PdfSourceLocator,
    pub editable: bool,
    pub rejection: Option<PdfEditError>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfSourceLocator {
    pub document_sha256: String,
    pub page: u32,
    pub spans: Vec<PdfSourceSpan>,
    pub island_digest: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfSourceSpan {
    pub stream_ref: (u32, u16),
    pub contents_index: u32,
    pub operator_index: u32,
    pub operand_index: u32,
    pub glyph_start: u32,
    pub glyph_end: u32,
    pub expected_text: String,
    pub expected_digest: String,
}
~~~

document_sha256 prevents applying commands to changed backing bytes. expected_digest verifies each
operand. island_digest binds ordered spans, decoded glyph sequence, font identity, matrices, paint,
& geometry.

### 5.2 Tauri inspection command

~~~rust
#[tauri::command]
pub async fn inspect_pdf_page(
    state: State<'_, AppState>,
    path: AuthorizedPath,
    page: u32,
) -> Result<PdfPageGraph, PdfEditError>;
~~~

Inspection walks each page content stream independently. Do not use lopdf get_page_content as source
identity because concatenation destroys stream boundaries required for sparse writes.

Track graphics/text state across:

- q, Q, cm;
- BT, ET;
- Tm, Td, TD, T*;
- Tf, Tz, Tc, Tw, TL, Ts, Tr;
- Tj, TJ, single quote, double quote; &
- inherited Resources/Font dictionaries.

Ordinary translate/scale/rotate affine transforms are supported. Singular matrices, unsupported
skew, ambiguous clipping, vertical writing, & undecodable encodings return typed uneditable islands.

~~~rust
fn visit_text_show(
    state: &TextState,
    source: SourceAddress,
    operand: &Object,
    out: &mut Vec<PositionedGlyph>,
) -> Result<(), PdfEditError> {
    let decoded = state.font.decode_show_operand(operand)?;
    let mut text_matrix = state.text_matrix;

    for glyph in decoded {
        let origin = state.ctm.transform(text_matrix.origin());
        let advance = state.font.advance(glyph.cid, state.font_size)
            + state.char_spacing
            + if glyph.unicode == " " { state.word_spacing } else { 0.0 };

        out.push(PositionedGlyph {
            unicode: glyph.unicode,
            cid: glyph.cid,
            origin,
            quad: state.glyph_quad(&glyph, text_matrix)?,
            source: source.with_glyph(glyph.source_range),
            font_id: state.font.id.clone(),
            text_matrix,
            ctm: state.ctm,
        });

        text_matrix.translate_text(advance * state.horizontal_scale, 0.0);
    }
    Ok(())
}
~~~

### 5.3 Text-island grouping

Current island is an editable same-line visual run. It may span adjacent Tj/TJ operators & adjacent
text objects when geometry proves continuity.

~~~rust
fn may_join(left: &PositionedGlyph, right: &PositionedGlyph) -> bool {
    let em = left.font_size.max(right.font_size);
    let baseline_tolerance = 0.5_f64.max(0.20 * em);
    let gap = projected_gap(left, right);

    left.page == right.page
        && left.writing_direction == right.writing_direction
        && baseline_distance(left, right) <= baseline_tolerance
        && gap >= -0.25 * em
        && gap <= 1.50 * em
        && compatible_paint(left, right)
        && !has_intervening_painted_content(left, right)
}
~~~

The same walker records a coarse painted-bounds inventory: conservative axis-aligned device-space
bounding boxes for path paint (S, s, f, F, f*, B, B*, b, b*) & XObject Do placements, with no
clipping analysis. has_intervening_painted_content here & occupied bounds in §8 both read this
inventory; no second content walker exists.

Deck fixture text “CAR YOU LIST.” must produce one selectable island even when source splits it
between TJ elements or adjacent Tj operators. Repeated visible text must produce distinct locator
digests & exact target selection.

## 6. Frontend session & commands

~~~ts
export type PdfTextAppearance = {
  fontId: string;
  family: string;
  sizePt: number;
  color: { r: number; g: number; b: number; alpha: number };
};

export type PdfSourceEdit = {
  kind: "replaceSourceText";
  id: string;
  locator: PdfSourceLocator;
  before: { text: string; appearance: PdfTextAppearance };
  after: { text: string; appearance: PdfTextAppearance };
  availableBounds: PdfRect;
};

export type PdfAddText = {
  kind: "addText";
  id: string;
  page: number;
  anchor: PdfPoint;
  text: string;
  appearance: PdfTextAppearance;
};

export type PdfEditCommand = PdfSourceEdit | PdfAddText;

export type PdfEditSession = {
  mode: "view" | "edit";
  tool: "selectText" | "addText" | "highlight" | "ink" | "image";
  selection: PdfSelection | null;
  draft: PdfTextDraft | null;
  sourceCommands: readonly PdfEditCommand[];
  sourceDigest: string;
  savedSourceDigest: string;
  annotationDirty: boolean;
};
~~~

Dirty state is:

~~~ts
const dirty =
  session.sourceDigest !== session.savedSourceDigest ||
  session.annotationDirty;
~~~

This survives undo across save checkpoint. A boolean “was written” flag does not.

### 6.1 Page-slot editor

Editor is rendered inside same absolute page slot as canvas/text/annotation layers:

~~~tsx
<PdfPageSlot viewport={viewport}>
  <canvas ref={canvasRef} />
  <div ref={textLayerRef} className="textLayer" />
  <div ref={annotationLayerRef} className="annotationLayer" />
  {session.draft?.page === pageNumber && (
    <PdfInlineTextEditor
      draft={session.draft}
      rect={pdfRectToViewport(session.draft.rect, viewport)}
      onCommit={commitDraft}
      onCancel={cancelDraft}
    />
  )}
</PdfPageSlot>
~~~

It follows zoom, rotation, & scroll because PDF coordinates remain authoritative. Toolbar focus is
inside edit interaction scope, so clicking Font/Size/Color does not trigger click-away first.

### 6.2 One document history

Installed pdf.js exposes AnnotationEditorUIManager.addCommands, undo, & redo. Current scope uses
addCommands + undo so annotations & source edits undo in chronological order. Cross-engine redo
remains deferred even though pdf.js exposes a primitive for it.

~~~ts
const SOURCE_TEXT_COMMAND = 0x5652;

function pushSourceCommand(
  uiManager: AnnotationEditorUIManager,
  session: PdfEditSessionController,
  command: PdfEditCommand,
) {
  uiManager.addCommands({
    cmd: () => session.apply(command),
    undo: () => session.revert(command),
    post: () => session.publish(),
    mustExec: true,
    type: SOURCE_TEXT_COMMAND,
    overwriteIfSameType: false,
    keepUndo: false,
  });
}
~~~

Pin this runtime surface with a contract test. If pdf.js changes it, upgrade fails before packaging.
Do not access its private command manager. Installed CommandManager caps history at 128 commands;
dirty state derives from sourceDigest (§6), never from undo-stack emptiness.

## 7. Font system

### 7.1 Dependencies

~~~toml
fontdb = "0.24.0"
ttf-parser = "0.25.1"
subsetter = "0.2.6"
~~~

- fontdb provides system/bundled font catalog.
- ttf-parser reads metrics, names, glyphs, & embedding/subsetting permissions.
- skrifa is rejected: redundant with ttf-parser for current LTR, non-variable scope.
- subsetter generates PDF-oriented TrueType subsets. It requires caller-created PDF CID mapping,
  cmap, & ToUnicode ([crate documentation](https://docs.rs/subsetter/latest/subsetter/)).

Cargo versions remain pinned by repository lockfile after implementation. Verify exact
ttf-parser 0.25 permission API names (permissions() & the subsetting/outline-embedding checks)
against crate docs when font work starts; adjust §7.4 seam names if they differ — semantics stay.

### 7.2 Catalog API

~~~rust
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfFontCatalogEntry {
    pub id: String,
    pub family: String,
    pub postscript_name: Option<String>,
    pub styles: Vec<String>,
    pub embeddable: bool,
    pub subsettable: bool,
    pub source: PdfFontSource,
}

#[tauri::command]
pub fn list_pdf_fonts(state: State<'_, AppState>)
    -> Result<Vec<PdfFontCatalogEntry>, PdfEditError>;

pub trait PdfFontResolver {
    fn resolve(&self, id: &str) -> Result<ResolvedPdfFont, PdfEditError>;
    fn glyphs_for_text(
        &self,
        font: &ResolvedPdfFont,
        text: &str,
    ) -> Result<Vec<GlyphId>, PdfEditError>;
}
~~~

Font ID, not family label, crosses Save boundary. Catalog decodes bundled WOFF2 fonts such as
Source Serif 4 to SFNT before parsing/subsetting, & includes eligible system fonts.

### 7.3 Font choice rules

1. Reuse source PDF font only when requested appearance is unchanged, every new Unicode scalar maps
   unambiguously through its encoding, & required glyphs exist.
2. Otherwise resolve selected catalog font, verify embedding/subsetting permissions, shape supported
   LTR text, subset used glyphs, & embed it.
3. If selected font cannot embed or lacks a glyph, fail before candidate creation.
4. Never silently replace with Helvetica/Base14. Base14 is allowed only when explicitly selected &
   verified compatible.

Current shaping support is direct left-to-right Latin/common-script text. Complex shaping,
right-to-left, vertical text, CFF2 variation, & paragraph reflow are deferred & rejected explicitly.

### 7.4 Embedded object structure

Selected font emits:

~~~text
Type0 font
  /Encoding /Identity-H
  /DescendantFonts [CIDFontType2]
      /FontDescriptor -> embedded FontFile2 subset
      /CIDToGIDMap
      /W widths
  /ToUnicode -> generated Unicode CMap
~~~

ToUnicode is mandatory for search, copy, extraction, & reopen verification.

~~~rust
fn subset_for_pdf(
    bytes: &[u8],
    text: &str,
) -> Result<EmbeddedSubset, PdfEditError> {
    let face = ttf_parser::Face::parse(bytes, 0)
        .map_err(|_| PdfEditError::UnsupportedEncoding)?;

    if matches!(face.permissions(), Some(ttf_parser::Permissions::Restricted))
        || !face.is_outline_embedding_allowed()
        || !face.is_subsetting_allowed()
    {
        return Err(PdfEditError::FontEmbeddingDenied);
    }

    let glyph_ids: Vec<u16> = map_supported_text(&face, text)?;
    let mut remapper = subsetter::GlyphRemapper::new();
    for glyph_id in &glyph_ids {
        remapper.remap(*glyph_id);
    }
    let font_program = subsetter::subset(bytes, 0, &remapper)
        .map_err(|_| PdfEditError::UnsupportedEncoding)?;

    Ok(build_type0_subset(font_program, glyph_ids, remapper)?)
}
~~~

GlyphRemapper and subset calls match subsetter 0.2.6
([API](https://docs.rs/subsetter/0.2.6/subsetter/struct.GlyphRemapper.html),
[function](https://docs.rs/subsetter/0.2.6/subsetter/fn.subset.html)). Helper functions shown here are
ViewRight implementation seams.

## 8. Layout validation

Replacement preserves original baseline anchor. Layout uses selected font metrics, actual glyph
advances, text horizontal scaling, & source transform.

~~~rust
fn validate_layout(
    run: &MeasuredRun,
    available: PdfRect,
    occupied: &[PaintedBounds],
) -> Result<(), PdfEditError> {
    if !available.contains(run.bounds) {
        return Err(PdfEditError::TextOverflow);
    }
    if occupied.iter().any(|item| item.unrelated && item.bounds.intersects(run.bounds)) {
        return Err(PdfEditError::TextOverflow);
    }
    Ok(())
}
~~~

Available expansion beyond original island requires verified empty page space on same baseline.
There is no automatic shrink, wrap, clip, or neighbor movement.

Added text is one independent line anchored at clicked PDF point. Multi-line wrapping is deferred.

## 9. Sparse persistence

Serializer selects smallest valid strategy:

~~~rust
fn select_strategy(edit: &ResolvedEdit) -> Result<WriteStrategy, PdfEditError> {
    if edit.same_font_encoding && edit.same_geometry && edit.one_operand {
        Ok(WriteStrategy::ExactOperandPatch)
    } else if edit.locator_is_complete && edit.local_rewrite_is_safe {
        Ok(WriteStrategy::LocalTextObjectRewrite)
    } else if edit.is_added_text {
        Ok(WriteStrategy::AppendTextStream)
    } else {
        Err(PdfEditError::UnsupportedEncoding)
    }
}
~~~

### 9.1 Exact operand patch

Patch exact Tj/TJ operand ranges identified by source spans. Preserve operator ordering & unrelated
bytes semantically. Re-encode using same PDF font only when all characters map.

### 9.2 Local text-object rewrite

For split runs or changed font:

1. verify every source span digest;
2. remove only source glyph bytes covered by locator;
3. preserve unrelated operators in original streams;
4. insert a local q / BT / text state / Tm / Tj / ET / Q sequence at deterministic source boundary;
5. restore text/graphics state for following content; &
6. update page Resources only with new font objects.

Do not cover old text with an opaque rectangle. Do not clear or rasterize page. Raw compressed bytes
may change when touched stream is rewritten; semantic preservation is required for untouched content.

### 9.3 Add Text

Append one new page content stream containing isolated q / BT ... ET / Q. Do not mutate existing
content operators. Add resource under collision-free generated name.

### 9.4 In-memory preview composition

Committed unsaved edits render from the same composer as Save. Adobe-style truth: the page shows
edited state because an in-memory candidate was recomposed, never because DOM overlays mask
original glyphs.

~~~rust
#[tauri::command]
pub async fn compose_pdf_preview(
    state: State<'_, AppState>,
    request: ComposePdfPreviewRequest, // source_path, expected_source_sha256, source_commands
) -> Result<tauri::ipc::Response, PdfEditError>; // raw candidate bytes; affected pages as metadata
~~~

- Applies staged source commands to fresh source bytes. Annotation bytes are excluded: annotations
  already preview natively in pdf.js layers.
- Memory only: no token, no retained candidate, no writes, no checkpoint.
- Frontend recomposes on every source-history mutation (commit, undo, redo), latest-wins &
  coalesced; affected pages re-render from candidate bytes inside their existing page slots.
- Ordering consequence: on-page display of committed edits lands with the packet-4 composer;
  packet 3 previews through the active draft editor only.

## 10. Save protocol

Save is two-phase so Rust validates PDF structure/source identity while isolated pdf.js proves
candidate renderability before disk replacement.

### 10.1 Prepare

~~~rust
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparePdfSaveRequest {
    pub source_path: AuthorizedPath,
    pub expected_source_sha256: String,
    pub annotation_pdf_bytes: Vec<u8>,
    pub source_commands: Vec<PdfEditCommand>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedPdfSave {
    pub token: String,
    pub candidate_sha256: String,
    pub candidate_bytes: Vec<u8>,
    pub affected_pages: Vec<u32>,
    pub expected_text: Vec<ExpectedTextCheck>,
}

#[tauri::command]
pub async fn prepare_pdf_save(
    state: State<'_, AppState>,
    request: PreparePdfSaveRequest,
) -> Result<PreparedPdfSave, PdfEditError>;
~~~

Preparation:

1. frontend commits active valid draft to history;
2. Rust reads fresh authorized source & checks expected SHA;
3. pdf.js saveDocument serializes annotation storage;
4. frontend sends those bytes plus staged source commands;
5. Rust rejects unexpected source-content divergence while allowing expected annotation additions;
6. Rust composes `source_commands` on top of `annotation_pdf_bytes` when it is a real pdf.js
   incremental update (verbatim source bytes plus appended annotation objects/xref), or on plain
   source bytes when it is the no-annotation-edits sentinel — so annotation edits and source-text
   edits both land in the same candidate — verifying every locator/digest, resolving fonts, &
   validating layout per command along the way;
7. lopdf reopens candidate, checks page count/resources/content streams, & re-inspects expected text;
8. Rust returns candidate plus short-lived token; no file write occurs.

### 10.2 Render verification

~~~ts
async function preparePdfSave(targetPath?: string) {
  session.commitValidDraft();
  const annotationPdfBytes = await pdfDocument.saveDocument();

  const prepared = await invoke<PreparedPdfSave>("prepare_pdf_save", {
    request: {
      sourcePath,
      expectedSourceSha256: sourceRevision.sha256,
      annotationPdfBytes, // raw invoke body (tauri::ipc), never a JSON number array
      sourceCommands: session.sourceCommands,
    },
  });

  await verifyPdfCandidate({
    bytes: prepared.candidateBytes,
    pages: prepared.affectedPages,
    expectedText: prepared.expectedText,
  });

  return invoke<PdfCommitResult>("commit_pdf_save", {
    token: prepared.token,
    targetPath,
  });
}
~~~

verifyPdfCandidate loads bytes into a fresh isolated pdf.js document, renders affected pages to
offscreen canvas, waits for render completion, & extracts text for expected checks. It does not
reuse active PdfDocumentProxy.

### 10.3 Atomic commit

~~~rust
#[tauri::command]
pub async fn commit_pdf_save(
    state: State<'_, AppState>,
    token: String,
    target_path: Option<AuthorizedPath>,
) -> Result<PdfCommitResult, PdfEditError>;
~~~

- Token binds candidate SHA, source path, source SHA, target, & document session.
- Token expires after five minutes, is single-use, & is invalidated after any source revision.
- Keep at most two candidates per document session.
- Same-path Save rechecks source SHA immediately before atomic replacement.
- Save As atomically creates/replaces selected target under existing authorization flow.
- Failure before rename writes nothing to target.
- Successful commit reloads active pdf.js document from committed bytes, refreshes graph/revision,
  clears annotation storage dirty state, & checkpoints sourceDigest.

PDF saver must return a commit plan, not bare bytes:

~~~ts
type PdfSavePlan = {
  commit(targetPath?: string): Promise<PdfCommitResult>;
  didCommit(result: PdfCommitResult): Promise<void>;
};
~~~

Generic document saver updates recents/fingerprints/checkpoints only after commit succeeds.

## 11. Typed failures

~~~rust
#[derive(Debug, Serialize, thiserror::Error)]
pub enum PdfEditError {
    #[error("PDF changed since edit started")]
    StaleSource,
    #[error("source operand changed")]
    SourceDigestMismatch,
    #[error("visible text has no unique editable source")]
    NoUniqueMatch,
    #[error("text transform is unsupported")]
    UnsupportedTransform,
    #[error("font encoding is unsupported")]
    UnsupportedEncoding,
    #[error("selected font lacks a required glyph")]
    MissingGlyph,
    #[error("font license forbids embedding")]
    FontEmbeddingDenied,
    #[error("text exceeds safe bounds")]
    TextOverflow,
    #[error("PDF content stream is malformed")]
    MalformedContent,
    #[error("encrypted PDF cannot be edited")]
    EncryptedDocument,
    #[error("annotations could not be serialized")]
    AnnotationSerializationFailed,
    #[error("candidate verification failed")]
    VerificationFailed,
    #[error("target changed before save")]
    WriteConflict,
}
~~~

Errors cross Tauri as stable code + contextual fields. User copy states what cannot be edited &
preserves view state. Logs include code/page/strategy but no document text.

## 12. File ownership & implementation map

### Frontend

| File | Required change |
|---|---|
| src/documents/pdf/pdfEditModel.ts | Replace occurrence locator with graph/session wire types & digest helpers |
| src/documents/pdf/usePdfTextEdit.ts | Retire immediate backend writes; replace with usePdfEditSession |
| src/documents/pdf/usePdfEditSession.ts | New mode, tool, selection, draft, source commands, checkpoint |
| src/documents/pdf/PdfInlineTextEditor.tsx | Page-slot contenteditable/input, click-away, Escape, composition, overflow |
| src/documents/pdf/PdfViewer.tsx | Correlate source graph, viewport hit targets, editor layer, candidate preview & reload |
| src/documents/pdf/PdfToolbar.tsx | Explicit mode/tools plus font/size/color selection |
| src/documents/pdf/usePdfEditor.ts | Expose annotation manager command bridge & dirty reset |
| src/documents/pdf/pdfEditor.ts | Pin pdf.js runtime command API contract |
| src/documents/pdf/pdfSave.ts | New preview-recompose + prepare/render-verify/commit orchestration |
| src/state/tauriBridge.ts | Typed inspect/font/preview/prepare/commit commands over raw byte channels; remove editPdfText |
| src/app/useDocumentSaver.ts | Support PdfSavePlan; checkpoint only after commit |
| src/app/useFormatDirtyState.ts | Source digest + annotation dirty integration |

### Rust

| File | Required change |
|---|---|
| src-tauri/src/commands/pdf_model.rs | New shared wire/model types, digests, matrices, text state |
| src-tauri/src/commands/pdf_inspect.rs | New stateful content walker, painted-bounds inventory, & PdfPageGraph |
| src-tauri/src/commands/pdf_font.rs | Catalog, permission checks, subset, Type0/CID/ToUnicode |
| src-tauri/src/commands/pdf_compose.rs | Locator validation, layout, three sparse strategies, preview composition |
| src-tauri/src/commands/pdf_save.rs | Prepare tokens, structural validation, atomic commit |
| src-tauri/src/commands/pdf_text_edit.rs | Transitional fixture support, then delete |
| src-tauri/src/commands.rs + lib.rs | Register new commands |
| src-tauri/Cargo.toml | Add pinned font dependencies |

No file retains authority for an independent source-text undo stack or immediate disk mutation.

## 13. Migration packets

Each packet is independently testable & lands without enabling incomplete save behavior:

1. **Graph extraction** — per-stream walker, state tracking, glyph geometry, locator digests, fixtures.
2. **Graph selection** — correlate Rust quads with pdf.js viewport; exact repeated/split-run hit tests.
3. **Staged session** — explicit mode, draft lifecycle, click-away/Escape/Done, zero disk writes.
4. **Same-font Save** — exact operand patch, prepare/render-check/atomic commit.
5. **Split-run rewrite** — local text-object rewrite across TJ/adjacent operators.
6. **Fonts + Add Text** — catalog, permissions, Type0 subset/ToUnicode, append stream, formatting UI.
7. **Unified history** — source commands in pdf.js manager, chronological annotation/source undo.
8. **Hard cut** — remove edit_pdf_text, occurrence fallbacks, old undo stack, & compatibility shims.

Do not expose current Setapp flow until packets 1–7 pass acceptance. Packet 8 occurs before release.

Execution sequencing, lane ownership, & the one-agent-per-file ledger live in
[PDF Editor — Dispatch Plan](PDF-EDITOR-DISPATCH.md).

## 14. Verification

### 14.1 Rust fixtures

- one Tj;
- split TJ strings/numeric adjustments;
- adjacent Tj operators;
- split adjacent BT/ET on same baseline;
- repeated text with middle occurrence selected;
- q/Q + cm rotation/scale;
- inherited font resources;
- WinAnsiEncoding;
- Identity-H CID font;
- missing/partial ToUnicode;
- changed source SHA;
- same visible text but changed operand digest;
- embedding-restricted font;
- subset-disallowed font;
- missing glyph;
- generated ToUnicode round-trip;
- overflow & unrelated-content collision;
- malformed content;
- encrypted document;
- annotations/links/metadata unchanged;
- expired/replayed/mismatched candidate token.

### 14.2 Frontend tests

- mode preserves page/scroll/zoom/rotation;
- graph hit selects exact repeated instance;
- toolbar interaction does not commit draft early;
- click-away adds one command & makes zero writes;
- Escape adds zero commands & makes zero writes;
- Done exits & makes zero writes;
- font/size/color preview updates active draft;
- committed edit re-renders affected pages from in-memory candidate bytes with zero writes;
- overflow disables save with reason;
- Add Text maps click to correct PDF coordinate at zoom/rotation;
- source/annotation commands undo chronologically;
- Save commits once & reloads candidate;
- failed verification makes zero writes/checkpoints;
- Save As leaves source unchanged & switches backing path;
- viewer remains usable when island is uneditable.

### 14.3 Acceptance scenario

Using Deck for Car Sales fixture:

1. open PDF & enter Edit PDF;
2. click visible “CAR YOU LIST.” despite split operators;
3. type “CAR YOU LIST, YOU WIN.”;
4. select Source Serif 4, 34 pt, & chosen color;
5. click outside;
6. undo; confirm backing file hash never changed;
7. add one text line at clicked position;
8. Save As;
9. reopen target in ViewRight & another PDF reader;
10. verify appearance, extracted text, original links/graphics, & clean logs.

Corpus must also cover office export, design-tool export, scanner-with-text-layer, CID font, repeated
labels, rotated page, mixed annotations, & one intentionally unsupported file.

## 15. Completion ledger

Implementation is current-scope complete only when all are true:

- source graph identifies exact editable islands without occurrence fallback;
- existing text & Add Text are inline;
- font family, size, & color persist;
- unified undo includes source edits & annotations;
- no edit interaction writes disk;
- Save/Save As use candidate verification & atomic commit;
- stale/unsupported/overflow cases leave source unchanged;
- supplied fixture & corpus pass reopen in ViewRight plus another reader;
- frontend/Rust suites, Tauri dev, installed notarized macOS acceptance, & logs pass; &
- old immediate-write path is deleted.

Until then, [this file](PDF-EDITOR-NOW.md) is implementation authority, not evidence that capability
has shipped.
