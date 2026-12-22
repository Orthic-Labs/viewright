# Markdown table row commands reach the saved file
Covers: #374 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/table.md` (fixture `docs/qa/fixtures/markdown-table-rows/table.md`, 93 bytes):
```
# Table journey

| Name | Qty |
| --- | --- |
| apple | 1 |
| pear | 2 |

Closing paragraph.
```
Keys: Cmd = Cmd on Mac, Ctrl on Windows. Source: `src-tauri/qa-e2e/tests/markdown_table_rows.rs`.

The table toolbar has a "Row" menu button (`button[aria-label="Row"][aria-haspopup="menu"]`). Its menu (`[role="menu"][aria-label="Row"]`) has the items "Insert below", "Insert above" and "Delete row".

## 1. Markdown table Insert below, Insert above and Delete row reach the saved file
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/table.md` with File > Open | Tab `table.md` is active. The table shows the header "Name | Qty", then "apple | 1" and "pear | 2". |
| 2 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) | The button reads "Done". Table commands are available. |
| 3 | Click the "pear" cell (`.vr-pm-markdown-doc td` or `th` with text "pear") | A caret blinks in the "pear" cell. The table toolbar shows the "Row" button. |
| 4 | Click the "Row" button, then "Insert below" | The table now shows four rows: header, "apple", "pear", and a new empty row under "pear". |
| 5 | Click the "apple" cell | A caret blinks in the "apple" cell. |
| 6 | Click the "Row" button, then "Insert above" | The table now shows five rows: header, a new empty row, "apple", "pear", and the empty row under "pear". |
| 7 | Click the "pear" cell | A caret blinks in the "pear" cell. |
| 8 | Click the "Row" button, then "Delete row" | The "pear" row is removed. The table shows four rows: header, an empty row, "apple", and an empty row. |
| 9 | Press Cmd+S (Ctrl+S on Windows) | The file is saved. The tab's dirty dot goes away within 20 s, and the title bar status reads "Saved". |
| 10 | Open `docs/table.md` outside ViewRight | The file has exactly five lines that start with `|`: `| Name | Qty |`, then a delimiter row whose cells contain `---`, then one row whose cells are all empty, then `| apple | 1 |`, then one row whose cells are all empty. |
| 11 | In the same file, check the rest of the text | The text "# Table journey" and "Closing paragraph." are unchanged. The word "pear" does not appear anywhere in the file. |

## Not observable from outside
- Steps 4, 6 and 8: the source counts the `tr` elements of the live table (`markdown_table_rows.rs:130-149`). A person counts the visible rows instead, which gives the same numbers (3, 4, 5, 4).
- Step 10: the source reads the saved table by splitting each line into cells and trimming them (`markdown_table_rows.rs:107-113`, `:173-194`). The empty row is written by the app with empty cells; the exact spacing inside the empty cells is not checked by the source and is not part of the expected result.
- Step 3, step 5 and step 7: the source checks that the selection anchor is inside the target cell (`markdown_table_rows.rs:66-74`, `:81-92`). Visible only as the blinking caret.
- Step 9: the source waits for the file on disk to change from the fixture (`markdown_table_rows.rs:152-164`). Visible through the saved status and the file.
