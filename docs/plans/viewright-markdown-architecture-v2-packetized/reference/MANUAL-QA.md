# Deterministic manual QA script

Use a writable copy of the complete fixture folder. Never alter committed fixtures while performing manual QA.

## 26.1 Setup and raw-fidelity baseline

1. Copy:
   ```text
   src/documents/markdown/fixtures/
   ```
   into a temporary writable folder.
2. Create a separate mixed-ending Markdown file:
   - UTF-8 BOM;
   - first two lines CRLF;
   - next line CR;
   - remaining lines LF;
   - no final newline.
3. Record SHA-256 of every test Markdown file.
4. Launch normal development/native QA app.
5. Open each file.
6. Without editing, Save.
7. Verify SHA-256 is unchanged.
8. Record exact hashes in the QA document.

## 26.2 Cross-surface global history

On the mixed-ending file:

1. Type `hybrid-A` in the hybrid editor.
2. Open source and type `source-B`.
3. Change frontmatter title through Properties.
4. Move one section through Outline.
5. Change one table cell and Apply.
6. Toggle one task.
7. Apply one missing-alt quick fix.
8. Edit inline math and Apply.
9. Save.
10. Undo eight times.
11. Verify source equals original byte-for-byte.
12. Verify line endings/BOM/final-newline state are original.
13. Redo eight times.
14. Verify source equals the prior final edited source byte-for-byte.
15. Save As to another path.
16. Undo once and redo once.
17. Confirm history survived the path change.

## 26.3 Stale command and projection synchronization

1. Open a block editor.
2. Edit a different paragraph in source.
3. Apply the block draft.
4. Confirm it rebases successfully.
5. Open the block editor again.
6. Change that same block in source.
7. Attempt Apply.
8. Confirm conflict.
9. Select Reload.
10. Repeat and select Keep editing.
11. Confirm Apply explicitly replaces current target.
12. Delete a block while its editor is open.
13. Confirm deleted-target state; no accidental insertion.
14. Start IME composition where available.
15. Make an external/source change before composition ends.
16. Confirm explicit stale resolution and no lost text.

## 26.4 Source and hybrid selection/focus

1. Place source caret in a paragraph.
2. Rename a prior heading from Outline.
3. Confirm caret remains in corresponding paragraph.
4. Select text in hybrid.
5. Change frontmatter Property.
6. Confirm selection remains or moves to the nearest valid point.
7. Open/close source drawer.
8. Confirm hybrid and source views do not remount/reset unnecessarily.
9. Switch tabs and return.
10. Confirm scroll/focus/history retained.

## 26.5 Diagnostics and quick fixes

1. Open the broken fixture copy.
2. Open Issues.
3. Verify each expected issue category.
4. Click each issue and confirm exact source range.
5. Change source after panel calculation.
6. Attempt old quick fix.
7. Confirm stale rejection.
8. Refresh and apply.
9. Confirm one Undo reverses only that fix.
10. Break resource inspection permission/path and confirm one inspection error, not false missing-target spam.

## 26.6 Assets

1. Paste PNG into saved Markdown hybrid.
2. Enter alt text.
3. Verify relative hash filename and physical file.
4. Paste identical image in source.
5. Verify reuse.
6. Begin asset paste, then create a revision change before insertion completes.
7. Confirm new asset rollback.
8. Verify reused asset was not deleted.
9. Modify a newly created asset before rollback and confirm rollback refuses deletion.
10. Set unsafe folder `../outside` and confirm rejection.
11. Paste into untitled Markdown and confirm data URI.
12. Save untitled document and convert embedded image to asset.
13. Undo conversion; confirm document reverts but committed user asset is not silently deleted.

## 26.7 Smart paste

In both source and hybrid:

1. Select text and paste HTTPS URL.
2. Paste rich browser HTML.
3. Paste Word/Docs-like HTML.
4. Paste a rectangular spreadsheet range.
5. Paste multiline Markdown.
6. Undo once per paste.
7. Confirm each paste is one history action and results match between surfaces.

## 26.8 Link index and references

1. Invoke link index.
2. Confirm consent dialog.
3. Choose This folder.
4. Insert file and heading links.
5. Confirm relative paths.
6. Open References and verify incoming/outgoing.
7. Add a backlink and refresh.
8. Create ambiguous basename candidates.
9. Confirm picker, not automatic repair.
10. Close/reopen tab and confirm index contents were not persisted.

## 26.9 Properties

1. Open Properties.
2. Change title.
3. Add custom scalar.
4. Add tags.
5. Toggle draft.
6. Confirm comments/order/nested unsupported YAML/body survive.
7. Introduce invalid Raw YAML.
8. Confirm structured mode disables.
9. Cancel and confirm no change.
10. Apply valid Raw YAML.
11. Undo and redo through global history.

## 26.10 Outline

1. Open H1–H6 Outline.
2. Scroll and confirm active heading.
3. Filter/collapse.
4. Rename heading.
5. Confirm same-document anchor update.
6. Move sibling section with descendants.
7. Promote/demote valid subtree.
8. Confirm invalid H0/H7 operations disabled.
9. Focus section and exit.
10. Undo/redo all structural operations.
11. Compare untouched source slices externally.

## 26.11 Inline and protected editing

For each:

- image;
- inline math;
- footnote reference;
- table;
- code;
- block math;
- Mermaid;
- tasks;
- callout;
- footnote definition;
- semantic source/live preview;
- generic unknown/raw block;
- safe HTML;

perform:

1. open by mouse;
2. cancel draft;
3. open by keyboard;
4. edit and Apply;
5. confirm one Undo;
6. Redo;
7. change target externally and confirm conflict;
8. confirm Source fallback.

## 26.12 Insertion menu

1. Invoke contextual `+`.
2. Insert each required block type.
3. Type `/` in an empty hybrid paragraph.
4. choose Table.
5. confirm slash removal + insertion is one history action.
6. repeat source insertion.
7. confirm no plugin/dialect items appear without optional pack.

## 26.13 Safe HTML

1. Setting off: raw source remains visible/protected.
2. Setting on: allowed details/kbd/mark/sub/sup render.
3. Add:
   - script;
   - event handler;
   - form;
   - iframe;
   - style;
   - SVG;
   - `javascript:` link;
   - protocol-relative URL;
   - remote image.
4. Confirm all forbidden behavior is removed/blocked.
5. Confirm local image resolves brokered.
6. Apply raw edit.
7. Confirm authored raw source, not sanitizer output, is persisted.

## 26.14 Export, clipboard, and print

1. Export rendered HTML.
2. Disable network.
3. Open output.
4. Verify:
   - metadata;
   - headings/anchors;
   - local images;
   - tables/tasks;
   - Shiki;
   - Mermaid;
   - KaTeX/MathML;
   - callouts;
   - footnotes;
   - semantic output;
   - safe HTML;
   - expanded details.
5. View source and confirm no script.
6. Confirm CSP.
7. Copy rendered into rich and plain targets.
8. Print and inspect preview.
9. Confirm no ViewRight controls.
10. Start export, edit source immediately, and confirm output represents the captured revision.

## 26.15 External changes and recovery

1. Make unsaved Markdown edit.
2. Modify file externally.
3. Exercise Keep Mine.
4. Exercise Reload.
5. Confirm reload clears old history.
6. Save and confirm history remains.
7. Leave ordinary unsaved edit and an unapplied block draft.
8. Restart/recover.
9. Confirm ordinary recovery follows existing behavior.
10. Confirm block draft was not applied.
11. Confirm no temporary asset remains from an incomplete stale transaction.

Record every case with:

```md
- Case:
- Platform:
- Result:
- Evidence:
- Screenshot/log/test reference:
```

---
