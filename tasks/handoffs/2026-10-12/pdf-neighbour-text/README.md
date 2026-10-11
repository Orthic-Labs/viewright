# rightkit-pdf: a changed-font replacement alters neighbouring islands' text

Found by the ViewRight corpus probe (`tasks/handoffs/2026-10-11/pdf-021-probe`) on rightkit-pdf 0.2.1 from snapshot c9f222a1 (2026-10-12). Also present on published 0.2.0. One run in 449 changed-font replacements.

- File: ViewRight `.qa-corpus/fed-annual.pdf`, page 7. `fed-annual-p7.pdf` here is that page alone (written by pypdf; resources are the original objects).
- Edit: replace island 5, "figure 1.1", with "iguref 1.1" using a different font (the probe's changed-font case).
- Result: the save succeeds and the replacement reads back, but the text of the neighbouring islands changes: island 4, "central bank of the United States (see ", and island 6, "), categorized in the five key functional areas:".
- Page content: every run is its own `BT /F0 99.7795 Tf 0 0 Td (...) Tj ET` group positioned by a `cm` outside the text object. Island 4 is operator 134, island 5 is operator 149, island 6 starts at operator 160 (`operators-120-175.txt`, decoded operator list; `fed-annual-p7-content.txt` is the whole decoded page content, 11,992 bytes).
- The three islands share font `/F0` (FKGYHR+FranklinGothicLTPro-Bk, a subset with a custom encoding), which is the likely link: the neighbours' bytes are unchanged but decode differently after the edit.

Not checked: which bytes of the saved file differ for islands 4 and 6, and whether the visible glyphs change or only the extracted text.
