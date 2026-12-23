# Markdown and TXT find, Markdown newline, paste and undo, Cmd+W tab choice, outline button width
Covers: #91, #303, #339, #233 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files:
- `docs/rows.md`: fixture `docs/qa/fixtures/markdown-find-paste/rows.md` (21386 bytes). Heading "Find and paste journey", then 240 paragraphs "Row 0000 holds a sentence long enough to give the editor real text to search and split." to "Row 0239 ...".
- `docs/large.md`: fixture `docs/qa/fixtures/markdown-find-paste/large.md` (21386 bytes, same bytes as `rows.md`).
- `docs/note.txt`: fixture `docs/qa/fixtures/markdown-find-paste/note.txt` (45 bytes): three lines "alpha 101 beta", "alpha 202 beta", "alpha 303 beta".
- `docs/outline.md`: fixture `docs/qa/fixtures/markdown-find-paste/outline.md` (166 bytes): headings "Outline heading one", "Outline heading two", "Outline heading three" with body text.
- `docs/a.md`, `docs/b.md`, `docs/c.md`: fixtures `docs/qa/fixtures/markdown-find-paste/a.md`, `b.md`, `c.md` (22 bytes each): "# Tab a" / "body of a.md" (and b, c).

SHA-256:
- `rows.md` and `large.md`: `635f77d0d9b4ac3415032ab1b02bf602736b026ef5e1458d41b819b19268eb54`
- `note.txt`: `3d26de7104ed6b165902c9584a0407d3bb4dc48c9724727262c9f8c02ad2d9c3`
- `outline.md`: `cc9a741b66ead91f7b4accdde84eb5c9058f98d23704ef9910f594e02067431a`
- `a.md`: `0f6001092095a4c89072c85f7f08d642b03f7a238b89a2eafde9c03aaf74833a`
- `b.md`: `9afcc98159c9f17e5c4670ee8d2a5677baeb98c05075144f424f551fffe80868`
- `c.md`: `786c319db66d2ac4956532fe0ea59dbd960761b3fae47f02ff9b445077d6cb34`

Keys: Cmd = Cmd on Mac, Ctrl on Windows.
Copy the samples into a scratch folder, keeping the `docs/` folder. "Open" means `right-ctl viewright open <absolute path>`.
Window: size it to 1440 x 900 with `set_viewport` before step 1 of each section.
Selectors: the live page is `[data-vr-pane-state="active"] .vr-pm-markdown-doc`. The TXT editor is `[data-vr-pane-state="active"] .cm-content`. The active tab is `[data-vr-tab-path][aria-selected="true"]`. The dirty dot is `[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`.
Every file opened, by order or sidebar row, must have its tab active within 90 s and its page shown within 60 s.

Find bar: press Cmd+F or the Find button in the title bar (`[aria-label="Find in document"]`). The bar is `[role="search"][aria-label="Find in document"]`. Its query field is `[aria-label="Find text"]`, its Regex toggle is `button[aria-label="Regex"]` (`aria-pressed` true or false), its status line is `[role="status"]` in the bar, and its next button is `button[aria-label="Next match"]`.
Cmd+F must put the focus in the query field (`dom` shows `focused`). If it has not after 6 s, press again, three presses at most. Click the Regex toggle only while `aria-pressed` is wrong, three clicks at most, 8 s each. Escape must remove the bar within 10 s. Before typing into a query field that already holds text, press Cmd+A.

## 1. Regex find in Markdown and TXT honours the Regex toggle, Enter steps matches, literal mode finds nothing, and no file is written
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/rows.md` | Tab `rows.md` is active and its page is shown. |
| 2 | Scroll to the bottom of the page | Within 60 s the paragraph "Row 0239 holds a sentence long enough ..." is in the page and visible. |
| 3 | Press Cmd+F | The Find bar opens with the query field focused. |
| 4 | Click the Regex toggle (`button[aria-label="Regex"]`) until it is on (`aria-pressed` true) | The toggle shows as pressed. |
| 5 | Type `Row [0-9]{4} holds` in the Find text field | Within 30 s the status line reads `Match n of 240` for some n (the first match may already be active, so n can be any number). |
| 6 | Click in the Find text field, then press Enter | Within 10 s the status line reads exactly `Match 2 of 240`. The page scrolls to the second match. |
| 7 | Click the Regex toggle to turn it off | Within 30 s the status line reads exactly `No matches`. The same characters are a literal search and find nothing. |
| 8 | Click the Regex toggle to turn it on again | Within 30 s the status line reads `Match n of 240` again. |
| 9 | Press Escape | The Find bar closes. |
| 10 | In the sidebar, click the row `note.txt` (`aside [role="treeitem"][data-vr-tree-path]` ending `/docs/note.txt`) | Tab `note.txt` opens and its plain-text source editor shows the three lines "alpha 101 beta", "alpha 202 beta" and "alpha 303 beta". |
| 11 | Press Cmd+F. Click the Regex toggle until it is on. Type `alpha [0-9]+ beta` | Within 30 s the status line reads `Match n of 3` for some n. |
| 12 | Click the Regex toggle to turn it off | Within 30 s the status line reads exactly `No matches`. |
| 13 | Press Escape | The Find bar closes. |
| 14 | Look at both tabs (`rows.md` and `note.txt`) | Neither tab shows a dirty dot. |
| 15 | Take the SHA-256 of the scratch copies of `rows.md` and `note.txt` | `rows.md` is 21386 bytes and `note.txt` 45 bytes, each with the SHA-256 above. |

## 2. Cmd+F focuses Find, Enter splits a paragraph quickly, pasted text lands and one Undo removes only it, and nothing is saved
This section replaces the real clipboard. Run it only on a machine nobody is using.

Edit is needed because Enter, typing, paste and undo change the document. Press Edit before step 5 and leave it on. To count paragraphs, use `dom` with `all` on `[data-vr-pane-state="active"] .vr-pm-markdown-doc p`.

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/large.md` | Tab `large.md` is active. |
| 2 | Scroll until the paragraph "Row 0120 holds a sentence long enough ..." is on screen | Within 60 s the paragraph is in the page and visible. |
| 3 | Press Cmd+F, then Escape | The Find bar opens with its query field focused, then closes. |
| 4 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E) | The button reads "Done". |
| 5 | Click the paragraph "Row 0120 " at its vertical middle, 30% of its width from its left edge (at most 200 px in). Click again if no caret appears within 6 s, up to three times. Count the paragraphs | A text caret blinks inside "Row 0120 holds ...". |
| 6 | In one `qa do` list: `key` Enter, then `wait` for `[data-vr-pane-state="active"] .vr-pm-markdown-doc p:nth-of-type(N)`, state `present`, `timeoutMs` 1500, where N is the count from step 5 plus one | The `wait` succeeds: the new paragraph appears within 1.5 s. The paragraph splits at the caret, with the rest of the text in the new paragraph. The count is exactly one more than in step 5. |
| 7 | Type `NEWLINE-MARK-7731` | Within 10 s the text appears in the new paragraph, and the `large.md` tab shows a dirty dot. |
| 8 | Press Cmd+F. Type `PASTE-SRC-5519` into the Find text field | Within 5 s the field's `value` is exactly `PASTE-SRC-5519` and `dom` shows it `focused`. |
| 9 | Press Cmd+A (select all in the field), then Cmd+C (copy) | The field text is selected, then copied. |
| 10 | Press Escape | The Find bar closes. |
| 11 | Click the paragraph "Row 0120 " as in step 5, up to three times. Count the paragraphs | A caret blinks inside the paragraph. |
| 12 | Press Cmd+V | Within 5 s `PASTE-SRC-5519` appears at the caret in the document. |
| 13 | Press Cmd+Z once. Count the paragraphs | Within 5 s `PASTE-SRC-5519` is gone from the document. `NEWLINE-MARK-7731` and the split from step 6 are still there. The paragraph count equals the count in step 11. |
| 14 | Do not press Cmd+S. Take the SHA-256 of the scratch copy of `large.md` | It is 21386 bytes with the SHA-256 above. It does not contain `NEWLINE-MARK-7731` or `PASTE-SRC-5519`. |

## 3. Outline button of the Markdown source drawer overlaps nothing at window widths down to 700 px
The window width is the width of the box of `html`. The overlap check: read with `dom` and `all` the boxes of `button`, `.cm-line` and `.cm-scroller`. The "Jump to heading" button's left edge is 0 or more and its right edge is no more than the window width. It overlaps no other button and no source line whose box has a width and height above 0. A source line counts only for the part inside its `.cm-scroller`. Buttons that contain the outline button, or sit inside it, do not count. An overlap is more than 1 px both across and down.

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/outline.md` | Tab `outline.md` is active. |
| 2 | Click the Source button (`button[aria-label="Show raw Markdown source"]`, the "Source" segment in the bottom bar). If nothing opens within 8 s, click again, three clicks at most | The raw Markdown source drawer opens. Its toolbar shows the outline button "Jump to heading" (`button[aria-label="Jump to heading"]`). |
| 3 | Read the box of the outline button | Within 20 s the "Jump to heading" button is shown, with a width and height above 0. |
| 4 | `set_viewport` 1200 x 900. Wait, 10 s at most, until the window width is 1202 or less. Run the overlap check | The overlap check passes. |
| 5 | The same at 900 x 900 (width 902 or less) | The overlap check passes. |
| 6 | The same at 700 x 900 (width 702 or less) | The overlap check passes. |
| 7 | The same at 560 x 900, then 480 x 900. If the window is still more than 2 px wider than the target after 10 s, stop there and note its width | Each reached width passes the overlap check. The narrowest width reached is 700 px or less. A window that cannot reach 700 px or less fails this journey. |

## 4. Cmd+W on the active tab activates the most recently used tab, not the tab beside it
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md` | Tab `a.md` is active and shows "Tab a". |
| 2 | In the sidebar, click the row `b.md` (path ending `/docs/b.md`) | Tab `b.md` opens and is active. |
| 3 | In the sidebar, click the row `c.md` (path ending `/docs/c.md`) | Tab `c.md` opens and is active. The strip order is a, b, c. |
| 4 | Click the `b.md` tab, then the `c.md` tab, then the `a.md` tab, then the `b.md` tab. Use the tab strip (`[role="tablist"] [data-vr-tab-path]`) | Each click activates its tab. After the last click tab `b.md` is active. |
| 5 | Press Cmd+W | Tab `b.md` closes. |
| 6 | Look at the tab strip and the active tab | Within 10 s tab `b.md` is gone and tab `a.md` is the active tab. Tab `c.md` is still open but not active. |

## Also check by eye

- After Escape closes the Find bar, focus returns to the document.
