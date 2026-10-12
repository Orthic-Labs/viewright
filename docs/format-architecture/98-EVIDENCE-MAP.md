> Historical (2026-08-22). Current state: docs/FEATURES.md.

# Evidence Map — Current ViewRight Main and External Primary Sources

**Date inspected:** 2026-08-19  
**Repository:** `bogusyogi/viewright` connected GitHub `main`

This file is a navigation aid for the architecture pack. It is not an implementation plan.

---

## Cross-format / lifecycle

- `src/documents/DocumentRouter.tsx`
  - all heavy format viewers are `React.lazy`;
  - Markdown/HTML source chunks are prefetched only after the relevant format opens;
  - image same-folder paging deliberately reuses one viewer instance;
  - `DocumentRouter` is memoized.

- `src/app/tabMountPolicy.ts`
  - `ORDINARY_LIVE_PANE_LIMIT = 2`;
  - `LIVE_TAB_LIMIT = 8`;
  - active/previous/protected paths are additive.

- `src/app/DocumentRouterTable.tsx`
  - one immediately previous pane is paint-warm;
  - other inactive panes use `contentVisibility/visibility`;
  - protected/live panes can remain mounted;
  - local keystrokes avoid repainting the whole viewer tree.

- `vite.config.ts`
  - format-specific manual chunks;
  - PDF.js WASM assets;
  - app entry vs heavy format island intent;
  - dev-only dependency prebundling to prevent Vite mid-session reoptimization.

---

## Shared toolbar

- `src/documents/toolbarPrimitives.tsx`
  - `TBtn`, `Sep`, `Group`, `Dropdown`, `Item`, `ColorGrid`;
  - focus-safe pointer behavior;
  - menu keyboard behavior.

---

## TXT

- `src/documents/txt/TxtEditor.tsx`
- `src/documents/txt/useCodeMirrorSourceEditor.ts`
  - mount-once EditorView;
  - runtime compartments;
  - direct CodeMirror ChangeSet → Markdown core path;
  - destroy on cleanup.

- `src/documents/txt/sourceExtensions.ts`
  - visible-range invisibles;
  - lazy Markdown/HTML language extensions only when requested;
  - lazy source enhancements/assets; plain TXT first-open closure excludes Markdown analysis and format engines (`240a1416`, guarded by `0435231`).

---

## Markdown

See the existing Markdown architecture/final-shape document in this pack.

Key current paths:

- `src/documents/markdown/MarkdownEditor.tsx`
- `src/documents/markdown/core/`
- `src/documents/markdown/projection/`
- `src/documents/markdown/blockEditing/`
- `src/documents/markdown/tables/`

---

## HTML

See the existing HTML architecture/final-shape document in this pack.

Key current paths:

- `src/documents/html/HtmlDocument.tsx`
- `src/documents/html/HtmlSafeBlockEditor.tsx`
- `src/documents/html/htmlMutationEngine.ts`
- `src/documents/html/htmlOperationPlanner.ts`
- `src/documents/html/sourceMap.ts`

---

## DOCX

- `src/documents/docx/DocxPane.tsx`
  - ViewRight-owned toolbar/find/print/file behavior;
  - EigenPal engine/canvas;
  - saved documents fetched as binary buffer.

- `src/documents/docx/ViewRightDocxToolbar.tsx`
  - ViewRight top toolbar using common toolbar primitives.

- `src/documents/docx/useDocxCommandBridge.ts`
  - thin host intent → vendor command mapping.

- `src/documents/docx/docx-adapter-boundary.test.ts`
  - vendor toolbar excluded;
  - ViewRight toolbar retained;
  - vendor Open excluded.

- `src/documents/docx/vendor-upgrade-guard.test.ts`
  - host bridge props;
  - ProseMirror dedupe;
  - pinned vendor tree.

- `vendor/docx-editor/VERSION`
  - matched EigenPal 1.9.0 set.

- `vendor/docx-editor/LICENSE`
  - Apache-2.0.

- `scripts/check-eigenpal-currency.mjs`
- `scripts/re-vendor-eigenpal.mjs`

---

## Image

- `src/documents/image/ImageViewer.tsx`
  - compact non-destructive edit recipe;
  - metadata undo/redo;
  - same-folder paging.

- `src/documents/image/imageEditStore.ts`
  - authoritative dirty edit/undo/redo snapshots outside `ImageViewer`;
  - snapshots retain losslessly until explicit tab close; no fixed 64-entry cap (`1d84e7f5`).

- `src/documents/image/ImageViewerStage.tsx`
  - lazy Fabric and crop modules.

- `src/documents/image/FabricTextOverlay.tsx`
  - Fabric canvas lifecycle + dispose.

- `src/documents/image/nativeImageEdit.ts`
  - `NativeImageEdit`;
  - export-on-demand;
  - 50M export pixel guard.

- `src/documents/image/useDecodedImageSwap.ts`
  - decode-before-swap sibling image.

---

## PDF

- `src/documents/pdf/PdfViewer.tsx`
  - pdf.js worker;
  - viewport page rendering;
  - text + annotation layers;
  - expensive-page bounded keep-alive;
  - off-screen page cleanup.

- `src/documents/pdf/PdfThumbnails.tsx`
  - windowed thumbnail rail;
  - off-screen canvas cleanup.

- `src/documents/pdf/usePdfDocumentLoader.ts`
  - current full `fetch → arrayBuffer → getDocument({data})` path.

- `src-tauri/src/binary_stream.rs`
  - range-capable `viewright-stream://`;
  - `Accept-Ranges`;
  - `206 Partial Content`;
  - `Content-Range`;
  - background file read;
  - pdf.js-specific range test.

---

## External primary sources — PDF.js

- PDF.js API:
  https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib-PDFDocumentProxy.html

- PDF.js repository:
  https://github.com/mozilla/pdf.js

Relevant current facts:

- `PDFDocumentProxy.saveDocument()` returns modified document bytes;
- the project contains an annotation/editor layer;
- `PDFDocumentProxy.cleanup()` exists for releasing document resources.

---

## External primary sources — PDFium

- README/embedder boundary:
  https://pdfium.googlesource.com/pdfium/+/main/README.md

- edit/page-object API:
  https://pdfium.googlesource.com/pdfium/+/main/public/fpdf_edit.h

- annotation API:
  https://pdfium.googlesource.com/pdfium/+/main/public/fpdf_annot.h

- save API:
  https://pdfium.googlesource.com/pdfium/+/main/public/fpdf_save.h

- license:
  https://pdfium.googlesource.com/pdfium/+/main/LICENSE

Relevant current facts:

- `public/` is the intended embedder API surface;
- page/object editing APIs exist;
- annotation creation/removal APIs exist, with a number marked experimental;
- `FPDF_SaveAsCopy` supports save flags including incremental/non-incremental;
- PDFium uses GN/Ninja/depot_tools for upstream builds;
- PDFium main license starts with BSD-style redistribution terms and the repository includes additional third-party license text.

---

## Source confidence

Claims about current ViewRight code are based on connected GitHub `main`.

Claims about future PDF.js/PDFium APIs should be re-verified against the exact version selected at implementation time.

No unpushed local ViewRight changes are visible to this pack.


---

## Review corrections incorporated after adversarial pass

1. `src/app/tabMountPolicy.ts` explicitly makes protected panes additive and unbounded. The resource plan therefore prioritizes making cheap dirty heavyweight state external/restorable, beginning with image edit recipes.

2. `vite.config.ts::packageChunk()` returns `undefined` for ordinary first-party modules outside its manual classifications. A regression guard must inspect actual module membership/reachability, not only named `format-*` chunks.

3. PDF range loading is benchmark-gated on WKWebView and WebView2 rather than declared an unconditional win.

4. Resource observability/counters are the first implementation step.

5. Editing UX/toolbar work is sequenced after the resource/correctness baseline.

6. PDF.js editor/save capability is scoped to annotation/form/editor-layer persistence unless a separate capability test proves more.

Nuance: first-party modules for which `packageChunk()` returns `undefined` do **not** necessarily land in the app entry chunk; Rollup may still split them automatically. The issue is that a chunk-name-only guard can miss cross-format first-party reachability.
