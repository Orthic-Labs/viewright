# PDF Find: double-space phrases, highlights and regular expressions
Covers: #370, #91, #100, #245 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `find-spacing.pdf` and `find-regex.pdf` are written by the journey (`src-tauri/qa-e2e/tests/pdf_find.rs:193-194` and `277-278`). Their bytes come from `build_pdf` (`pdf_find.rs:71-101`): one page, 612 x 792 pt, the only text `Alpha  Beta gamma delta` (two spaces between `Alpha` and `Beta`) in Helvetica 24 pt at x 72, y 700. Make a one-page PDF with that page text and name it `find-spacing.pdf` (journey 1) or `find-regex.pdf` (journey 2). Both files are binary, so none is stored under `docs/qa/fixtures/`.
The Turkish and Greek page cases of #370 are journey 3, with a fixture of their own.
Note: the source's macOS note (`pdf_find.rs:20-23`) says the native read pane has no Regex toggle and draws highlights natively. This journey runs the same steps on Mac and Windows; a Mac failure at step 5 of journey 1 or step 3 of journey 2 is a finding, not a skip.

## 1. A double-space phrase matches and its highlight covers the phrase on page 1
| Step | Do | Expected |
|---|---|---|
| 1 | Open `find-spacing.pdf` with File > Open. | Page 1 shows `Alpha  Beta gamma delta` at the top of the page. The page field `input[aria-label="Page number"]` reads `1`. |
| 2 | Press Cmd+F (Ctrl+F on Windows). If the bar does not open, press it again (up to three times), or click the Find button in the title bar (`button[aria-label="Find in document"]`). | The Find bar opens (`[role="search"][aria-label="Find in document"]`). |
| 3 | Click `[aria-label="Find text"]` and type `Alpha  Beta` (two spaces between the words). | The counter reads `1 / 1`. Screen readers hear `Match 1 of 1`. |
| 4 | Select the field's text and type `Alpha Beta` (one space). | The counter reads `1 / 1`. |
| 5 | Look at page 1 while the phrase is in the field. | A highlight is drawn over exactly the two words `Alpha Beta`. It does not cover `gamma` or `delta`, and it stays on the page. |
| 6 | Compare the SHA-256 of `find-spacing.pdf` with the value from before step 1. | The hash is unchanged. Finding never changes the file. |

**Not observable from outside**
- The highlight `mark` elements' text and their position inside the page-1 slot (`pdf_find.rs:111-125`, `226-251`): checked as the visible highlight in step 5 only.
- The `supportsRegex` and highlight-drawing notes for macOS (`pdf_find.rs:20-23`): source commentary, not a check.

## 2. Regex on matches across the phrase, regex off finds none, and an invalid pattern is reported
| Step | Do | Expected |
|---|---|---|
| 1 | Open `find-regex.pdf` with File > Open. Record its SHA-256. | Page 1 shows `Alpha  Beta gamma delta`. The page field reads `1`. |
| 2 | Press Cmd+F (Ctrl+F on Windows). If the bar does not open, press again (up to three times). | The Find bar opens. |
| 3 | Click `button[aria-label="Regex"]` (title `Regular expression (Alt+R)`). If it is not pressed, click again (up to three times). | The Regex button reads `aria-pressed="true"`. |
| 4 | Click `[aria-label="Find text"]`, select its text, and type `Alp[a-z]+\s+Be[a-z]+`. | The counter reads `1 / 1`. Screen readers hear `Match 1 of 1`. |
| 5 | Click the Regex button to turn it off (`aria-pressed="false"`). If the counter does not update, retype the same pattern. | The same characters are searched literally and the counter reads `0 / 0`. Screen readers hear `No matches`. |
| 6 | Click the Regex button to turn it on again. If the counter does not update, retype the pattern. | The counter reads `1 / 1`. |
| 7 | Select the field's text and type `(Alpha`. | The counter reads `Invalid`, the field is marked invalid, and screen readers hear `Invalid regular expression`. It is not shown as no match. |
| 8 | Compare the SHA-256 of `find-regex.pdf` with step 1. | The hash is unchanged. |
| 9 | Select the field's text and type `.*foo.*bar`. | The counter reads `Too complex`, not `Invalid`: the pattern is valid but could take too long. The window stays responsive. |

**Not observable from outside**
- The screen-reader status text itself (`pdf_find.rs:152-176`, the `role="status"` element): the visible counter (`1 / 1`, `0 / 0`, `Invalid`) is what the tester reads; the exact spoken wording is only in the accessibility tree.
- The DOM `aria-pressed` checks (`pdf_find.rs:178-184`): read as the visible button state in steps 3, 5 and 6.

## 3. A word the PDF draws in two pieces is found and marked (#370)
Sample file: `docs/qa/fixtures/pdf-find/split-words.pdf`. The letters `İ`, `ş` and `Σ` come from another font, so `İstanbul`, `ışık` and `ΣΊΣΥΦΟΣ` are drawn in pieces.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the file, press Cmd+F (Ctrl+F on Windows) and type `istanbul` | `1 / 1`. The whole word `İstanbul` is marked, including the first letter |
| 2 | Type `ışık`, then `οδός`, then `needle two` | Each reads `1 / 1`, with the whole word or phrase marked |
| 3 | Turn Regex on and type `need[a-z]+` | `1 / 2`, both words marked; Next moves the brighter mark to the second |
| 4 | Compare the file with the fixture | Byte-identical |

## 4. A password-protected PDF asks once (#100)
Sample file: `docs/qa/fixtures/pdf-find/locked.pdf`, password `sample`.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the file | A box says `This PDF is password-protected.` |
| 2 | Type a wrong password and press Return | `Incorrect password. Try again.` |
| 3 | Type the right password and press Return | The page shows `Unlocked page text` |
| 4 | Zoom in, press Cmd+F (Ctrl+F on Windows) and type `Unlocked page` | `1 / 1`. The password box does not come back |
| 5 | Compare the file with the fixture | Byte-identical |

## 5. A scanned page can be read and searched (#245)
Sample file: `docs/qa/fixtures/pdf-find/scan.pdf`, one page that is only a picture.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the file, press Cmd+F (Ctrl+F on Windows) and type `fox jumps` | No matches |
| 2 | Close Find. As soon as the page shows, press `Recognize text on this page` | The button works at once. No message says that recognition is already busy |
| 3 | Wait up to 90 seconds, then find `fox jumps` again | `1 / 1`, marked over the words |
| 4 | Compare the file with the fixture | Byte-identical |
