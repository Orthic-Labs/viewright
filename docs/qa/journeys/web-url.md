# A web link inside an HTML document does not navigate the app window
Covers: #391 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files:

| File under `docs/qa/fixtures/web-url/` | Bytes | SHA-256 |
|---|---|---|
| `ext.html` | 452 | `6fea3dd27c95ddedfa58e14207ffbac53cb3ff302e00129bfe450eaa31ba3c5e` |

Setup: create `docs/` in a test folder and copy the fixture there. The link points to `http://127.0.0.1:9/vr-qa-probe`, a closed local port. No real website is contacted. Clicking the link may hand the address to the desktop's default browser; that is allowed.

- Window: `set_viewport` to 1440 by 900.
- Open files with `right-ctl viewright open <absolute path>`.
- Legal gate, if shown: click `.rk-legal-gate input[type="radio"][value="individual"]` until checked, click `.rk-legal-gate input[type="checkbox"]` until checked, then click `.rk-legal-gate__agree` once it is enabled. Within 30 s `[data-vr-content-plane]` is present and `.rk-legal-gate` is gone.
- Text inside the preview frame cannot be read by `dom` or `wait`. Check it in a screenshot or with Find.
- Open Find: press `cmd+f` (`ctrl+f` on Windows), up to three times, 6 s each, until `[role="search"][aria-label="Find in document"]` is present. Type into `[aria-label="Find text"]` (to replace the text, click the field and press `cmd+a` first). Read `[role="search"][aria-label="Find in document"] [role="status"]` within 30 s. "Match 1 of N" means the whole line, with N 1 or more.
- Close Find: press `escape`, up to three times, 5 s each, until the Find bar is absent.

## 1. A web link in an opened HTML document does not navigate the ViewRight window (#391)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/qa/fixtures/web-url/ext.html` to `docs/ext.html` | `docs/ext.html` is byte-identical to the fixture |
| 2 | Open `docs/ext.html` | Within 90 s the active tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/docs/ext.html` (read `\` as `/`). Within 60 s the Interactive frame (`[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`) is present. It shows "Web link page", the line "waiting", and the link "External probe link" |
| 3 | Open Find. Type `LINK-SEEN-391` | The Find bar opens. The marker is not yet in the page |
| 4 | Once the frame is at least 260 by 180 px and the point is inside the window (within 20 s), click 140 px right and 140 px down from the frame's top-left corner (read the corner with `dom`; the link is 200 by 40 px at 40 px left and 120 px down). Then type the marker into the Find field again | Within 8 s the status reads "Match 1 of N" and the frame's line shows "LINK-SEEN-391" instead of "waiting". If not, repeat the click and retype the marker; give up after three clicks |
| 5 | Open Find if it closed. Replace the text with `Web link page` | Status reads "Match 1 of N". The document is still the one in the window |
| 6 | Look at the tabs | The active tab's `data-vr-tab-path` still ends `/docs/ext.html`. The app window did not change to the web address |
| 7 | Look for an alert | No element matches `[role="alert"]` |
| 8 | Compare `docs/ext.html` with the fixture | Byte-identical |
| 9 | Close Find | The Find bar closes |

## Not covered
- The installed web address live preview (#343), which needs a served page.
- The lifecycle and script hardening of the external address window.
