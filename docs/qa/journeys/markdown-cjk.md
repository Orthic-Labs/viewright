# Korean, Japanese and Chinese text in a Markdown document
Covers: #350 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/cjk.md` (fixture `docs/qa/fixtures/markdown-cjk/cjk.md`, 84 bytes):
```
# Title

Body paragraph

- List item

| Column | Value |
| --- | --- |
| Cell | 1 |
```
SHA-256: `b221d08aba0110873fea6506bbac1c442286407dd10a5041b0b12eb390ed954b`

Keys: Cmd = Cmd on Mac, Ctrl on Windows. Send the text with the `type` order; no input method is needed.
Copy the sample into a scratch folder, keeping the `docs/` folder. "Open" means `right-ctl viewright open <absolute path>`.
Window: size it to 1440 x 900 with `set_viewport` before step 1.
Selectors: the live page is `[data-vr-pane-state="active"] .vr-pm-markdown-doc`. The active tab is `[data-vr-tab-path][aria-selected="true"]`.

## 1. Korean, Japanese and Chinese text typed into a heading, paragraph, list item and table cell reaches the file, and undo removes it
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/cjk.md` | Within 90 s tab `cjk.md` is active. Within 60 s the page shows "Title", "Body paragraph", "List item" and a table with "Column", "Value", "Cell", "1". The Edit button (`[data-vr-edit-toggle]`) reads "Edit". |
| 2 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) | The button reads "Done". The document accepts typing. |
| 3 | Click just inside the right edge of the heading "Title" (`.vr-pm-markdown-doc h1`), then type `한국어입력` | The caret is in the heading. Within 15 s the heading reads "Title한국어입력". |
| 4 | Click just inside the right edge of the paragraph "Body paragraph" (`.vr-pm-markdown-doc p`), then type `日本語入力` | The caret is in the paragraph. Within 15 s it reads "Body paragraph日本語入力". |
| 5 | Click just inside the right edge of the list item "List item" (`.vr-pm-markdown-doc li`), then type `中文输入法` | The caret is in the list item. Within 15 s it reads "List item中文输入法". |
| 6 | Click just inside the right edge of the table cell "Cell" (`.vr-pm-markdown-doc td`), then type `한글표입력` | The caret is in the cell. Within 15 s it reads "Cell한글표입력". |
| 7 | Press Cmd+S (Ctrl+S on Windows) | The title bar status (`[data-vr-doc-status-bar]`) reads "Saved". |
| 8 | Read `docs/cjk.md` from disk | Within 60 s of step 7 the file holds all of `한국어입력`, `日本語入力`, `中文输入法`, `한글표입력`. One line contains both `# Title` and `한국어입력`. One contains both "Body paragraph" and `日本語入力`. One contains both `- List item` and `中文输入法`. One contains both "\| Cell" and `한글표입력`. |
| 9 | Press Cmd+Z (Ctrl+Z on Windows), waiting 0.4 s after each press. Stop as soon as the page shows none of the typed runs. At most 12 presses | Within 5 s of the last press the page shows none of `한국어입력`, `日本語入力`, `中文输入法`, `한글표입력`. It shows "Title", "Body paragraph", "List item" and "Cell". |
| 10 | Press Cmd+S (Ctrl+S on Windows) | The status reads "Saved". |
| 11 | Read `docs/cjk.md` from disk | Within 60 s of step 10 none of `한국어입력`, `日本語入力`, `中文输入法`, `한글표입력` is in the file. It still contains `# Title`, `Body paragraph`, `- List item`, `\| Cell \|` and `\| Column \| Value \|`. |

## Not observable from outside
- Input method composition (compositionstart, compositionupdate, compositionend) is not covered: `type` sends committed characters.
- That the selection is inside the target block before typing cannot be read; it is judged by where the text lands.
