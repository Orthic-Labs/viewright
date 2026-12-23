# PDF Find: double-space phrases, highlights and regular expressions
Covers: #370, #91, #100, #245 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/pdf-find/find-spacing.pdf` (journey 1) and `docs/qa/fixtures/pdf-find/find-regex.pdf` (journey 2), the same bytes: 598 bytes, SHA-256 `c719c302a7765e9ae3a0b79fa5e8301e647b5161cd5364019a8a7710b590a2fa`. One page, 612 x 792 pt, whose only text is `Alpha  Beta gamma delta` (two spaces between `Alpha` and `Beta`) in Helvetica 24 pt at x 72, y 700. Use a scratch copy.
The Turkish and Greek page cases of #370 are journey 3, with a fixture of their own.
This page runs the same steps on Mac and Windows.

## 1. A double-space phrase matches and its highlight covers the phrase on page 1
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `find-spacing.pdf` into a scratch folder. Record its SHA-256. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | Page 1 shows `Alpha  Beta gamma delta` at the top of the page. Within 90 s the page field `input[aria-label="Page number"]` reads `1`. |
| 2 | Press Cmd+F (Ctrl+F on Windows). If the bar does not open, press it again (up to three times). | The Find bar opens (`[role="search"][aria-label="Find in document"]`). |
| 3 | Click `[aria-label="Find text"]` and type `Alpha  Beta` (two spaces between the words). | The counter reads `1 / 1`. Within 30 s the status `[role="search"][aria-label="Find in document"] [role="status"]` reads exactly `Match 1 of 1`. |
| 4 | Select the field's text and type `Alpha Beta` (one space). | The counter reads `1 / 1`. The status reads exactly `Match 1 of 1`. |
| 5 | Read the highlights with `dom` `[data-page="1"] mark` (all) and the page slot `[data-page="1"]`. Take a screenshot. | Within 30 s there is at least one mark. The text of each mark, with runs of spaces counted as one, is exactly `Alpha Beta`. Each mark has a width and height above 0 and lies inside the page-1 slot (1 px tolerance on every side). The highlight does not cover `gamma` or `delta`. |
| 6 | Compare the SHA-256 of the copy with step 1. | The hash is unchanged. Finding never changes the file. |

## 2. Regex on matches across the phrase, regex off finds none, and an invalid pattern is reported
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `find-regex.pdf` into a scratch folder. Record its SHA-256. Open the copy with `right-ctl viewright open <absolute path of the copy>`. | Page 1 shows `Alpha  Beta gamma delta`. Within 90 s the page field `input[aria-label="Page number"]` reads `1`. |
| 2 | Press Cmd+F (Ctrl+F on Windows). If the bar does not open, press again (up to three times). | The Find bar opens (`[role="search"][aria-label="Find in document"]`). |
| 3 | Click `button[aria-label="Regex"]` (title `Regular expression (Alt+R)`). If it is not pressed, click again (up to three times). | The button has `aria-pressed="true"`. |
| 4 | Click `[aria-label="Find text"]`, select its text, and type `Alp[a-z]+\s+Be[a-z]+`. | The counter reads `1 / 1`. Within 30 s the status `[role="search"][aria-label="Find in document"] [role="status"]` reads exactly `Match 1 of 1`. |
| 5 | Click the Regex button to turn it off. Do not retype the pattern. | The button has `aria-pressed="false"`. Within 30 s, without retyping, the counter reads `0 / 0`. The status reads exactly `No matches`. |
| 6 | Click the Regex button to turn it on again. Do not retype the pattern. | The button has `aria-pressed="true"`. Within 30 s, without retyping, the counter reads `1 / 1`. The status reads exactly `Match 1 of 1`. |
| 7 | Select the field's text and type `(Alpha`. | Within 30 s the counter reads `Invalid`, the field is marked invalid, and the status reads exactly `Invalid regular expression`. It is not shown as no match. |
| 8 | Compare the SHA-256 of the copy with step 1. | The hash is unchanged. |
| 9 | Select the field's text and type `.*foo.*bar`. | The counter reads `Too complex`, not `Invalid`: the pattern is valid but could take too long. The window stays responsive. |

## 3. A word the PDF draws in two pieces is found and marked (#370)
Sample file: `docs/qa/fixtures/pdf-find/split-words.pdf` (21905 bytes, SHA-256 `e1846339c9915a3e4fb1a9914c46740ad803f1bb19b4839631cfafe8235d828d`). The letters `İ`, `ş` and `Σ` come from another font, so `İstanbul`, `ışık` and `ΣΊΣΥΦΟΣ` are drawn in pieces.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the file, press Cmd+F (Ctrl+F on Windows) and type `istanbul` | `1 / 1`. The whole word `İstanbul` is marked, including the first letter |
| 2 | Type `ışık`, then `οδός`, then `needle two` | Each reads `1 / 1`, with the whole word or phrase marked |
| 3 | Turn Regex on and type `need[a-z]+` | `1 / 2`, both words marked; Next moves the brighter mark to the second |
| 4 | Compare the file with the fixture | Byte-identical |

## 4. A password-protected PDF asks once (#100)
Sample file: `docs/qa/fixtures/pdf-find/locked.pdf` (836 bytes, SHA-256 `720c11bb06cc9be0f4937f3170324fd32d93e62ea8b337f826dc4308350916dc`), password `sample`.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the file | A box says `This PDF is password-protected.` |
| 2 | Type a wrong password and press Return | `Incorrect password. Try again.` |
| 3 | Type the right password and press Return | The page shows `Unlocked page text` |
| 4 | Zoom in, press Cmd+F (Ctrl+F on Windows) and type `Unlocked page` | `1 / 1`. The password box does not come back |
| 5 | Compare the file with the fixture | Byte-identical |

## 5. A scanned page can be read and searched (#245)
Sample file: `docs/qa/fixtures/pdf-find/scan.pdf` (94660 bytes, SHA-256 `4e0c1f5702c099b83337d148f9e6a44e6e81e4f276580a4e4fab9dc1fb06ab1e`), one page that is only a picture.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the file, press Cmd+F (Ctrl+F on Windows) and type `fox jumps` | No matches |
| 2 | Close Find. As soon as the page shows, press `Recognize text on this page` | The button works at once. No message says that recognition is already busy |
| 3 | Wait up to 90 seconds, then find `fox jumps` again | `1 / 1`, marked over the words |
| 4 | Compare the file with the fixture | Byte-identical |
