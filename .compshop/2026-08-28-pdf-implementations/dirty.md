# PDF CompShop reconciliation queue

Only material contradictions or high-impact ambiguities from independent inventories are listed.

1. **ONLYOFFICE permission checks**
   - A: WASM has real owner/permission calls, while `drawingfile_native.js` returns `true` for both checks.
   - B: password/encryption support exists without identifying shim bypass.
   - Proof target: `pdf/src/engine/drawingfile.js`, `drawingfile_native.js`, consumers of `CheckOwnerPassword`/`CheckPerm`.

2. **ONLYOFFICE destructive redaction**
   - A: native `RedactPage`/`UndoRedact` bridge & document history prove application support.
   - B: only redaction marks are proven; explicit apply API not found.
   - Proof target: `pdf/src/document.js`, `pdf/src/engine/drawingfile.js`, redaction callers.

3. **MuPDF image insertion level**
   - A: first-class image resources + content authoring imply add/edit path.
   - B: no high-level image insertion editor found; image rewriter only handles existing resources.
   - Proof target: `include/mupdf/pdf/resource.h`, `document.h`, `source/pdf/pdf-device.c`, platform editor callers.

4. **MuPDF page reorder**
   - A: graft APIs establish copy/import/reorder primitives.
   - B: direct reorder UI/API was not found.
   - Proof target: public page/graft API + platform callers; distinguish primitive from workflow.

5. **ViewRight atomic PDF write**
   - Both inventories call destination writes atomic, but citations stop at saver/command boundary.
   - Proof target: actual `writeDocumentBytes`/Tauri `documents::write_bytes` implementation & rename/fsync behavior.

6. **ONLYOFFICE arbitrary existing-text editing**
   - Both reports avoid claiming raw-stream replacement, despite broad text/object APIs.
   - High-impact ambiguity: determine whether existing imported PDF page text becomes editable drawing/text objects or stays rendered content.
   - Proof target: `pdf/src/document.js`, drawing controller, selection model, native command surfaces.

7. **MuPDF search & editor UI scope**
   - A: no single high-level search UI found in core PDF scope.
   - B: Fitz search APIs & GL/X11 search frontends exist.
   - Proof target: platform callers; split engine primitive from ready UI.

