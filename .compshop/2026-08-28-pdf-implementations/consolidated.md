# PDF implementation atom matrix — consolidated

Inputs: independent inventories A & B. Repositories: MuPDF `5fe54cef1e233e4823ae743eacd00c35e96f1062`; ONLYOFFICE SDKJS `72b0421c0bbf9d01eed9cf14834ae47eb2df1b50`; ViewRight vendor PDF at `fdaa025a` plus existing working-tree changes. This consolidation preserves each material atom from either inventory; all identified conflicts were reconciled against operative source.

## 1. Engine & lifecycle

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Core boundary | Native C PDF engine in `source/pdf`, public C API in `include/mupdf/pdf`, using Fitz. | JavaScript editor/model in `pdf/src` over native/WASM `drawingfile` engine; engine internals are outside readable SDKJS source. | React/TypeScript + pdf.js for viewing/annotation editing; Rust + lopdf for existing-text stream mutation. |
| Open document | Stream/archive/file variants through `pdf_open_document*` (`include/mupdf/pdf/document.h`). | `CFile.loadFromData*` opens through engine handle (`pdf/src/file.js`, `engine/drawingfile*.js`). | pdf.js `getDocument` through brokered URL/range transport (`usePdfDocumentLoader.ts`). |
| Close/resource lifetime | Explicit `pdf_drop_document`; Fitz store/resources use explicit drop semantics. | `CFile.close` closes native handle & clears pages (`pdf/src/file.js`). | Loader aborts/destroys tasks, proxy, worker & rendered page layers (`usePdfDocumentLoader.ts`, `PdfViewer.tsx`). |
| Password open | `pdf_needs_password` & `pdf_authenticate_password`. | Password load/check surfaces exist through engine. | pdf.js password prompt/retry is wired. |
| Permission enforcement | `pdf_has_permission`; crypt layer parses encryption state. | Backend-dependent: browser/WASM calls real `_CheckOwnerPassword`/`_CheckPerm`; native JS shim returns `true` for both, while public API trusts those results (`pdf/src/engine/drawingfile.js:199-200`; `drawingfile_native.js:84`; `pdf/api.js:5197-5213`). | No PDF permission enforcement found. |
| Malformed-file repair | `pdf_check_document`, repair status, xref repair machinery. | Engine returns file type/error; repair internals not readable. | Loader/page failures surface in UI; no native repair pass found. |
| Page count/load | `pdf_count_pages`, `pdf_load_page`. | `CFile` page APIs + `CPageInfo`. | `PDFDocumentProxy.getPage`; per-page slots. |
| Raster rendering | Separate page/content/annotation/widget runs & pixmap creation. | Native page pixmap converted to Canvas2D/WebGL. | pdf.js canvas render with bounded DPR & 16M-pixel cap. |
| Progressive/range loading | Stream-oriented core APIs & lazy page-tree primitives. | Page-scoped native access; streaming semantics unclear. | Brokered range loading, one worker/document, visibility-driven render. |
| Render resource cache | Fitz store, pixmaps, display lists, page-tree cache. | Canvas cache + native page/font resources. | IntersectionObserver unloading, resource census, canvas/text/editor cancellation. |

## 2. Text, search & navigation

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Text extraction | Fitz structured-text blocks/lines/chars, images & glyph geometry. | Native `getGlyphs`/`getText`; JS selection consumes glyphs. | pdf.js streamed `TextLayer` creates DOM spans. |
| Font metadata | Encoding, ToUnicode, CID/GID, metrics, embedded/substitute/Type3 support. | Native font/GID/CMap bridge + JS font loader. | pdf.js renders source fonts; Rust independently resolves lopdf font encodings for edits. |
| Search | Fitz structured-text search APIs & platform frontends. | `CPdfSearch`, document search & match selection. | Extracted-text search + DOM span highlights. |
| Search result geometry | Hit quads/rectangles. | Native/JS page/glyph matches & selection quads. | Highlight mapping to text spans. |
| Pointer hit testing | Structured glyph geometry + platform pointer mapping. | Nearest-glyph/position selection logic. | DOM span click; Rust accepts occurrence & x/y fallback. |
| Multi-line selection | Structured characters/lines support selection; platform UI exists. | Selection tracks page/line/glyph endpoints & quads. | Existing-text edit targets one clicked span, not arbitrary multi-line selection. |
| Search-to-redaction | Platform annotate flow can create redaction marks from search hits. | Search selection feeds redaction annotation creation. | Not found. |
| Links | Parse/load/create/delete link primitives; host controls policy. | Link objects & native link extraction. | pdf.js link layer; external schemes restricted to http(s)/mailto. |
| Outline/bookmarks | Outline & page-label APIs exist; frontend coverage varies. | Bookmark/structure model & UI. | Outline navigation is loaded. |
| Thumbnails | No single core thumbnail editor; platform frontends render pages. | Thumbnail UI/cache; drag/drop integrates page movement. | React thumbnails surface. |
| Rotation | Page transforms & writable PDF object primitives. | Persisted page rotation commands. | Viewport rotation only; persisted rotation not found. |

## 3. Existing page-text editing

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Turn rendered glyphs into source edits | Structured text + object/content APIs exist, but no turnkey arbitrary existing-text replacement workflow was found. | Does not prove raw-run replacement. `asc_EditPage` calls native `scanPage`, reconstructs page as editable `CPdfShape`/graphic-frame/image drawings, marks page recognized, then imports fonts/images (`pdf/api.js:773-794`; `pdf/src/document.js:6060-6268`). | Rust scans `Tj`/`TJ` operands & replaces matched byte strings. |
| Convert original page into editable objects | Host would need to build conversion/reconstruction. | Fully wired: native scanner returns OOXML/binary shapes; JS imports them, enables text auto-fit, adds drawings, & marks source page recognized (`pdf/src/document.js:6083-6137,6261-6268`). | Not found. |
| Target duplicate occurrences | No ready occurrence-index API found. | Page/glyph geometry exists; raw-run targeting unclear. | Page + DOM-order occurrence index; x/y fallback. |
| Decode original text | Full core font/CMap/ToUnicode machinery. | Native engine decodes glyph/font data; replacement contract opaque. | lopdf encoding + ToUnicode resolution. |
| Encode replacement | Core can author content/resources, but existing-run workflow must be built. | Native engine behavior unclear. | Round-trips into source encoding where possible. |
| Missing/subset glyphs | Rich font embedding/substitution primitives; no existing-run policy found. | Added text/font loader exists; source-run fallback unclear. | Checks subset coverage; can introduce Base-14 WinAnsi fallback; otherwise reports unsupported glyphs. |
| Fragmented/wrapped text | Glyph geometry can expose fragments, but no ready cross-operator replacement algorithm found. | Reconstruction bypasses raw `Tj`/`TJ` fragmentation by scanning whole page into shapes; conversion fidelity depends on native scanner output. | Operator/run-oriented matching; visually contiguous split phrases can be `not_found`. |
| Reflow surrounding content | No general existing-content semantic reflow workflow found. | Reconstructed shapes receive text auto-fit, then normal drawing text editing/layout applies (`pdf/src/document.js:6089-6103`). | No reflow; preserves absolute operator positioning. |
| Persist existing-text edit | General PDF write/save APIs could persist host mutations. | Save writes `ctPageClear` for recognized edited pages, then serializes reconstructed drawings, replacing original page content (`pdf/src/viewer.js:4613-4643`). | Separate lopdf compress/save path, then app bytes are written. |

## 4. New text, images & graphics

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Add FreeText | FreeText annotation creation + appearance APIs; GL annotate UI. | `AddFreeTextAnnot` + rich FreeText model. | pdf.js FreeText editor. |
| Edit FreeText content | Contents/rich contents/default appearance/layout setters. | Content, rich text, resize & text-box layout. | pdf.js editor storage supports created FreeText. |
| Added-text font family | Core can add/select simple/CID/CJK fonts; UI varies. | Font-name API + font loader. | No font-family picker found. |
| Added-text font size | Default appearance/text layout APIs; UI varies. | Font-size APIs, up to model limit. | Toolbar supports 6–144. |
| Added-text styling | Color, opacity, quadding, rich contents & appearance synthesis. | Bold/italic/underline/strike/color/alignment/fill/border. | Limited pdf.js editor properties exposed by ViewRight. |
| Insert raster image | Engine-level support is explicit: `pdf_add_image` creates resource & PDF device emits `/Img… Do`; no general image editor UI was found (`include/mupdf/pdf/resource.h:129-133`; `source/pdf/pdf-device.c:900-926`). | `AddImages` inserts drawing objects. | Image file becomes pdf.js Stamp annotation. |
| Replace/recompress existing image | Image rewriter handles compression/subsampling; crop/object replacement UI not found. | General drawing model exists; crop/replace specifics unclear. | Not found. |
| Add image stamp | Annotation appearance can use display-list/image content; no dedicated core UI. | Built-in/image stamp with scale/rotation. | pdf.js Stamp from bitmap file. |
| Shapes/vector drawing | PDF device + line/shape/polygon/ink annotation geometry. | General drawing/shape model & controller. | Ink only; no general shape editor found. |
| Select/move/resize objects | Annotation geometry setters; no general original-page object selection model. | Graphic object controller selects, moves, resizes, removes & edits properties. | Editor selection applies only to newly created annotation overlays. |
| Clipboard object content | Low-level device/object construction; no editor clipboard API found. | Selected-content copy/insert + collaboration hooks. | Existing PDF object clipboard not found. |
| Tables/charts/text art | Not found as high-level PDF editor objects. | Add table/chart/SmartArt/TextArt commands. | Not found. |

## 5. Annotations, comments & redaction

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Annotation type breadth | Broad enum: text/link/FreeText/line/shapes/polygons/markup/redact/stamp/caret/ink/attachment/media/widget/etc. | Broad classes: text/link/FreeText/line/shapes/polygons/markup/stamp/caret/ink/redact/widget/etc. | Displays existing annotations; creates FreeText, Ink, Highlight & Stamp only. |
| Create/delete annotations | Public create/delete APIs, including links. | Document add/remove commands. | Creates pdf.js editor annotations; existing-annotation delete/edit workflow not found. |
| Geometry/style | Rects/quads/vertices/endpoints/colors/borders/opacity/icons/intent/appearance. | Per-type geometry/style + history. | Limited properties exposed through current UI. |
| Comments/replies | Contents, author, subject, dates, popup & metadata APIs. | Comment/reply model, history & removal. | Comment/reply panel not found. |
| Appearance synthesis | Native annotation/widget appearance generator. | JS drawing/model + native serialization. | pdf.js browser appearance + annotation storage. |
| Mark redaction | Redact annotations & platform UI. | Redact annotation creation. | Not found. |
| Apply destructive redaction | Native clean pipeline removes underlying content/links/annotations/images. | Proven: public `ApplyRedact` calls document apply; document sends page quads/fill data to native `RedactPage`; history invokes `UndoRedact`/`RedactPage` for undo/redo (`pdf/api.js:1471-1476`; `pdf/src/document.js:7661-7744`; `pdf/src/history/documentChanges.js:1462-1516`). | Not found. |
| Attachments/media annotations | Core type support & APIs. | Decoder recognizes broad types; dedicated editing unclear. | Not found. |

## 6. Forms, actions & signatures

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Text fields | Widget values, flags, max length, formatting, validation & layout. | Rich text-field editing, cursor, validation, auto-fit, password/multiline. | Form editing disabled (`renderForms:false`). |
| Choice fields | Options, values, multiselect. | Combo/list classes & editable selection. | Not found. |
| Buttons | Check/radio/pushbutton widgets. | Check/radio/pushbutton classes. | Not found. |
| Form events/validation | Mouse/focus/keystroke/validate/calculate/format events. | Form action/event model. | Not found. |
| Form persistence | Widget setters + PDF save. | Native save serializes fields. | Not found. |
| Digital signatures | PKCS#7 sign/clear/verify, certificates, digest & signature widgets. | Signature field/model exists; cryptographic implementation not readable in SDKJS. | Not found. |
| PDF JavaScript/actions | JavaScript source + form/action dispatch in core/platform. | URI/submit/reset/OCG/JavaScript action model. | No PDF JavaScript execution/edit path found. |

## 7. Page & document operations

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Add/insert page | Public add/insert APIs. | AddPage + history/thumbnails. | Not found. |
| Delete page/range | Public page/range delete APIs. | RemovePage(s). | Not found. |
| Move/reorder pages | No direct move operation found. Graft can insert deep-copied page/resources at chosen index; host can rebuild order or graft+delete, but no ready reorder UI/workflow is present (`include/mupdf/pdf/document.h:643-661`; `source/pdf/pdf-graft.c:226-288`). | MovePages + thumbnail drag/drop. | Not found. |
| Split/export pages | Graft/write primitives; no dedicated split UI found. | `SaveForSplit` / native split binary. | Not found. |
| Merge/import pages | Graft maps deep-copy page objects/resources. | Native MergePagesBinary with annotation/form remap. | Not found. |
| Page labels | Read/write/delete label APIs. | Read model present; editing unclear. | Not found. |
| Optional-content layers | OCG count/name/state/config APIs. | Comparable readable implementation not found. | Not found. |
| Structure/bookmarks edit | Outline/structure primitives; exact editor UI varies. | Structure/bookmark viewer; edit behavior unclear. | Navigation only. |

## 8. Save, history, recovery & security

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Full save | Write/save document APIs. | Native engine returns serialized bytes. | pdf.js `saveDocument()` + Tauri write; lopdf text edit uses separate path. |
| Incremental save | Explicit option & capability check. | Semantics not exposed in readable JS. | Not found; whole-document pdf.js serialization. |
| Compression/object streams | Compression, garbage collection, object streams, linearization, cleaning. | Engine-controlled; options not exposed. | lopdf text path compresses; no general controls. |
| Output encryption | Write options include encryption/passwords. | Engine behavior unclear. | Not found. |
| Sanitize/clean | Write/filter options include clean/sanitize & appearance handling. | Native internals unclear. | Not found. |
| Undo/redo | Journal/snapshot model; platform integration exists. | Extensive document/form/annotation/drawing/page history. | Not found for PDF editing. |
| Persistent recovery | Snapshots & load/save journals. | Saved index + history/change records; persistence mechanism differs. | No PDF journal; atomic write is recovery boundary. |
| Dirty state | Document unsaved/repaired state APIs; frontend owns UX. | `History.SavedIndex`. | Annotation-storage callbacks register dirty state; existing text uses separate result/write flow. |
| Atomic destination write | Host/platform responsibility; not established by core. | Not established in inspected JS. | Temp file + file `sync_all` + backup + rename is proven. Rename-over-target is atomic on Unix; Windows first removes destination, leaving a crash window before rename, though rename failure restores backup (`src-tauri/src/documents.rs:363-404`). |
| Crypt/encryption parser | Native encryption dictionaries & signature objects. | Native/WASM internals opaque. | pdf.js/lopdf dependencies own parsing; no ViewRight policy layer found. |
| Link policy sandbox | Host responsibility. | Unclear. | Blocks non-http(s)/mailto external schemes. |

## 9. Integration, UI, tests & limits

| Atom | MuPDF | ONLYOFFICE PDF | ViewRight vendor PDF |
|---|---|---|---|
| Public integration surface | Broad C headers for document/page/object/content/annot/form/save. | Browser JS API over native/WASM bridge. | Tauri commands + React hooks + pdf.js adapter. |
| Ready editor UI | GL/X11 frontends cover viewing, annotation, forms, signatures & some redaction; not a full Acrobat-style object editor. | Broad end-user editor surface for annotations, forms, drawings, page ops, object formatting, history & collaboration. | Narrow toolbar for viewing + four annotation modes + separate clicked-text bar. |
| Collaboration | No PDF collaboration protocol found. | Collaborative editing sends history changes/coauthoring state. | Not found. |
| Packaging boundary | Native C engine + platform wrappers/frontends. | JS editor + native/WASM engine/assets. | Tauri app + bundled pdf.js worker/assets + Rust lopdf. |
| Source visibility | Core mutation/render/save implementation is readable. | JS model/UI readable; central engine internals opaque in SDKJS checkout. | App glue & lopdf mutation code readable; dependency internals external. |
| PDF-focused tests | Core/platform tests exist; full coverage not established. | Browser harness/bookmark tests; engine test depth not established. | Focused frontend tests + many Rust text-edit unit tests; external-PDF fidelity coverage remains narrow. |
| Existing-text ceiling | No turnkey replacement implementation despite strong primitives. | Existing-page editing is reconstruction: native scan converts page into editable drawings, then save clears original content. Direct byte-preserving source-run replacement is not present. | Concrete but narrow Tj/TJ matching; fragmented text & reflow remain gaps. |
| General editor ceiling | Engine breadth is high; high-level original-object editor must be built. | Broadest editor model/UI, but engine behavior & licensing/integration boundary remain material. | Missing page ops, forms, signatures, redaction, general object/image editing, undo/redo & font-family UI. |

## Implementation fit

| Question | Source-grounded answer |
|---|---|
| Best overall end-user editing implementation | **ONLYOFFICE PDF**. It is only candidate here with integrated page reconstruction into editable objects, broad formatting, annotations, forms, page operations, redaction, history & collaboration. |
| Most complete end-user PDF editor | **ONLYOFFICE PDF**: broadest integrated UI/model for objects, annotations, forms, page operations, formatting, history & collaboration. Core binary engine behavior remains less inspectable. |
| Strongest general PDF engine | **MuPDF**: deepest source-visible parser/render/object/font/annotation/form/redaction/signature/save/repair surface. It is not a turnkey arbitrary existing-text editor. |
| Lowest integration cost for current ViewRight | **ViewRight vendor PDF**: already native to app, but capability & fidelity ceiling is far below other two. |
| Most complete existing-page text workflow | **ONLYOFFICE PDF**: converts original page through native `scanPage` into editable shapes/text/images, enables normal object editing, clears original page content on save, then writes reconstruction. This is conversion, not byte-preserving in-place replacement. |
| Best direct in-place text mutation | **ViewRight vendor PDF**, but only for matched `Tj`/`TJ` runs; fragmented text, reflow, font-family & broader object edits remain gaps. MuPDF has strongest primitives but no ready workflow. |

## Reconciled conflicts — source proof

1. **ONLYOFFICE permissions:** both inventories were partly right. WASM enforces real engine checks; native JS bridge stubs checks to `true`. Public edit/print-password API trusts active bridge. Proof: `pdf/src/engine/drawingfile.js:199-200`, `pdf/src/engine/drawingfile_native.js:84`, `pdf/api.js:5197-5213`.
2. **ONLYOFFICE redaction:** A was right. Destructive apply & undo/redo are wired to native engine. Proof: `pdf/api.js:1471-1476`, `pdf/src/document.js:7661-7744`, `pdf/src/history/documentChanges.js:1462-1516`.
3. **MuPDF image insertion:** engine can author images into page content; B was right that no general image-editor workflow exists. Proof: `include/mupdf/pdf/resource.h:129-133`, `source/pdf/pdf-device.c:900-926`.
4. **MuPDF page reorder:** grafting is copy/import primitive, not direct move. No ready reorder workflow was found. Proof: `include/mupdf/pdf/document.h:643-661`, `source/pdf/pdf-graft.c:226-288`, plus only tool/wrapper graft callers.
5. **ViewRight atomic write:** Unix replace is temp→fsync→rename. Windows removes destination before rename, so “atomic on every platform” was too broad. Proof: `src-tauri/src/documents.rs:363-404`.
6. **ONLYOFFICE original-text editing:** both inventories missed decisive workflow. `EditPage` scans original page into editable drawing objects; save clears original page then serializes reconstruction. Proof: `pdf/api.js:773-794`, `pdf/src/document.js:6060-6268`, `pdf/src/viewer.js:4613-4643`.
7. **MuPDF search UI:** B was right. GL frontend has search field, case/diacritic/regex controls & result navigation; X11 also has interactive search. Proof: `platform/gl/gl-main.c:2947-2993`, `platform/x11/pdfapp.c:1250-1295,1757-1782`.
