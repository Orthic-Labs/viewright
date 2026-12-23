# Markdown table row commands reach the saved file
Covers: #374 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/table.md` (fixture `docs/qa/fixtures/markdown-table-rows/table.md`, 93 bytes, SHA-256 `2190f6d336f42efe87c978593ddcaaf53ef763eeb6131dc3e2f0ff910a8816f0`). Copy it into a scratch folder named `docs`:
```
# Table journey

| Name | Qty |
| --- | --- |
| apple | 1 |
| pear | 2 |

Closing paragraph.
```
Keys: Cmd = Cmd on Mac, Ctrl on Windows. Open the file with `right-ctl viewright open <absolute path>`.

Selectors:
- Rows: `[data-vr-pane-state="active"] .vr-pm-markdown-doc tr` (`dom` with `all` counts them, header included).
- Cells: `[data-vr-pane-state="active"] .vr-pm-markdown-doc td` or `th`, picked by trimmed text. Click the centre of the cell's `box`; it must be fully on screen.
- The table toolbar's "Row" menu button: `button[aria-label="Row"][aria-haspopup="menu"]`. Its menu `[role="menu"][aria-label="Row"]` has "Insert below", "Insert above" and "Delete row".
- Dirty dot: `[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`.

## 1. Markdown table Insert below, Insert above and Delete row reach the saved file
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/table.md` | Within 90 s the selected tab's `data-vr-tab-path` ends `/docs/table.md`. Within 60 s there are 3 rows: "Name, Qty", "apple, 1", "pear, 2". |
| 2 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E) | The button reads "Done". |
| 3 | Click the "pear" cell | The caret is in "pear" (screenshot). The "Row" button shows. |
| 4 | Click "Row" (its menu appears within 10 s), then "Insert below" | Within 10 s there are 4 rows; the new empty one is under "pear". |
| 5 | Click the "apple" cell | The caret is in "apple". |
| 6 | Click "Row", then "Insert above" | Within 10 s there are 5 rows: header, empty, "apple", "pear", empty. |
| 7 | Click the "pear" cell | The caret is in "pear". |
| 8 | Click "Row", then "Delete row" | Within 10 s there are 4 rows: header, empty, "apple", empty. |
| 9 | Press Cmd+S | Within 60 s the file on disk differs from the fixture. Within 20 s the dirty dot is absent and the title bar status reads "Saved". |
| 10 | Read `docs/table.md`; take the lines that, after leading spaces, start with `\|`; split each at `\|` and trim the cells | Exactly 5 lines: `Name, Qty`; a delimiter row where every cell contains `---`; a row whose cells are all empty; `apple, 1`; a row whose cells are all empty. |
| 11 | Check the rest of the file | It contains `# Table journey` and `Closing paragraph.`. `pear` appears nowhere. |

## Not observable from outside
- The exact caret position in a cell cannot be read; only the blinking caret and the row that each command changes show it.
