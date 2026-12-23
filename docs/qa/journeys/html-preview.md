# HTML preview: Interactive and Safe modes, Find, local links, drafts and assets
Covers: #220, #366 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files:

| File under `docs/qa/fixtures/html-preview/` | Bytes | SHA-256 |
|---|---|---|
| `1-modes/page.html` | 302 | `9583ed65f9721e77e684c3ea7630dc11eae57505bd36f067e8fbcbd7573edbb7` |
| `1-modes/other.html` | 138 | `7e303ed6fac59c37440c22d0077a5cb54e8cc8a00f49a39b7adbf6f2b59b9a71` |
| `4-link-keeps-draft/page.html` | 205 | `8ec02cbd7609f06122cd7577348d15926b74d20376bf18111ec860eb52ba06f2` |
| `4-link-keeps-draft/other.html` | 138 | `7e303ed6fac59c37440c22d0077a5cb54e8cc8a00f49a39b7adbf6f2b59b9a71` |
| `5-relative-assets/page.html` | 206 | `28910f44ba28ad415a2afafd1fc67dac95ffd84efdddcbc8033b23a744ba1534` |
| `5-relative-assets/style.css` | 53 | `0b99322019e2415b0fb8ddff67cf3382e387885f1b459f64568761594b6f8e9b` |
| `5-relative-assets/pic.png` (1x1 PNG, 8-bit RGBA) | 70 | `d5a51b6aed15684ec8c123e30fe5703155359d6543b6d7b47cb5766ef44939de` |

Setup for every journey: create `docs/` in a new test folder, copy the listed fixtures into it and open `docs/page.html`.

## Every journey
- Window: `set_viewport` to 1440 by 900.
- Open files with `right-ctl viewright open <absolute path>`.
- Legal gate, if shown: click `.rk-legal-gate input[type="radio"][value="individual"]` until checked, click `.rk-legal-gate input[type="checkbox"]` until checked, then click `.rk-legal-gate__agree` once it is enabled. Within 30 s `[data-vr-content-plane]` is present and `.rk-legal-gate` is gone.
- After opening: within 90 s the active tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/docs/page.html` (read `\` as `/`). Within 60 s the Interactive frame (`[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`) is present.
- Safe frame: `[data-vr-pane-state="active"] iframe[title="HTML preview"]`.
- Text and the draft editor inside a preview frame cannot be read by `dom` or `wait`. Check them in a screenshot or with Find. Take click positions inside a frame from a screenshot.
- Scripts switch: `button[role="switch"][aria-label^="Scripts o"]`. `aria-checked` is `true` for Interactive (scripts on) and `false` for Safe. Click it up to three times, 8 s each, until the value changes.
- Open Find: press `cmd+f` (`ctrl+f` on Windows), up to three times, 6 s each, until `[role="search"][aria-label="Find in document"]` is present. Type into `[aria-label="Find text"]` (to replace the text, click the field and press `cmd+a` first). Read `[role="search"][aria-label="Find in document"] [role="status"]` within 30 s. "Match 1 of N" means the whole line, with N 1 or more.
- Close Find: press `escape`, up to three times, 5 s each, until the Find bar is absent.
- Edit mode: a block draft opens only while editing. Click `[data-vr-edit-toggle]` first; the attribute then reads `done`.
- Double-click: send `click` with `"count": 2`.

## 1. Interactive runs the page script, Safe does not, and the switch toggles both ways
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `1-modes/page.html` and `1-modes/other.html` into `docs/`, then open `docs/page.html` | The Interactive frame shows "Journey page one". Within 30 s the scripts switch has `aria-checked="true"` and reads "Scripts on (Interactive)". The frame's `sandbox` attribute is exactly `allow-scripts`, with no other token. Within 10 s, `dom` with `all` on `[data-vr-inspector-token]` finds exactly one element: that frame, with a non-empty value. Record the value |
| 2 | Open Find. Type `script ran marker` | Status reads "Match 1 of N" |
| 3 | Replace the Find text with `script not run` | Status reads exactly "No matches". The text the script replaced is gone |
| 4 | Close Find | The Find bar closes |
| 5 | Click the scripts switch | Within 60 s the Safe frame replaces the Interactive frame and shows "Static paragraph alpha". Within 10 s more it shows "script not run". It does not show "script ran marker". `[data-vr-inspector-token]` is absent: Safe mode offers no HTML inspector |
| 6 | Open Find. Type `script ran marker` | Status reads exactly "No matches". Safe mode does not run the page script |
| 7 | Close Find, click the scripts switch again | `aria-checked` is `true`. Within 60 s the Interactive frame returns and the Safe frame is gone. Within 10 s exactly one element, that frame, has `data-vr-inspector-token`, with a value different from step 1 |
| 8 | Open Find. Type `script ran marker` | Status reads "Match 1 of N". The script ran again in a fresh frame |
| 9 | Compare `docs/page.html` with `1-modes/page.html` | Byte-identical |

## 2. Find reports matches and no matches in Interactive and Safe
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `1-modes/page.html` and `1-modes/other.html` into `docs/`, open `docs/page.html` | The Interactive frame shows "Journey page one" |
| 2 | Open Find. Type `Static paragraph alpha` | Status reads exactly "Match 1 of 1" |
| 3 | Replace the Find text with `no-such-text-zzz` | Status reads exactly "No matches" |
| 4 | Close Find | The Find bar closes |
| 5 | Click the scripts switch | Within 60 s the Safe frame replaces the Interactive frame and shows "Static paragraph alpha" |
| 6 | Open Find. Type `Static paragraph alpha` | Status reads exactly "Match 1 of 1" |
| 7 | Replace the Find text with `no-such-text-zzz` | Status reads exactly "No matches" |
| 8 | Compare `docs/page.html` with `1-modes/page.html` | Byte-identical |

## 3. A link to another local HTML file opens inside ViewRight
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `1-modes/page.html` and `1-modes/other.html` into `docs/`, open `docs/page.html`, then click the scripts switch | Within 60 s the Safe frame shows "Journey page one" |
| 2 | Click the link "Go to the other page" in the Safe frame. If the page does not change within 8 s, click again; give up after three clicks | The Safe frame shows "Journey page two" and "Second page body" |
| 3 | Look for "Journey page one" in the frame | It is gone; page two replaces page one and is not stacked under it |
| 4 | Look for an alert | No element matches `[role="alert"]` |

## 4. Following a local link commits the open rich draft to the file (#366)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `4-link-keeps-draft/page.html` and `4-link-keeps-draft/other.html` into `docs/`, open `docs/page.html`, click the scripts switch | Within 60 s the Safe frame shows "Draft target paragraph" |
| 2 | Click the Edit toggle | It reads "Done" |
| 3 | Double-click "Draft target paragraph" in the Safe frame. Repeat up to three times, 8 s each | A rich draft opens with its editor (`.ProseMirror`) in the Safe frame |
| 4 | Type `VRQA-link-366a` | Within 15 s the draft shows "VRQA-link-366a" |
| 5 | Read `docs/page.html` outside the app and search for `VRQA-link-366a` while the draft is open | Not found. Nothing is written while the draft is open |
| 6 | Click the link "Go to the other page" in the Safe frame. Repeat up to three times, 8 s each | The Safe frame shows "Journey page two" and "Second page body" |
| 7 | Within 10 s of the link opening, search `docs/page.html` on disk for `VRQA-link-366a`. If not found, press `cmd+s` (`ctrl+s`) and search for up to 30 s more | Found |
| 8 | In `docs/page.html`, search for `href="other.html"` and for `Edit journey` | Both present |
| 9 | Compare `docs/other.html` with `4-link-keeps-draft/other.html` | Byte-identical |

## 5. A relative stylesheet and image resolve in the Safe frame (#220)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `5-relative-assets/page.html`, `style.css` and `pic.png` into `docs/`, open `docs/page.html`, click the scripts switch | Within 60 s the Safe frame shows the heading "Relative asset page" |
| 2 | Within 30 s, look at the heading in a screenshot | The heading is dark navy, `rgb(12, 34, 56)`, at `33px`, as the stylesheet sets it |
| 3 | Within 30 s, look under the heading in a screenshot | The image loaded: no broken-image icon and no alt text "pic" |
| 4 | Compare `docs/page.html` with `5-relative-assets/page.html` | Byte-identical |

## Not observable from outside
- Journey 1, step 1: that the app's page cannot read the document inside the Interactive frame. Only the `sandbox` attribute is checked.
- Journey 5: the exact computed colour and font size in the Safe frame are lost; a screenshot shows them only by eye.
- Journey 5: that the image's natural width is above 0 is lost; a 1x1 image is judged only by the missing broken-image mark.

## Not covered
- Exact-byte save checks; live CSS update, authored viewport meta, inline click counts, meta refresh, parent isolation, a remote script and the development-server notice in the Interactive frame; the block refusal toast and block-edit planning; a link click inside the Interactive frame; muting of hidden media (#394).
