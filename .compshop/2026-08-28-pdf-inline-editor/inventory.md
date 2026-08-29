# PDF editing implementation inventory

Scope: implementation-only comparison of ViewRight, ONLYOFFICE SDKJS, ONLYOFFICE core, & SumatraPDF. `N/A` means inspected source exposes no matching implementation.

## 1. Page acquisition & rendering

| Function | ViewRight | ONLYOFFICE SDKJS | ONLYOFFICE core | SumatraPDF |
|---|---|---|---|---|
| Parse PDF object graph | `lopdf::Document` in `src-tauri/src/commands/pdf_text_edit.rs`; pdf.js `PDFDocumentProxy` in `src/documents/pdf/PdfViewer.tsx` | Delegates file/page operations through `nativeFile` in `pdf/src/file.js` & `pdf/src/document.js` | Forked Xpdf object/xref reader under `PdfFile/lib/xpdf`; `CPdfEditor` converts reader objects into writer objects in `PdfFile/PdfEditor.cpp` | MuPDF `fz_document`/`pdf_document` wrapped by `EngineMupdf` in `src/EngineMupdf.cpp` |
| Render page | pdf.js `page.render()` paints DPR-bounded canvas in `PdfViewer.tsx` | Viewer coordinates page rendering & native bridge in `pdf/src/viewer.js` | `IOfficeDrawingFile::DrawPageOnRenderer` feeds renderer commands through `DocxRenderer::DrawPage` | `EngineMupdf::RenderPage` executes MuPDF page display into pixmap in `src/EngineMupdf.cpp` |
| Keep rendering responsive | Intersection-observed page slots, costly-page keepalive, bounded DPR, & `content-visibility` in `PdfViewer.tsx`/`PdfViewerBody.tsx` | Visible-page viewer state & page cache in `pdf/src/viewer.js` | N/A — core is processing/rendering engine, not viewport UI | Separate page/render/document locks, render cache, & display model in `EngineMupdf.cpp`/`DisplayModel.cpp` |
| Normalize page coordinates | pdf.js viewport handles scale/rotation; page slot carries PDF scale vars in `PdfViewer.tsx` | Page drawing document converts viewer, page, & object coordinates in `pdf/src/DrawingDocument.js` | `DocxRenderer::DrawPage` converts DPI units to millimetres; `CPage` applies current transform in `DocxRenderer/src/logic/Page.cpp` | `EngineMupdf::Transform` builds view CTM from mediabox, zoom, & rotation in `EngineMupdf.cpp` |

## 2. Text discovery & semantic reconstruction

| Function | ViewRight | ONLYOFFICE SDKJS | ONLYOFFICE core | SumatraPDF |
|---|---|---|---|---|
| Extract visible text | pdf.js `TextLayer` streams text into DOM spans in `PdfViewer.tsx` | `CFile` keeps page text lines/glyph indexes & selection quads in `pdf/src/file.js` | `CPage::AddText` receives Unicode/GIDs, remeasures glyphs, & records positioned content in `DocxRenderer/src/logic/Page.cpp` | `fz_new_stext_page_from_whole_page` + `FzTextPageToUtf8` returns codepoints & per-glyph boxes in `EngineMupdf.cpp` |
| Decode PDF font encodings | lopdf `Document::decode_text` resolves encoding/ToUnicode; exact round-trip gates writes in `pdf_text_edit.rs` | Consumes decoded native glyph/text data | Font manager loads file/name, GID mode, metrics, substitution metadata in `DocxRenderer/src/logic/managers/FontManager.cpp` | MuPDF structured-text device decodes text; Sumatra keeps UTF-8 plus glyph rectangles in `EngineMupdf.cpp` |
| Group glyphs into lines | Browser-visible grouping follows pdf.js text spans; backend retains Tj/TJ operand boundaries | Page lines & glyph ranges are retained by `CFile` in `pdf/src/file.js` | `CPage::BuildTextLines` groups contents by baseline proximity & space-width thresholds in `DocxRenderer/src/logic/Page.cpp` | `fz_stext_line` ordering becomes text with hard/soft line separators; selection rectangles regroup glyphs by vertical overlap in `EngineMupdf.cpp`/`TextSelection.cpp` |
| Group lines into paragraphs | N/A | Editable shapes reuse paragraph/run model once native scan returns shapes | `CPage::BuildTextLineGroups` then `BuildParagraphs`; `AnalyzeTextLines` detects effects, diacritics, superscript/subscript, & drop caps in `Page.cpp` | N/A — structured text preserves blocks/lines but Sumatra does not build editable paragraphs |
| Infer tables | N/A | Editable SDK can operate on table objects supplied by document model | `CPage::BuildTables` & text-cell grouping exist in `Page.cpp` (table build is currently disabled in `Analyze`) | N/A |
| Preserve source provenance while grouping | Page + same-string occurrence only in `PdfEditLocation`; no stream/operator/glyph provenance crosses frontend/backend | Scanned shapes are marked `SetFromScan(true)` but original PDF operator identity is not exposed to editor | Converted writer objects have PDF ref IDs, but scan output becomes OOXML/PPTY shapes rather than stable source text spans | Glyph indexes/boxes are stable only inside extracted page text; no editing provenance |

## 3. Selection & inline interaction

| Function | ViewRight | ONLYOFFICE SDKJS | ONLYOFFICE core | SumatraPDF |
|---|---|---|---|---|
| Hit-test text | Delegated click finds `.textLayer span`; `computeOccurrenceIndex` counts matching spans in `pdfTextEdit.ts`/`PdfViewer.tsx` | `CFile` hit-tests page line/glyph ranges & produces selection quads in `pdf/src/file.js` | N/A — UI hit testing lives in SDKJS | `FindClosestGlyph` prefers containing glyph, then nearest center; half-glyph decides caret side in `TextSelection.cpp` |
| Select text ranges | Native browser/pdf.js text selection; existing-edit mode currently selects one span | Document/controller selection supports run/paragraph content & drawing-object text in `pdf/src/document.js`/`GraphicObjects.js` | Scan reconstructs text shapes consumed by SDKJS | `TextSelection` stores page/glyph endpoints & builds clipped per-line rectangles in `TextSelection.cpp` |
| Edit existing text directly on page | Current selection opens `PdfTextEditBar` above document, not at text position | Selected editable shape enters word-processing text content; `asc_enterText`, cursor movement, delete, & calculated text properties operate inline in `pdf/src/document.js` | Core supplies scanned shapes & PDF writes; no UI | N/A — text is selectable, not editable |
| Keyboard/IME editing | Single HTML input handles Enter/Escape; no range/caret model beyond one string | Shared word editor handles caret, selection, paragraph/run operations, keyboard commands, & composition paths | N/A | Keyboard text selection exists in `SelectTextKeyboard.cpp`; no content editing |
| Keep toolbar out of typing flow | Existing-text input currently occupies top bar; annotation modes & FreeText size are toolbar controls | Toolbar/ribbon invokes commands, while active text editing occurs in selected page object | N/A | Selection toolbar offers actions on selected text; no typing flow |

## 4. Editable object model

| Function | ViewRight | ONLYOFFICE SDKJS | ONLYOFFICE core | SumatraPDF |
|---|---|---|---|---|
| Represent existing page text for editing | `PdfTextEditSelection` contains page, original string, & occurrence index | Scanned PDF page becomes drawing shapes with text-body paragraph/run model in `pdf/src/document.js`/`GraphicObjects.js` | `ScanPageBin`/`ScanPagePptx` renders page through `DocxRenderer`, analyzes content, & serializes editable shapes in `DocxRenderer.cpp`/`Page.cpp` | N/A |
| Convert page into editable scene | N/A | `CPDFDoc.EditPage` calls `nativeFile.scanPage`, loads fonts/images, deserializes drawings, marks them from-scan, adds them to page, & recalculates in `pdf/src/document.js` | `CPage::Analyze` builds lines, paragraphs, shapes, effects, ordering, & serialized OOXML/PPTY shape output | N/A |
| Edit text properties | Existing content inherits source font only; FreeText annotations expose size in `usePdfEditor.ts` | `GetCalculatedTextPr`, `AddTextWithPr`, paragraph/run property commands, & graphic-object controller formatting in `pdf/src/document.js` | Font/style/paragraph managers serialize editable shape text with measured metrics | FreeText annotation font, size, color setters exist in `Annotation.cpp`; existing page text has none |
| Add text | pdf.js FreeText annotation via `AnnotationEditorLayer` | Adds text through active document content; can create text rectangle from selected/pasted content | PDF writer can emit text while editing page | Creates MuPDF FreeText annotations through annotation APIs |
| Edit drawings/images | pdf.js Stamp & Ink annotation editors; no base-page object editing | Drawing-object controller selects, transforms, adds, removes, & edits shapes/images in `GraphicObjects.js` | Scan captures vector/image commands as ordered shapes; PDF writer emits page graphics | Annotation objects can move/resize; base-page drawings/images are view-only |
| Edit forms & annotations | pdf.js annotation/editor layers support selected editor modes; forms render disabled | PDF document owns fields, annotations, drawings, comments, & history in `pdf/src/document.js` | `CPdfEditor` edits annotations/widgets, resources, appearances, redaction, pages in `PdfEditor.cpp` | Broad annotation/widget wrapper mutation in `Annotation.cpp`; render/save through MuPDF |

## 5. Mutation, history, & persistence

| Function | ViewRight | ONLYOFFICE SDKJS | ONLYOFFICE core | SumatraPDF |
|---|---|---|---|---|
| Target exact existing content | Page + Tj/TJ same-string occurrence; optional approximate coordinates in `pdf_text_edit.rs` | Active editable shape/content selection carries object IDs & text positions | Page edit maps PDF refs into writer object manager, while scanned text editing targets reconstructed shapes | Annotation wrappers retain MuPDF object identity; existing page text cannot mutate |
| Replace existing text | `apply_edits_to_operand` decodes Tj/TJ operand, replaces first matching Unicode substring, re-encodes, & preserves operator position | Shared paragraph/run editor mutates content model, then drawing recalculates | Writer emits edited page drawing objects/resources | N/A |
| Handle missing font glyphs | Detects embedded coverage; reuses font when round-trip exact; otherwise inserts Base14 WinAnsi fallback around edited operand in `pdf_text_edit.rs` | Loads font map & substitutes/embeds through shared font services | Font manager selects files, metrics, GIDs, substitution, styles, & PDF resources | Annotation appearance font selection only; MuPDF owns serialization |
| Undo/redo transaction | Existing-text backend write is immediate & outside pdf.js annotation history | `StartAction`/`FinalizeAction` wrap `AscCommon.History`; selection, recalc, locks, & interface updates are transaction-scoped in `pdf/src/document.js` | Writer/object manager performs effects; SDKJS owns user history | Annotation undo position & saved undo position drive dirty state in `EngineMupdf.cpp` |
| Preserve untouched content | lopdf rewrites selected page's combined `/Contents` into one new encoded stream; other pages/objects remain | On edited scanned page, save emits `ctPageClear` before replacement drawing content in `pdf/src/viewer.js` | `CPdfEditor` supports append/new modes, but edited scanned page content is reconstructed by writer | Annotation saves can be incremental when MuPDF permits; base content remains untouched |
| Save updates | Existing text uses base64 + atomic `documents::write_bytes`; pdf.js annotations return `saveDocument()` bytes for app save pipeline | Viewer serializes page/drawing/annotation changes for native editor | `CPdfEditor` supports `WriteAppend`/`WriteNew`, xref/trailer rebuild, `AddToFile`, & `SaveToFile` in `PdfEditor.cpp` | `EngineMupdfSaveUpdated` uses `pdf_save_document`, incremental when permitted, with compression & error callback |
| Dirty state | pdf.js annotation storage drives dirty; existing-text edit immediately writes file | History/actions & object change tracking drive document modified state | N/A at UI level | `modifiedAnnotations`, undo position, & saved undo position in `EngineMupdf.cpp` |

## 6. Failure containment & quality properties

| Function | ViewRight | ONLYOFFICE SDKJS | ONLYOFFICE core | SumatraPDF |
|---|---|---|---|---|
| Degrade when editor layer fails | `AnnotationEditorLayer` construction/render is caught per page; base canvas remains visible in `PdfViewer.tsx` | Feature checks & action finalization protect editor state; page edit loads required assets before insertion | Scan starts from cleared document state & serializes only analyzed valid shapes | MuPDF exceptions are caught around extraction, render, & save; failures return empty/false & log error |
| Bound malformed/hostile input work | ToUnicode stream capped at 8 MiB; lopdf decode failures skip page safely in `pdf_text_edit.rs` | Native parser boundary handles source bytes; JS works on decoded structures | Native parser/render pipeline has explicit object/ref management | MuPDF contexts plus exception guards; render/text locks prevent concurrent document corruption |
| Test targeting/fidelity mechanics | Rust tests cover Tj/TJ, Identity-H, ToUnicode, WinAnsi, glyph fallback, exact occurrences, & round trips; frontend tests cover span targeting/hook behavior | Source contains editor/model unit suites outside inspected functions; concrete feature behavior is integrated across document/controller code | Renderer/PDF modules contain native tests outside this focused scan | `TextSelection_UnitTests`, annotation tests, & engine issue-regression paths are present in source |

## 7. Function-first synthesis

| Function | Best observed implementation | Reason |
|---|---|---|
| Fast cross-platform viewing | ViewRight + pdf.js, with Sumatra locking/selection ideas | ViewRight already has web-native layers, lazy page slots, links, annotations, search, & Tauri delivery; Sumatra adds stronger glyph-hit & concurrency patterns |
| Mature inline text interaction | ONLYOFFICE SDKJS | Reuses full word-processing paragraph/run model inside selected page shapes, including caret, selection, formatting, history, & recalc |
| Recover editable structure from arbitrary PDF | ONLYOFFICE core | Converts renderer output into measured contents, lines, groups, paragraphs, shapes, styles, & ordered output objects |
| Preserve untouched PDF fidelity | Sumatra annotation save pattern + ViewRight sparse backend | Both leave unrelated base content intact; ONLYOFFICE page clear/reconstruction has broader fidelity blast radius |
| Best target architecture for ViewRight | New sparse editable-page graph | Combine stable glyph/source locators, geometry-grouped text islands, inline DOM editing, local re-layout, & minimal changed-island serialization; fall back to full-page reconstruction only when source cannot be safely patched |

