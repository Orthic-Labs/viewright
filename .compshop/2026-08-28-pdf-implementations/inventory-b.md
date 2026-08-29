# PDF implementation inventory B

Source-only independent inventory. Repositories inspected at requested revisions: MuPDF `5fe54cef1e233e4823ae743eacd00c35e96f1062`, ONLYOFFICE SDKJS `72b0421c0bbf9d01eed9cf14834ae47eb2df1b50`, ViewRight working tree/HEAD `fdaa025a` plus pre-existing changes. Paths and line numbers identify operative source. `Not found` means no implementation was found in scoped source; `Unclear` means source evidence is insufficient.

## 1. Load, render, and navigation

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Open document | `pdf_open_document`/document APIs in `include/mupdf/pdf/document.h`; GL/X11 frontends open through their app state. | `PDFEditorApi.openDocument` in `pdf/api.js:70-107` creates renderer, opens file, initializes events/font loader. | `pdfjs.getDocument` configured through `PdfViewer.tsx`; loader uses brokered PDF ranges and password flow. |
| Page count/load | `pdf_count_pages`, `pdf_load_page` in `include/mupdf/pdf/page.h:32,84`; implementation `source/pdf/pdf-page.c`. | Native `CFile` page APIs in `pdf/src/file.js`; `CPageInfo` in `pdf/src/viewer.js`. | `PDFDocumentProxy.getPage` in `PdfViewer.tsx:334`; per-page slots are mounted. |
| Raster page rendering | `pdf_run_page`, `pdf_run_page_contents`, pixmap utilities in `include/mupdf/pdf/page.h:197-241`; `source/pdf/pdf-run.c`, `pdf-util.c`. | Native `getPagePixmap` via `pdf/src/file.js:getPage`; converts to Canvas2D/WebGL. | `page.render` in `PdfViewer.tsx:408`; bounded DPR canvas and optional print intent. |
| GPU/fallback canvas | Fitz pixmap/display-list devices; platform rendering is selected by frontend. | `getPage` chooses Canvas2D or WebGL and caps Apple/Android canvas dimensions in `pdf/src/file.js:159`. | Canvas path plus browser canvas fallback; resource census and cleanup are tested. |
| Text layer | Fitz structured text device/page APIs in `include/mupdf/fitz/structured-text.h`; platform apps build text pages. | Native `getGlyphs`/text stream APIs in `pdf/src/file.js`; JS selection model consumes glyphs. | `new pdfjs.TextLayer({textContentSource: page.streamTextContent(), container: textDiv})` in `PdfViewer.tsx:430`; renders spans and find highlights. |
| Annotation rendering | Separate `pdf_run_page_annots` and annotation pixmap APIs in `include/mupdf/pdf/page.h`; appearance source `source/pdf/pdf-appearance.c`. | Native engine decodes annotations in `drawingfile_native.js`; `CPageInfo` stores/draws them. | `page.getAnnotations({intent:"display"})` and pdf.js `AnnotationLayer`; `renderForms:false` in `PdfViewer.tsx`. |
| Widget/form rendering | Separate `pdf_run_page_widgets` in `include/mupdf/pdf/page.h:230`; GL form frontend in `platform/gl/gl-form.c`. | Native widget decoding plus JS form classes under `pdf/src/forms/`. | Form annotations are requested with `renderForms:false`; no form editor path found. |
| Links/navigation | `pdf_load_links` in `include/mupdf/pdf/page.h:175`; link APIs in `source/pdf/pdf-link.c`. | `getLinks` in `pdf/src/file.js`; page/document link objects in `pdf/src/annotations/link.js`. | pdf.js annotation/link layer plus `pdfLinkService.ts`; external schemes are constrained to http(s)/mailto. |
| Thumbnails/outline | GL/X11 frontends provide page navigation; no unified thumbnail/outline editor API found in scoped MuPDF headers. | `thumbnails.js`, `CPageInfo`, bookmarks test in `pdf/test/bookmarks.js`; thumbnails support drag/drop page moves. | `PdfThumbnails.tsx`, outline/page-box panels and toolbar navigation. |
| Password/encryption open | MuPDF document open APIs support encrypted documents through core library. | `CFile`/viewer password handling in `pdf/src/file.js` and `pdf/src/viewer.js`. | pdf.js loading/password prompt; brokered range reads. |
| Rotation/viewport | Fitz page transforms and page boxes in `include/mupdf/pdf/page.h`. | Page transform/rotation in `pdf/src/document.js:307,390`; `SetPageRotate` in `:3324`. | Intrinsic page rotation combined with requested rotation in `PdfViewer.tsx`; viewport rotation tested. |

## 2. Text extraction, search, and selection

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Text extraction | Fitz structured text pages/devices; `fz_new_stext_page` and `fz_new_stext_device` in `include/mupdf/fitz/structured-text.h`. | Native `getGlyphs`/text stream through `CFile`; `getText` in `pdf/src/file.js`. | pdf.js text content stream feeds DOM text layer. |
| Structured text | `fz_stext_page`, blocks/lines/chars and structured-text utilities in `include/mupdf/fitz/structured-text.h`. | Glyph/line/selection structures are implemented in `pdf/src/file.js` and `Selection` model. | DOM spans are source for clicked text; no equivalent native structured-text model found. |
| Search | `fz_search_stext_page`, `fz_search_page`, `fz_search_page_number` in structured-text/util headers; X11/GL search frontends. | `CPdfSearch` in `pdf/src/pdfSearch.js`; `CPDFDoc.Search`/`SelectSearchElement` in `pdf/src/document.js:767-795`. | pdf.js find/highlight integration; `PdfTextEditSelection` uses clicked span text. |
| Search result geometry | Fitz returns hit quads/rectangles; redaction/search UI uses them. | `PdfPageMatch`/native matches and selection quads in `pdf/src/file.js`. | Find highlights are applied to text-layer spans; exact editor target carries page/occurrence. |
| Hit testing | Platform UI maps pointer coordinates to page/text; structured text APIs supply character geometry. | `Selection` nearest glyph/position logic and mouse handlers in `pdf/src/file.js`. | DOM span click selection in `PdfViewer.tsx`; backend also accepts x/y fallback. |
| Multi-line selection | Structured text spans lines/characters; platform selection is present. | `Selection` tracks page/line/glyph and quads/start/end points. | Existing-text UI edits one clicked span target, not arbitrary multi-line source selection. |
| Search-to-redaction | GL annotate frontend finds text and creates redactions; `AddRedactAnnot` equivalents are in platform code. | `CPDFDoc.Search` plus `AddRedactAnnot` in `pdf/src/document.js:5788`. | No source-grounded search-to-redaction workflow found. |

## 3. Existing PDF text editing

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Locate source text runs | No public existing-text replacement API found in inspected MuPDF PDF headers/source; `pdf_page_write` records new content. | No direct raw content-stream replacement API found in inspected `pdf/`; model editing targets drawings/annotations, while native engine exposes glyphs. | `src-tauri/src/commands/pdf_text_edit.rs` scans `Tj`/`TJ` operands across page content streams. |
| Occurrence targeting | No source-grounded occurrence-index replacement API found. | Selection/match objects carry page/glyph geometry; exact raw-run replacement is `Unclear`. | `PdfTextEditSelection.occurrenceIndex`; frontend computes DOM-order occurrence and backend matches page + occurrence. |
| Encoding/ToUnicode | Core PDF font/encoding machinery is used by rendering and appearance synthesis. | Native engine decodes fonts/glyphs; exact replacement encoding contract is not exposed in inspected JS. | lopdf font decoding and ToUnicode mapping in `pdf_text_edit.rs`; replacement is round-tripped into the existing encoding where possible. |
| Subset/missing glyph handling | Appearance code adds simple/CID fonts and CJK support; no existing-run replacement behavior found. | FreeText/font loader handles available fonts; source-text fallback behavior is `Unclear`. | Base-14 WinAnsi fallback; unsupported scripts are reported as skipped rather than silently corrupted. |
| Split/wrapped source text | No source API indicates matching across fragmented content operators. | Native text stream/glyph model can represent fragments; replacement across raw fragments is `Unclear`. | Matching is operator/run-oriented; wrapped or color-split visible phrases can remain not-found, reflected by `edits_not_found`. |
| Mutation persistence | MuPDF write/save APIs persist document changes, but existing-text replacement implementation was not found. | `DocumentRenderer.Save()`/native save serializes model changes. | Tauri command uses `doc.compress(); doc.save_to`; base64 bytes are written atomically through documents API. |

## 4. New text, images, and object editing

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Add free text | `pdf_create_annot` with FreeText plus appearance APIs; GL annotate panel exposes FreeText. | `AddFreeTextAnnot` in `pdf/src/document.js:6825`; rich text, alignment, callout, fill/border. | pdf.js AnnotationEditor FreeText through `usePdfEditor`; toolbar size range 6–144. |
| Edit free-text content | `pdf_set_annot_contents`, rich contents/default appearance and text layout APIs in `annot.h`. | `freeText.js` supports `SetContents`, rich content, fonts, resize, text box. | Editor storage/save path supports pdf.js free-text annotations. |
| Font family for added text | Appearance synthesis can select simple/CID/CJK fonts; platform exposes appearance controls. | `put_TextPrFontName` in `pdf/api.js:3646+`, font loader applies family. | Toolbar exposes size; no source-grounded font-family picker for pdf.js free text found. |
| Font size for added text | `pdf_set_annot_default_appearance` and text-widget layout; explicit platform UI controls vary. | `put_TextPrFontSize` in `pdf/api.js:3638-3644`, capped at 300; increase/decrease APIs. | Toolbar exposes 6–144 size control. |
| Text emphasis/color/alignment | FreeText default appearance, quadding, rich contents and appearance synthesis in `annot.h`/`pdf-appearance.c`. | Bold/italic/underline/strike, color, alignment and annotation formatting APIs in `pdf/api.js`. | pdf.js editor’s supported formatting is limited to exposed FreeText UI; color/font controls are not equivalent to ONLYOFFICE’s full API. |
| Insert image | No high-level image insertion editor found; `pdf_rewrite_images` rewrites existing image resources. | `AddImages` in `pdf/src/document.js:7069` inserts image drawings. | Image stamp uses pdf.js editor `pasteEditor({mode:"stamp"},{bitmapFile:file})`; no general embedded-image object editor found. |
| Image stamp | No dedicated high-level stamp-image UI in core headers; annotation appearance can be set from display list. | `AddStampAnnot` supports built-in or image stamps with scale/rotation. | Toolbar file input adds image stamps. |
| Shapes/drawing objects | Annotation creation and geometry APIs cover line/square/circle/polygon/polyline/ink; PDF device records graphics. | Drawing model supports shapes, object selection and formatting in `GraphicObjects.js`. | pdf.js editor supports Ink; no general shape object editor found. |
| Text art/complex objects | No high-level text-art/chart/table API found. | `AddTextArt`, `AddChart`, `AddTable`, `AddSmartArt` in `pdf/src/document.js:6589-6740`. | Not found. |
| Object select/move/resize | Annotation rect/geometry setters; no general source-object selection model in inspected core. | `GraphicObjects.js`/document controller support selection, move, resize, remove and properties. | pdf.js editor layer supports editor selection for newly created annotation overlays only. |
| Copy/paste selected content | Display-list/device APIs can construct content; no general editor clipboard API found. | `GetSelectedContent2`/`InsertContent` and collaborative editing hooks. | Not found for existing PDF objects; image file input is a separate stamp flow. |
| Crop/replace existing image | Image rewriter changes compression/subsampling; no source-grounded crop/object replacement editor. | General drawing object APIs exist, but PDF image crop/replace specifics are `Unclear`. | Not found. |

## 5. Annotations, comments, and redaction

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Annotation type coverage | `pdf_annot_type` includes text/link/FreeText/line/square/circle/polygon/polyline/highlight/underline/squiggly/strikeout/redact/stamp/caret/ink/file attachment/widget and more in `include/mupdf/pdf/annot.h:34-61`. | Annotation classes under `pdf/src/annotations/` include text, polyline, square, highlights, link, ink, FreeText, circle, polygon, line, stamp. | pdf.js editor modes are None/FreeText/Highlight/Stamp/Ink; existing annotations render through AnnotationLayer. |
| Create/delete annotations | `pdf_create_annot`, `pdf_delete_annot`, `pdf_create_link`, `pdf_delete_link`; platform `new_annot`. | `AddAnnotByProps`/`AddAnnot` and `RemoveAnnot` in `pdf/src/document.js:3735-3759,4443`. | New editor annotations are created via pdf.js UI manager; no existing-annotation delete/edit workflow found. |
| Style/geometry | Color, opacity, border, width/dash/cloudy effect, quads, vertices, line endpoints, icons, intent and appearance setters in `annot.h`. | Base annotation setters plus per-type geometry/style; `api.js:3213-3448`. | pdf.js editor defaults and limited toolbar controls; no broad style API exposed in ViewRight UI. |
| Comments/replies | Contents, author, subject, dates, popup, language and metadata APIs; platform comment editing. | Comment/reply/in-reply metadata and history classes; `RemoveComment`. | Not found beyond annotation editor content; no comment/reply panel implementation found. |
| Redaction mark | Redact annotation type, `pdf_apply_redaction`, `pdf_redact_page`, appearance and clean filters. | `AddRedactAnnot` creates quads; source for applying/removing underlying content is not clearly exposed. | Not found. |
| Apply redactions | `pdf_apply_redaction` in `annot.h`; `source/pdf/pdf-clean.c` removes content/links/annotations; GL UI can process all pages. | Native engine may apply on save, but an explicit apply API was not found in inspected JS. | Not found. |
| Appearance synthesis | `source/pdf/pdf-appearance.c` synthesizes annotation/widget appearances including variable text and markup. | Annotation classes draw through native/model graphics; FreeText has rich content/font handling. | pdf.js AnnotationLayer/editor supplies browser-side appearances; serialized annotation storage is saved by pdf.js. |
| Attachments/media | Annotation enum includes FileAttachment, Sound, Movie, RichMedia, 3D; APIs are core-level. | Annotation decoder recognizes broad annotation data; dedicated attachment editor is `Unclear`. | Not found. |

## 6. Forms and signatures

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Text fields | Widget/form APIs, text max length/format, flags and `pdf_set_text_field_value`; layout in `pdf-appearance.c`. | `forms/text.js`: value, char limit, multiline/password/rich text, cursor/edit/validation/layout. | Not found as an editable form workflow; `renderForms:false`. |
| Choice fields | Choice options, multiselect, values and widget APIs in `include/mupdf/pdf/form.h`. | `combobox.js`/`listbox.js`: options, value/index, editable and selection. | Not found. |
| Buttons | Button/radio/pushbutton flags and widget APIs. | checkbox/radiobutton/pushbutton classes. | Not found. |
| Form events/validation | `pdf_activate_event`, calculate/format/keystroke/validate event APIs in `form.h`; GL form frontend dispatches focus/mouse events. | `formActions.js`, field validation and action APIs. | Not found. |
| Signatures | Create signature widget, sign/clear, certificate/digest validation APIs in `form.h`; `pdf-signature.c`; GL UI. | `forms/signature.js` and native signing support surface; exact cryptographic implementation is `Unclear` in inspected JS. | Not found. |
| Form value persistence | MuPDF widget setters update/save PDF fields. | Native `Save` serializes fields and model changes. | No form save/edit path found. |

## 7. Page operations

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Add/insert page | `pdf_add_page`, `pdf_insert_page` in `document.h:718-734`. | `AddPage` in `pdf/src/document.js:3129`; updates pages/thumbnails/history. | Not found. |
| Delete page/range | `pdf_delete_page`, `pdf_delete_page_range` in `document.h:745-759`. | `RemovePage`/`RemovePages` in `pdf/src/document.js:3212-3259`. | Not found. |
| Move/reorder pages | Graft/copy APIs support page construction; direct reorder UI not found in scoped MuPDF source. | `MovePages` in `pdf/src/document.js:3268`; thumbnail drag/drop calls it. | Not found. |
| Rotate pages | Page/page-box transforms; page rotation is writable through core document objects. | `SetPageRotate`/`RotatePages` in `pdf/src/document.js:3324+`. | Viewer can rotate viewport; no source-grounded persisted page-rotation editor found. |
| Page labels | `pdf_lookup_page_label`, `pdf_lookup_page_number_from_label`, label setters in `document.h:764-778`. | Page metadata/bookmark model; page-label editing is `Unclear`. | Not found. |
| Graft/copy pages | `pdf_graft_object`, `pdf_graft_page`, mapped-page APIs in `document.h:597-661`. | Native engine page/document model; direct graft API not exposed in inspected JS. | Not found. |

## 8. Save, serialization, and recovery

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Save PDF | `pdf_write_document`/`pdf_save_document` in `document.h:842-847`; GL/X11 save flows call them. | `DocumentRenderer.Save()` through `PDFEditorApi.asc_nativeGetPDF` in `pdf/api.js:224`; viewer `Save` in `pdf/src/viewer.js:4504`. | `pdfDoc.saveDocument()` in `usePdfEditor`; app saver writes returned bytes. Existing text path saves separately in Rust. |
| Incremental save | `pdf_write_options.incremental` and `pdf_can_be_saved_incrementally`; signatures considered by GL save. | Native save mode exists but incremental semantics are not exposed in inspected JS. | pdf.js full document byte serialization; no incremental-save option found. |
| Compression/linearization | Write options include compression, object streams, garbage collection, linearization, clean/sanitize, reproducible output. | Native engine controls serialization; exact compression options not exposed in inspected JS. | No compression/linearization controls; Rust existing-text save calls lopdf `compress`. |
| Encryption/password output | MuPDF write options include encryption/password fields. | Native engine opens/saves protected documents; output options are `Unclear`. | No source-grounded password/encryption output editor found. |
| Snapshot/journal | `pdf_save_snapshot`, `pdf_load_snapshot`, journal write/save/load APIs; GL stores `.journal` and snapshots. | History stores merged page base64 and changes; native save is model serialization. | No PDF-specific snapshot/journal; app atomic write is recovery boundary. |
| Dirty/save registration | Platform save state is in frontend app. | `History.SavedIndex` and viewer/API save state. | `annotationStorage` callbacks set `dirty`; `DocumentRouterTable` registers saver; `useDocumentSaver` writes PDF ArrayBuffer. |
| Atomic write | Core save writes target; atomicity is frontend/platform dependent. | Native save path; atomicity is not established by inspected PDF source. | Rust `documents::write_bytes` path is atomic and broker-authorized. |
| Split/export | `pdf_write_document`/graft APIs; no dedicated split UI found. | `SaveForSplit` in `pdf/src/viewer.js:5033`. | Not found. |

## 9. Fonts, layout, and appearance

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Font selection/embedding | Appearance code uses `pdf_add_simple_font`, `pdf_add_cid_font`, CJK fonts; core font resources are operative. | Font loader, font-name/size APIs and FreeText font inventory (`GetAllFonts`). | pdf.js renders source fonts; existing-text Rust path uses source encoding and base-14 fallback only when needed. |
| Text layout/wrapping | `write_variable_text`, `break_string`, `pdf_layout_text_widget`, Fitz story/layout support. | FreeText text-box layout and form text layout; rich text model. | pdf.js FreeText editor layout; existing source-text replacement preserves operator positioning rather than reflowing. |
| Alignment/appearance | Annotation quadding, default appearance, color/interior color, opacity and appearance generation. | Alignment, fill/stroke/opacity/width/line-style APIs. | pdf.js editor defaults; UI exposes limited controls. |
| PDF content writer | `pdf_new_pdf_device`/`pdf_page_write` in `include/mupdf/pdf/document.h`; implementation `source/pdf/pdf-device.c` records graphics into content streams. | Native drawingfile engine serializes model/drawings. | Existing text uses lopdf content-stream mutation; pdf.js save serializes annotation storage. |

## 10. History and collaboration

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Undo/redo | Journal/snapshot facilities; platform GL journal handling. | `PDFEditorApi` undo/redo calls `getPDFDoc().DoUndo/DoRedo`; extensive `history/*Changes.js`. | Not found for PDF editor state; app dirty/save only. |
| Persistent edit history | `.journal` and snapshots in GL save path. | `History.SavedIndex`, page-base64 merges and change classes. | No persistent PDF edit history found. |
| Change granularity | Core journal records document operations. | Annotation/form/drawing/document/page change classes with Undo/Redo. | pdf.js annotationStorage stores current editor objects; no operation journal found. |
| Collaboration | No collaborative PDF editor protocol found in scoped MuPDF source. | `CollaborativeEditing.js` sends history changes/coauthoring save state. | Not found. |

## 11. Security, reliability, and performance

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Link/security policy | Core parses links; platform handles navigation; no policy layer identified in scoped core. | Native/document engine link actions; policy layer is `Unclear`. | `pdfLinkService.ts` blocks non-http(s)/mailto schemes; Tauri PathBroker authorizes local PDF reads/writes. |
| Redaction safety | Dedicated apply/clean pipeline removes underlying page objects, links and annotations. | Redaction annotation creation is present; irreversible application is `Unclear`. | No redaction implementation found. |
| Malformed-input handling | Mature core parser/device APIs and save sanitation options; exact recovery behavior not inferred. | Native engine handles parsing; failure behavior is `Unclear`. | pdf.js load/render failures surface through loader/UI; Rust returns structured edit errors/skips. |
| Range/progressive loading | Core document APIs support stream contexts; platform loaders manage file access. | Native file abstraction; streaming details are `Unclear`. | Brokered range URL loader and worker setup; tested range configuration. |
| Cache/resource lifecycle | Fitz contexts, pixmaps, display lists and explicit drops. | Canvas cache plus native page resources; max canvas guard. | Intersection observer renders visible pages; render/text/editor cleanup cancels tasks and removes resources. |
| Large-document UI | Platform frontends manage page rendering/search; exact virtualization is `Unclear`. | Viewer/page model and thumbnail cache; exact virtualization is `Unclear`. | All page slots remain mounted with `contentVisibility:auto`; rendered resources are cleaned, so DOM scales with page count. |
| Native/browser boundary | C library and platform frontends. | JS API over native/WASM `drawingfile` engine. | Browser pdf.js frontend plus Tauri Rust lopdf backend; no MuPDF/ONLYOFFICE vendor code. |

## 12. UI, packaging, tests, and limits

| Function | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Editor UI tool coverage | GL annotate panel exposes text/FreeText/stamp/caret/ink/shapes/markup/file attachment/redact; GL form UI handles widgets/signatures. | PDF API and document controllers expose annotations, forms, drawings, text art, images, tables/charts and page operations. | `PdfToolbar.tsx` exposes thumbnails/outline/zoom/fit/rotate plus FreeText/Ink/Highlight/Stamp; existing text edit is separate bar. |
| Native/public integration surface | C headers cover document/page/annotation/form/image rewrite/recolor/write. | `pdf/api.js` exports save, page, annotation, field, text-property and drawing operations. | Tauri commands `editPdfText`, registered PDF saver, brokered loader and pdf.js editor adapter. |
| Packaging/runtime | C core plus platform frontends; source build/runtime packaging is outside scoped implementation files. | `drawingfile_native.js`, `drawingfile.wasm`, engine viewer and JS/C++ bridge. | `pdfjs-dist` `^6.2.108`, worker/viewer CSS, Rust `lopdf` `0.44.0`. |
| Tests | Core/platform test sources exist, but a complete PDF test inventory was not established from scoped source. | `pdf/test/base.js`, `bookmarks.js` and browser-style harness; broad assertion coverage not established. | Focused tests cover editor adapter, text-edit matching/save calls, viewer rendering/rotation/ranges, toolbar/search/link services; Rust text-edit module has many unit tests. |
| Existing-text fidelity limit | No replacement implementation found in inspected MuPDF source. | Raw source-run replacement not found; model/native editing is present but mapping to arbitrary existing text is `Unclear`. | Operator/run matching can fail for visually contiguous text split across content runs; replacement does not reflow layout and unsupported scripts skip. |
| General object/form fidelity limit | Core APIs are broad; platform/editor behavior varies by frontend. | Broad native model coverage; exact proprietary engine behavior is not provable from JS wrappers alone. | New annotation overlays are supported, while page ops, existing image/object edits, forms, signatures and redaction application were not found. |
| Distribution/licensing surface | Source headers include Artifex licensing notices; exact commercial/AGPL choice is outside this source-function inventory. | `pdf/api.js` carries AGPL notice. | Scoped PDF files show third-party pdf.js/lopdf composition; no license conclusion is drawn here. |

## Adversarial self-review

- Re-checked each concrete row has exactly one MuPDF, one ONLYOFFICE PDF and one ViewRight cell; unique capabilities were retained rather than collapsed into “PDF editing.”
- Removed unsupported claims that MuPDF or ONLYOFFICE directly replace arbitrary existing text; those cells now say `Not found`/`Unclear` where source evidence did not establish it.
- Kept source-only boundaries: no README/docs/root Markdown, prior inventory, sibling output, benchmark or web material was used.
