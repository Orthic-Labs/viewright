# PDF Editor — Later

Updated: 2026-08-28

Status: deferred, not rejected. Nothing in this document blocks current Setapp acceptance. Current
implementation contract lives in
[PDF Editor — Current Implementation Contract](../PDF-EDITOR-NOW.md).

## Reconciliation against current code — 2026-10-17

Checked the items below against `src/documents/pdf/` and `git log 4ca5380d..HEAD`. Items not listed
were not re-verified in this pass and keep their deferred status.

| Item (section above) | Verdict | Evidence (file:line) |
| --- | --- | --- |
| Current image Stamp (base-page objects) | Present; already in current scope | `src/documents/pdf/PdfToolbar.tsx:30` maps `stamp`; `PDF-EDITOR-NOW.md` status line 2 lists it. |
| Highlight, Ink, FreeText (not listed here) | Present; already in current scope | `PdfToolbar.tsx:27-29`; `PDF-EDITOR-NOW.md` status line 2 (source 0.1.165). Nothing to promote. |
| Undo / redo across commands (advanced text) | Partial | Undo/redo buttons at `PdfToolbar.tsx:382, 391`. Whether redo covers source-text and annotation commands was not verified. |
| Rectangle, circle, arrow, connector, callout annotations | Deferred | No matching tool in `pdfEditModel.ts` or `PdfToolbar.tsx`. |
| Insert, delete, duplicate, reorder pages (page operations) | Deferred | No matches under `src/documents/pdf/`. |
| Forms, AcroForm fields | Deferred | No matches for AcroForm or form-field code in `src/`. |
| Redaction, cryptographic signing (annotations) | Deferred | No redaction or signing code under `src/documents/pdf/`. The only "signature" hit is in `pdfBench.ts`, which is unrelated. |

### Decisions for Adrian (not decided here)

- `PDF-EDITOR-NOW.md` is written against "current Setapp acceptance". Whether Setapp stays the
  channel for this scope is Adrian's call.
- `PDF-EDITOR-NOW.md` line 838 still gates the flow on packets 1 to 7. Its status note calls that
  sentence historical. Confirm the gate is retired before relying on it.
- Promotion of any item in this file needs Adrian's explicit approval, per the promotion rule.

### Disposition per section (issue #217, 2026-10-17)

Labels: **done** = present in the current contract or source (no promotion needed); **kept** = still
deferred, no decision taken; **dropped** = none in this pass. Dropping is a product decision this file
reserves to Adrian, so no item is dropped here. "Drop candidate" marks an item for Adrian to decide.
Current scope is defined by [FEATURES.md, PDF section](../FEATURES.md) (lines 133-172; scope line 31) and
[PDF-EDITOR-NOW.md](../PDF-EDITOR-NOW.md) status line 3.

| Section | Label | Reason and evidence |
| --- | --- | --- |
| Reconciled table: Stamp | done | `PdfToolbar.tsx:30`; FEATURES.md:31 and :167 list FreeText, Ink, Highlight, Stamp |
| Reconciled table: Highlight, Ink, FreeText | done | `PdfToolbar.tsx:27-29`; FEATURES.md PDF "FreeText, Ink, Highlight, & Stamp" |
| Reconciled table: undo/redo across commands | kept (partial) | Buttons exist (`PdfToolbar.tsx:382, 391`); redo coverage for source-text and annotation commands unverified. FEATURES.md:163 says "unified undo" for both; that claim needs a test before it stands |
| Reconciled table: rectangle, circle, arrow, connector, callout | kept | No matching tool in `pdfEditModel.ts` or `PdfToolbar.tsx` |
| Reconciled table: page operations | kept | No matches under `src/documents/pdf/` |
| Reconciled table: forms | kept | No AcroForm code in `src/` |
| Reconciled table: redaction, cryptographic signing | kept | No code under `src/documents/pdf/` |
| Advanced text reconstruction & interaction | kept | Not in FEATURES.md PDF "Built" list; "text edit" there covers only single-run existing text and click-to-add |
| Advanced text & paragraph formatting | kept | No bold/italic/alignment controls in FEATURES.md PDF section |
| Advanced layout & persistence | kept | FEATURES.md PDF section states "broader fixed-layout editing remains staged" |
| Base-page objects & inserted content | kept (image Stamp done) | Stamp is in scope (`PdfToolbar.tsx:30`); image/vector editing and tables/shapes not in FEATURES.md |
| Page operations | kept | As reconciled table |
| Forms | kept | As reconciled table |
| Advanced annotations, comments, redaction, signatures | kept (FreeText, Ink, Highlight, Stamp done) | Shapes, comment threads, redaction and signing have no code (see table) |
| Editing utilities: OCR | done (manual OCR) | FEATURES.md:150-152: manual per-page and sequential OCR built; scanned-image text rewriting deferred from release UI |
| Editing utilities: password prompt on open | done (open only) | FEATURES.md PDF "password prompt"; password encryption and permission editing kept |
| Editing utilities: replace, replace-all, spellcheck, macros, plugins, blank PDF, metadata, PDF/A, export | kept | FEATURES.md:245-248 lists replace only for Markdown, source and DOCX, not PDF |
| ONLYOFFICE suite services (co-editing, presence, locks, chat, server history) | kept (drop candidate) | Section itself says these "require explicit local-first product decision". Co-editing conflicts with the local-first product, so Adrian should decide drop or keep |

## Advanced text reconstruction & interaction

- Redo across source-text & annotation commands.
- Multi-line, multi-paragraph, & cross-frame selection.
- Full line, paragraph, text-frame, reading-order, z-order, clipping, & marked-content reconstruction.
- Full editable page scene across text, images, vectors, annotations, forms, & pages.
- Table recognition & editable table reconstruction.
- Complex-script shaping, bidi, vertical text, ligatures, kerning, combining marks, & advanced IME.
- Full keyboard navigation across paragraphs/frames plus accessibility-grade selection semantics.

## Advanced text & paragraph formatting

- Bold/italic beyond portable matching faces.
- Underline, single/double strikethrough, superscript, subscript, small caps, all caps, & change case.
- Character spacing, text highlight/background, copy formatting, & clear formatting.
- Horizontal/vertical alignment, justify, indents, tabs, line spacing, & paragraph spacing.
- Bullets, numbering, nested lists, columns, paragraph styles, & vertical writing.
- Text hyperlinks, special-character palette, & advanced typography.

## Advanced layout & persistence

- Full paragraph reflow across frames/pages.
- Region reconstruction fallback with visible fidelity comparison.
- Explicit page reconstruction fallback.
- Incremental-update optimization.
- Broad encrypted-PDF edit preservation.
- Complex international/malformed PDF fidelity corpus beyond current supported class.

## Base-page objects & inserted content

- Edit existing images & vectors.
- General image insertion/replacement, crop, opacity, border, wrap, layering, & effects.
- Rich text boxes beyond current Add Text scope.
- Tables, autoshapes, connectors, Boolean operations, charts, SmartArt, Text Art, equations, & symbols.
- Align, distribute, group, snap, lock, arrange, & object hyperlinks.

Current image Stamp remains supported; broader image/object editing is deferred.

## Page operations

- Insert, delete, duplicate, reorder, resize, & persist rotation.
- Multi-page selection.
- Cross-document page copy/paste.

## Forms

- Render/fill/save existing AcroForms.
- Create/edit text, combo, dropdown, checkbox, radio, image, signature, date/time, & complex fields.
- Validation, masks, required state, choices, linked fields, roles, navigation, submit, & protection.

## Advanced annotations, comments, redaction, & signatures

- Rectangle, circle, arrow, connected-line, callout, & preset-stamp annotations.
- Complete annotation color, opacity, thickness, fill, author, subject, & appearance controls.
- Anchored comments, threads, replies, resolve/reopen, filters, & navigation.
- Secure text/area/search redaction with irreversible-content verification.
- PDF signature fields & cryptographic signing.

## Editing utilities & exports

- PDF replace & replace-all.
- Spellcheck, OCR, macros, plugins, blank-PDF creation, document statistics, & metadata editor.
- Password encryption/permission editing.
- PDF/A & conversion/export to office, text, image, or ebook formats.

## ONLYOFFICE suite services

- Real-time co-editing, presence, locks, synchronized comments, chat, remote permissions, & server
  version history.

These require explicit local-first product decision before promotion.

## Promotion rule

Move one capability into current architecture only after current Setapp acceptance is complete & user
explicitly promotes it. Promotion must extend existing `PdfEditSession`, history, Save composer, &
sparse serializer rather than create independent edit/save subsystem.
