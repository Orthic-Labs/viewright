# Markdown caret and scroll position across a relaunch
Covers: #352 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/a.md` (fixture `docs/qa/fixtures/markdown-caret/a.md`, 20179 bytes: heading "Caret journey A" and 240 paragraphs "Row 0000 holds ..." to "Row 0239 holds ..."); `docs/b.md` (fixture `docs/qa/fixtures/markdown-caret/b.md`, 36 bytes: "# Caret journey B" and "Second tab body.")
Keys: Cmd = Cmd on Mac, Ctrl on Windows. Source: `src-tauri/qa-e2e/tests/markdown_caret.rs`.

## 1. Caret and scroll position of an inactive tab come back after a relaunch, and the file is untouched
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md` with File > Open | Tab `a.md` is active. The page shows the heading "Caret journey A" and the paragraph "Row 0000 holds a sentence long enough to give the caret an offset worth restoring." |
| 2 | Scroll down until the paragraph beginning "Row 0120 " is on screen | The paragraph "Row 0120 holds a sentence long enough ..." is visible. Nothing is highlighted and the tab shows no dirty dot. |
| 3 | In the sidebar, click the row `b.md` (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/b.md`) | Tab `b.md` opens and is active. The page shows "Caret journey B" and "Second tab body." |
| 4 | Click the `a.md` tab (`[role="tablist"] [data-vr-tab-path]` ending `/docs/a.md`). If the strip has no `a.md` tab, click its sidebar row instead | Tab `a.md` is active and shows "Caret journey A" with the 240 rows. |
| 5 | Click once in the left third of the paragraph beginning "Row 0120 " (`.vr-pm-markdown-doc p` containing "Row 0120 "). Click again if nothing happens, up to three times | The page scrolls so that "Row 0120" sits near the vertical middle of the view, well below the top. A text caret blinks inside the "Row 0120" paragraph. The `a.md` tab shows no dirty dot. |
| 6 | Wait 1.5 s. Click the `b.md` tab. Wait 1.5 s | Tab `b.md` is active. `a.md` is an inactive tab. |
| 7 | Quit ViewRight (Cmd+Q on Mac, close the window on Windows) | ViewRight quits. |
| 8 | Launch ViewRight and open `docs/b.md` with File > Open | Tab `b.md` is active and shows "Caret journey B". |
| 9 | Click the `a.md` tab, or open `a.md` from its sidebar row if no tab is shown | Tab `a.md` is active. The view shows the same part of the document as before the quit: "Row 0120" sits near the middle of the view. |
| 10 | Look at the `a.md` tab and the caret | No dirty dot on `a.md`. A caret blinks in the "Row 0120" paragraph at the same place as before the quit (exact offset: see Not observable). |
| 11 | Quit ViewRight. Open `docs/a.md` and `docs/b.md` in the QA workspace with a file viewer or `cmp` against the fixtures | `a.md` is byte-identical to `markdown-caret/a.md` (20179 bytes). `b.md` is byte-identical to `markdown-caret/b.md` (36 bytes). |

## Not observable from outside
- Step 5 and step 10, exact caret offset: the caret must be within 1 character of its offset before the quit. Source: `markdown_caret.rs:80-83` (`caret_expr`), `:229`, `:261-269`. Only a visible position can be checked.
- Step 5 and step 9, exact scroll position: scrollTop must be within 4 px of its value before the quit, and the value must exceed 200 px. Source: `markdown_caret.rs:94-102` (`scroll_expr`), `:230-240`, `:271-278`.
- The "caret at offset above 1000 and scroll above 200" thresholds at `markdown_caret.rs:232` are not checkable by eye; the visible "Row 0120 near the middle" in steps 5 and 9 is the closest proxy.
- The selection anchor is inside the document surface (`markdown_caret.rs:80-83`). Only the blinking caret is visible.
- Whether ViewRight restored the tabs after the relaunch: the source accepts both (`markdown_caret.rs:17-18`, `:253-258`). Steps 8 and 9 cover both outcomes.

## Undo and the insert menu

| Step | Do | Expected |
|---|---|---|
| 1 | At the end of a paragraph that has a heading below it, press Enter, type a word, then undo twice and type ` KEPT` | ` KEPT` is at the end of the paragraph, not in the heading. Nothing else in the saved file changes |
| 2 | On a new empty line type `/head`, press Enter and type `Title` | The line is `## Title`. The example word is gone and no second blank line is added |
