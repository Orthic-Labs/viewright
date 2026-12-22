# App shell: 5,000-file folder, sidebar, tabs and window controls
Covers: #390 · Platforms: both
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/shell/docs/a.md`, `docs/qa/fixtures/shell/docs/b.md`, `docs/qa/fixtures/shell/docs/note.txt`, `docs/qa/fixtures/shell/docs/big/target.md`, and `docs/qa/fixtures/shell/docs/pasted-from-board.txt` (used only by the not-observable paste check at the end). Not stored, generate them: `docs/big/file-0000.md` to `docs/big/file-4999.md` (5,000 files, each one line `# File n`, n unpadded from 0 to 4999, then a newline) and the self link `docs/big/loop` (step 1).

Setup: the app is a qa-native build at a window size of 1440 × 900 points. Commands are Cmd on Mac; Windows uses Ctrl where a key is named.

## 1. The app stays responsive with a 5,000-file folder revealed, and the sidebar and tabs work

| Step | Do | Expected |
|---|---|---|
| 1 | In a test folder, create `docs/` with `a.md`, `b.md` and `note.txt` from the fixtures. Create `docs/big/` with `file-0000.md` to `file-4999.md` (each `# File n`), `target.md` from the fixtures, and a self link `loop` that points at `big/` itself (Mac: `ln -s . loop` in `docs/big/`; Windows: `mklink /J loop` pointing at `big`). Set the window to 1440 × 900 points. | `docs/big/` holds 5,001 `.md` files (5,000 `file-` files and `target.md`) and the `loop` link. |
| 2 | Open `docs/big/target.md` with File > Open. | The tab named `target.md` is selected (`[data-vr-tab-path][aria-selected="true"]`). The page shows the heading "Target" and the text "opened document body". |
| 3 | Click in the document text 10 times, pausing about 0.3 s between clicks. | Every click is answered within about 2 seconds. The window never freezes. |
| 4 | Scroll the sidebar Explorer (`aside [role="treeitem"][data-vr-tree-path]`) through the `big` folder, which the reveal expands. Scroll to its end. | The file rows of `big` are listed. A row ending `/big/target.md` is present after them. The `loop` link does not nest `big` inside itself again, so the tree does not recurse without end. |
| 5 | Click the `a.md` row under `docs` (row path ending `/docs/a.md`). If the tab is not selected after the click, click again, up to three clicks in all. | A new tab `a.md` is added and selected. The page shows "Alpha" and "first". The source records this text check as evidence only, so it is not a failure. |
| 6 | Click the `b.md` row under `docs` the same way. | A tab `b.md` is added and selected. The page shows "Beta" and "second". |
| 7 | Count the tabs in the tab strip (`[role="tablist"] [data-vr-tab-path]`). | Exactly three tabs are shown, named `target.md`, `a.md` and `b.md`. The order is not checked here. |
| 8 | Click the tab named `target.md` (the tab whose path ends `/big/target.md`), the first tab in the strip. | That tab becomes selected and the page shows "Target". |
| 9 | From a terminal, write exactly `# Alpha`, a blank line, `external edit`, and a newline to `docs/a.md.tmp-editor`. Then rename it over the file: `mv docs/a.md.tmp-editor docs/a.md`. | The rename succeeds. No dialog appears in the app. |
| 10 | Click the `a.md` tab. | `a.md` is selected and the page shows "external edit". The clean tab reloaded the file from disk. |
| 11 | Create `docs/sibling-new.md` containing `# Sibling` and a newline. Watch the sidebar. | Within 30 seconds a row ending `/docs/sibling-new.md` appears under `docs`. |
| 12 | Rename `docs/sibling-new.md` to `docs/sibling-renamed.md` (`mv`). Watch the sidebar. | Within 30 seconds a row ending `/docs/sibling-renamed.md` appears under `docs`. No row for `sibling-new.md` remains. |
| 13 (Mac only) | Click the `Collapse sidebar` button (`aside[data-vr-sidebar="expanded"] button[aria-label="Collapse sidebar"]`). Repeat up to three clicks until the sidebar is a rail (`aside[data-vr-sidebar="rail"]`). Compare screenshots before and after. | The sidebar becomes a narrow rail of icons. The tab strip gains a clear lead space at its left (`.vr-tabstrip-lead-lights`). The three window buttons (close, minimise, zoom) stay where they were before collapsing. |
| 14 (Mac only) | Click the rail's `Show sidebar` button (`aside[data-vr-sidebar="rail"] button[aria-label^="Show sidebar"]`), or press Cmd+\\. | The sidebar expands. The lead space at the left of the tab strip goes away. The window buttons stay where they were. |
| 15 | Click the window's maximise (zoom) control, then click it again. | The window fills the screen, then returns to its previous size. The app keeps responding. |

## Not observable from outside

- The ten timed `eval` probes and their 2 second limit, with the maximum latency written to `shell-metrics.json`. A tester sees only the responsiveness of step 3. Source: `src-tauri/qa-e2e/tests/shell.rs:399-415` and `:431-441`.
- The paste from a private named pasteboard: a staged file URL to `docs/pasted-from-board.txt` (bytes `pasted body` and a newline) gives kind `files`, a staged test image gives a PNG, an empty private board gives kind `empty`, and the system pasteboard names are refused. These run only through the debug-only commands `viewright.stage_board` and `viewright.paste_from_board`. The general clipboard is never touched. Source: `shell.rs:148-259` and `:532-534` (macOS only).
- The exact window button frames (x, y, width, height, hidden, windowVisible) read by `viewright.traffic_lights` with a 0.5 point tolerance. Only the visual result of steps 13 and 14 is observable. Source: `shell.rs:76-119` and `:265-347` (macOS only).
- The `rk_shell_window` command and its resolution, and the retired core minimize command, which must be denied. Source: `shell.rs:539-548`. Step 15 is only a user-level approximation of the maximise toggle, and the retired minimize grant cannot be exercised with a mouse.
- The final screenshot is audit evidence only, taken when `VIEWRIGHT_QA_VISUAL=1`, and is not a check. Source: `shell.rs:550-555`.
