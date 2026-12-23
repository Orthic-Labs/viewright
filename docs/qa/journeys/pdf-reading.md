# PDF reading: rotate, last page, undo and redo, copy as Markdown
Covers: #236, #224, #114 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: a copy of `docs/qa/fixtures/pdf/proof-text-50page.pdf` (9647 bytes, 50 pages, 612 x 792 pt, SHA-256 `babb547bc0fe17ce0d4e2d0c753c663dc166b759c8682937f014180bc62965c8`). Page 1 text: `Page 1: external link below` (24 pt, top line), `Visit example.com`, `Go to page 2`. Page 2: `Page 2: internal link target`. Pages 3 to 50 have no text. Each journey below uses its own scratch copy.
Outline navigation is on `pdf-outline.md`. Undo and redo after switching tabs (#224) is not covered here.
This page runs the same steps on Mac and Windows.

## 1. Rotate right turns page 1 landscape, Rotate left turns it back, the bytes are unchanged
| Step | Do | Expected |
|---|---|---|
| 1 | Copy the fixture into a scratch folder. Record its SHA-256. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | Within 90 s the page field `input[aria-label="Page number"]` reads `1`. Within 60 s page 1 is painted (`[data-page="1"] canvas`, width above 0). The canvas is taller than it is wide (portrait). |
| 2 | Click `[aria-label="Rotate right"]`. | Within 20 s the page-1 canvas is wider than it is tall (landscape). |
| 3 | Click `[aria-label="Rotate left"]`. | Within 20 s it is taller than it is wide (portrait) again. |
| 4 | Compare the SHA-256 of the copy with step 1. | The hash is unchanged. Rotation is a view change. |

Do not press Edit in this journey: rotation is a view change.

## 2. Page 7 is shown again after the app is closed and the document reopened
| Step | Do | Expected |
|---|---|---|
| 1 | Copy the fixture into a scratch folder. Record its SHA-256. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | Within 90 s the page field `input[aria-label="Page number"]` reads `1`. |
| 2 | Click `[aria-label="Page number"]`, select its text, type `7`, and press Enter. | Within 30 s page 7 is shown and the page field reads `7`. Page 7 is blank. |
| 3 | Blocked until a session can restart the app. Quit ViewRight, start it again in the same data and open the same copy. | Within 90 s the page field reads `7`. |
| 4 | Compare the SHA-256 of the copy with step 1. | The hash is unchanged. Paging never changes the PDF on disk. |

## 3. Undo returns the tab to clean after zoom changes, redo reapplies the text on disk
Set the window to 1440 x 2400 (`set_viewport`).

| Step | Do | Expected |
|---|---|---|
| 1 | Copy the fixture into a scratch folder. Record its SHA-256. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | Within 60 s page 1 is painted (`[data-page="1"] canvas`, width above 0), the slot `[data-page="1"]` is more than 400 px wide, and it shows `Page 1: external link below` at the top. |
| 2 | Press Edit (`[data-vr-edit-toggle]`; Cmd+E on Mac, Ctrl+E on Windows), then the text tool (`[aria-label="Edit PDF text"]`). | The button reads `Done`. Within 10 s the text tool has `aria-pressed="true"`. |
| 3 | Click the line `Page 1: external link below`. When the editor opens (`[data-pdf-inline-text-editor]`, `data-draft-kind="sourceEdit"`), check its text, drag across all of it, type `Page 1: xternale link below`, and press Enter. If no editor opens within 4 s, or its text is not the line clicked, press Esc (the editor goes within 3 s) and try the next line (up to six lines, top first). If none of the six opens an editor, the journey fails. If the app refuses the text, use `Page 1: externa link below`, then `Page 1: extern link below` (on another line, change its first word of five or more letters the same way, as in `pdf-edit.md`). | The editor's text is exactly the line clicked, then exactly the new text (within 15 s). Within 20 s of Enter the editor is gone, the selected tab shows the unsaved-changes dot (`[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`), and the title bar (`[data-vr-doc-status-bar]`) shows `Save`. |
| 4 | Read the zoom field `input[aria-label="Zoom percentage"]`. Click `[aria-label="Zoom in"]`. | Within 15 s the zoom field shows a different, larger percentage than before. |
| 5 | Press Cmd+Z (Ctrl+Z on Windows). | Within 20 s the tab is clean: no unsaved-changes dot, and the title bar shows `Saved`. Page 1 shows the original line again. |
| 6 | Click `[aria-label="Zoom out"]`. | Within 15 s the zoom field shows a different percentage from the one after step 4. |
| 7 | Press Cmd+Shift+Z (Ctrl+Shift+Z on Windows). | Within 20 s the tab is dirty again: the dot is shown and the title bar shows `Save`. Page 1 shows the new text. |
| 8 | Press Cmd+S (Ctrl+S on Windows). | Within 90 s the file changes on disk (SHA-256 differs from step 1). Then within 60 s the tab is clean. |
| 9 | Read page 1 of the saved file with a PDF reader. Then close the tab, reopen the file with `right-ctl viewright open <absolute path of the copy>`, and read page 1. | Both show the new text. Neither shows the original line. |
| 10 | During steps 3 to 9, watch for any error message or alert on screen (`[role="alert"]`). | No error message or alert appears. |

**Not observable from outside**
- Uncaught page errors and unhandled promise rejections during journey 3 are not seen unless they show on screen.
- Application log lines that mention history with null or error during journey 3 are not checked.

## 4. Copy as Markdown on a PDF puts page 1 text on the clipboard
This replaces the real clipboard. Run it only on a machine nobody is using.

| Step | Do | Expected |
|---|---|---|
| 1 | Copy the fixture into a scratch folder. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | Within 90 s the page field `input[aria-label="Page number"]` reads `1`. |
| 2 | Outside the app, put `QA-SENTINEL-BEFORE-COPY-AS-MARKDOWN` on the clipboard (`pbcopy` on Mac, `Set-Clipboard` on Windows), then read it back (`pbpaste`, `Get-Clipboard`). | The clipboard holds `QA-SENTINEL-BEFORE-COPY-AS-MARKDOWN`. |
| 3 | Press Cmd+Shift+P (Ctrl+Shift+P on Windows). If the palette does not open, press again (up to three times). | The command palette opens (`[role="dialog"][aria-label="Command palette"]`). |
| 4 | Click `[aria-label="Search files and commands"]` and type `Copy as Markdown`. | Within 20 s the command `Copy as Markdown` is listed (`[data-command="cmd:copy-as-markdown"]`). |
| 5 | Click `[data-command="cmd:copy-as-markdown"]`. If the palette does not close, click again (up to three times). | The palette closes. |
| 6 | Read the clipboard outside the app (`pbpaste`, `Get-Clipboard`), for up to 60 s. | It is Markdown that contains `external link below`. It is not the text from step 2. |

## Also check by eye

- Go to another tab and come back before using `Zoom in`: the zoom still works.

