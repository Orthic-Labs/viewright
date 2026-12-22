# Regex find in an interactive HTML page
Covers: #91 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/page.html` in a scratch folder, text sample at `docs/qa/fixtures/find-regex/page.html` (source `src-tauri/qa-e2e/tests/find_regex.rs:46` and `66-67`). Put it at `docs/page.html` (a folder named `docs` under the scratch folder). The file has no trailing newline.

## 1. Regex on matches in the HTML page, regex off finds none, an invalid pattern is reported
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/page.html` with File > Open. Record its SHA-256. | The tab `page.html` is selected. The page shows the heading `Local HTML page` and the paragraph `Another Local HTML paragraph`. |
| 2 | Press Cmd+F (Ctrl+F on Windows). If the bar does not open, press again (up to three times). | The Find bar opens (`[role="search"][aria-label="Find in document"]`). Its counter reads `0 / 0`. |
| 3 | Click `button[aria-label="Regex"]` until it reads `aria-pressed="true"` (up to three clicks). | The Regex toggle is on. |
| 4 | Click `[aria-label="Find text"]` and type `Loc[a-z]+ HTML`. | The counter reads `1 / 2` (two matches: `Local HTML page` and `Local HTML paragraph`). Screen readers hear `Match 1 of 2`. The journey asserts only that the status starts with `Match 1 of` and a number. |
| 5 | Click the Regex toggle to turn it off. If the counter does not update, retype `Loc[a-z]+ HTML`. | The same characters are searched literally and the counter reads `0 / 0`. Screen readers hear `No matches`. |
| 6 | Click the Regex toggle to turn it on again. If the counter does not update, retype the pattern. | The counter reads `1 / 2` again. |
| 7 | Select the field's text and type `(Local`. | The counter reads `Invalid`, the field is marked invalid, and screen readers hear `Invalid regular expression`. It is not shown as no match. |
| 8 | Compare the SHA-256 of `docs/page.html` with step 1. | The hash is unchanged. Finding never changes the HTML file. |

**Not observable from outside**
- The screen-reader status text (`find_regex.rs:124-145`, the `role="status"` element): the visible counter is the proxy.
- The frame's internal mount check, `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]` (`find_regex.rs:42`, `75-87`): the tester sees the rendered heading and paragraph in step 1 instead.
- The tab path suffix check (`find_regex.rs:71-74`): the tester reads the tab name `page.html` in step 1.
- The find-bar state dump used for failures (`find_regex.rs:25-27`): not part of the journey.
