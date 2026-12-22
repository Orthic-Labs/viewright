# HTML containers with a locked part, and the Source hand-off of a typed draft
Covers: #72, #365 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: docs/qa/fixtures/html-locked-parts/1-locked-container/page.html; docs/qa/fixtures/html-locked-parts/2-source-hand-off/page.html

Setup for both journeys: create `docs/` in a test folder and copy the fixture there as `docs/page.html`. Open it with File > Open. If the legal gate shows, select the Individual radio (`.rk-legal-gate input[type="radio"][value="individual"]`), tick the checkbox (`.rk-legal-gate input[type="checkbox"]`) and press Agree (`.rk-legal-gate__agree`).

Editing: a block draft is an edit. Press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) before double-clicking. Done in the block draft means the block editor's Done (`button[aria-label="Done"]`), which is separate from the document's Edit toggle.

## 1. A container with a locked part opens for editing; the locked bytes survive an edit to its sibling (#72)
| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/page.html` from `docs/qa/fixtures/html-locked-parts/1-locked-container/page.html`, open it | The Interactive frame (`iframe[title="Interactive HTML preview"]`) shows "Locked journey" |
| 2 | Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` to turn scripts off | The Safe frame (`iframe[title="HTML preview"]`) replaces the Interactive frame and shows "Sibling paragraph" (within 60 s) |
| 3 | Press Edit (`[data-vr-edit-toggle]`). It reads Done | The toggle reads "Done" |
| 4 | Double-click the word "Box" in the Safe frame: the container's own text, not the paragraph "Sibling paragraph". Repeat up to three times | A rich draft opens with its editor (`.ProseMirror`) in the Safe frame. It contains "Sibling paragraph" (within 15 s) |
| 5 | Type `VRQA-72-edit` | The draft shows "VRQA-72-edit" (within 15 s) |
| 6 | Press Done (`button[aria-label="Done"]`) in the block draft | The draft closes; no editor is shown in the frame |
| 7 | Press Cmd+S (Ctrl+S) | Within 60 s, `docs/page.html` holds "VRQA-72-edit" |
| 8 | Open `docs/page.html` in a plain text editor (outside ViewRight) and search for `<my-widget id="locked" data-keep="1">Locked <b>raw</b> bytes</my-widget>` | It appears exactly once |
| 9 | In the same file, check the start | It starts with `<!doctype html><html><head><title>Locked journey</title></head><body><main><h1>Locked journey</h1>` exactly as the fixture does |
| 10 | Check the end | It ends with `<p>Tail paragraph</p></main></body></html>` exactly as the fixture does |
| 11 | Search the file for `Sibling paragraph` | Present |

## 2. A typed draft survives More > Edit source (#365)
| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/page.html` from `docs/qa/fixtures/html-locked-parts/2-source-hand-off/page.html`, open it | The Interactive frame shows "Source journey" |
| 2 | Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` to turn scripts off | The Safe frame shows "Source target paragraph" (within 60 s) |
| 3 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 4 | Double-click "Source target paragraph" in the Safe frame. Repeat up to three times | A rich draft opens with its editor (`.ProseMirror`) in the Safe frame |
| 5 | Type `VRQA-365-kept` | The draft shows "VRQA-365-kept" (within 15 s) |
| 6 | Click More (`button[aria-label="More"][aria-haspopup="menu"]`) in the block toolbar. Repeat up to three times until the menu opens | The menu `[role="menu"][aria-label="More"]` opens |
| 7 | Click the item "Edit source" in that menu | The Source drawer (the code editor in the active pane, `.cm-content`) shows "VRQA-365-kept" (within 30 s) |
| 8 | Look at the Safe frame | The rich draft is closed: no editor is shown in the frame |

## Not observable from outside
- None for these two journeys. Every check is visible on screen or in `docs/page.html` on disk. The clean-up stop (`ctl.stop()`) is not a check.
