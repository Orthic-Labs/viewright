# PDF Editor — Later

Updated: 2026-12-23

Status: deferred, not rejected. Nothing in this document blocks current delivery. Current implementation contract:
[PDF Editor — Current Implementation Contract](../PDF-EDITOR-NOW.md). What was checked in the app:
[ACCEPTANCE.md](../qa/ACCEPTANCE.md). Exact format capabilities: [FEATURES.md](../FEATURES.md), PDF section.

Already shipped in source, so not listed as deferred below (see ACCEPTANCE.md): find, outline, form filling on the page,
signature placement, highlight and notes, move/turn/delete pages, area blackout marks, text recognition on scanned pages,
existing-text edit, add text, undo/redo of added text, Stamp, FreeText, Ink and Highlight.

## Decisions for Adrian (not decided here)

- ONLYOFFICE suite services (co-editing, presence, locks, chat, server history): the section below says these need an explicit local-first product decision. Drop or keep is Adrian's call.
- Promotion of any item in this file needs Adrian's explicit approval, per the promotion rule.

## Advanced text reconstruction & interaction

- Redo across source-text & annotation commands. Not verified in the journeys; see ACCEPTANCE.md before relying on it.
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

- Insert, duplicate, resize, & persist rotation. Not checked in code for this revision.
- Multi-page selection.
- Cross-document page copy/paste.

## Forms

- Create/edit text, combo, dropdown, checkbox, radio, image, signature, date/time, & complex fields.
- Validation, masks, required state, choices, linked fields, roles, navigation, submit, & protection.

## Advanced annotations, comments, redaction, & signatures

- Rectangle, circle, arrow, connected-line, callout, & preset-stamp annotations.
- Complete annotation color, opacity, thickness, fill, author, subject, & appearance controls.
- Anchored comments, threads, replies, resolve/reopen, filters, & navigation.
- Secure text and search redaction with irreversible-content verification.
- Cryptographic signing of PDFs and PDF signature fields.

## Editing utilities & exports

- PDF replace & replace-all.
- Spellcheck, macros, plugins, blank-PDF creation, document statistics, & metadata editor.
- Password encryption/permission editing.
- PDF/A & conversion/export to office, text, image, or ebook formats.

## ONLYOFFICE suite services

- Real-time co-editing, presence, locks, synchronized comments, chat, remote permissions, & server
  version history.

These require explicit local-first product decision before promotion.

## Promotion rule

Move one capability into current architecture only after Adrian explicitly promotes it. Promotion must extend the existing
`PdfEditSession`, history, Save composer, & sparse serializer rather than create an independent edit/save subsystem
(`docs/PDF-EDITOR-NOW.md`).
