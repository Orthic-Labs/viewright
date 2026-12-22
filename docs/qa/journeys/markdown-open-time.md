# First open of a large Markdown document
Covers: #178 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files:
- `docs/start.md`: fixture `docs/qa/fixtures/markdown-open-time/start.md` (38 bytes): "# Start tab" and "the tab opened at launch". Opened at launch.
- `docs/large.md`: fixture `docs/qa/fixtures/markdown-open-time/large.md` (99022 bytes): heading "Open time document" and 1000 paragraphs "Paragraph 00000 of the open-time document, long enough to give the renderer real text to lay out." to "Paragraph 00999 ...". Its tab has never been opened in the session.
Keys: Cmd = Cmd on Mac, Ctrl on Windows. Source: `src-tauri/qa-e2e/tests/markdown_open_time.rs`.

The limit is 3600 ms from the click to the first paragraph shown. The source prints the measured time and fails above that limit. Time it with a stopwatch or a screen recording from the click frame to the frame where the first paragraph shows, and report the figure as approximate.

## 1. First open of a 1,000-paragraph Markdown tab takes under 3.6 s from the sidebar click, and the file is untouched
| Step | Do | Expected |
|---|---|---|
| 1 | Launch ViewRight and open `docs/start.md` with File > Open | Tab `start.md` is active. The page shows "Start tab" and "the tab opened at launch". The live Markdown surface is shown. |
| 2 | In the sidebar, find the row `large.md` (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/large.md`). Scroll the sidebar so the row is fully visible | The `large.md` row is visible and fully inside the sidebar. No `large.md` tab is open. |
| 3 | Start the timer and click the `large.md` row once | The `large.md` tab opens and becomes the active tab (`[data-vr-tab-path][aria-selected="true"]` ending `/docs/large.md`). |
| 4 | Stop the timer when the first paragraph "Paragraph 00000 of the open-time document, long enough ..." is visible on the page | The first paragraph is on screen. Elapsed time from step 3 to step 4 is 3600 ms or less. |
| 5 | Scroll to the end of the page | The last paragraph "Paragraph 00999 ..." is on screen. No error or alert message is shown. |
| 6 | Open `docs/large.md` outside ViewRight and compare it with the fixture | The file is byte-identical to `markdown-open-time/large.md` (99022 bytes). |

## Not observable from outside
- Step 3 and step 4, the exact elapsed time in milliseconds: the source measures it from its own clock in the app's process (`markdown_open_time.rs:107-123`) and prints it (`:125-130`). A person can only time it approximately, from the screen recording.
- Step 4, the source waits for the first paragraph to be present in the document text (`markdown_open_time.rs:115-122`). Visible on screen as the paragraph text.
- The "generous limit" reasoning (3600 ms, the 836 ms baseline, and the 2.0 to 3.7 s audit range) is in the source header (`markdown_open_time.rs:6-11`). It is not checked by the journey beyond the 3600 ms value.
