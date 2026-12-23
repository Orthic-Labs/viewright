# PDF text edit saves to the file
Covers: none · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: a copy of `docs/qa/fixtures/pdf/proof-text-50page.pdf` (9647 bytes, 50 pages, 612 x 792 pt, SHA-256 `babb547bc0fe17ce0d4e2d0c753c663dc166b759c8682937f014180bc62965c8`). Page 1 text: `Page 1: external link below` (24 pt, top line), `Visit example.com` (18 pt), `Go to page 2` (18 pt). Page 2: `Page 2: internal link target`. Pages 3 to 50 have no text. Page 1 is not rotated. Use a scratch copy, never the original.

## 1. PDF text edit saves through the real engine
Set the window to 1440 x 2400 (`set_viewport`) so all of page 1 shows at fit width.

| Step | Do | Expected |
|---|---|---|
| 1 | Copy `proof-text-50page.pdf` into a scratch folder. Record its SHA-256. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | The tab `proof-text-50page.pdf` is selected (`[data-vr-tab-path][aria-selected="true"]`). Within 60 s page 1 is painted (`[data-page="1"] canvas`, width above 0) and the page slot `[data-page="1"]` is more than 400 px wide. It shows `Page 1: external link below` at the top, with `Visit example.com` and `Go to page 2` under it. The title bar shows `Saved` (`[data-vr-doc-status-bar]`). |
| 2 | Press Edit (`[data-vr-edit-toggle]`; Cmd+E on Mac, Ctrl+E on Windows), then the text tool (`[aria-label="Edit PDF text"]`). | The button reads `Done`. Within 10 s the text tool has `aria-pressed="true"`. |
| 3 | Click the text `Page 1: external link below` on page 1. | Within 4 s an inline editor opens on that line (`[data-pdf-inline-text-editor]`, `data-draft-kind="sourceEdit"`). Its text is exactly `Page 1: external link below`. If no editor opens, or its text is not the line clicked, press Esc (the editor goes within 3 s) and click the next line of text. Try up to six lines, top line first. If none opens an editor, the journey fails. |
| 4 | Drag across all of the editor's text to select it, then type `Page 1: xternale link below`. | Within 15 s the editor text is exactly `Page 1: xternale link below`. If step 5 shows a message that refuses this text, press Esc, repeat step 3 and type `Page 1: externa link below`; if refused again, type `Page 1: extern link below`. On another line, change its first word of five or more letters the same way: move the first letter to the end, else drop the last letter, else the last two. The first text the app accepts is the new text; the line's old text is the original text. |
| 5 | Press Enter. | Within 20 s the editor is gone and the selected tab shows the unsaved-changes dot (`[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`). The title bar shows `Save`, not `Saved`. |
| 6 | Click an empty spot on page 1: at least 190 points of empty page to its right, 10 to its left, 40 above and 30 below (the page is 612 points wide). | Within 10 s an add-text editor opens (`[data-pdf-inline-text-editor]`, `data-draft-kind="addText"`). If none opens, click another empty spot. If no empty spot opens one, the journey fails. |
| 7 | Type `QA ADDED TEXT`. When the editor text is exactly that (within 15 s), press Enter. | Within 20 s the editor closes. `QA ADDED TEXT` shows on page 1. |
| 8 | Press Cmd+S (Ctrl+S on Windows). | Within 90 s the file changes on disk: its SHA-256 differs from step 1. Then within 60 s the title bar shows `Saved` and the dot is gone. |
| 9 | Read the saved file outside the app with a PDF reader: its first bytes and its page 1 text. | The file begins with `%PDF`. Page 1 text contains `QA ADDED TEXT` and the new text. It does not contain the original text. |
| 10 | Close the tab, reopen the saved file with `right-ctl viewright open <absolute path of the copy>`, and read page 1. | Page 1 shows `QA ADDED TEXT` and the new text. It does not show the original text. |

## 2. A PDF from a design program keeps its look, and a letter its font lacks is refused
Sample: a copy of the IRS form W-9, `docs/qa/fixtures/pdf-edit/irs-w9.pdf` (March 2024, 140815 bytes, SHA-256 `2d420cbb4123dcf1fb82595b2359cfbb5d81f00b9df9d359fcc7af361d093f53`). Its bold heading font holds only the letters the form uses, so there is no `P`.
Step 5 uses `fed-annual.pdf` (2255266 bytes, SHA-256 `aacf44d05ebbc21f5e78d029864dc69871f88364b61a2ae405ad4ca43143f666`). It is over 1 MB and not stored: from `qa/go`, run `go run ./cmd/fixtures fed-annual <scratch folder>/fed-annual.pdf` to fetch and check it. The command checks the size and SHA-256 before it writes the file.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the copy with `right-ctl viewright open <absolute path>`, press `Edit`, choose `Edit PDF text`, and click `Request for Taxpayer`. To replace text, drag across all of it first | The words stay visible in the edit box at the size they have on the page |
| 2 | Replace them with `Request for Payer` and press Enter | A message says the font inside this PDF does not have `'P'`. The page shows `Request for Taxpayer` and the file is not marked as changed |
| 3 | Click the heading again, replace it with `Request for a taxpayer`, press Enter and save | The page and the saved file show the new words. No letter is an empty box |
| 4 | Click a paragraph line that reaches the right margin, add ten words and press Enter | A message says the new text is too long. The line is as it was |
| 5 | Open `fed-annual.pdf`, press `Edit`, choose `Edit PDF text`, go to page 7 and click the large heading `Overview` | Either it can be edited, or a message says this text can’t be edited. An empty text box never opens on top of it |

## 3. A PDF changed by another program is never written over

Not run in the app yet.

| Step | Do | Expected |
|---|---|---|
| 1 | Open a fresh copy of `proof-text-50page.pdf` and make the edit of section 1, steps 2 to 5. Do not save. | The tab shows the unsaved-changes dot. |
| 2 | Copy `outline-two-page.pdf` (`docs/qa/fixtures/pdf/`) over the same file. Record its SHA-256. | Within 5 s the dialog "File changed on disk" (`[aria-label="File changed on disk"]`) appears. |
| 3 | Press Escape, then Cmd+S (Ctrl+S on Windows). | The dialog appears again, or a message says the PDF changed on disk. The file's SHA-256 is the one from step 2. |
| 4 | Choose "Keep my changes". | A message says the edits can't be saved to it and stay open until you reload. The file's SHA-256 is still the one from step 2. |
| 5 | Press Cmd+S (Ctrl+S on Windows) again and wait 30 s. | Nothing is written: the same SHA-256. |
