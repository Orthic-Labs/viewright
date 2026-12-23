# HTML browsing: subresources and Find across a document switch
Covers: #220, #232, #330, #151, #366, #394 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files:

| File under `docs/qa/fixtures/html-browse/` | Bytes | SHA-256 |
|---|---|---|
| `1-subresources/page.html` | 618 | `48ab481f3d125b26c51c590624dd0094f547fb483af2224bb1bb2cc8a19b8c01` |
| `1-subresources/style.css` | 53 | `0b99322019e2415b0fb8ddff67cf3382e387885f1b459f64568761594b6f8e9b` |
| `1-subresources/pic.png` (1x1 PNG, 8-bit RGBA) | 70 | `d5a51b6aed15684ec8c123e30fe5703155359d6543b6d7b47cb5766ef44939de` |
| `2-document-switch/page.html` | 191 | `e6daf703ba3d7f9f92376ceb6646b8ffe0dbe584b070c5599da0ef8dec0f4c38` |
| `2-document-switch/other.html` | 139 | `e2d6d6f21846e037d9f55cd8f998872dd15b480ce3b3c8fe78aa3cdebce7c1bb` |
| `3-page-script/page.html` | 808 | `ede401b0277a9d657025f7768e0e7bb0e6622a3b2d0cbb278120da74efdc775f` |
| `3-page-script/outside.txt` | 13 | `523810eddc9753bc71550fb1805a6a3407250756347b979b1960efaba23e46f3` |
| `5-timers/page.html` | 597 | `64665d2d4701df6481affebf7fd5c8602388e7f5f490a2e6c91afc6416fb9797` |
| `6-freeze/page.html` | 86 | `fc00f843648c917256c7ba06644d6503ab0e2a6a53cc12771341383ed799a06f` |

Setup for every journey: create a new test folder with `docs/` in it.

## Every journey
- Window: `set_viewport` to 1440 by 900.
- Open files with `right-ctl viewright open <absolute path>`.
- Legal gate, if shown: click `.rk-legal-gate input[type="radio"][value="individual"]` until checked, click `.rk-legal-gate input[type="checkbox"]` until checked, then click `.rk-legal-gate__agree` once it is enabled. Within 30 s `[data-vr-content-plane]` is present and `.rk-legal-gate` is gone.
- After opening `docs/page.html`: within 90 s the active tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/docs/page.html` (read `\` as `/`). Within 60 s the Interactive frame (`[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`) is present.
- Safe frame: `[data-vr-pane-state="active"] iframe[title="HTML preview"]`.
- Text inside a preview frame cannot be read by `dom` or `wait`. Check it in a screenshot or with Find. Take click positions inside a frame from a screenshot.
- Scripts switch: `button[role="switch"][aria-label^="Scripts o"]`. `aria-checked` is `true` for Interactive (scripts on) and `false` for Safe. Click it up to three times, 8 s each, until the value changes.
- Open Find: press `cmd+f` (`ctrl+f` on Windows), up to three times, 6 s each, until `[role="search"][aria-label="Find in document"]` is present. Type into `[aria-label="Find text"]` (to replace the text, click the field and press `cmd+a` first). Read `[role="search"][aria-label="Find in document"] [role="status"]` within 30 s. "Match 1 of N" means the whole line, with N 1 or more.
- Close Find: press `escape`, up to three times, 5 s each, until the Find bar is absent.

## 1. A relative stylesheet and image load in the Interactive frame (#220)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `1-subresources/page.html`, `style.css` and `pic.png` into `docs/` | All three files are byte-identical to the fixtures |
| 2 | Open `docs/page.html` | The `page.html` tab is selected. The Interactive frame shows the heading "Subresource page". The line "checking" changes once the page has loaded. The scripts switch reads "Scripts on (Interactive)" |
| 3 | Open Find | The Find bar opens |
| 4 | Type `CHECK-OK-220` | Status reads "Match 1 of N". "No matches" is a FAIL: the page wrote CHECK-FAIL-220 or nothing. The page writes OK only if the heading's computed colour is `rgb(12, 34, 56)`, its size is `33px`, and the image has loaded with a natural width above 0 |
| 5 | Compare `docs/page.html` with the fixture | Byte-identical. The page is not changed by viewing it |
| 6 | Close Find | The Find bar closes |

## 2. Find follows a document switch made by a link in Safe mode (#232)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `2-document-switch/page.html` and `other.html` into `docs/` | Both files are byte-identical to the fixtures |
| 2 | Open `docs/page.html` | The `page.html` tab is selected; the Interactive frame shows "Browse page one" |
| 3 | Click the scripts switch | `aria-checked` is `false` and the switch reads "Scripts off (Safe)". Within 30 s the Safe frame is present and the Interactive frame is gone. Within 60 s the Safe frame shows "Static paragraph alpha" |
| 4 | Open Find, type `Static paragraph alpha` | Status reads "Match 1 of N" |
| 5 | Click the link "Go to the second page" in the Safe frame. If the page does not change within 8 s, click again; give up after three clicks | The Safe frame shows "Browse page two" and "Second page body" |
| 6 | If the Find bar has closed, open it again. Type `Second page body` | Status reads "Match 1 of N" |
| 7 | Replace the Find text with `Static paragraph alpha` | Status reads exactly "No matches". The old page's text is not found in the new document |
| 8 | Compare `docs/page.html` with the fixture `2-document-switch/page.html` | Byte-identical |
| 9 | Close Find | The Find bar closes |

## 3. A page's own script cannot open a file (#330, #151)

| Step | Do | Expected |
|---|---|---|
| 1 | Copy `3-page-script/page.html` into `docs/` and `outside.txt` into a separate scratch folder. In the copied page replace `TARGET_PATH` with the full path of `outside.txt` (on Windows write each `\\` twice) | The page names the real path of `outside.txt` |
| 2 | Open `docs/page.html` and keep scripts on | The Interactive frame shows "Page script page" |
| 3 | Open Find and type `CHECK-OK-330` | Status reads "Match 1 of N" within 10 s. "No matches", or `CHECK-FAIL-330` on the page, is a FAIL |
| 4 | Look at the tabs, then at Recents | No tab and no recent entry for `outside.txt`. No question appeared |
| 5 | By hand: copy the path of `outside.txt`, click the app outside the page and paste it with the app's own open-from-clipboard. If not done by hand, record not run | `outside.txt` opens in a tab: the user can still open a path, only the page cannot |

## 4. Typed text survives following a link to another page (#366)
Setup: as journey 2, with scripts off.
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit (`[data-vr-edit-toggle]`), then double-click "Static paragraph alpha" in the Safe frame | The block draft opens |
| 2 | Type ` KEPT` at the end. Do not press Done | The draft shows the new text |
| 3 | Click the link "Go to the second page" in the Safe frame | The app either asks what to do with the edit, or shows "Browse page two" |
| 4 | Keep the edit if asked, then go Back | "KEPT" is still in the first page, in the draft or on the page. Losing it without a question is a FAIL |

## 5. A hidden page's timers slow down (#394)
Sample file: `5-timers/page.html`. The page counts ticks and says `TIMERS-SLOWED` once three ticks came more than 0.8 s apart.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the page and wait 3 seconds | The line reads `ticks` and the number climbs by about 10 a second |
| 2 | Go to another tab for 10 seconds, then come back | The line reads `TIMERS-SLOWED` |
| 3 | Look at the sound line | It read `SOUND-ON` before and reads `SOUND-WAS-MUTED` now; the page's sound is on again |

## 6. A page that freezes the app does not freeze the next launch
Setup: copy `6-freeze/page.html` into `docs/`. Its script loops without end from its first second. The app stops answering; that is a known limit of the system web view.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the page, wait until the app stops answering, then force it to quit | The app closes |
| 2 | Blocked until a session can restart the app. Start the app again with "Restore session" on | The app starts. The page shows with scripts off, and a notice says the app stopped last time while this page was starting |
| 3 | Blocked until a session can restart the app. Turn scripts off or on with the switch in the bar | The switch works; turning it on runs the page again |

## Not covered
- Remote assets staying blocked (needs a local server), the native Mac context menu and the DevTools window.
