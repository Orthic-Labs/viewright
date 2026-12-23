# Undo, redo and copy for HTML block edits: insert, move, delete, restyle
Covers: #347 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/html-rich-undo/page.html` (199 bytes, SHA-256 `aebb15920ef7b857f191e3894d62c91260c31225e3c2877b89aca87168563f2a`), used by all five journeys.

Setup for every journey: create `docs/` in a new scratch folder and copy the fixture to `docs/page.html`. Open it with `right-ctl viewright open <absolute path>`. Accept the terms if they are shown (`.rk-legal-gate input[type="radio"][value="individual"]`, `.rk-legal-gate input[type="checkbox"]`, then `.rk-legal-gate__agree` once it is enabled); `.rk-legal-gate` goes away and `[data-vr-content-plane]` is present. Size the window with `set_viewport` 1440 x 900.

Check, in this order:
- Within 90 s the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending in `/docs/page.html` (on Windows read `\` as `/`).
- Within 60 s `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]` is present.
- Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` (up to three times, 8 s each) until its `aria-checked` is `false`.
- Within 60 s the Safe frame `[data-vr-pane-state="active"] iframe[title="HTML preview"]` is present, the Interactive frame is absent, and the Safe frame shows "Undo target paragraph".

What is inside the preview frame (page text, the block draft and its editor `.ProseMirror`) is not visible to `dom` or `wait`: check it in a `screenshot` and click it at its place in the picture. For block toolbar buttons and menus try `dom` first; if it finds nothing, they are drawn inside the frame, so use a `screenshot`. Click a toolbar button up to three times, 8 s each, until the Expected result appears. A menu entry is the enabled button whose text is exactly the quoted words.

Terms used below:
- ORIGINAL = `docs/page.html` byte-identical to `docs/qa/fixtures/html-rich-undo/page.html`.
- APPLIED = the bytes of `docs/page.html` saved after the edit in that journey. Copy the file aside into the QA scratch folder right after the save, so it can be compared later.

Undo, redo and save: "Focus" means one click on `[data-vr-doc-status-bar]` (the Save / Saved item in the title bar), 24 points in from its left edge and halfway down, so that the key goes to the app window. Undo is Cmd+Z (Ctrl+Z), redo is Cmd+Shift+Z (Ctrl+Shift+Z), save is Cmd+S (Ctrl+S). After each key, save and wait up to 60 s for the file to change as expected.

Editing: press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) before any block change. Double-click the paragraph in the Safe frame to open its block draft; if the editor has not appeared after 8 s, double-click again, three times at most. Done in the block draft means `button[aria-label="Done"]`, which is separate from the document's Edit toggle; after it the editor is gone.

## 1. Insert a heading after the paragraph; undo, redo and Ctrl/Cmd+Y reach the file
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 2 | Double-click "Undo target paragraph" in the Safe frame | The block draft opens with its editor (`.ProseMirror`) |
| 3 | Click "+ Insert" (`button[aria-label="+ Insert"][aria-haspopup="menu"]`) | The menu `[role="menu"][aria-label="+ Insert"]` opens |
| 4 | Click the "Heading" button in that menu | A heading is added after the paragraph in the draft |
| 5 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` has exactly one `<h2` and still contains `<p id="target">Undo target paragraph</p>`. Copy it aside as APPLIED |
| 6 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 7 | Focus, press Cmd+Shift+Z, save | `docs/page.html` is byte-identical to APPLIED |
| 8 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 9 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 10 | Focus, press Cmd+Y (Ctrl+Y on Windows), save | `docs/page.html` is byte-identical to APPLIED |

## 2. Move block down reorders the file; undo and redo reach the file
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`), double-click "Undo target paragraph" in the Safe frame | The block draft opens |
| 2 | Click "Move block down" (`button[aria-label="Move block down"]`). If the button is still enabled after 8 s, click again; give up after three clicks | The "Move block down" button becomes disabled (greyed out) |
| 3 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s, in `docs/page.html` "Tail paragraph" comes before "Undo target paragraph". Copy it aside as APPLIED |
| 4 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 5 | Focus, press Cmd+Shift+Z, save | `docs/page.html` is byte-identical to APPLIED |
| 6 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |

## 3. Delete block removes the paragraph; undo and redo restore it
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`), double-click "Undo target paragraph" in the Safe frame | The block draft opens |
| 2 | Click More (`button[aria-label="More"][aria-haspopup="menu"]`) | The menu `[role="menu"][aria-label="More"]` opens |
| 3 | Click "Delete block" in that menu, then Done (`button[aria-label="Done"]`), then save | Within 60 s, `docs/page.html` no longer contains "Undo target paragraph", and still contains "Undo heading" and "Tail paragraph". Copy it aside as APPLIED |
| 4 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 5 | Focus, press Cmd+Shift+Z, save | `docs/page.html` is byte-identical to APPLIED |
| 6 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |

## 4. Block type to blockquote restyles the file; undo and redo reach the file
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`), double-click "Undo target paragraph" in the Safe frame | The block draft opens |
| 2 | Click the Block type menu (`button[aria-label="Block type"][aria-haspopup="menu"]`) | The menu `[role="menu"][aria-label="Block type"]` opens |
| 3 | Click "<blockquote>" in that menu, then Done (`button[aria-label="Done"]`), then save | Within 60 s, `docs/page.html` contains `<blockquote` and no longer contains `<p id="target">Undo target paragraph</p>`. Copy it aside as APPLIED |
| 4 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 5 | Focus, press Cmd+Shift+Z, save | `docs/page.html` is byte-identical to APPLIED |
| 6 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |

## 5. Copy puts the selected paragraph on the clipboard (run by hand only)
This journey replaces the system clipboard. Run it only on a machine nobody else is using, and not as part of a default run. The door cannot reach the clipboard: set and read it by hand.
| Step | Do | Expected |
|---|---|---|
| 1 | In a plain text editor outside ViewRight, type `VRQA-347-clipboard-sentinel`, select it and copy it | The clipboard holds the sentinel text |
| 2 | Open `docs/page.html` per the setup (scripts off), press Edit (`[data-vr-edit-toggle]`) | The Safe frame shows "Undo target paragraph" |
| 3 | Double-click "Undo target paragraph" in the Safe frame | The block draft opens and shows "Undo target paragraph" (within 15 s) |
| 4 | Triple-click the paragraph inside the draft (`.ProseMirror p`; `click` with `count` 3) | The whole paragraph "Undo target paragraph" is selected |
| 5 | Press Cmd+C (Ctrl+C on Windows) | Within 15 s, paste into the text editor: it contains "Undo target paragraph", not the sentinel |

## Not observable from outside
- None.
