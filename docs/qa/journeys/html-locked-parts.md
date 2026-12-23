# HTML containers with a locked part, and the Source hand-off of a typed draft
Covers: #72, #365 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files:

| File under `docs/qa/fixtures/html-locked-parts/` | Bytes | SHA-256 |
|---|---|---|
| `1-locked-container/page.html` | 277 | `e7703770f2a2703f049a16fcc7bb455b0259a22fce5f31c1cc0e0e10b66ed7d1` |
| `2-source-hand-off/page.html` | 161 | `e7da8995c604d0325ceff2b073d79588fbe76802b3f0232e55031408acfc6ff9` |

Setup for both journeys: create `docs/` in a new test folder, copy the fixture there as `docs/page.html` and open it.

## Every journey
- Window: `set_viewport` to 1440 by 900.
- Open files with `right-ctl viewright open <absolute path>`.
- Legal gate, if shown: click `.rk-legal-gate input[type="radio"][value="individual"]` until checked, click `.rk-legal-gate input[type="checkbox"]` until checked, then click `.rk-legal-gate__agree` once it is enabled. Within 30 s `[data-vr-content-plane]` is present and `.rk-legal-gate` is gone.
- After opening: within 90 s the active tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/docs/page.html` (read `\` as `/`). Within 60 s the Interactive frame (`[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`) is present.
- Safe frame: `[data-vr-pane-state="active"] iframe[title="HTML preview"]`.
- Text and the draft editor inside the Safe frame cannot be read by `dom` or `wait`. Check them in a screenshot, and take click positions from it.
- Scripts switch: `button[role="switch"][aria-label^="Scripts o"]`. `aria-checked` is `true` for Interactive and `false` for Safe. Click it up to three times, 8 s each, until it reads `false`.
- Edit mode: a block draft opens only while editing. Click `[data-vr-edit-toggle]` (or press `cmd+e`, `ctrl+e` on Windows) first; the attribute then reads `done`. This toggle is not the block draft's own Done (`button[aria-label="Done"]`).
- Double-click: send `click` with `"count": 2`, up to three times, 8 s each, until the draft editor (`.ProseMirror`) shows in the Safe frame.

## 1. A container with a locked part opens for editing; the locked bytes survive an edit to its sibling (#72)
| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/page.html` from `1-locked-container/page.html`, open it | The Interactive frame shows "Locked journey" |
| 2 | Click the scripts switch | Within 60 s the Safe frame replaces the Interactive frame. Within 60 s it shows "Sibling paragraph" |
| 3 | Click the Edit toggle | It reads "Done" |
| 4 | Double-click the word "Box" in the Safe frame: the container's own text, not the paragraph "Sibling paragraph" | A rich draft opens. Within 15 s it contains "Sibling paragraph" |
| 5 | Type `VRQA-72-edit` | Within 15 s the draft shows "VRQA-72-edit" |
| 6 | Click the block draft's Done (`button[aria-label="Done"]`, in the page or in the frame), up to three times until the editor is gone | The draft closes; no editor is shown in the frame |
| 7 | Press `cmd+s` (`ctrl+s`) | Within 60 s, `docs/page.html` holds "VRQA-72-edit" |
| 8 | Read `docs/page.html` outside the app and count `<my-widget id="locked" data-keep="1">Locked <b>raw</b> bytes</my-widget>` | It appears exactly once |
| 9 | In the same file, check the start | It starts with exactly `<!doctype html><html><head><title>Locked journey</title></head><body><main><h1>Locked journey</h1>` |
| 10 | Check the end | It ends with exactly `<p>Tail paragraph</p></main></body></html>` |
| 11 | Search the file for `Sibling paragraph` | Present |

## 2. A typed draft survives More > Edit source (#365)
| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/page.html` from `2-source-hand-off/page.html`, open it | The Interactive frame shows "Source journey" |
| 2 | Click the scripts switch | Within 60 s the Safe frame replaces the Interactive frame. Within 60 s it shows "Source target paragraph" |
| 3 | Click the Edit toggle | It reads "Done" |
| 4 | Double-click "Source target paragraph" in the Safe frame | A rich draft opens |
| 5 | Type `VRQA-365-kept` | Within 15 s the draft shows "VRQA-365-kept" |
| 6 | Click More (`button[aria-label="More"][aria-haspopup="menu"]`) in the block toolbar, up to three times until the menu opens | The menu `[role="menu"][aria-label="More"]` is present |
| 7 | Click the button "Edit source" inside that menu (find it within 20 s) | Within 30 s the Source drawer, `[data-vr-pane-state="active"] .cm-content`, contains "VRQA-365-kept" |
| 8 | Look at the Safe frame | The rich draft is closed: no editor is shown in the frame |
