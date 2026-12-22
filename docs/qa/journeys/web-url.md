# A web link inside an HTML document does not navigate the app window
Covers: #391 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: docs/qa/fixtures/web-url/ext.html

Setup: create `docs/` in a test folder and copy the fixture there. The link points to `http://127.0.0.1:9/vr-qa-probe`, a closed local port. No real website is contacted. Clicking the link may hand the address to the desktop's default browser; that is allowed.

## 1. A web link in an opened HTML document does not navigate the ViewRight window (#391)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/qa/fixtures/web-url/ext.html` to `docs/ext.html` | `docs/ext.html` is byte-identical to the fixture |
| 2 | Open `docs/ext.html` with File > Open (accept the legal gate if shown) | The `ext.html` tab is selected. The Interactive frame (`iframe[title="Interactive HTML preview"]`) shows "Web link page", the line "waiting", and the link "External probe link" |
| 3 | Press Cmd+F (Ctrl+F on Windows). Type `LINK-SEEN-391` into `[aria-label="Find text"]` | The Find bar opens (`[role="search"][aria-label="Find in document"]`). The marker is not yet in the page |
| 4 | Click the link at the centre of the Interactive frame: 140 px right and 140 px down from the frame's top-left corner (the link is 200 by 40 px at 40 px left and 120 px down) | Within 8 s the frame's line changes from "waiting" to "LINK-SEEN-391" and the status (`[role="status"]`) reads "Match 1 of N". If not, repeat the click and retype the marker; give up after three clicks |
| 5 | Clear `[aria-label="Find text"]` and type `Web link page` | Status reads "Match 1 of N". The document is still the one in the window |
| 6 | Look at the tab strip | The `ext.html` tab is still the active tab. The app window did not change to the web address |
| 7 | Look at the window for an alert box | No alert appears |
| 8 | Compare `docs/ext.html` with the fixture | Byte-identical |
| 9 | Press Escape | The Find bar closes |

## Not observable from outside
- The installed Web-URL live preview (#343) needs a served page; no journey here starts a server (`src-tauri/qa-e2e/tests/web_url.rs:11-12`).
- The shell lifecycle and JavaScript hardening of the external-URL window are not visible through the driver (`web_url.rs:12-13`).
- The alert check reads the DOM `[role="alert"]` count (`web_url.rs:233-238`). The tester sees it only as a visible alert box in step 7.
