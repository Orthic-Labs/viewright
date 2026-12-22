# Korean, Japanese and Chinese text in a Markdown document
Covers: #350 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/cjk.md` (fixture `docs/qa/fixtures/markdown-cjk/cjk.md`, 84 bytes):
```
# Title

Body paragraph

- List item

| Column | Value |
| --- | --- |
| Cell | 1 |
```
Keys: Cmd = Cmd on Mac, Ctrl on Windows. Typing needs an input method for Korean (Hangul), Japanese (kana) and Chinese (Han) text. The source sends committed characters only and does not drive an IME composition session, so composition-specific caret behaviour is not covered. Source: `src-tauri/qa-e2e/tests/markdown_cjk.rs`.

## 1. Korean, Japanese and Chinese text typed into a heading, paragraph, list item and table cell reaches the file, and undo removes it
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/cjk.md` with File > Open | Tab `cjk.md` is active. The page shows "Title", "Body paragraph", "List item" and a table with "Column", "Value", "Cell", "1". The Edit button (`[data-vr-edit-toggle]`) reads "Edit". |
| 2 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) | The button reads "Done". The document accepts typing. |
| 3 | Click just inside the right edge of the heading "Title" (`.vr-pm-markdown-doc h1`), then type `한국어입력` | The caret sits at the end of the heading. The heading reads "Title한국어입력". |
| 4 | Click just inside the right edge of the paragraph "Body paragraph" (`.vr-pm-markdown-doc p`), then type `日本語入力` | The paragraph reads "Body paragraph日本語入力". |
| 5 | Click just inside the right edge of the list item "List item" (`.vr-pm-markdown-doc li`), then type `中文输入法` | The list item reads "List item中文输入法". |
| 6 | Click just inside the right edge of the table cell "Cell" (`.vr-pm-markdown-doc td`), then type `한글표입력` | The cell reads "Cell한글표입력". |
| 7 | Press Cmd+S (Ctrl+S on Windows) | The title bar status (`[data-vr-doc-status-bar]`) reads "Saved". |
| 8 | Open `docs/cjk.md` in a viewer or editor outside ViewRight | The file has a line `# Title한국어입력`. It has a line containing both "Body paragraph" and `日本語入力`. It has a line `- List item中文输入法`. It has a line containing both "| Cell" and `한글표입력`. |
| 9 | In ViewRight, press Cmd+Z (Ctrl+Z on Windows) once, then again, up to 12 presses in total, pausing about 0.4 s between presses | After some presses the page shows none of `한국어입력`, `日本語入力`, `中文输入法`, `한글표입력`. The page shows "Title", "Body paragraph", "List item" and "Cell" again. |
| 10 | Press Cmd+S (Ctrl+S on Windows) | The status reads "Saved". |
| 11 | Open `docs/cjk.md` outside ViewRight | None of `한국어입력`, `日本語入力`, `中文输入法`, `한글표입력` is in the file. It still contains `# Title`, `Body paragraph`, `- List item`, `| Cell |` and `| Column | Value |`. |

## Not observable from outside
- Step 3 to step 6, exact caret placement: the source checks that the selection anchor is inside the target block (`markdown_cjk.rs:78-86`, `:155-158`). Only a visible caret at the end of the block can be checked.
- Step 3 to step 6, the typed text must reach the page within 15 s (`markdown_cjk.rs:161-162`). Visible on screen.
- Step 9, the source tests the page text (`markdown_cjk.rs:188-202`), not the screen. The text on screen matches it.
- Step 8 and step 11, the source checks whole-line containment, not the exact table padding (`markdown_cjk.rs:173-185`). The table padding of the saved row is not checked.
- Dirty indicator of the tab is not checked by the source (`markdown_cjk.rs:33`, `:165-170`). The status read in step 7 and step 10 covers the save.
- Composition events (compositionstart, compositionupdate, compositionend): not driven by the source (`markdown_cjk.rs:8-10`). Not covered.
