> Historical (2026-08-21). Current state: docs/FEATURES.md.

# ViewRight PDF — Final Viewer Shape and Editing Path

**Status:** final architecture recommendation / staged future plan  
**Date:** 2026-08-19  
**Primary owner:** `src/documents/pdf/`  
**Current engine:** `pdfjs-dist`  
**Performance authority:** `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`

---

# 0. Final decision

Do **not** migrate the PDF viewer to PDFium now.

The current pdf.js viewer architecture is already strong.

Current PDF.js has an editor/annotation layer plus a public `PDFDocumentProxy.saveDocument()` path, but this must be scoped correctly:

> **PDF.js editor/save support should be treated as annotation/form/editor-layer persistence, not as a promise of arbitrary existing PDF page-content editing.**

The resource-first strategy is:

```text
NOW
pdf.js viewer
+ benchmark range loading
+ keep page/thumbnail virtualization
+ improve lifetime policy

NEXT PDF EDITING
evaluate PDF.js first for:
  annotation/editor-layer changes
  supported form changes

SEPARATELY EVALUATE
structural/page operations

CONTENT/OBJECT EDITING
existing page text/image/content-stream mutation
  → do not assume PDF.js is sufficient
  → likely PDFium/native capability candidate

ONLY IF A REAL REQUIRED GAP REMAINS
introduce PDFium for that specific low-level edit capability
prefer lazy/edit-only native use
do not keep two PDF engines resident by default
```


# 1. Current viewer architecture is strong

Keep the existing:

- pdf.js worker;
- per-page canvas render;
- text layer;
- annotation/link layer;
- outline;
- thumbnails;
- find;
- password handling;
- page/zoom/fit/rotation state;
- print using the already-loaded document;
- viewport virtualization.

---

# 2. Current page virtualization — preserve it

`PdfViewer.tsx` uses an `IntersectionObserver` with overscan.

For ordinary pages:

```text
enters near viewport
→ render canvas + text + annotations

leaves viewport
→ cancel/cleanup
→ remove canvas/text/annotation DOM
```

Keep this.

It is exactly the right memory behavior for long PDFs.

---

# 3. Expensive-page keep-alive

Current code detects pages whose canvas render exceeds a threshold and keeps a bounded number of those pages alive off-screen to avoid re-paying multi-second renders.

That is a sensible performance/memory trade-off.

Current implementation is count-bounded.

### Improvement

Eventually budget by both:

```text
count
+
estimated canvas bytes
```

because four extremely large high-DPI canvases can cost much more than four ordinary pages.

Do not pick a new byte ceiling from intuition.

Instrument:

```text
canvas.width * canvas.height * 4
```

and choose a device-appropriate cap from stress measurements.

---

# 4. Thumbnail virtualization — preserve it

`PdfThumbnails.tsx` already:

- windows the thumbnail list;
- overscans a small number;
- uses an IntersectionObserver;
- removes off-screen canvases;
- reuses the same `PDFDocumentProxy`.

Keep this.

Do not pre-render every thumbnail for a 1,000-page PDF.

---

# 5. P0 transport decision: range-capable paths exist; Windows evidence remains open

ViewRight now has three explicit loading paths:

Rust already serves:

```text
Accept-Ranges: bytes
Range request parsing
206 Partial Content
Content-Range
background-thread range reads
```

and contains a test specifically for pdf.js.

`preparePdfLoading()` selects:

```text
buffer       → fetch full response → Uint8Array → getDocument({data})
url-native   → getDocument({url})
custom-range → ViewRight range transport → getDocument(range source)
```

Normal macOS loads use `custom-range` from recorded WKWebView evidence. Until a recorded WebView2 corpus exists, Windows uses the prior safe `buffer` path. Benchmark mode can still select any path explicitly.

### Range loading path

Prefer:

```ts
pdfjs.getDocument({
  url,
  wasmUrl: pdfJsWasmUrl,
  useWorkerFetch: false,
  // existing platform flags as needed
})
```

or the exact URL/network configuration that makes pdf.js use the custom stream.

Then pdf.js can request byte ranges.

But do not ship solely because requests become `206`.

### Platform + performance gate

Compare on both:

- macOS WKWebView;
- Windows WebView2.

Benchmark:

```text
A. current full-fetch → arrayBuffer → getDocument({data})
B. pdf.js URL/range loading
C. custom PDFDataRangeTransport only if required
```

Fixtures:

- normal text/vector PDF;
- 100MB+ PDF;
- many-page PDF;
- scan-heavy PDF;
- image-heavy PDF;
- password-protected PDF.

Measure first useful page, peak/steady RSS, JS heap where available, request count, bytes before first useful page, total bytes read, late-page scroll latency, CPU/long tasks, Print behavior, and Save/export behavior.

A range implementation is accepted only if it materially improves memory and/or first-use latency without creating an unacceptable protocol/request penalty.

If a platform prevents pdf.js's normal URL range transport, evaluate the smallest custom `PDFDataRangeTransport` bridge. Do not automatically prefer it.

### Acceptance

For the selected loading path:

- behavior is verified on both webview engines;
- first-page and steady-state metrics beat or justify replacing the current path;
- no accidental duplicate full-file fetch occurs during normal viewing;
- Print/Save/export materialize full bytes only where those operations truly require them;
- cancellation destroys outstanding work cleanly.


# 6. PDF.js cleanup

Current loader destroys the loading task on unmount.

Keep explicit cleanup.

Also use/document `PDFDocumentProxy.cleanup()` where appropriate before/while hibernating a live document if it can release fonts/worker-side resources without destroying the pane.

PDF.js documentation warns that retaining loaded fonts increases persistent memory, so default cleanup should not retain them without a measured reason.

Do not call cleanup during active page rendering.

---

# 7. Inactive PDF mount policy

PDF is heavyweight but reconstructable.

Its authoritative state is the file plus lightweight view metadata:

```text
page
zoom
fit
rotation
panel state
```

Therefore:

```text
active PDF
  → live

immediately previous PDF
  → may remain paint-warm

clean PDF after leaving previous slot
  → shell/cold unmount preferred
```

On revisit:

```text
range URL
→ lazy pdf.js chunk
→ reopen
→ restore view metadata
```

There is no unsaved edit state today requiring a background PDF engine to remain live.

When PDF editing arrives, store edit state independently so the same remains true where possible.

---

# 8. Current editing support is deliberately disabled

Current page annotation rendering constructs the annotation layer with:

```text
annotationEditorUIManager: null
annotationStorage: null
renderForms: false
```

So ViewRight is currently a viewer, not an editor.

That is an intentional architecture state, not proof that pdf.js cannot edit.

---

# 9. First PDF editing path: PDF.js for annotation/form/editor-layer work only

Current upstream PDF.js has:

- editor-layer support for annotation-style editing;
- `annotationStorage`;
- `PDFDocumentProxy.saveDocument()`, which returns modified PDF bytes.

This does **not** mean PDF.js should be treated as a general existing-content editor.

Use three explicit capability classes.

## A. Annotation/form/editor-layer editing

Examples:

- highlight;
- ink;
- free-text annotation/editor objects;
- stamp/image annotation/editor objects;
- supported signature/editor annotations;
- supported form values;
- modification of supported annotation/editor-layer entities.

For this class:

```text
evaluate PDF.js first
→ editor/annotation state
→ annotationStorage
→ saveDocument()
→ write bytes
```

## B. Structural/page operations

Examples:

- persistently rotate pages;
- reorder pages;
- delete pages;
- insert/extract pages.

Build an explicit capability matrix against the exact selected version before choosing an engine.

## C. Existing page-content/object editing

Examples:

- modify existing text objects/content streams;
- replace existing embedded page images;
- low-level path/object mutation;
- destructive redaction/content removal.

**Do not describe PDF.js annotation editing as support for this class.**

If these operations are required and PDF.js cannot provide a stable/sufficient API, they form the strongest case for PDFium/native editing.

### Save

For PDF.js-supported annotation/form/editor-layer operations:

```text
pdf.js editor state
→ pdfDocument.saveDocument()
→ Uint8Array
→ brokered/native Save
```

A full output byte array at explicit Save time is acceptable. Do not retain duplicate saved bytes after successful disk write.


# 10. Page operations

The desired PDF product may also need:

- rotate page;
- reorder pages;
- delete pages;
- insert/extract pages.

Do not assume these require PDFium until current pdf.js capability is tested.

Current upstream APIs have continued to gain page extraction/reorganization functionality. Treat this as a capability spike, not an assumption.

If the public/stable-enough API does not meet ViewRight's required operation, that becomes evidence for a native backend.

---

# 11. When PDFium becomes justified

PDFium is justified only when there is a documented requirement such as:

```text
required operation X
cannot be implemented safely with current pdf.js public/stable-enough APIs
or pdf.js save output fails fidelity/performance acceptance
```

PDFium's public embedder API exposes low-level operations including:

- create/delete/move pages;
- insert/remove page objects;
- create/modify text objects;
- transforms;
- generate page content;
- create/remove annotations;
- save a modified document, including incremental/non-incremental modes.

But that is a low-level PDF object API, **not a Word-like reflow engine**.

Replacing arbitrary existing text while preserving font embedding, exact layout and neighboring content is still a difficult product problem.

---

# 12. PDFium integration shape if required

Do not replace pdf.js in one rewrite.

Use a thin native boundary.

Recommended:

```text
Tauri/Rust
  └─ pdfium/
      ├─ PdfiumDocumentHandle
      ├─ edit operations
      ├─ safe save-to-temp
      └─ explicit close
```

ViewRight owns UI and file lifecycle.

PDFium owns only the operations that require it.

### Resource rule

PDFium must be:

- absent from cold launch;
- absent from ordinary PDF viewing if pdf.js remains the viewer;
- initialized only when an edit command requires it;
- explicitly closed after commit/edit session;
- not kept resident for inactive PDF tabs.

---

# 13. Avoid a permanent dual-engine PDF

Bad final state:

```text
every PDF tab:
  pdf.js document + worker
  AND
  PDFium native document
```

That duplicates:

- parsed document state;
- font/image caches;
- page resources;
- binary handles.

If PDFium is introduced, choose one of these bounded models:

## Model A — commit backend

Best initial resource posture.

```text
pdf.js view/editor overlay
→ record edit recipe
→ PDFium loads only at Save for unsupported operations
→ apply recipe
→ save
→ close PDFium
```

Works for operations whose preview can be represented independently.

## Model B — explicit advanced edit mode

```text
view mode: pdf.js
enter advanced edit
→ suspend/destroy pdf.js resources where practical
→ open PDFium session
→ advanced editor
exit
→ close PDFium
→ reopen pdf.js
```

More work, but avoids permanent dual residency.

## Model C — full PDFium renderer/editor

Only after a benchmarked migration proves:

- rendering parity;
- text selection;
- links;
- search;
- outline;
- password handling;
- print;
- accessibility expectations;
- better/equal memory;
- acceptable binary/build footprint.

Do not choose Model C just to unify on one native engine.

---

# 14. Native pixel transport warning

If PDFium ever renders pages natively, do not send full RGBA page bitmaps through:

- JSON;
- base64;
- repeated large IPC copies.

Use the most direct binary/native surface available:

- brokered binary buffer;
- shared/mapped backing where feasible;
- native image surface/texture if Tauri/WebView integration supports it;
- temporary image only as a fallback.

Measure copy cost before choosing architecture.

A “native renderer” can be slower and more memory-hungry if every frame is copied twice into JS.

---

# 15. Toolbar

Current `PdfToolbar.tsx` is presentational and top-mounted.

That product shape is correct.

It does hand-roll some controls rather than using `toolbarPrimitives.tsx`.

Converge visual primitives only when touching the toolbar for editing.

Do not spend a standalone refactor cycle on toolbar purity before:

- range loading;
- mount policy;
- editing-engine decision.

Resource work outranks cosmetic deduplication.

---

# 16. File plan — current viewer

Keep:

```text
src/documents/pdf/PdfViewer.tsx
src/documents/pdf/PdfViewerBody.tsx
src/documents/pdf/PdfToolbar.tsx
src/documents/pdf/PdfThumbnails.tsx
src/documents/pdf/PdfOutline.tsx
src/documents/pdf/usePdfDocumentLoader.ts
src/documents/pdf/usePdfSearch.ts
src/documents/pdf/usePdfViewControls.ts
src/documents/pdf/pdfLinkService.ts
src/documents/pdf/pdfShared.ts
```

P0 change:

```text
src/documents/pdf/usePdfDocumentLoader.ts
src-tauri/src/binary_stream.rs    # likely tests/verification only; range support already exists
```

Future editing files should remain PDF-local.

Do not put PDF editing semantics into the shared rich-text contract.

---

# 17. Implementation order

## P0 — observability + range-loading benchmark

First add the shared runtime/resource counters.

Then benchmark current full-fetch vs URL/range vs custom range transport if needed on macOS WKWebView and Windows WebView2.

Ship only the measured winner.

## P1 — heavyweight eviction

Clean inactive PDF panes cold-unmount after previous-pane warmth.

## P2 — canvas-byte instrumentation

Track rendered canvas byte estimates and tune costly-page keep-alive by count + bytes.

## P3 — PDF.js annotation/form editing spike

Build a contained prototype using current PDF.js editor/save capabilities **only for annotation/form/editor-layer operations**.

Acceptance:

- modify supported editor-layer entities;
- save;
- reopen;
- validate with external readers;
- resource comparison;
- no second engine;
- no claim of arbitrary existing page-content editing.

## P4 — capability matrix

List product requirements vs PDF.js support.

Only unsupported, required operations proceed to PDFium evaluation.

## P5 — PDFium edit-only spike if necessary

Thin native wrapper.

Compare:

- resource use;
- fidelity;
- build/package complexity;
- first edit latency;
- save behavior.

## P6 — stop or consolidate

If PDF.js covers requirements, stop.

If PDFium proves materially better and can replace the renderer without regressions, create a separate migration proposal. Do not smuggle a viewer rewrite into “add editing.”

---

# 18. Acceptance

Viewing:

- PDF chunk lazy;
- macOS first open uses the measured `custom-range` path;
- Windows uses the prior `buffer` path until the WebView2 transport corpus is recorded;
- benchmark mode can exercise `buffer`, `url-native`, and `custom-range` without changing normal defaults;
- no claim of one cross-platform winner is made before both webview engines pass the corpus;
- ordinary off-screen pages unload;
- thumbnail canvases are windowed;
- expensive page retention is bounded;
- clean inactive PDF can become shell state.

Editing:

- PDF.js path tested before adding PDFium;
- Save writes valid modified PDF;
- no permanent dual engine;
- edit state has an external/lightweight owner where feasible;
- no native bitmap base64 IPC.

---

# 19. External primary references

PDF.js:

- API: https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib-PDFDocumentProxy.html
- repository/editor architecture: https://github.com/mozilla/pdf.js
- `saveDocument()` is documented on `PDFDocumentProxy`.

PDFium:

- embedder API guidance: https://pdfium.googlesource.com/pdfium/+/main/README.md
- edit API: https://pdfium.googlesource.com/pdfium/+/main/public/fpdf_edit.h
- annotation API: https://pdfium.googlesource.com/pdfium/+/main/public/fpdf_annot.h
- save API: https://pdfium.googlesource.com/pdfium/+/main/public/fpdf_save.h
- license: https://pdfium.googlesource.com/pdfium/+/main/LICENSE

---

# 20. Final rule

**Do not pay for PDFium until PDF.js has failed a required editing capability. The best resource architecture is the one-engine architecture you already have, with range loading fixed and editing expanded in place where possible.**
