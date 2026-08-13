# Markdown M5 browser QA

Run in packaged Windows build at narrow and wide window sizes. Record pass/fail, fixture path, and build version. These cases complement automated source/performance checks.

## Links

- `M5-LINK-01` Select text in normal paragraph, press Ctrl+K, enter `https://example.com/a (draft)`, apply. Expect one link with selected label preserved.
- `M5-LINK-02` Reopen same link, edit title, apply, then remove. Expect source preview updates once per action; undo and redo restore label, destination, title, and selection.
- `M5-LINK-03` Create links for `mailto:`, `tel:`, relative path, and heading fragment. Expect each opens/serializes correctly; a folderless document still permits URL links.
- `M5-LINK-04` Try `javascript:` and unsafe `data:` destinations. Expect visible validation and zero source mutation.
- `M5-LINK-05` Place caret in protected code/HTML block. Open link command. Expect scoped source fallback or an actionable reason; never a silent no-op.

## Images

- `M5-IMG-01` Choose a local PNG/JPEG/WebP/GIF/SVG through image flow. Expect relative `<document-stem>.assets/` reference, alt text, and reopen after save.
- `M5-IMG-02` Paste a screenshot, paste a copied image file, then drop one image and multiple images onto rendered canvas. Expect one insertion per image in order.
- `M5-IMG-03` Drop a non-image file on rendered canvas. Expect existing open-file behavior once, with no image source mutation.
- `M5-IMG-04` Cancel Save As during unsaved image insertion, cancel asset insertion, or exceed 20 MiB. Expect no Markdown change and no orphan asset.
- `M5-IMG-05` Enter `http:` and `https:` image URLs. Expect URL stored directly; no download or base64 fallback.

## Tables

- `M5-TBL-01` Insert a 2x1 table from empty paragraph, paragraph, heading, list, blockquote, code, and protected-block contexts. Expect legal boundary placement and focus in first header cell.
- `M5-TBL-02` Navigate cells with Tab/Shift+Tab; Tab in final cell adds a row; use add/delete row/column, alignment, and delete-table controls. Expect each action is one undo step.
- `M5-TBL-03` Edit escaped pipes, links, emphasis, and line breaks in cells. Save, close, reopen. Expect GFM alignment and inline content preserved.
- `M5-TBL-04` Open rich/unsupported table syntax. Expect explicit protected/source-grid fallback; ordinary GFM table uses rendered structural editor.

## Large-document keyboard and persistence pass

- `M5-LARGE-01` Open 10k, 50k, and 250k-character fixtures. Type one character, undo, redo, and paste 500 words. Expect no visible freeze and source remains exact outside edit.
- `M5-LARGE-02` In rendered Markdown press Ctrl+A, Ctrl+Z, Ctrl+Y, and save. Expect complete document selection, one-step history, and no toolbar/input selection leakage.
- `M5-LARGE-03` Switch Preview/Source, save, close, reopen, switch tabs, and restore session. Expect edits, dirty state, selection/caret, and scroll position preserved.
