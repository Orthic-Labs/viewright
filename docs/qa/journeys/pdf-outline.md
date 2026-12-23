# PDF outline entries go to their pages
Covers: #288 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: a copy of `docs/qa/fixtures/pdf/outline-two-page.pdf` (1200 bytes, SHA-256 `95ee120ac9e6086efc6084aea0c83d8f554848dd2dd8b9a0bb9ccbf2edb21017`). Two pages, 612 x 792 pt. Page 1 text: `Page one marker` (24 pt). Page 2 text: `Page two marker` (24 pt). The outline has two entries: `Chapter One` goes to page 1 and `Chapter Two` goes to page 2.

## 1. Chapter Two shows page 2, Chapter One shows page 1, the PDF bytes unchanged
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `outline-two-page.pdf` into a scratch folder. Record its SHA-256. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | Page 1 shows `Page one marker`. Within 90 s the page field `input[aria-label="Page number"]` reads `1`. |
| 2 | Click the outline button `button[aria-label="Outline bookmarks"]` in the PDF toolbar. If the panel does not open, click again (up to three times). | The button has `aria-pressed="true"`. Within 20 s the panel lists two entries, `button[title="Chapter One"]` and `button[title="Chapter Two"]`. A PDF with no outline has this button disabled and labelled `No outline in this PDF`. |
| 3 | Click the entry `button[title="Chapter Two"]`. If the page number does not change, click again (up to three times). | The page field reads `2`. Within 10 s the slot `[data-page="2"]` has a height above 0, its top is above the middle of the window and its bottom is below the window's top edge. It shows `Page two marker`. |
| 4 | Click the entry `button[title="Chapter One"]`. If the page number does not change, click again (up to three times). | The page field reads `1`. Within 10 s the slot `[data-page="1"]` has a height above 0, its top is above the middle of the window and its bottom is below the window's top edge. It shows `Page one marker`. |
| 5 | Wait one second. Compare the SHA-256 of the copy with the fixture. | The hash is unchanged. Navigating never changes the PDF on disk. |
