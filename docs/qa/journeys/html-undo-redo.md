# HTML block edits: undo and redo reach the file for text, block type and attribute edits
Covers: #347 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: docs/qa/fixtures/html-undo-redo/page.html

Setup: create `docs/` in a test folder, copy the fixture to `docs/page.html`, open it with File > Open. Accept the legal gate if it shows (`.rk-legal-gate input[type="radio"][value="individual"]`, `.rk-legal-gate input[type="checkbox"]`, `.rk-legal-gate__agree`). Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` to turn scripts off. The Safe frame (`iframe[title="HTML preview"]`) shows "Undo target paragraph" (within 60 s).

Keys: "Focus" means a click at the left edge of `[data-vr-doc-status-bar]` (the Save / Saved item in the title bar), so the key goes to the app window. Undo is Cmd+Z (Ctrl+Z on Windows), redo is Cmd+Shift+Z (Ctrl+Shift+Z), save is Cmd+S (Ctrl+S). After each key, save and read `docs/page.html` on disk.

Editing: press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) before the first change. Done in the block draft is `button[aria-label="Done"]`, which is separate from the document's Edit toggle.

## 1. Text, block type and attribute edits: undo and redo reach the file
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 2 | Double-click "Undo target paragraph" in the Safe frame. Repeat up to three times | A block draft opens with its editor (`.ProseMirror`) in the Safe frame |
| 3 | Type `VRQA-347-text` | The draft shows "VRQA-347-text" (within 15 s) |
| 4 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` contains `VRQA-347-text` |
| 5 | Focus, press Cmd+Z, save | Within 60 s `docs/page.html` no longer contains `VRQA-347-text`. It still contains `<p id="target">Undo target paragraph</p>` and `<h1 id="heading">Undo heading</h1>` |
| 6 | Focus, press Cmd+Shift+Z, save | `docs/page.html` contains `VRQA-347-text` again |
| 7 | Focus, press Cmd+Z, save | `docs/page.html` contains `<p id="target">Undo target paragraph</p>` again |
| 8 | Double-click "Undo target paragraph" in the Safe frame. If the toggle reads Edit, press it again first | A block draft opens |
| 9 | Click the Block type menu (`button[aria-label="Block type"][aria-haspopup="menu"]`), then click "<h2>" in the menu `[role="menu"][aria-label="Block type"]` | The paragraph is now a heading in the draft |
| 10 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` contains `</h2>` |
| 11 | Focus, press Cmd+Z, save | `docs/page.html` contains `<p id="target">Undo target paragraph</p>` and `<h1 id="heading">Undo heading</h1>` again |
| 12 | Focus, press Cmd+Shift+Z, save | `docs/page.html` contains `</h2>` again |
| 13 | Focus, press Cmd+Z, save | `docs/page.html` contains `<p id="target">Undo target paragraph</p>` again |
| 14 | Double-click "Undo target paragraph" in the Safe frame. Click More (`button[aria-label="More"][aria-haspopup="menu"]`), then click "Properties" in the menu `[role="menu"][aria-label="More"]` | The Properties panel opens, with the field "Attribute name" (`[aria-label="Attribute name"]`) |
| 15 | Type `data-note` into "Attribute name" and `vrqa-347-attr` into "Attribute value" (`[aria-label="Attribute value"]`) | Both fields show the typed text |
| 16 | Click Apply properties (`button[aria-label="Apply properties"]`), then Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` contains `data-note="vrqa-347-attr"` |
| 17 | Focus, press Cmd+Z, save | `docs/page.html` no longer contains `data-note="vrqa-347-attr"`. It contains `<p id="target">Undo target paragraph</p>` |
| 18 | Focus, press Cmd+Shift+Z, save | `docs/page.html` contains `data-note="vrqa-347-attr"` again |
| 19 | Focus, press Cmd+Z, save | `docs/page.html` no longer contains `data-note="vrqa-347-attr"`, and contains `<p id="target">Undo target paragraph</p>` |
| 20 | Check the start of `docs/page.html` | It starts with `<!doctype html><html><head><title>Undo journey</title></head><body><main><h1 id="heading">Undo heading</h1>`, the same bytes as the fixture |
| 21 | Check the end of `docs/page.html` | It ends with `</main></body></html>` |

## Not observable from outside
- Which window holds keyboard focus while the Safe frame is open is not visible; the journey relies on the file changing after each key (`src-tauri/qa-e2e/tests/html_undo_redo.rs:16-20`, which marks this unverified).
- Whether the Properties inputs render in the parent document or in the Safe frame does not matter to the tester; both are shown on screen the same way (`html_undo_redo.rs:19-20`).
