# PDF text edit saves to the file
Covers: none · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: a copy of `proof-text-50page.pdf`, taken from the tracked fixture `src-tauri/qa-e2e/fixtures/proof-text-50page.pdf` (9647 bytes, 50 pages, 612 x 792 pt; source `src-tauri/qa-e2e/tests/pdf_edit.rs:158`). Page 1 text: `Page 1: external link below` (24 pt, top line), `Visit example.com` (18 pt), `Go to page 2` (18 pt). Page 2: `Page 2: internal link target`. Pages 3 to 50 have no text. Precondition: page 1 is unrotated (source `pdf_edit.rs:170`). Use a scratch copy, never the original.

## 1. PDF text edit saves through the real engine
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `proof-text-50page.pdf` into a scratch folder. Record its SHA-256. Open the copy with File > Open. | The tab `proof-text-50page.pdf` is selected. Page 1 shows `Page 1: external link below` at the top, with `Visit example.com` and `Go to page 2` under it. The title bar shows `Saved` (no changes). |
| 2 | Press Edit (`[data-vr-edit-toggle]`; Cmd+E on Mac, Ctrl+E on Windows), then the text tool (`[aria-label="Edit PDF text"]`). | The button reads `Done`; the text tool is shown as pressed. |
| 3 | Click the text `Page 1: external link below` on page 1. | An inline editor opens on that line (`[data-pdf-inline-text-editor]`, `data-draft-kind="sourceEdit"`). Its text is exactly `Page 1: external link below`. If no editor opens, press Esc and click the next line of text (the journey tries up to six lines, top line first). |
| 4 | Select all the editor's text, then type `Page 1: xternale link below`. | The editor shows `Page 1: xternale link below`. If the app refuses this text, press Esc and repeat step 3, then type `Page 1: externa link below`; if refused again, type `Page 1: extern link below`. The first text the app accepts is the one used in the later steps. |
| 5 | Press Enter. | The editor closes. The active tab shows the unsaved-changes dot (`[data-vr-tab-dirty-indicator]`). The title bar shows `Save` (`[data-vr-doc-status-bar]`), not `Saved`. |
| 6 | Click an empty spot in the lower half of page 1, well away from the text. | An add-text editor opens (`[data-pdf-inline-text-editor]`, `data-draft-kind="addText"`). If none opens, click another empty spot. |
| 7 | Type `QA ADDED TEXT`, then press Enter. | `QA ADDED TEXT` appears on page 1 and the editor closes. |
| 8 | Press Cmd+S (Ctrl+S on Windows). Wait up to 90 s. | The file changes on disk: its SHA-256 differs from step 1. The title bar shows `Saved` and the tab's unsaved-changes dot is gone (within 60 s). |
| 9 | Look at the first bytes of the saved file. | The file begins with `%PDF`. |
| 10 | Close the tab, reopen the saved file with File > Open, and read page 1. | Page 1 shows `QA ADDED TEXT` and `Page 1: xternale link below` (or the variant accepted in step 4). It does not show `Page 1: external link below`. Source: `pdf_edit.rs:352-359`. |

## 2. A PDF from a design program keeps its look, and a letter its font lacks is refused
Sample: a copy of the IRS form W-9 (`irs-w9.pdf`, March 2024). Its bold heading font holds only the letters the form uses, so there is no `P`.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the copy, press `Edit`, choose `Edit PDF text`, and click `Request for Taxpayer` | The words stay visible in the edit box at the size they have on the page |
| 2 | Replace them with `Request for Payer` and press Enter | A message says the font inside this PDF does not have `'P'`. The page shows `Request for Taxpayer` and the file is not marked as changed |
| 3 | Click the heading again, replace it with `Request for a taxpayer`, press Enter and save | The page and the saved file show the new words. No letter is an empty box |
| 4 | Click a paragraph line that reaches the right margin, add ten words and press Enter | A message says the new text is too long. The line is as it was |
| 5 | Open `fed-annual.pdf`, page 7, and click the large heading `Overview` | Either it can be edited, or a message says this text can’t be edited. An empty text box never opens on top of it |

**Not observable from outside**
- Engine planning of the replacement variants and the clearance margin for the empty point: `pdf_edit.rs:105-144`, `168-195` (the tester picks the variant and spot by trying them; the engine verdict shows as accept or refuse).
- Exact island parse of the saved page (`pdf_edit.rs:354-359`): checked as visible text in step 10 only.
- SHA-256 values kept in the evidence folder (`pdf_edit.rs:8`, `166`, `335`, `353`): the tester hashes the files directly.
- Scenario notes (`pdf_edit.rs:289`, `314`, `356`) and the optional audit screenshots (`pdf_edit.rs:345-349`).
- Diagnostic switches, not part of the journey: `VIEWRIGHT_QA_SUBDIR` (`pdf_edit.rs:161`), `VIEWRIGHT_QA_OPEN_MD` (`pdf_edit.rs:200-203`), `VIEWRIGHT_QA_NO_OPEN` (`pdf_edit.rs:198`), `VIEWRIGHT_QA_TRACE` (`pdf_edit.rs:209-232`).
