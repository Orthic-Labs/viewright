# HTML browsing: subresources and Find across a document switch
Covers: #220, #232, #330, #151 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: docs/qa/fixtures/html-browse/1-subresources/page.html; docs/qa/fixtures/html-browse/1-subresources/style.css; pic.png (1x1 PNG, 70 bytes, 8-bit RGBA; not created here, see below); docs/qa/fixtures/html-browse/2-document-switch/page.html; docs/qa/fixtures/html-browse/2-document-switch/other.html

Sample file pic.png: a valid 1x1 PNG of 70 bytes, 8-bit RGBA (IHDR colour type 6). Its exact bytes are the array at `src-tauri/qa-e2e/tests/html_browse.rs:79-85`. Source: `src-tauri/qa-e2e/tests/html_browse.rs:79`. Use any 1x1 PNG of that size and type; the check reads only that the image decodes.

Setup for both journeys: create a test folder with `docs/` in it.

## 1. A relative stylesheet and image load in the Interactive frame (#220)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/qa/fixtures/html-browse/1-subresources/page.html`, `style.css` and the 1x1 `pic.png` into `docs/` | Three files are in `docs/`; `page.html` and `style.css` are byte-identical to the fixtures |
| 2 | Open `docs/page.html` with File > Open. If the legal gate shows, select the Individual radio (`.rk-legal-gate input[type="radio"][value="individual"]`), tick the checkbox (`.rk-legal-gate input[type="checkbox"]`), press Agree (`.rk-legal-gate__agree`) | The `page.html` tab is selected. The Interactive preview frame (`iframe[title="Interactive HTML preview"]`) shows the heading "Subresource page" and the line "checking" changes once the page has loaded. The scripts switch (`button[role="switch"][aria-label^="Scripts o"]`) reads "Scripts on (Interactive)" |
| 3 | Press Cmd+F (Ctrl+F on Windows) | The Find bar opens (`[role="search"][aria-label="Find in document"]`) |
| 4 | Type `CHECK-OK-220` into the field `[aria-label="Find text"]` | The status line (`[role="status"]`) reads "Match 1 of N" with N one or more. "No matches" is a FAIL: the page wrote CHECK-FAIL-220 or nothing |
| 5 | Compare `docs/page.html` with the fixture | Byte-identical. The page is not changed by viewing it |
| 6 | Press Escape | The Find bar closes |

## 2. Find follows a document switch made by a link in Safe mode (#232)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/qa/fixtures/html-browse/2-document-switch/page.html` and `other.html` into `docs/` | Both files are in `docs/`, byte-identical to the fixtures |
| 2 | Open `docs/page.html` with File > Open (accept the legal gate if shown) | The `page.html` tab is selected; the Interactive frame shows "Browse page one" |
| 3 | Click the scripts switch `button[role="switch"][aria-label^="Scripts o"]` | The Safe frame (`iframe[title="HTML preview"]`) replaces the Interactive frame. The switch reads "Scripts off (Safe)". The Safe frame shows "Static paragraph alpha" (within 60 s) |
| 4 | Press Cmd+F, type `Static paragraph alpha` in `[aria-label="Find text"]` | Status reads "Match 1 of N" |
| 5 | Click the link "Go to the second page" in the Safe frame (`a`). If the page does not change within 8 s, click again; give up after three clicks | The Safe frame shows "Browse page two" and "Second page body" |
| 6 | If the Find bar has closed, press Cmd+F again. Type `Second page body` | Status reads "Match 1 of N" |
| 7 | Replace the Find text with `Static paragraph alpha` | Status reads exactly "No matches". The old page's text is not found in the new document |
| 8 | Compare `docs/page.html` with the fixture `2-document-switch/page.html` | Byte-identical |
| 9 | Press Escape | The Find bar closes |

## 3. A page's own script cannot open a file (#330, #151)

| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/qa/fixtures/html-browse/3-page-script/page.html` into `docs/` and `outside.txt` into a separate scratch folder. In the copied page replace `TARGET_PATH` with the full path of `outside.txt` (on Windows write each `\\` twice) | The page names the real path of `outside.txt` |
| 2 | Open `docs/page.html` with File > Open and keep scripts on | The Interactive frame shows "Page script page" |
| 3 | Press Cmd+F (Ctrl+F on Windows) and type `CHECK-OK-330` in `[aria-label="Find text"]` | Status reads "Match 1 of N" within 10 s. "No matches", or `CHECK-FAIL-330` on the page, is a FAIL |
| 4 | Look at the tabs, then at Recents | No tab and no recent entry for `outside.txt`. No question appeared |
| 5 | Copy the path of `outside.txt`, click the app outside the page and paste it with the app's own open-from-clipboard | `outside.txt` opens in a tab: the user can still open a path, only the page cannot |

## Not observable from outside
- The sheet-linked check (`sheet.href` contains `style.css`, computed colour and size, image `naturalWidth > 0`) runs inside the page. Only its result shows, as CHECK-OK-220 in step 4 of journey 1 (`src-tauri/qa-e2e/tests/html_browse.rs:70-73`). The separate values are not readable.
- The computed colour `rgb(12, 34, 56)` and size `33px` are read by the page script, not shown to the tester (`html_browse.rs:60`, `:73`).
- Not covered by this file (`html_browse.rs:14-16`): remote assets staying blocked (needs a local server); the native Mac context menu; the DevTools window.
