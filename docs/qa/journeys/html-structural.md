# HTML structure: table column, list item and image source change the file only where they should
Covers: #196 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: docs/qa/fixtures/html-structural/1-table/page.html; docs/qa/fixtures/html-structural/2-list/page.html; docs/qa/fixtures/html-structural/3-image/page.html; old.png and new.png (1x1 PNG, 70 bytes each, 8-bit RGBA; not created here, see below)

Sample files old.png and new.png: each is a valid 1x1 PNG of 70 bytes, 8-bit RGBA. Their exact bytes are at `src-tauri/qa-e2e/tests/html_structural.rs:67-73`. Source: `src-tauri/qa-e2e/tests/html_structural.rs:67`. Any 1x1 PNG of that type works; the check reads the markup, not the picture.

Setup for every journey: create `docs/` in a test folder, copy the listed fixture to `docs/page.html`, open it with File > Open, accept the legal gate if it shows (`.rk-legal-gate input[type="radio"][value="individual"]`, `.rk-legal-gate input[type="checkbox"]`, `.rk-legal-gate__agree`), then click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` to turn scripts off. The Safe frame (`iframe[title="HTML preview"]`) shows the page.

Editing: press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) first. Double-click the element in the Safe frame to open its block draft. Done in the block draft is `button[aria-label="Done"]`, which is separate from the document's Edit toggle. Save with Cmd+S (Ctrl+S) and wait up to 60 s for the file to match.

## 1. Insert table column adds one cell per row and keeps the rest of the file
| Step | Do | Expected |
|---|---|---|
| 1 | Setup with `1-table/page.html` | The Safe frame shows "Structure journey" |
| 2 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 3 | Double-click the cell "apple" (`#cell`) in the Safe frame. Repeat up to three times | The block draft opens |
| 4 | Click Column (`button[aria-label="Column"][aria-haspopup="menu"]`) | The menu `[role="menu"][aria-label="Column"]` opens |
| 5 | Click "Insert table column" in that menu | A new column appears in the draft |
| 6 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` has 6 cells in total: the count of `<td` plus `<th` is 6 |
| 7 | Search `docs/page.html` for `<tr` | Exactly 2 matches |
| 8 | Search for "apple" and "Tail paragraph" | Both present |
| 9 | Check the text before `<table>` | Identical to the fixture's text before `<table>` (`<!doctype html><html><head><title>Table journey</title></head><body><main><h1>Structure journey</h1>`) |
| 10 | Check the text after `</table>` | Identical to the fixture's text after `</table>` (`<p>Tail paragraph</p></main></body></html>`) |

## 2. Insert list item adds one item and keeps the rest of the file
| Step | Do | Expected |
|---|---|---|
| 1 | Setup with `2-list/page.html` | The Safe frame shows "List journey" |
| 2 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 3 | Double-click "Alpha item" (`#first`) in the Safe frame. Repeat up to three times | The block draft opens |
| 4 | Click Item (`button[aria-label="Item"][aria-haspopup="menu"]`) | The menu `[role="menu"][aria-label="Item"]` opens |
| 5 | Click "Insert list item" in that menu, then Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` has exactly 3 `<li` items |
| 6 | Check the text before `<ul` | Identical to the fixture's text before `<ul` (`<!doctype html><html><head><title>List journey</title></head><body><main><h1>List journey</h1>`) |
| 7 | Check the text after `</ul>` | Identical to the fixture's text after `</ul>` (`<p>Tail paragraph</p></main></body></html>`) |
| 8 | Search for "Alpha item" and "Beta item" | Both present, with "Alpha item" before "Beta item" |

## 3. Replace image changes only the src value on disk
| Step | Do | Expected |
|---|---|---|
| 1 | Setup with `3-image/page.html`, and also copy `old.png` and `new.png` into `docs/` | The Safe frame shows "Image journey" |
| 2 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 3 | Mac: click the image (`#pic`) once in the Safe frame. Windows: double-click it | The block draft opens and the bar shows Replace image |
| 4 | Click Replace image (`button[aria-label="Replace image"]`). Repeat up to three times until the prompt opens | A prompt opens with the field "Image URL" (`[aria-label="Image URL"]`) |
| 5 | Type `new.png` into the Image URL field | The field reads `new.png` |
| 6 | Click Apply prompt (`button[aria-label="Apply prompt"]`). Repeat up to three times until the prompt closes | The prompt closes |
| 7 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` is the fixture with `src="old.png"` replaced by `src="new.png"` and nothing else changed. Compare the two files in a text editor: the only difference is that one value |

## Not observable from outside
- None beyond the markup on disk and the screen. The source's UNVERIFIED notes (`src-tauri/qa-e2e/tests/html_structural.rs:16-19`) concern the selectors, not a check; the menus and prompts are found by label, as the tester finds them by sight.
