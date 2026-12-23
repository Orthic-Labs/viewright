# HTML block edits: undo and redo reach the file for text, block type and attribute edits
Covers: #347 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/html-undo-redo/page.html` (168 bytes, SHA-256 `1ef3445faba3a749c1a0d2175582fe7e2275e2678e8c1d3d1647b112b358f5dc`).

Setup: create `docs/` in a new scratch folder and copy the fixture to `docs/page.html`. Open it with `right-ctl viewright open <absolute path>`. Accept the terms if they are shown (`.rk-legal-gate input[type="radio"][value="individual"]`, `.rk-legal-gate input[type="checkbox"]`, then `.rk-legal-gate__agree` once it is enabled); `.rk-legal-gate` goes away and `[data-vr-content-plane]` is present. Size the window with `set_viewport` 1440 x 900.

Check, in this order:
- Within 90 s the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending in `/docs/page.html` (on Windows read `\` as `/`).
- Within 60 s `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]` is present.
- Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` (up to three times, 8 s each) until its `aria-checked` is `false`.
- Within 60 s the Safe frame `[data-vr-pane-state="active"] iframe[title="HTML preview"]` is present, the Interactive frame is absent, and the Safe frame shows "Undo target paragraph".

What is inside the preview frame (page text, the block draft and its editor `.ProseMirror`) is not visible to `dom` or `wait`: check it in a `screenshot` and click it at its place in the picture. For block toolbar buttons, menus and the Properties panel try `dom` first; if it finds nothing, they are drawn inside the frame, so use a `screenshot`. Click a toolbar button up to three times, 8 s each, until the Expected result appears. A menu entry is the enabled button whose text is exactly the quoted words.

Keys: "Focus" means one click on `[data-vr-doc-status-bar]` (the Save / Saved item in the title bar), 24 points in from its left edge and halfway down, so the key goes to the app window. Undo is Cmd+Z (Ctrl+Z on Windows), redo is Cmd+Shift+Z (Ctrl+Shift+Z), save is Cmd+S (Ctrl+S). After each key, save and wait up to 60 s for `docs/page.html` on disk to match.

Editing: press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) before the first change. Done in the block draft is `button[aria-label="Done"]`, which is separate from the document's Edit toggle; after it the editor is gone. If a double-click has not opened the editor after 8 s, double-click again, three times at most.

## 1. Text, block type and attribute edits: undo and redo reach the file
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 2 | Double-click "Undo target paragraph" in the Safe frame. Repeat up to three times | A block draft opens with its editor (`.ProseMirror`) in the Safe frame |
| 3 | Type `VRQA-347-text` | The draft shows "VRQA-347-text" (within 15 s) |
| 4 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` contains `VRQA-347-text` |
| 5 | Focus, press Cmd+Z, save | Within 60 s `docs/page.html` no longer contains `VRQA-347-text`. It still contains `<p id="target">Undo target paragraph</p>` and `<h1 id="heading">Undo heading</h1>` |
| 6 | Focus, press Cmd+Shift+Z, save | `docs/page.html` contains `VRQA-347-text` again |
| 7 | Focus, press Cmd+Z, save | `docs/page.html` no longer contains `VRQA-347-text`, and contains `<p id="target">Undo target paragraph</p>` again |
| 8 | Double-click "Undo target paragraph" in the Safe frame. If the toggle reads Edit, press it again first | A block draft opens |
| 9 | Click the Block type menu (`button[aria-label="Block type"][aria-haspopup="menu"]`), then click "<h2>" in the menu `[role="menu"][aria-label="Block type"]` | The paragraph is now a heading in the draft |
| 10 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` contains `</h2>` |
| 11 | Focus, press Cmd+Z, save | `docs/page.html` no longer contains `</h2>`. It contains `<p id="target">Undo target paragraph</p>` and `<h1 id="heading">Undo heading</h1>` again |
| 12 | Focus, press Cmd+Shift+Z, save | `docs/page.html` contains `</h2>` again |
| 13 | Focus, press Cmd+Z, save | `docs/page.html` no longer contains `</h2>`, and contains `<p id="target">Undo target paragraph</p>` again |
| 14 | Double-click "Undo target paragraph" in the Safe frame. Click More (`button[aria-label="More"][aria-haspopup="menu"]`), then click "Properties" in the menu `[role="menu"][aria-label="More"]` | Within 10 s the Properties panel opens, with the field "Attribute name" (`[aria-label="Attribute name"]`) |
| 15 | Click "Attribute name" and type `data-note`; click "Attribute value" (`[aria-label="Attribute value"]`) and type `vrqa-347-attr` | Each field shows its typed text within 5 s |
| 16 | Click Apply properties (`button[aria-label="Apply properties"]`); the panel closes. Then click Done (`button[aria-label="Done"]`) and save | Within 60 s `docs/page.html` contains `data-note="vrqa-347-attr"` |
| 17 | Focus, press Cmd+Z, save | `docs/page.html` no longer contains `data-note="vrqa-347-attr"`. It contains `<p id="target">Undo target paragraph</p>` and `<h1 id="heading">Undo heading</h1>` |
| 18 | Focus, press Cmd+Shift+Z, save | `docs/page.html` contains `data-note="vrqa-347-attr"` again |
| 19 | Focus, press Cmd+Z, save | `docs/page.html` no longer contains `data-note="vrqa-347-attr"`, and contains `<p id="target">Undo target paragraph</p>` |
| 20 | Check the start of `docs/page.html` | It starts with `<!doctype html><html><head><title>Undo journey</title></head><body><main><h1 id="heading">Undo heading</h1>`, the same bytes as the fixture |
| 21 | Check the end of `docs/page.html` | It ends with `</main></body></html>` |

## Not observable from outside
- None.
