# Markdown caret and scroll position across a relaunch
Covers: #352 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/a.md` (fixture `docs/qa/fixtures/markdown-caret/a.md`, 20179 bytes: heading "Caret journey A" and 240 paragraphs "Row 0000 holds ..." to "Row 0239 holds ..."); `docs/b.md` (fixture `docs/qa/fixtures/markdown-caret/b.md`, 36 bytes: "# Caret journey B" and "Second tab body.")
- SHA-256 `a.md`: `45c806b0efc808418712b0e291ef634de88d88c0ee6beb69a803e4c917ab26bb`
- SHA-256 `b.md`: `ab7eb0bcef550c08f5d0f1f9ec4e3286a17af8e12fe2b36fd0e0d78c0120bb6d`

Keys: Cmd = Cmd on Mac, Ctrl on Windows.
Copy the samples into a scratch folder, keeping the `docs/` folder. "Open" means `right-ctl viewright open <absolute path>`.
Window: size it to 1440 x 900 with `set_viewport` before step 1.
Selectors: the live page is `[data-vr-pane-state="active"] .vr-pm-markdown-doc`. The active tab is `[data-vr-tab-path][aria-selected="true"]`. The dirty dot is `[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`.

## 1. Caret and scroll position of an inactive tab come back after a relaunch, and the file is untouched
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md`. With `dom`, note the box of the live page heading `h1` | Within 90 s tab `a.md` is active. Within 60 s the live page is shown with the heading "Caret journey A" and the paragraph "Row 0000 holds a sentence long enough to give the caret an offset worth restoring." |
| 2 | Scroll down with `wheel` until the paragraph beginning "Row 0120 " is on screen | Within 30 s the paragraph "Row 0120 holds a sentence long enough ..." is visible. Nothing is highlighted and the tab shows no dirty dot. |
| 3 | In the sidebar, click the row `b.md` (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/b.md`) | Tab `b.md` opens and is active. Within 60 s its live page shows "Caret journey B" and "Second tab body." |
| 4 | Click the `a.md` tab (`[role="tablist"] [data-vr-tab-path]` ending `/docs/a.md`). If the strip has no `a.md` tab, click its sidebar row instead | Within 60 s tab `a.md` is active. Within 60 s its live page is shown, and within 30 s more it has "Caret journey A" and the "Row 0120" paragraph. |
| 5 | Scroll with `wheel` until "Row 0120" is at the vertical middle of the view. Click that paragraph (`.vr-pm-markdown-doc p`) at its vertical middle, 30% of its width from its left edge (at most 200 px in). If no selection or caret appears within 6 s, click again, up to three clicks. Note the click point, then the boxes of the `h1` and of that paragraph | The selection is inside the "Row 0120" paragraph. "Row 0120" sits near the vertical middle of the view. The document is scrolled more than 200 px: the `h1` is more than 200 px above its place in step 1. The tab shows no dirty dot. |
| 6 | Wait 1.5 s. Click the `b.md` tab. Wait 1.5 s | Tab `b.md` is active. `a.md` is an inactive tab. |
| 7 | Blocked until a session can restart the app. Quit ViewRight (Cmd+Q on Mac, close the window on Windows) | ViewRight quits. |
| 8 | Blocked until a session can restart the app. Start ViewRight again in the same data and open `docs/b.md` | Within 90 s tab `b.md` is active. Within 60 s its live page shows "Caret journey B". |
| 9 | Blocked until a session can restart the app. Click the `a.md` tab, or its sidebar row if no tab is shown. Do not scroll. Read the box of the "Row 0120" paragraph | Within 60 s tab `a.md` is active and its live page is shown. Within 30 s the paragraph's top is within 4 px of its top in step 5 (same window size). |
| 10 | Blocked until a session can restart the app. Look at the `a.md` tab | No dirty dot on `a.md`. |
| 11 | Blocked until a session can restart the app. Wait 2 s. Take the SHA-256 of the two scratch copies | `a.md` is 20179 bytes and `b.md` 36 bytes, each with the SHA-256 above. |
| 12 | Blocked until a session can restart the app. Press Cmd+E, then type `x`. Do not click and do not save | Within 30 s `x` appears in the "Row 0120" paragraph within one character of the click point of step 5. This shows where the restored caret was. Press Cmd+Z once to remove it. |

## Not observable from outside
- The caret's character offset cannot be read: that it was above 1000 and came back within 1 character is judged only by the paragraph it is in and by where `x` lands.
- The raw scroll offset cannot be read: it is judged by the positions of the heading and the paragraph.

## Undo and the insert menu
Sample file: a copy of `docs/qa/fixtures/markdown-find-paste/outline.md` (166 bytes). Open it and press Edit (`[data-vr-edit-toggle]`).

| Step | Do | Expected |
|---|---|---|
| 1 | Click at the end of "Body text under the first heading.", which has a heading below it. Press Enter, type a word, then undo twice and type ` KEPT` | ` KEPT` is at the end of the paragraph, not in the heading. Nothing else in the saved file changes |
| 2 | On a new empty line type `/head`, press Enter and type `Title` | The line is `## Title`. The example word is gone and no second blank line is added |
