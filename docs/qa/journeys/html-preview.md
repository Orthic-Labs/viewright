# HTML preview: Interactive and Safe modes, Find, local links, drafts and assets
Covers: #220, #366 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: docs/qa/fixtures/html-preview/1-modes/page.html; docs/qa/fixtures/html-preview/1-modes/other.html; docs/qa/fixtures/html-preview/4-link-keeps-draft/page.html; docs/qa/fixtures/html-preview/4-link-keeps-draft/other.html; docs/qa/fixtures/html-preview/5-relative-assets/page.html; docs/qa/fixtures/html-preview/5-relative-assets/style.css; pic.png (1x1 PNG, 70 bytes, 8-bit RGBA; not created here, see below)

Sample file pic.png: a valid 1x1 PNG of 70 bytes, 8-bit RGBA. Its exact bytes are at `src-tauri/qa-e2e/tests/html_preview.rs:427-433`. Source: `src-tauri/qa-e2e/tests/html_preview.rs:427`.

Setup for every journey: create `docs/` in a test folder, copy the listed fixtures into it, and open `docs/page.html` with File > Open. Accept the legal gate if it shows (`.rk-legal-gate input[type="radio"][value="individual"]`, `.rk-legal-gate input[type="checkbox"]`, `.rk-legal-gate__agree`). Press Cmd+F (Ctrl+F on Windows) to open Find (`[role="search"][aria-label="Find in document"]`, field `[aria-label="Find text"]`, status `[role="status"]`).

## 1. Interactive runs the page script, Safe does not, and the switch toggles both ways
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `1-modes/page.html` and `1-modes/other.html` into `docs/`, then open `docs/page.html` | The Interactive frame (`iframe[title="Interactive HTML preview"]`) shows "Journey page one". The scripts switch (`button[role="switch"][aria-label^="Scripts o"]`) reads "Scripts on (Interactive)" (within 30 s) |
| 2 | Press Cmd+F. Type `script ran marker` | Status reads "Match 1 of N" |
| 3 | Replace the Find text with `script not run` | Status reads exactly "No matches". The text the script replaced is gone |
| 4 | Press Escape | The Find bar closes |
| 5 | Click the scripts switch to turn scripts off | The Safe frame (`iframe[title="HTML preview"]`) replaces the Interactive frame and shows "Static paragraph alpha" and "script not run" (within 60 s) |
| 6 | Press Cmd+F. Type `script ran marker` | Status reads exactly "No matches". Safe mode does not run the page script |
| 7 | Press Escape, click the scripts switch again to turn scripts on | The Interactive frame returns (within 60 s) |
| 8 | Press Cmd+F. Type `script ran marker` | Status reads "Match 1 of N". The script ran again in a fresh frame |
| 9 | Compare `docs/page.html` with `1-modes/page.html` | Byte-identical |

## 2. Find reports matches and no matches in Interactive and Safe
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `1-modes/page.html` and `1-modes/other.html` into `docs/`, open `docs/page.html` | The Interactive frame shows "Journey page one" |
| 2 | Press Cmd+F. Type `Static paragraph alpha` | Status reads exactly "Match 1 of 1" |
| 3 | Replace the Find text with `no-such-text-zzz` | Status reads exactly "No matches" |
| 4 | Press Escape | The Find bar closes |
| 5 | Click the scripts switch to turn scripts off | The Safe frame shows "Static paragraph alpha" (within 60 s) |
| 6 | Press Cmd+F. Type `Static paragraph alpha` | Status reads exactly "Match 1 of 1" |
| 7 | Replace the Find text with `no-such-text-zzz` | Status reads exactly "No matches" |
| 8 | Compare `docs/page.html` with `1-modes/page.html` | Byte-identical |

## 3. A link to another local HTML file opens inside ViewRight
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `1-modes/page.html` and `1-modes/other.html` into `docs/`, open `docs/page.html`, then click the scripts switch to turn scripts off | The Safe frame shows "Journey page one" (within 60 s) |
| 2 | Click the link "Go to the other page" (`a` in the Safe frame). If the page does not change within 8 s, click again; give up after three clicks | The Safe frame shows "Journey page two" and "Second page body" (within 8 s of a click) |
| 3 | Look for "Journey page one" in the frame | It is gone; page two replaces page one and is not stacked under it |
| 4 | Look at the window for an alert box | No alert appears |

## 4. Following a local link commits the open rich draft to the file (#366)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `4-link-keeps-draft/page.html` and `4-link-keeps-draft/other.html` into `docs/`, open `docs/page.html`, click the scripts switch to turn scripts off | The Safe frame shows "Draft target paragraph" (within 60 s) |
| 2 | Press Edit (`[data-vr-edit-toggle]`) | The toggle reads "Done" |
| 3 | Double-click "Draft target paragraph" in the Safe frame. Repeat up to three times | A rich draft opens with its editor (`.ProseMirror`) in the Safe frame |
| 4 | Type `VRQA-link-366a` | The draft shows "VRQA-link-366a" (within 15 s) |
| 5 | Search `docs/page.html` on disk (text editor) for `VRQA-link-366a` while the draft is open | Not found. Nothing is written while the draft is open |
| 6 | Click the link "Go to the other page" in the Safe frame. Repeat up to three times until the frame shows "Journey page two" | The Safe frame shows "Second page body" (within 8 s of a click) |
| 7 | Within 10 s of the link opening, search `docs/page.html` on disk for `VRQA-link-366a` | Found. If not found, press Cmd+S (Ctrl+S) and search again within 30 s. Found |
| 8 | In `docs/page.html`, search for `href="other.html"` and for `Edit journey` | Both present |
| 9 | Compare `docs/other.html` with `4-link-keeps-draft/other.html` | Byte-identical |

## 5. A relative stylesheet and image resolve in the Safe frame (#220)
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `5-relative-assets/page.html`, `5-relative-assets/style.css` and the 1x1 `pic.png` into `docs/`, open `docs/page.html`, click the scripts switch to turn scripts off | The Safe frame shows the heading "Relative asset page" (within 60 s) |
| 2 | Look at the heading in the Safe frame in a screenshot | The heading is dark navy and visibly larger than the body text, as the stylesheet sets it (colour rgb(12, 34, 56), size 33px; the exact values are not readable, see below) |
| 3 | Look at the image position under the heading | The image shows with no broken-image icon and no alt text "pic" in its place (a 1x1 image is only visible as the absence of a broken image) |
| 4 | Compare `docs/page.html` with `5-relative-assets/page.html` | Byte-identical |

## Not observable from outside
- Journey 1 (`src-tauri/qa-e2e/tests/html_preview.rs:272-278`): the Interactive frame is sandboxed with `allow-scripts` only and has no readable document; the tester cannot read its sandbox.
- Journey 1 (`html_preview.rs:279-305`): the HTML inspector registration (`data-vr-inspector-token`), that Safe mode offers no HTML inspector, and that a restored Interactive frame has a fresh registration. Not visible from outside.
- Journey 3 (`html_preview.rs:407-410`): the tab list after the link is recorded for the log only and not asserted. The tester may note the tab strip but has no pass or fail for it.
- Journey 5 (`html_preview.rs:622-626`): the exact computed colour and font size are read by script; the tester only judges them on screenshot.
- Journey 5 (`html_preview.rs:627-631`): `naturalWidth > 0` is read by script; the tester sees only that no broken-image icon appears.
- Dropped from the old journeys and not run here (`html_preview.rs:29-36`): exact-byte save checks through an injected host; the observer of the Interactive frame (live CSS update, authored viewport meta, inline click count, meta-refresh and parent-isolation probes, remote http script, development-server notice); the runtime-only block refusal toast and block-edit planner; a click on a link inside the Interactive frame; the #394 muted-media check (mute is not readable from outside).
