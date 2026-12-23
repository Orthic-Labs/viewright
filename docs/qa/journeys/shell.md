# App shell: 5,000-file folder, sidebar, tabs and window controls
Covers: #390 · Platforms: both
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files in `docs/qa/fixtures/shell/`:

| File | Size | SHA-256 |
|---|---|---|
| `docs/a.md` | 14 | `f6dd2d671e8ad57cb99a2f0d3c34d70f0bee35dc54c3084a905639ca529cfe06` |
| `docs/b.md` | 14 | `fddd64d3db6f7067d33ce8f201aad28e7174d1ef63c56f4b6e1d5ca1f6eea423` |
| `docs/note.txt` | 11 | `b34592d11481f3e8f2086c619409a9d839e7c20acf8e8cb18dcc0b53d15178c5` |
| `docs/big/target.md` | 31 | `c6225830509226cd98236888499f2d6a0b3346323f09dd96780912b4c7356bf5` |
| `a-external-edit.md` (`# Alpha`, blank line, `external edit`, newline) | 23 | `b34d8a9bc652a12cfcf428cd547bcbe8437f781897e190fa3d12ed361686136d` |
| `sibling-new.md` (`# Sibling`, newline) | 10 | `7cdd83743305f8fa21fd401124a707ca8d587c4668cb7ac17f56215e9442d35c` |
| `docs/pasted-from-board.txt` (`pasted body`, newline; only for the paste check listed at the end) | 12 | `27c9ac4a60e497b9b3fc4fdaff0b9bf7dfa86e47b649e871b4fa9476c4651e27` |

The 5,000 sibling files and the self link are not stored. From `qa/go`, `go run ./cmd/fixtures big <folder>` makes them (the Go journey makes the same files itself): `file-0000.md` to `file-4999.md`, each `# File n` and a newline (n not padded), 58,890 bytes together, and `loop`, a link to `big/` itself (Windows: a junction).

Setup: make the scratch folder inside your Home folder, so the sidebar's Home location holds it. If the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]` and `.rk-legal-gate input[type="checkbox"]` until each is checked (up to three clicks each), wait up to 10 seconds for `.rk-legal-gate__agree:enabled`, click it, and wait up to 30 seconds until `[data-vr-content-plane]` is present and `.rk-legal-gate` is absent. Set the window to 1440 × 900 points (`set_viewport`). Commands are Cmd on Mac; Windows uses Ctrl where a key is named. When a step says a path "ends" with something, read the attribute with `dom` and read every `\` as `/`.

## 1. The app stays responsive with a 5,000-file folder revealed, and the sidebar and tabs work

| Step | Do | Expected |
|---|---|---|
| 1 | In the scratch folder, copy the fixture `docs/` (`a.md`, `b.md`, `note.txt`, `big/target.md`). From `qa/go`, run `go run ./cmd/fixtures big <scratch>/docs/big`. | `docs/big/` holds 5,001 `.md` files (5,000 `file-` files and `target.md`) and the `loop` link. |
| 2 | Open `docs/big/target.md` with `right-ctl viewright open`. | Within 90 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/target.md`. Within 60 seconds the text of `[data-vr-content-plane]` includes `Target`. |
| 3 | Ten times, 0.3 seconds apart, send `dom` for `[data-vr-content-plane]` and time each call from the terminal. Note the longest time. | All ten answer, each within 2 seconds. |
| 4 | Read the sidebar tree rows (`dom` with `all` on `aside [role="treeitem"]`). Wait up to 60 seconds. | At least one row is present. |
| 5 | Read the rows `aside [role="treeitem"][data-vr-tree-path]` (scroll the Explorer if needed). Wait up to 60 seconds. | A row whose `data-vr-tree-path` ends `/big/target.md` is present, although `big` holds more than 5,000 files. |
| 6 | Click the row ending `/docs/a.md`. If its tab is not selected, click again, up to three clicks in all. | The selected tab's path ends `/docs/a.md`. Note whether the content plane shows `Alpha` within 30 seconds; this text is a note only, not a failure. |
| 7 | Click the row ending `/docs/b.md` the same way. | The selected tab's path ends `/docs/b.md`. Note whether the content plane shows `Beta` within 30 seconds (note only). |
| 8 | Read all tabs (`[role="tablist"] [data-vr-tab-path]`). | Exactly three tabs. One path ends `/big/target.md`, one `/docs/a.md`, one `/docs/b.md`. |
| 9 | Click the tab whose path ends `/big/target.md` (up to three clicks). | The selected tab's path ends `/big/target.md`. |
| 10 | Copy `a-external-edit.md` to `docs/a.md.tmp-editor`, then rename it over the file: `mv docs/a.md.tmp-editor docs/a.md`. | The rename succeeds. |
| 11 | Click the tab whose path ends `/docs/a.md` (up to three clicks). | It is selected. Within 30 seconds the content plane includes `external edit`. |
| 12 | Copy `sibling-new.md` into `docs/`. | Within 30 seconds a tree row ending `/docs/sibling-new.md` is present. |
| 13 | `mv docs/sibling-new.md docs/sibling-renamed.md`. | Within 30 seconds a row ending `/docs/sibling-renamed.md` is present. Within 30 seconds no row ends `/docs/sibling-new.md`. |
| 14 (Mac only) | Take a screenshot and note where the close, minimise and zoom buttons are. Click `aside[data-vr-sidebar="expanded"] button[aria-label="Collapse sidebar"]`. If the sidebar is still expanded after 8 seconds, click again, up to three clicks. | `aside[data-vr-sidebar="rail"]` is present. Within 10 seconds `.vr-tabstrip-lead-lights` is present. A new screenshot shows the three buttons in the same place, with the same size. |
| 15 (Mac only) | Click `aside[data-vr-sidebar="rail"] button[aria-label^="Show sidebar"]` (up to three clicks, 8 seconds each). | `aside[data-vr-sidebar="expanded"]` is present. Within 10 seconds `.vr-tabstrip-lead-lights` is absent. The three buttons are where they were in the first screenshot. |
| 16 | Maximise the window, then restore it: double-click an empty part of the top bar, then do it again (Windows: click the maximise button, then click it again). Wait up to 30 seconds after each. | The window maximises, then returns to its earlier size and place. |
| 17 (Mac only) | Run `right-ctl viewright command viewright.window_buttons` before step 14, after the sidebar is collapsed in step 14, and after it is expanded in step 15. | Each answer lists three `buttons`. In all three answers `x`, `y`, `width` and `height` of each button are the same to within 0.5. |
| 18 | Run `right-ctl viewright command viewright.window_commands`. | `toggleMaximize` is `["ok", "ok"]`. `coreMinimize` starts with `refused:`. The window has its earlier size and place. |

Steps 17 and 18 have not been run in the app yet. If a screenshot does not show the window buttons, step 17 decides steps 14 and 15.

## Also check by eye

- The three window buttons stay where they were when the sidebar collapses.
- The window never freezes during the clicks: each is answered within about 2 seconds.

## Not observable from outside

- Paste (Mac), from a private named pasteboard, never the general clipboard: a staged file gives kind `files` with that one path; a staged image gives kind `image` with a temporary PNG file; an empty pasteboard gives kind `empty`; the names `Apple CFPasteboard general`, `apple cfpasteboard drag` and the empty name are refused, both for pasting and for staging. The control door never exposes paste, so RightKit tests this in its shell package (`tests/private_board.rs`).
