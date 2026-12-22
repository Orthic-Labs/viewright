# A refused text save keeps the file on disk and the unsaved edit
Covers: #246 · Platforms: both
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/shell-files/docs/keep.md` (bytes `# Keep`, a blank line, `first paragraph`, and a newline). The marker typed in step 5 is `VRQA-refused-3c81d2`.

Setup: the file is refused by the file system. Mac: remove write permission from `docs/keep.md` and from its folder `docs/` (`chmod a-w`), and note the original modes first. Windows: set the Read-only attribute on `keep.md`. Restore the original modes in step 11.

## 1. A text save the file system refuses keeps the previous file and the edit

| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/keep.md` from the fixture. Note its modes (Mac) so they can be restored. | The file exists with the fixture bytes. |
| 2 | Open `keep.md` with File > Open. | The tab `keep.md` is selected (path ending `/docs/keep.md`). The page shows "Keep" and "first paragraph". |
| 3 | Click the Source button (`button[aria-label="Show raw Markdown source"]`). If it is not pressed after the click, click again, up to three clicks in all. | The Source button reads as pressed (`aria-pressed="true"`). The raw Markdown text, including "first paragraph", is on screen. |
| 4 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E; Ctrl+E on Windows). | The button reads "Done". Done or Esc ends editing. |
| 5 | Click at the very end of the document, on its last line. If that line is empty, click on it. Type `VRQA-refused-3c81d2`. | The marker appears in the source text at the end of the document. The `keep.md` tab shows the unsaved-changes dot (`[data-vr-tab-dirty-indicator]`). |
| 6 | Make the file refuse writes. Mac: `chmod a-w docs/keep.md docs/`. Windows: open the file's Properties and tick Read-only. | The file and, on Mac, its folder are no longer writable. |
| 7 | Press Cmd+S (Ctrl+S on Windows). | Within 30 seconds the dialog titled "Something went wrong" appears (`[aria-label="Something went wrong"]`), with an error message and a close control labelled "Close error". |
| 8 | Read the source text, and look at the `keep.md` tab. | The marker is still in the source text, so the unsaved edit is kept. The tab still shows the unsaved-changes dot. |
| 9 | From a terminal, run `cmp docs/keep.md` against the fixture file. | `cmp` reports no difference (exit status 0). The file is byte for byte the original `# Keep`, blank line, `first paragraph`, newline. It does not contain the marker. |
| 10 | Click the close control `button[aria-label="Close error"]` on the error dialog. | The dialog closes. |
| 11 | Make the file writable again. Mac: restore the original modes of `docs/` and `docs/keep.md`. Windows: untick Read-only. | The file is writable again. |
| 12 | Press Cmd+S (Ctrl+S on Windows) again. Then, from a terminal, run `grep VRQA-refused-3c81d2 docs/keep.md`. Allow up to 60 seconds. | The save completes and `grep` finds the marker `VRQA-refused-3c81d2` in `docs/keep.md`. |
| 13 | Press Done (or Esc) to end editing. | The document returns to reading mode. |

## 2. A file changed by another program is never replaced without an answer
| Step | Do | Expected |
|---|---|---|
| 1 | Open a new Markdown file that reads `first line`, a blank line, `second`. Press Edit and type ` MINE` at the end of the first line. | The unsaved-changes dot shows. |
| 2 | From a terminal, write `first line THEIRS`, a blank line, `second` to the same file. | Within 5 seconds the dialog "File changed on disk" appears. The page still shows `MINE`. |
| 3 | Press Escape, or click outside the dialog. Then press Cmd+S (Ctrl+S on Windows). | The dialog appears again. The file on disk still reads `THEIRS`. |
| 4 | Choose "Keep my changes", then save. | The file reads `first line MINE`. |
| 5 | Repeat steps 1 and 2 with a new file and choose "Reload from disk". | The page shows `THEIRS` and the unsaved-changes dot is gone. |
| 6 | Repeat steps 1 to 5 with a `.txt` file. | The same results. |
### A file that was moved or deleted
| Step | Do | Expected |
|---|---|---|
| 1 | Open a Markdown file, edit a word, rename the file in Finder or Explorer, and press `Cmd+S` or `Ctrl+S` | A dialog `File not found` says the edits are safe in the tab and offers `Keep editing` and `Save as…`. It does not offer to reload |
| 2 | Press `Keep editing` | The edit is still in the tab |

## 3. Stopping the app during a save leaves a whole file
| Step | Do | Expected |
|---|---|---|
| 1 | Open a text file of about 4 MB in its own folder and type a word in it. | The unsaved-changes dot shows. |
| 2 | Watch the folder from a script, press Cmd+S (Ctrl+S on Windows) and force the app to stop the moment a second file appears beside the document. | The app is gone while the temporary file exists. |
| 3 | Read the document. | It is byte for byte the old text or the new text, never a part of either. |
## Not observable from outside

- The caret placement by DOM selection and the JavaScript that types through the editor's internal state, in `shell_files.rs:117-149`. The tester clicks and types instead, and the visible result is checked in steps 5 and 8.
- The internal state read on failure (tabs, dirty flag, and alert list in `shell_files.rs:37`). The tester judges the visible tab dot and dialog instead.
- The text paste. The source does not drive it: `viewright.stage_board` stages only a file URL or a test PNG, and the general clipboard is never touched. Source: `shell_files.rs:15-16`.

## Not in this journey

The source's header says these are covered elsewhere and are not repeated here (`shell_files.rs:10-14`): the successful text, DOCX and image saves (`formats.rs`, issue #246); the 5,000-entry folder (`shell.rs`, issue #219); tab switching without stale panes (`sidebar_tabs.rs`, issue #254); and the file and image paste from a private board plus the window buttons (`shell.rs`, issue #249).
