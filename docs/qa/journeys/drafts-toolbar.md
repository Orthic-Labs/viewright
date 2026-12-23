# Unsaved edits, the close prompt, draft restore and toolbar popovers
Covers: none · Platforms: both
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/drafts-toolbar/docs/draft.md` (bytes `# Title`, a blank line, `first paragraph`, and a newline), and `docs/qa/fixtures/drafts-toolbar/docs/note.txt` (bytes `plain note text` and a newline). Markers typed during the journeys: `VRQA-draft-4b1e07` into `draft.md`, and `VRQA-restore-9d2c55` into `note.txt`. Auto save is off by default, so an edit stays unsaved until the user saves it.

Sizes and SHA-256: `draft.md` 25 bytes `2073464072302b63f5606a3c12b2d2851d1a7ca5973abf98d7d6e2a2ee5f2bb8`; `note.txt` 16 bytes `c36454ffc620ecc4dbab11bd3bcb763bee8598ddb443fedba6a57f303a0d2806`.

Setup for every journey: copy the fixture into a scratch `docs/` folder and open it. Within 90 seconds its tab (`[data-vr-tab-path][aria-selected="true"]`) is selected. If the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]` and `.rk-legal-gate input[type="checkbox"]` until each is checked (up to three clicks each), wait up to 10 seconds for `.rk-legal-gate__agree:enabled`, click it, and wait up to 30 seconds until `[data-vr-content-plane]` is present and `.rk-legal-gate` is absent. Set the window to 1440 × 900 points (`set_viewport`). When a step says a path "ends" with something, read the attribute with `dom` and read every `\` as `/`. Cmd is used for the shortcuts on Mac; use Ctrl on Windows.

## 1. A dirty Markdown tab asks before closing; Cancel keeps the edit, Don't save discards it

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/draft.md`. | Its tab is selected, with a path ending `/docs/draft.md`. |
| 2 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E). Then click `button[aria-label="Show raw Markdown source"]`; if it is not pressed within 8 seconds, click again, up to three clicks. | The button has `aria-pressed="true"`. Within 30 seconds the lines of `[data-vr-pane-state="active"] .cm-content .cm-line` include `first paragraph`. The tab has no unsaved-changes dot (`[data-vr-tab-dirty-indicator]`). |
| 3 | Click at the end of the last line in the editor (`[data-vr-pane-state="active"] .cm-content`; if that line is empty, click on it). Type `VRQA-draft-4b1e07`. | Within 15 seconds the editor lines include the marker. Within 30 seconds the selected tab holds `[data-vr-tab-dirty-indicator]`. |
| 4 | Wait two seconds. Read `docs/draft.md` and compare it with the fixture (count CRLF line ends as LF). | The same. The edit is not written to disk. |
| 5 | Press Cmd+W. If the dialog is not shown within 6 seconds, press again, up to three presses. | The dialog `[role="alertdialog"][aria-label="Save changes?"]` is shown. |
| 6 | Click the button in that dialog whose text is exactly `Cancel`. | Within 20 seconds the dialog is gone. Within 10 seconds the selected tab's path still ends `/docs/draft.md`, it has the dot, and the editor still includes the marker. |
| 7 | Compare `docs/draft.md` with the fixture (CRLF as LF). | The same. Cancel leaves the file alone. |
| 8 | Press Cmd+W again as in step 5, then click the button whose text is exactly `Don't save`. | Within 30 seconds no tab path ends `/docs/draft.md`. The dialog is gone within 20 seconds. |
| 9 | Compare `docs/draft.md` with the fixture (CRLF as LF). | The same. Don't save leaves the file as it was. |

## 2. The close prompt's Save writes the edit to disk and closes the tab

| Step | Do | Expected |
|---|---|---|
| 1 | Open a fresh copy of `docs/draft.md`. Press Edit (`[data-vr-edit-toggle]`). Then click `button[aria-label="Show raw Markdown source"]`, up to three clicks, until it is pressed. | The button has `aria-pressed="true"`. Within 30 seconds the editor lines include `first paragraph`. |
| 2 | Click at the end of the last line in the editor. Type `VRQA-draft-4b1e07`. | Within 15 seconds the editor lines include the marker. Within 30 seconds the selected tab has the unsaved-changes dot. |
| 3 | Press Cmd+W. If the dialog is not shown within 6 seconds, press again, up to three presses. | The dialog `[role="alertdialog"][aria-label="Save changes?"]` is shown. |
| 4 | Click the button whose text is exactly `Save`. | Within 30 seconds no tab path ends `/docs/draft.md`. |
| 5 | Read `docs/draft.md`. | Within 60 seconds it contains `VRQA-draft-4b1e07`. With that one marker removed (CRLF counted as LF), it is exactly `# Title`, a blank line, `first paragraph` and a newline. |

## 3. An unsaved text edit is kept as a draft and restored after a relaunch

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/note.txt`. | Its tab is selected. Within 30 seconds the editor lines (`[data-vr-pane-state="active"] .cm-content .cm-line`) include `plain note text`. |
| 2 | Press Edit (`[data-vr-edit-toggle]`). Click at the end of the last line in the editor. Type `VRQA-restore-9d2c55`. | Within 15 seconds the editor lines include the marker. Within 30 seconds the selected tab holds `[data-vr-tab-dirty-indicator]`. |
| 3 | Wait at least five seconds, so the draft is stored. Compare `docs/note.txt` with the fixture (CRLF as LF). | The same. The edit is not written to disk. |
| 4 | Blocked until a session can restart the app. Stop the app without saving (end its process), start it again in the same data and open `docs/note.txt`. | Within 90 seconds the selected tab's path ends `/docs/note.txt`. |
| 5 | Blocked until a session can restart the app. Read the editor lines. | Within 60 seconds they include `VRQA-restore-9d2c55`. |
| 6 | Blocked until a session can restart the app. Look at the tab. | Within 30 seconds it has the unsaved-changes dot. |
| 7 | Blocked until a session can restart the app. Compare `docs/note.txt` with the fixture (CRLF as LF). | The same. The relaunch leaves the file alone. |

## 4. Toolbar popovers open inside the viewport and close with Escape

| Step | Do | Expected |
|---|---|---|
| 1 | Open a fresh copy of `docs/draft.md`. | Within 60 seconds `[data-vr-pane-state="active"] .vr-pm-markdown-doc` is present. |
| 2 | Read every `[data-vr-doc-bar] button[aria-haspopup]:not(:disabled)` (`dom` with `all`). Note the distinct `aria-label` values. Wait up to 30 seconds. | At least one label, and one of them is exactly `Text size`. |
| 3 | Click the first of those buttons. If no panel is open within 6 seconds, click again, up to three clicks. | A panel is present: `[role="menu"]` or `#vr-aa-popover`. |
| 4 | Wait 0.4 seconds, then read the box of `[role="menu"], #vr-aa-popover` with `dom`. | Width and height are above 0. Left and top are 0 or more. Right is no more than the window width plus 1 (1441), bottom no more than the height plus 1 (901). |
| 5 | Send `key` `escape`. If the panel is still there after 5 seconds, send it again, up to three presses. | No `[role="menu"]` or `#vr-aa-popover` is present. |
| 6 | Repeat steps 3 to 5 for every other label. | Each opens a panel inside the window, and Escape closes it. |

## Not observable from outside

- The draft stored in the page's local storage (a key starting `vr.filedraft.` for `note.txt`, holding the marker). Journey 3 sees only its effect.
