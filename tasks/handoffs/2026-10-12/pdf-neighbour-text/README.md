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
