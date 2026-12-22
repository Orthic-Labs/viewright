# rightkit-pdf: a changed-font replacement alters neighbouring islands' text

Found by the ViewRight corpus probe (`tasks/handoffs/2026-10-11/pdf-021-probe`) on rightkit-pdf 0.2.1 from snapshot c9f222a1 (2026-10-12). Also present on published 0.2.0. One run in 449 changed-font replacements.

- File: ViewRight `.qa-corpus/fed-annual.pdf`, page 7. `fed-annual-p7.pdf` here is that page alone (written by pypdf; resources are the original objects).
- Edit: replace island 5, "figure 1.1", with "iguref 1.1" using a different font (the probe's changed-font case).
- Result: the save succeeds and the replacement reads back, but the text of the neighbouring islands changes: island 4, "central bank of the United States (see ", and island 6, "), categorized in the five key functional areas:".
- Page content: every run is its own `BT /F0 99.7795 Tf 0 0 Td (...) Tj ET` group positioned by a `cm` outside the text object. Island 4 is operator 134, island 5 is operator 149, island 6 starts at operator 160 (`operators-120-175.txt`, decoded operator list; `fed-annual-p7-content.txt` is the whole decoded page content, 11,992 bytes).
- The three islands share font `/F0` (FKGYHR+FranklinGothicLTPro-Bk, a subset with a custom encoding), which is the likely link: the neighbours' bytes are unchanged but decode differently after the edit.

Not checked: which bytes of the saved file differ for islands 4 and 6, and whether the visible glyphs change or only the extracted text.

## Render comparison (added 2026-10-12 05:10): the visible page is wrong, not only the extracted text

Files: `p7-before.pdf`, `p7-after-0.2.1.pdf` (page 7 alone, before and after replacing island 5 with "iguref 1.1" in another font, saved by rightkit-pdf 0.2.1 from snapshot c9f222a1), `p7-before.png`, `p7-after-0.2.1.png` (rendered by macOS `sips`, compared at 2550 x 3300, stored at half size), `font-resources-before-after.json`.

1. Neighbours: the visible glyphs of islands 4 and 6 do NOT change. On the edited line the only pixels that differ are inside island 5's own box (x 1077 to 1260 of 2550). Only their extracted text changes.
2. The replacement itself is drawn in the wrong place at the wrong size. Island 5's original position is left blank, and "iguref 1.1" appears about ten times too large across the bottom-left of the page (differing pixels from x 11 to 1831, y 2990 to 3300 of 3300).
3. Cause, from the saved page: `/Contents` goes from 1 entry to 4: `q`, the original stream, `Q`, then a new stream:
   `q BT /VREdit1 99.7795 Tf 0 Tr 0 Tc 0 Tw 100 Tz 0 Ts 0.0292 0.3358 0.6935 rg 1 0 0 1 0 0 Tm <...> Tj ET Q`
   The original stream begins `0.1 0 0 0.1 0 0 cm` and `1 0 0 1 0 7920 cm`, and places each run with its own `cm` before `BT ... 0 0 Td`. The new stream sits outside that `q ... Q`, so it has none of those matrices: its text matrix is the identity at the origin and its size is the raw 99.7795 that the original scales by 0.1. The run's position lived in the `cm`, which the new text does not carry.
4. Fonts: `/F0`, `/F1`, `/F2` are identical objects before and after (same references, same `/ToUnicode`). One font is added, `/VREdit1` (SourceSerif4, Type0, Identity-H, its own `/ToUnicode`). Nothing shared is rewritten or re-encoded.
5. Same-font replacement of the same island renders correctly (only island 5's box differs). Published 0.2.0 has the same misplacement for the changed-font case.

Reach: any page whose producer positions text with `cm` outside the text object instead of `Tm`/`Td`. The corpus probe did not catch it because it compares the engine's own reported geometry, not rendered pixels. Not checked: how many corpus files use this layout.

## Corpus count by rendered pixels (added 2026-10-12 06:05), rightkit-pdf 0.2.1 from snapshot c9f222a1

`probe2-with-render-cases.rs.txt` keeps every changed-font output (and the first same-font output per page as a control); `render_check.py` renders the page before and after with macOS `sips` at 2200 px height and counts differing pixels inside the original island's box (expanded by a margin) and outside it. Full list of cases that are not "ok": `render-check-c9f222a1.json`.

| Kind | Cases | Landed in place, nothing else changed | Changed pixels elsewhere on the page ("misplaced") | Nothing drawn in place, nothing elsewhere ("vanished") | Not measured |
|---|---|---|---|---|---|
| Changed font | 407 | 367 | 24 | 1 | 15 |
| Same font (control) | 148 | 141 | 0 | 0 | 7 |

Misplaced by file: ecb-annual.pdf 19 of 22, apple-env.pdf 2, attention.pdf 2, fed-annual.pdf 1. Vanished: apple-env.pdf 1. Affected files: 4 of 25.

Not measured (22): all on irs-p17.pdf, where the script's box conversion gives an empty box (the page box does not start where the script assumes); a script limit, not an engine result.

Caution: "misplaced" means more than 150 differing pixels outside the expanded box. Only the fed-annual case was inspected by eye. The others may include replacements that are in place but wider than the margin allows; they need the same look before being counted as the same defect.

## Baseline for the island-merge change: two same-line edits in one batch (added 2026-10-12 06:45), snapshot c9f222a1

ViewRight sends every pending edit of a document in one compose call, each located in the same pristine inspection. The probe now runs, once per corpus file, a batch of two same-font replacements on two islands of one text line (smallest gap). On c9f222a1: 20 of 25 files have such a pair; in all 20 the batch composes and saves, both replacement texts read back (as two islands, none merged), and no other island's text changes. 5 files have no same-line pair on the tested pages. Lines: `batch-same-line-c9f222a1.txt`. The same check is rerun on the next snapshot, where a merge into one island is expected and accepted, and a failed compose or a missing replacement is not.

## Early consumer check of the fix: RightKit main 894226f0 (added 2026-10-12 07:55)

A committed copy of main's `rightkit-pdf` and `rightkit-fs` (git archive, in ViewRight's ignored `tmp/`, nothing adopted) run through the same probe, pixel check and batch case.

| Check | Snapshot c9f222a1 | Main 894226f0 |
|---|---|---|
| Changed-font replacements drawn somewhere other than the original text | 24 of 407 | 0 of 424 |
| Changed-font replacements with nothing drawn anywhere | 1 | 0 |
| Changed-font replacements in place, nothing else changed | 367 | 409 (15 on irs-p17.pdf not measured: script limit) |
| Changed-font replacements that compose | 407 of 449 | 424 of 451 (all 27 refusals are missing_glyph; no text_overflow) |
| Same-font control in place | 141 of 148 measured cases | 139 of 146 (7 on irs-p17.pdf not measured) |
| A replacement that changes a neighbour's extracted text | 1 (fed-annual p7) | 0 |
| Add text | 25 of 25 | 25 of 25 |
| Same-font replacements that compose and read back | 2,862 of 2,864 | 2,827 of 2,830 (3 malformed_content) |
| File mode kept at 0600 | 3,294 saves | 3,276 saves |
| Two same-line edits in one batch | 20 of 20 pairs compose, both read back | 19 of 19 pairs compose, both read back, none merged |

The island count changed (2,864 to 2,830 same-font targets; one file fewer with a same-line pair): the join rule now merges some islands that were separate, as RightKit said it would. The probe's batch cases are not pixel-checked (the script does not handle two boxes yet). Files: `render-check-main-894226f0.json`, `batch-same-line-main-894226f0.txt`.

## Pixel check complete on main 894226f0, and one pre-existing refusal located (added 2026-10-12 08:20)

`render_check.py` now treats islands that lie outside the page box as `offpage` (on irs-p17.pdf these are the Antenna House print slug, drawn at y about 880 to 903 on a 792 pt page: nothing to render) and checks two-box batch cases (ink required in both boxes).

| Kind | Cases | In place, nothing else changed | Misplaced | Vanished | Off page |
|---|---|---|---|---|---|
| Changed font | 424 | 409 | 0 | 0 | 15 |
| Same font | 146 | 139 | 0 | 0 | 7 |
| Two same-line edits in one batch | 19 | 18 | 0 | 0 | 1 |

Every case that can be rendered is in place.

`dump-island.rs` is a reproducer for RightKit gap ledger 219: irs-w9.pdf page 1, "Taxpayer Identification Number (TIN)" refuses a same-font replacement with `MalformedContent` on both c9f222a1 (island 107) and main (island 95): same digest, same locator, so not a regression. Output: `dump-irs-w9-p1-island95-main-894226f0.txt`.
