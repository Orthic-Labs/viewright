# HTML structure: table column, list item and image source change the file only where they should
Covers: #196 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files, under `docs/qa/fixtures/html-structural/`:

| File | Bytes | SHA-256 |
|---|---|---|
| `1-table/page.html` | 234 | `733a4fecfc1b18d0e002a6b2fe618e12e7b174849e918b0fbf2c0838ecd8902b` |
| `2-list/page.html` | 193 | `41456fb426b91430b39db40c9abc5c76d18e6220e403be184d6e921b978578e4` |
| `3-image/page.html` | 194 | `a45a7991dc5f2e857c130754fec346ea284626897770d1a839a9864e3a28dd9b` |
| `3-image/old.png` | 70 | `d5a51b6aed15684ec8c123e30fe5703155359d6543b6d7b47cb5766ef44939de` |
| `3-image/new.png` | 70 | `d5a51b6aed15684ec8c123e30fe5703155359d6543b6d7b47cb5766ef44939de` |

`old.png` and `new.png` are the same 1x1 8-bit RGBA PNG.

Setup for every journey: create `docs/` in a new scratch folder and copy the listed fixture to `docs/page.html`. Open it with `right-ctl viewright open <absolute path>`. Accept the terms if they are shown (`.rk-legal-gate input[type="radio"][value="individual"]`, `.rk-legal-gate input[type="checkbox"]`, then `.rk-legal-gate__agree` once it is enabled); `.rk-legal-gate` goes away and `[data-vr-content-plane]` is present. Size the window with `set_viewport` 1440 x 900.

Check, in this order:
- Within 90 s the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending in `/docs/page.html` (on Windows read `\` as `/`).
- Within 60 s `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]` is present.
- Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` (up to three times, 8 s each) until its `aria-checked` is `false`.
- Within 60 s the Safe frame `[data-vr-pane-state="active"] iframe[title="HTML preview"]` shows the text named in step 1.

What is inside the preview frame (page text, the block draft and its editor `.ProseMirror`) is not visible to `dom` or `wait`: check it in a `screenshot` and click it at its place in the picture. For block toolbar buttons, menus and prompts try `dom` first; if it finds nothing, they are drawn inside the frame, so use a `screenshot`. Click a toolbar button up to three times, 8 s each, until the Expected result appears. A menu entry is the enabled button whose text is exactly the quoted words.

Editing: press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) first. Double-click the element in the Safe frame to open its block draft (on Mac an image takes one click); if the editor has not appeared after 8 s, double-click again, three times at most. Done in the block draft is `button[aria-label="Done"]`, which is separate from the document's Edit toggle; after it the editor is gone. Save with Cmd+S (Ctrl+S) and wait up to 60 s for the file to match.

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
| 9 | Check the text before `<table` | The saved file starts with the fixture's text before `<table`, byte for byte (`<!doctype html><html><head><title>Table journey</title></head><body><main><h1>Structure journey</h1>`) |
| 10 | Check the text after `</table>` | The saved file ends with the fixture's text after `</table>`, byte for byte (`<p>Tail paragraph</p></main></body></html>`) |

## 2. Insert list item adds one item and keeps the rest of the file
| Step | Do | Expected |
|---|---|---|
| 1 | Setup with `2-list/page.html` | The Safe frame shows "List journey" |
| 2 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 3 | Double-click "Alpha item" (`#first`) in the Safe frame. Repeat up to three times | The block draft opens |
| 4 | Click Item (`button[aria-label="Item"][aria-haspopup="menu"]`) | The menu `[role="menu"][aria-label="Item"]` opens |
| 5 | Click "Insert list item" in that menu, then Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` has exactly 3 `<li` items |
| 6 | Check the text before `<ul` | The saved file starts with the fixture's text before `<ul`, byte for byte (`<!doctype html><html><head><title>List journey</title></head><body><main><h1>List journey</h1>`) |
| 7 | Check the text after `</ul>` | The saved file ends with the fixture's text after `</ul>`, byte for byte (`<p>Tail paragraph</p></main></body></html>`) |
| 8 | Search for "Alpha item" and "Beta item" | Both present, with "Alpha item" before "Beta item" |

## 3. Replace image changes only the src value on disk
| Step | Do | Expected |
|---|---|---|
| 1 | Setup with `3-image/page.html`, and before opening also copy `old.png` and `new.png` into `docs/` | The Safe frame shows "Image journey" |
| 2 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 3 | Mac: click the image (`#pic`) once in the Safe frame. Windows: double-click it. Repeat up to three times | The block draft opens and the bar shows Replace image |
| 4 | Click Replace image (`button[aria-label="Replace image"]`). Repeat up to three times until the prompt opens | A prompt opens with the field "Image URL" (`[aria-label="Image URL"]`) |
| 5 | Within 5 s, click the Image URL field, press Cmd+A (Ctrl+A) and type `new.png` | The field reads `new.png` |
| 6 | Click Apply prompt (`button[aria-label="Apply prompt"]`). Repeat up to three times until the prompt closes | The prompt closes |
| 7 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` is byte for byte the fixture with `src="old.png"` replaced by `src="new.png"` and nothing else changed |

## Not observable from outside
- None.
