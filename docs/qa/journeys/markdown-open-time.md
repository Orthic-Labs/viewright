# First open of a large Markdown document
Covers: #178 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files:
- `docs/start.md`: fixture `docs/qa/fixtures/markdown-open-time/start.md` (38 bytes): "# Start tab" and "the tab opened at launch". Opened first.
- `docs/large.md`: fixture `docs/qa/fixtures/markdown-open-time/large.md` (99022 bytes): heading "Open time document" and 1000 paragraphs "Paragraph 00000 of the open-time document, long enough to give the renderer real text to lay out." to "Paragraph 00999 ...". Its tab has never been opened in the session.

SHA-256:
- `start.md`: `0a3731ae3b3b853c6dec74146f67b05355f3abf424ea1a55a175c24ca1d6dcf1`
- `large.md`: `9dd9230fa03ea913e828ce888b9e084d94b5d646cc6d1f3b61a125ada121a034`

Keys: Cmd = Cmd on Mac, Ctrl on Windows.
Copy the samples into a scratch folder, keeping the `docs/` folder. "Open" means `right-ctl viewright open <absolute path>`.
Window: size it to 1440 x 900 with `set_viewport` before step 1.
Selectors: the live page is `[data-vr-pane-state="active"] .vr-pm-markdown-doc`. The active tab is `[data-vr-tab-path][aria-selected="true"]`.

The limit is 3600 ms from the click until the `large.md` tab is active and its first paragraph is shown. Put the click and the wait in one `qa do` list, so nothing comes between them. The clock starts before the click, so also time the whole list from the terminal: if that is 3600 ms or less, the step passes.

## 1. First open of a 1,000-paragraph Markdown tab takes 3.6 s or less from the sidebar click, and the file is untouched
| Step | Do | Expected |
|---|---|---|
| 1 | Start ViewRight and open `docs/start.md` | Within 90 s tab `start.md` is active. Within 60 s the live page is shown with "Start tab" and "the tab opened at launch". |
| 2 | In the sidebar, find the row `large.md` (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/large.md`). Scroll the sidebar so the row is fully visible | Within 20 s the `large.md` row is visible and fully inside the sidebar. No `large.md` tab is open. |
| 3 | In one `qa do` list: `click` the centre of the `large.md` row once, then `wait` for `[data-vr-tab-path$="large.md"][aria-selected="true"]`, state `present`, `timeoutMs` 3600, then `wait` for `[data-vr-pane-state="active"] .vr-pm-markdown-doc p`, state `text`, `equals` "Paragraph 00000 of the open-time document, long enough to give the renderer real text to lay out.", `timeoutMs` 3600 | Both `wait` orders succeed, and their `elapsedMs` values together with the click's own time come to 3600 ms or less. |
| 4 | Read `[data-vr-tab-path][aria-selected="true"]` | Its `data-vr-tab-path` ends `/docs/large.md`, and the first paragraph is on screen. |
| 5 | Scroll to the end of the page | The last paragraph "Paragraph 00999 ..." is on screen. No error or alert message is shown. |
| 6 | Take the SHA-256 of the scratch copy of `large.md` | It is 99022 bytes with the SHA-256 above. |

## Not observable from outside
- The exact elapsed time in milliseconds: only pass or fail against 3600 ms and an approximate figure.
