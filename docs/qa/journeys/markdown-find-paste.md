# Markdown and TXT find, Markdown newline, paste and undo, Cmd+W tab choice, outline button width
Covers: #91, #303, #339, #233 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files:
- `docs/rows.md`: fixture `docs/qa/fixtures/markdown-find-paste/rows.md` (21386 bytes). Heading "Find and paste journey", then 240 paragraphs "Row 0000 holds a sentence long enough to give the editor real text to search and split." to "Row 0239 ...".
- `docs/large.md`: fixture `docs/qa/fixtures/markdown-find-paste/large.md` (21386 bytes, same bytes as `rows.md`).
- `docs/note.txt`: fixture `docs/qa/fixtures/markdown-find-paste/note.txt` (45 bytes): three lines "alpha 101 beta", "alpha 202 beta", "alpha 303 beta".
- `docs/outline.md`: fixture `docs/qa/fixtures/markdown-find-paste/outline.md` (166 bytes): headings "Outline heading one", "Outline heading two", "Outline heading three" with body text.
- `docs/a.md`, `docs/b.md`, `docs/c.md`: fixtures `docs/qa/fixtures/markdown-find-paste/a.md`, `b.md`, `c.md` (22 bytes each): "# Tab a" / "body of a.md" (and b, c).

Keys: Cmd = Cmd on Mac, Ctrl on Windows. Source: `src-tauri/qa-e2e/tests/markdown_find_paste.rs`.

Find bar: press Cmd+F or the Find button in the title bar (`[aria-label="Find in document"]`). The bar is `[role="search"][aria-label="Find in document"]`. Its query field is `[aria-label="Find text"]`, its Regex toggle is `button[aria-label="Regex"]` (`aria-pressed` true or false), its status line is `[role="status"]` in the bar, and its next button is `button[aria-label="Next match"]`.

## 1. Regex find in Markdown and TXT honours the Regex toggle, Enter steps matches, literal mode finds nothing, and no file is written
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/rows.md` with File > Open | Tab `rows.md` is active and its page is shown. |
| 2 | Scroll to the bottom of the page | The paragraph "Row 0239 holds a sentence long enough ..." is visible. |
| 3 | Press Cmd+F | The Find bar opens with the query field focused. |
| 4 | Click the Regex toggle (`button[aria-label="Regex"]`) until it is on (`aria-pressed` true) | The toggle shows as pressed. |
| 5 | Type `Row [0-9]{4} holds` in the Find text field | The status line reads `Match n of 240` for some n (the first match may already be active, so n can be any number from 1 to 240). |
| 6 | Click in the Find text field, then press Enter | The status line reads exactly `Match 2 of 240`. The page scrolls to the second match. |
| 7 | Click the Regex toggle to turn it off | The status line reads exactly `No matches`. The same characters are a literal search and find nothing. |
| 8 | Click the Regex toggle to turn it on again | The status line reads `Match n of 240` again. |
| 9 | Press Escape | The Find bar closes. |
| 10 | In the sidebar, click the row `note.txt` (path ending `/docs/note.txt`) | Tab `note.txt` opens and its plain-text source editor shows the three lines "alpha 101 beta", "alpha 202 beta" and "alpha 303 beta". |
| 11 | Press Cmd+F. Click the Regex toggle until it is on. Type `alpha [0-9]+ beta` | The status line reads `Match n of 3` for some n. |
| 12 | Click the Regex toggle to turn it off | The status line reads exactly `No matches`. |
| 13 | Press Escape | The Find bar closes. |
| 14 | Look at both tabs (`rows.md` and `note.txt`) | Neither tab shows a dirty dot. |
| 15 | Open `docs/rows.md` and `docs/note.txt` outside ViewRight and compare with the fixtures | `rows.md` is byte-identical to `markdown-find-paste/rows.md` (21386 bytes). `note.txt` is byte-identical to `markdown-find-paste/note.txt` (45 bytes). |

## 2. Cmd+F focuses Find, Enter splits a paragraph quickly, pasted text lands and one Undo removes only it, and nothing is saved
Note: the source marks this test `#[ignore]` because it replaces the real clipboard ("run it by name on a machine nobody is using"). Run it only on an idle machine.

Edit is needed for this journey because Enter, typing, paste and undo change the document. Press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows) before step 4 and leave it on.

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/large.md` with File > Open | Tab `large.md` is active. |
| 2 | Scroll until the paragraph "Row 0120 holds a sentence long enough ..." is on screen | The paragraph is visible. |
| 3 | Press Cmd+F, then Escape | The Find bar opens with its query field focused, then closes. Focus returns to the document. |
| 4 | Press Edit (`[data-vr-edit-toggle]`) | The button reads "Done". |
| 5 | Click once in the left third of the paragraph "Row 0120 " (`.vr-pm-markdown-doc p`). Click again if no caret appears, up to three times | A text caret blinks inside "Row 0120 holds ...". |
| 6 | Press Enter | The paragraph splits at the caret into two paragraphs. The new paragraph appears within 1.5 s of Enter, with the rest of the text after the caret in it. Only one paragraph is added. |
| 7 | Type `NEWLINE-MARK-7731` | The text `NEWLINE-MARK-7731` appears in the new paragraph. The `large.md` tab shows a dirty dot. |
| 8 | Press Cmd+F. Type `PASTE-SRC-5519` into the Find text field | The Find text field holds exactly `PASTE-SRC-5519`. Its caret is inside the field. |
| 9 | Press Cmd+A (select all in the field), then Cmd+C (copy) | The field text is selected, then copied. |
| 10 | Press Escape | The Find bar closes. |
| 11 | Click in the left third of the paragraph "Row 0120 " again, up to three times if needed | A caret blinks inside the paragraph. |
| 12 | Press Cmd+V | The text `PASTE-SRC-5519` appears at the caret in the document. |
| 13 | Press Cmd+Z once | `PASTE-SRC-5519` disappears from the document. `NEWLINE-MARK-7731` is still there, and the paragraph split from step 6 is still there. The paragraph count is the same as just before the paste. |
| 14 | Do not press Cmd+S. Open `docs/large.md` outside ViewRight | The file is byte-identical to `markdown-find-paste/large.md` (21386 bytes). It does not contain `NEWLINE-MARK-7731` or `PASTE-SRC-5519`. |

## 3. Outline button of the Markdown source drawer overlaps nothing at window widths down to 700 px
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/outline.md` with File > Open | Tab `outline.md` is active. |
| 2 | Click the Source button (`button[aria-label="Show raw Markdown source"]`, the "Source" segment in the bottom bar) | The raw Markdown source drawer opens. Its toolbar shows the outline button "Jump to heading" (`button[aria-label="Jump to heading"]`). |
| 3 | Look at the outline button and the window | The "Jump to heading" button is visible and fully inside the window. |
| 4 | Resize the window to 1200 px wide (height 900 px) | At 1200 px the "Jump to heading" button does not cover any other button or any visible source line. It is fully inside the window. |
| 5 | Resize the window to 900 px wide | The same check as step 4 passes. |
| 6 | Resize the window to 700 px wide | The same check as step 4 passes. |
| 7 | Resize the window to 560 px wide, then 480 px. If the window will not go that narrow, stop at the narrowest width it reaches | Each reached width passes the same check. The narrowest width reached is 700 px or less. A window that cannot reach 700 px or less fails this journey. |

## 4. Cmd+W on the active tab activates the most recently used tab, not the tab beside it
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md` with File > Open | Tab `a.md` is active and shows "Tab a". |
| 2 | In the sidebar, click the row `b.md` (path ending `/docs/b.md`) | Tab `b.md` opens and is active. |
| 3 | In the sidebar, click the row `c.md` (path ending `/docs/c.md`) | Tab `c.md` opens and is active. The strip order is a, b, c. |
| 4 | Click the `b.md` tab, then the `c.md` tab, then the `a.md` tab, then the `b.md` tab | After the last click tab `b.md` is active. Use the tab strip (`[role="tablist"] [data-vr-tab-path]`). |
| 5 | Press Cmd+W | Tab `b.md` closes. |
| 6 | Look at the tab strip and the active tab | Tab `b.md` is gone. Tab `a.md` is the active tab. Tab `c.md` is still open but not active. |

## Not observable from outside
- Section 1, steps 5 and 8: the source accepts any active match number with the right total, as a regular expression over the status text (`markdown_find_paste.rs:95-101`). The visible status text is the same string.
- Section 2, step 6: the source times the Enter from key press to a new paragraph in the DOM and keeps the 1500 ms budget (`markdown_find_paste.rs:77-78`, `:473-495`). The source prints the elapsed time as a note only. A stopwatch or screen recording gives an approximate time.
- Section 2, step 6 and step 13: the exact paragraph count is read from the DOM (`markdown_find_paste.rs:200-207`, `:472`, `:526`, `:560-569`). A person can see the split and the single extra paragraph, but cannot count 241 paragraphs exactly.
- Section 2, step 8 and step 9: the source checks the Find field's focus and value through `document.activeElement` (`markdown_find_paste.rs:213`, `:514-518`). Only the caret in the field and the visible text are checked here.
- Section 3, steps 4 to 7: the outline button's box is intersected with every visible button and source line (`markdown_find_paste.rs:135-165`). Overlap of 1 px or less is ignored. A person sees a visible overlap or a clear gap, but a 1 px overlap is not measurable by eye.
- Section 3, the source checks that the outline button is inside the viewport horizontally (`markdown_find_paste.rs:162`, `:642`). Visible as the button fully inside the window.
- Section 4: the source reads the tab order and the active tab from the DOM (`markdown_find_paste.rs:699-716`). The visible tab strip shows the same result.
