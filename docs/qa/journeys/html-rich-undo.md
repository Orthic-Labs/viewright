# Undo, redo and copy for HTML block edits: insert, move, delete, restyle
Covers: #347 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: docs/qa/fixtures/html-rich-undo/page.html (used by all five journeys)

Setup for every journey: create `docs/` in a test folder, copy the fixture to `docs/page.html`, and open it with File > Open. Accept the legal gate if it shows (`.rk-legal-gate input[type="radio"][value="individual"]`, `.rk-legal-gate input[type="checkbox"]`, `.rk-legal-gate__agree`). Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` to turn scripts off; the Safe frame (`iframe[title="HTML preview"]`) must show "Undo target paragraph" (within 60 s).

Terms used below:
- ORIGINAL = `docs/page.html` byte-identical to `docs/qa/fixtures/html-rich-undo/page.html`.
- APPLIED = the bytes of `docs/page.html` saved after the edit in that journey. Copy the file aside into the QA scratch folder right after the save, so it can be compared later.

Undo, redo and save: "Focus" means a click at the left edge of `[data-vr-doc-status-bar]` (the Save / Saved item in the title bar), so that the key goes to the app window. Undo is Cmd+Z (Ctrl+Z), redo is Cmd+Shift+Z (Ctrl+Shift+Z), save is Cmd+S (Ctrl+S). After each key, save and wait up to 60 s for the file to change as expected.

Editing: press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) before any block change. Double-click the paragraph in the Safe frame to open its block draft; repeat up to three times if it does not open. Block toolbar menus and buttons are found in the parent document first, then in the Safe frame. Done in the block draft means `button[aria-label="Done"]`, which is separate from the document's Edit toggle.

## 1. Insert a heading after the paragraph; undo, redo and Ctrl/Cmd+Y reach the file
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 2 | Double-click "Undo target paragraph" in the Safe frame | The block draft opens with its editor (`.ProseMirror`) |
| 3 | Click "+ Insert" (`button[aria-label="+ Insert"][aria-haspopup="menu"]`) | The menu `[role="menu"][aria-label="+ Insert"]` opens |
| 4 | Click "Heading" in that menu | A heading is added after the paragraph in the draft |
| 5 | Click Done (`button[aria-label="Done"]`), then save | Within 60 s `docs/page.html` has exactly one `<h2` and still contains `<p id="target">Undo target paragraph</p>`. Copy it aside as APPLIED |
| 6 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 7 | Focus, press Cmd+Shift+Z, save | `docs/page.html` is byte-identical to APPLIED |
| 8 | Focus, press Cmd+Z, save | `docs/page.html` is byte-identical to ORIGINAL |
| 9 | Focus, press Cmd+Y (Ctrl+Y on Windows), save | `docs/page.html` is byte-identical to APPLIED |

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
This journey replaces the system clipboard. Run it only on a machine nobody else is using, and not as part of a default run. The source marks it ignored (`src-tauri/qa-e2e/tests/html_rich_undo.rs:686`).
| Step | Do | Expected |
|---|---|---|
| 1 | In a plain text editor outside ViewRight, type `VRQA-347-clipboard-sentinel`, select it and copy it | The clipboard holds the sentinel text |
| 2 | Open `docs/page.html` per the setup, click the scripts switch to turn scripts off, press Edit (`[data-vr-edit-toggle]`) | The Safe frame shows "Undo target paragraph" |
| 3 | Double-click "Undo target paragraph" in the Safe frame | The block draft opens and shows "Undo target paragraph" (within 15 s) |
| 4 | Triple-click the paragraph inside the draft (`.ProseMirror p`) | The whole paragraph "Undo target paragraph" is selected |
| 5 | Press Cmd+C (Ctrl+C on Windows) | Within 15 s, paste into the text editor: it contains "Undo target paragraph". Not the sentinel |

## Not observable from outside
- The source's Done check relies on the toolbar's disabled state updating after a move. The tester sees it on screen in journey 2 step 2; the source does not assert it separately (`html_rich_undo.rs:510`).
- Whether the undo chord is taken by the window while focus sits on the status bar is a precondition, not a check; the journeys rely on the file changing (`html_rich_undo.rs:19-23`, which marks this unverified).
