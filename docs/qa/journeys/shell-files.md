# A refused text save keeps the file on disk and the unsaved edit
Covers: #246 · Platforms: both
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files in `docs/qa/fixtures/shell-files/`:

| File | Size | SHA-256 |
|---|---|---|
| `docs/keep.md` (`# Keep`, blank line, `first paragraph`, newline) | 24 | `6442e5c3d3352625908e05dc68a0c71be68ae4ecfc9bcba55921f6eafffd2d7a` |
| `conflict.md` (`first line`, blank line, `second`, newline) | 19 | `b990040fa942871323f8fefcc62b4f4ddce09cd74a8a9f232266809b3c9c0814` |
| `conflict.txt` (same bytes) | 19 | `b990040fa942871323f8fefcc62b4f4ddce09cd74a8a9f232266809b3c9c0814` |
| `conflict-theirs.txt` (`first line THEIRS`, blank line, `second`, newline) | 26 | `861643b211e9dbe6b55429c26152d148e63b77457c7698606bfb2779befc78dc` |

`large.txt` is over 1 MB and is not stored. `go run ./cmd/fixtures large-text` makes it (run from `qa/go`): 80,000 lines, 4,000,000 bytes, SHA-256 `2f350b86c6c40135b3d25f2b9c36c1af61ec3de6d33f9a5144d9c7f09e97c4dc`. The command checks the size and hash before it writes the file.

The marker typed in journey 1 is `VRQA-refused-3c81d2`.

Setup: if the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]` and `.rk-legal-gate input[type="checkbox"]` until each is checked (up to three clicks each), wait up to 10 seconds for `.rk-legal-gate__agree:enabled`, click it, and wait up to 30 seconds until `[data-vr-content-plane]` is present and `.rk-legal-gate` is absent. Set the window to 1440 × 900 points (`set_viewport`). When a step says a path "ends" with something, read the attribute with `dom` and read every `\` as `/`.

In journey 1 the file system refuses the write. Mac: remove write permission from `docs/keep.md` and from its folder `docs/` (`chmod a-w`), and note the original modes first. Windows: set the Read-only attribute on `keep.md`. Restore the original modes in step 9, even if a step fails.

## 1. A text save the file system refuses keeps the previous file and the edit

| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/keep.md` into a scratch `docs/` folder and open it. Note the modes (Mac). | Within 90 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a path ending `/docs/keep.md`. |
| 2 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E; Ctrl+E on Windows). Then click `button[aria-label="Show raw Markdown source"]`; if it is not pressed within 8 seconds, click again, up to three clicks. | The button has `aria-pressed="true"`. Within 30 seconds the lines of `[data-vr-pane-state="active"] .cm-content .cm-line` include `first paragraph`. |
| 3 | Click at the end of the last line in the editor (`[data-vr-pane-state="active"] .cm-content`; if that line is empty, click on it). Type `VRQA-refused-3c81d2`. | Within 15 seconds the editor lines include `VRQA-refused-3c81d2`. |
| 4 | Make the file refuse writes (Setup). Press Cmd+S (Ctrl+S on Windows). | Within 30 seconds `[aria-label="Something went wrong"]` is present. |
| 5 | Read the editor lines. | They still include `VRQA-refused-3c81d2`. |
| 6 | Look at the selected tab. | Within 10 seconds it holds `[data-vr-tab-dirty-indicator]` (the unsaved-changes dot). |
| 7 | Compare `docs/keep.md` with the fixture (`cmp`, or SHA-256). | Byte for byte the original: 24 bytes, SHA-256 `6442e5c3d3352625908e05dc68a0c71be68ae4ecfc9bcba55921f6eafffd2d7a`. |
| 8 | Click `button[aria-label="Close error"]`. | The dialog closes. |
| 9 | Restore write access: the original modes of `docs/` and `docs/keep.md` (Windows: untick Read-only). | The file is writable again. |
| 10 | Press Cmd+S (Ctrl+S on Windows) again. | Within 60 seconds `docs/keep.md` contains `VRQA-refused-3c81d2`. |

## 2. A file changed by another program is never replaced without an answer

| Step | Do | Expected |
|---|---|---|
| 1 | Open a fresh copy of `conflict.md`. Press Edit (`[data-vr-edit-toggle]`), click Source (`button[aria-label="Show raw Markdown source"]`) and type ` MINE` at the end of the first line. | The unsaved-changes dot shows. |
| 2 | Copy `conflict-theirs.txt` over the same file. | Within 5 seconds the dialog "File changed on disk" (`[aria-label="File changed on disk"]`) appears. The page still shows `MINE`. |
| 3 | Press Escape, or click outside the dialog. Then press Cmd+S (Ctrl+S on Windows). | The dialog appears again. The file on disk still reads `THEIRS`. |
| 4 | Choose "Keep my changes", then save. | The file reads `first line MINE`. |
| 5 | Repeat steps 1 and 2 with a new file and choose "Reload from disk". | The page shows `THEIRS` and the unsaved-changes dot is gone. |
| 6 | Repeat steps 1 to 5 with fresh copies of `conflict.txt` (no Source click). | The same results. |

### A file that was moved or deleted
| Step | Do | Expected |
|---|---|---|
| 1 | Open a fresh copy of `conflict.md`, press Edit, click Source, edit a word, rename the file (`mv`), and press `Cmd+S` or `Ctrl+S` | A dialog `File not found` (`[aria-label="File not found"]`) says the edits are safe in the tab and offers `Keep editing` and `Save as…`. It does not offer to reload |
| 2 | Press `Keep editing` | The edit is still in the tab |

## 3. Stopping the app during a save leaves a whole file
| Step | Do | Expected |
|---|---|---|
| 1 | In a folder of its own, from `qa/go` run `go run ./cmd/fixtures large-text <folder>/large.txt`. Keep a copy elsewhere. Open `large.txt`, press Edit and type a word in it. | The unsaved-changes dot shows. |
| 2 | Watch the folder from a script, press Cmd+S (Ctrl+S on Windows) and force the app to stop the moment a second file appears beside the document. | The app is gone while the temporary file exists. |
| 3 | Read the document. | It is byte for byte the old text or the new text, never a part of either. |

## Also check by eye

- Pressing Done returns the document to reading mode.
