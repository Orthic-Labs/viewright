# Unsaved edits, the close prompt, draft restore and toolbar popovers
Covers: none · Platforms: both
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/drafts-toolbar/docs/draft.md` (bytes `# Title`, a blank line, `first paragraph`, and a newline), and `docs/qa/fixtures/drafts-toolbar/docs/note.txt` (bytes `plain note text` and a newline). Markers typed during the journeys: `VRQA-draft-4b1e07` into `draft.md`, and `VRQA-restore-9d2c55` into `note.txt`. Auto save is off by default, so an edit stays unsaved until the user saves it.

Setup for every journey: create `docs/` with the fixture files, and window 1440 × 900 points. Cmd is used for the shortcuts on Mac; use Ctrl on Windows.

## 1. A dirty Markdown tab asks before closing; Cancel keeps the edit, Don't save discards it

| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/draft.md` from the fixture. Open it with File > Open. | The tab `draft.md` is selected. The tab shows no unsaved-changes dot (`[data-vr-tab-dirty-indicator]`). |
| 2 | Click the Source button (`button[aria-label="Show raw Markdown source"]`). If it is not pressed after the click, click again, up to three clicks in all. | The Source button reads as pressed. The raw Markdown text, including "first paragraph", is on screen. |
| 3 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E; Ctrl+E on Windows). | The button reads "Done". |
| 4 | Click at the very end of the document. If the last line is empty, click on it. Type `VRQA-draft-4b1e07`. | The marker appears in the source at the end of the document. The `draft.md` tab shows the unsaved-changes dot. |
| 5 | Wait two seconds, then from a terminal run `cmp` on `docs/draft.md` against the fixture. | `cmp` reports no difference. The edit is not written to disk. |
| 6 | Press Cmd+W (Ctrl+W on Windows). If no prompt appears after the press, press again, up to three presses in all. | A dialog titled "Save changes?" appears (`[role="alertdialog"][aria-label="Save changes?"]`), with the buttons Cancel, Don't save and Save. |
| 7 | Click Cancel. | The dialog goes. The `draft.md` tab stays selected, the unsaved-changes dot stays, and the marker is still in the source text. |
| 8 | From a terminal run `cmp` on `docs/draft.md` against the fixture. | No difference. Cancel leaves the file alone. |
| 9 | Press Cmd+W again, then click Don't save. | The `draft.md` tab closes. The dialog is gone. |
| 10 | From a terminal run `cmp` on `docs/draft.md` against the fixture. | No difference. Don't save leaves the file as it was. |

## 2. The close prompt's Save writes the edit to disk and closes the tab

| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/draft.md` from the fixture. Open it, click Source until it is pressed, press Edit (Cmd+E; Ctrl+E on Windows). | The Source button is pressed and the button reads "Done". |
| 2 | Click at the very end of the document. Type `VRQA-draft-4b1e07`. | The marker shows in the source. The tab shows the unsaved-changes dot. |
| 3 | Press Cmd+W (Ctrl+W on Windows). If no prompt appears, press again, up to three presses in all. | The "Save changes?" dialog appears. |
| 4 | Click Save in the dialog. | Within 30 seconds the `draft.md` tab closes. |
| 5 | Within 60 seconds, read `docs/draft.md` from a terminal. | The file contains `VRQA-draft-4b1e07`. Removing that marker leaves exactly `# Title`, a blank line, `first paragraph` and a newline. Nothing else changed. |

## 3. An unsaved text edit is kept as a draft and restored after a relaunch

| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/note.txt` from the fixture. Open it with File > Open. | The text `plain note text` is displayed in the editor. |
| 2 | Press Edit (Cmd+E; Ctrl+E on Windows). | The button reads "Done". |
| 3 | Click at the end of the text. Type `VRQA-restore-9d2c55`. | The marker shows in the editor. The `note.txt` tab shows the unsaved-changes dot. |
| 4 | Wait at least five seconds, so the draft is stored. Then from a terminal run `cmp` on `docs/note.txt` against the fixture. | `cmp` reports no difference. The file on disk is still `plain note text` and a newline. |
| 5 | Quit ViewRight (Cmd+Q; Ctrl+Q on Windows). If a prompt about unsaved changes appears, do not choose Save or Don't save. Record the prompt as a finding, because the source does not drive it. | The app quits. |
| 6 | Open `docs/note.txt` again with File > Open. | The `note.txt` tab is selected. The editor shows `plain note text` and `VRQA-restore-9d2c55`, so the unsaved edit is shown again. |
| 7 | Look at the `note.txt` tab. | The unsaved-changes dot is still shown, so the restored edit is still dirty. |
| 8 | From a terminal run `cmp` on `docs/note.txt` against the fixture. | No difference. The relaunch leaves the file alone. |

## 4. Toolbar popovers open inside the viewport and close with Escape

| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/draft.md` from the fixture. Open it with File > Open. | The Markdown document is visible in reading mode. |
| 2 | Find the enabled buttons in the document bar at the bottom of the page that open a popup (`[data-vr-doc-bar] button[aria-haspopup]:not(:disabled)`). Note their labels. | The list includes a control labelled "Text size" (the Aa button). The source fails the journey if no "Text size" trigger is present. |
| 3 | Click the first trigger in the list. If no panel opens after the click, click again, up to three clicks in all. | A panel opens: a menu (`[role="menu"]`) or the popover `#vr-aa-popover`. |
| 4 | Wait about half a second for the panel to finish opening, then look at it. | The whole panel lies inside the app window, with no edge cut off. |
| 5 | Press Escape. If the panel is still open, press Escape again, up to three presses in all. | The panel closes. |
| 6 | Repeat steps 3 to 5 for every other trigger in the list. | Each trigger opens a panel that is fully inside the window, and Escape closes it. |

## Not observable from outside

- The stored draft in the webview's local storage (keys starting `vr.filedraft.` and holding the edit text), checked in `drafts_toolbar.rs:347-352`. The tester sees its effect instead: the restored text and dot in journey 3.
- The three-second flush wait before the app is stopped, in `drafts_toolbar.rs:353-354`. The tester's wait in step 3.4 is the equivalent.
- The popover bounds in numbers (`getBoundingClientRect`, `innerWidth`, `innerHeight`, `drafts_toolbar.rs:453-464`). The tester judges the panel's edges on screen.
- The names of the document bar triggers are read at run time and written as a note (`drafts_toolbar.rs:404-421`). The tester records the list it sees.
- The state read on failure (tabs, dialog label, popover presence, and alert list in `drafts_toolbar.rs:43`). The tester judges the visible tabs and dialogs instead.

## Not in this journey

The source header says these old checks were dropped, because they ran against a fake native host (`drafts_toolbar.rs:17-21`): the window-close "Unsaved changes" quit dialog, Save All and Quit-without-saving ordering, block-draft stale and disk-conflict statuses, deferred and failing writes, PDF and image commit-on-quit, and the compact 390 px shell and per-format layout sweeps.
