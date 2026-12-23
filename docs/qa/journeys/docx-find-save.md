# DOCX find, replace, regex find and Copy as Markdown

Covers: #91, #114, #231, #246 (the DOCX save part) · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.

Sample files, in `docs/qa/fixtures/docx-find-save/`:

| File | Bytes | SHA-256 |
|---|---|---|
| `ledger.docx` | 2700 | `f4113480b30682e6cbb09461429016ff2a6ebfa9deaaaf2085967b522986a6cb` |
| `orders.docx` | 2579 | `92ad8e805386c18df4264e2a615e36fe4ed4caf138ef18ff26f2a08f556358c7` |
| `report.docx` | 2750 | `143944c1525b5e332d89c88feb024a64c2ee3675841adc9d100613ee3751e395` |
| `01-plain-paragraphs.docx` (no lists) | 5688 | `5091f9e1bc256e49cf19229af772e8c334901db6122745a3cc654e2da80cab0d` |
| `09-nested-lists.docx` (has lists) | 7198 | `482810157877558c4824905bb2a90ba7dafb3f872f3d62baec621acc1582eba0` |

The first three are Letter-size packages (12240 × 15840 twips, margins 1440 on all sides, header and footer 708), written as ZIPs with stored entries, in this order: `[Content_Types].xml`, `_rels/.rels`, `word/_rels/document.xml.rels`, `word/styles.xml` (styles `Normal` and `Heading1`), `word/document.xml`.

- `ledger.docx`: Heading 1 `Ledger Summary`; `Alpha invoice line one. Alpha total due.`; `Beta section cites Alpha again.`
- `orders.docx`: `Order Ref-1001 shipped.`; `Orders Ref-1002 and Ref-1003 followed.`
- `report.docx`: Heading 1 `Quarterly Report`; a bold run `Total due` then a plain run ` 4200 units` (leading space); `Plain body text for the copy check.`

Every journey starts this way. Copy the sample into the scratch folder's `docs` folder and record its SHA-256. Set the window to 1440 × 900 (`set_viewport`). Open the copy with `right-ctl viewright open <absolute path>`. If the terms are shown (`.rk-legal-gate`), click `.rk-legal-gate input[type="radio"][value="individual"]`, click `.rk-legal-gate input[type="checkbox"]`, then click `.rk-legal-gate__agree:enabled`; the radio and checkbox read checked, `[data-vr-content-plane]` shows and the gate is gone.

In the tables, "no error" means no `[role="alert"]` and no crashed-view card. "Pages" means the text of `[data-vr-pane-state="active"] .paged-editor__pages`. "Selected tab" is `[data-vr-tab-path][aria-selected="true"]`; read `\` in its path as `/`.

## Typing in a file that opened for reading
| Step | Do | Expected |
|---|---|---|
| 1 | Open `ledger.docx`. Press `Edit`. Click inside the first line and type `ZQ` | `ZQ` shows at the cursor and the tab is marked as changed |
| 2 | Press `Cmd+S` or `Ctrl+S`, then `Done`, and type again | The file holds `ZQ`. After `Done` nothing is typed |

## 1. DOCX find, replace and replace all on the paged surface, saved and reopened with the change

Use a fresh copy of `ledger.docx`.

| Step | Do | Expected |
|---|---|---|
| 1 | Open the copy. | Within 90 seconds the selected tab ends `/docs/ledger.docx`. |
| 2 | `wait` for `[data-vr-pane-state="active"] .paged-editor__pages .layout-page`, then read the pages. | The page is laid out within 90 seconds. Within 60 more seconds the pages contain `Alpha invoice line one`. |
| 3 | Press `Cmd+F` or `Ctrl+F`. | The find bar opens (`[role="search"][aria-label="Find in document"]`). |
| 4 | Click `[aria-label="Find text"]` and type `Alpha`. | Within 30 seconds the find status (`[role="search"][aria-label="Find in document"] [role="status"]`) reads exactly `Match 1 of 3`. |
| 5 | `dom` with `all` and `styles`: `[data-vr-pane-state="active"] .paged-editor__decoration-overlay .vr-docx-search-active, [data-vr-pane-state="active"] .paged-editor__decoration-overlay .vr-docx-search-match`. | Within 30 seconds there are exactly 3 highlights. Exactly one has class `vr-docx-search-active`; its width and height are above 0 and its background colour is not transparent. |
| 6 | Click `button[aria-label="Next match"]`. | The find status reads exactly `Match 2 of 3`. |
| 7 | If the Edit toggle (`[data-vr-edit-toggle]`) reads Edit, press it (Cmd+E or Ctrl+E). Then click `button[title="Show replace field"]`. | The toggle reads Done. The replace row (`[data-vr-find-replace-row]`) shows. |
| 8 | Click `[aria-label="Replace with"]` and type `Gamma`. | The field reads `Gamma`. |
| 9 | Click `button[title="Replace current match"]`. Count the words in the pages. | `Alpha` occurs 2 times and `Gamma` once. Only the active match changed. |
| 10 | Click `button[title="Replace all matches"]`. Count again. | `Alpha` occurs 0 times, `Gamma` 3 times, and the find status reads exactly `No matches`. |
| 11 | Click `button[title="Close find"]`. | The find bar is gone. |
| 12 | Check for errors. | No error. |
| 13 | Press `Cmd+S` or `Ctrl+S`. Read the file from disk. | Within 90 seconds the file differs from the original, starts with the bytes `50 4B 03 04` and contains the end record `50 4B 05 06`. |
| 14 | Look at the selected tab. | Within 30 seconds it has no dirty dot (`[data-vr-tab-dirty-indicator]`). |
| 15 | List the `docs` folder, hidden files included (`ls -la`). | No name contains `.rktmp-` or ends `.tmp`. |
| 16 | Check for errors. | No error. |
| 17 | Press `Cmd+W` or `Ctrl+W`. | Within 30 seconds no tab path ends `/docs/ledger.docx`. |
| 18 | Click the `ledger.docx` row in the sidebar (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/ledger.docx`). | Its tab is selected. Within 90 seconds `.layout-page` is there again. |
| 19 | Read the pages. | Within 60 seconds they contain `Gamma invoice line one. Gamma total due.` |
| 20 | Read the pages again. | `Alpha` appears nowhere. They contain `Ledger Summary`, `Gamma invoice line one. Gamma total due.` and `Beta section cites Gamma again.` |
| 21 | Check for errors. | No error. |

## 2. DOCX regex find on the paged surface: the pattern matches with Regex on, not with it off, and an invalid pattern is reported

Use a copy of `orders.docx`.

| Step | Do | Expected |
|---|---|---|
| 1 | Open the copy. | Within 90 seconds the selected tab ends `/docs/orders.docx`. |
| 2 | Read the pages. | Within 90 seconds they contain `Order Ref-1001 shipped.` |
| 3 | Press `Cmd+F` or `Ctrl+F`. | The find bar opens (`[role="search"][aria-label="Find in document"]`). |
| 4 | Click `[aria-label="Find text"]` and type `Ref-[0-9]+`. Leave Regex off. | Within 30 seconds the find status (`[role="search"][aria-label="Find in document"] [role="status"]`) reads exactly `No matches`. |
| 5 | Click `button[aria-label="Regex"]`. | The button has `aria-pressed="true"`. |
| 6 | Read the find status. | Within 30 seconds it reads exactly `Match 1 of 3`. |
| 7 | `dom` with `all` and `styles`: `[data-vr-pane-state="active"] .paged-editor__decoration-overlay .vr-docx-search-active, [data-vr-pane-state="active"] .paged-editor__decoration-overlay .vr-docx-search-match`. | Within 30 seconds there are exactly 3 highlights. Exactly one has class `vr-docx-search-active`; its width and height are above 0 and its background colour is not transparent. |
| 8 | Click the `Find text` field, select all (`cmd+a` or `ctrl+a`) and type `(Ref`. | Within 30 seconds the find status reads exactly `Invalid regular expression`. |
| 9 | Record the SHA-256 of the copy again. | It is unchanged. Finding did not change the file. |
| 10 | Check for errors. | No error. |

## 3. DOCX Copy as Markdown from the command palette puts the Markdown on the clipboard (run only by name)

This journey replaces the real clipboard. Run it only when asked for by name, on a machine nobody is using. The control door cannot reach the clipboard: set and read it outside the app.

| Step | Do | Expected |
|---|---|---|
| 1 | Put `VRQA-clipboard-sentinel-7c1e` on the clipboard (`pbcopy` on Mac, `clip` on Windows). | The command succeeds. |
| 2 | Open a copy of `report.docx`. | Within 90 seconds the selected tab ends `/docs/report.docx`. |
| 3 | Read the pages. | Within 90 seconds they contain `Plain body text for the copy check.` |
| 4 | Press `Cmd+Shift+P` or `Ctrl+Shift+P`. | The command palette opens (`[role="dialog"][aria-label="Command palette"]`). |
| 5 | Click `[role="combobox"][aria-label="Search files and commands"]` and type `Copy as Markdown`. | Within 20 seconds the option `[role="option"][data-command="cmd:copy-as-markdown"]` is listed. |
| 6 | Click that option. | The page shows `Markdown copied`. |
| 7 | Read the clipboard (`pbpaste` on Mac, `Get-Clipboard` on Windows). | Within 30 seconds it contains `# Quarterly Report`. |
| 8 | Read the clipboard text. | It contains `# Quarterly Report`, `**Total due** 4200 units` and `Plain body text for the copy check.` |
| 9 | Search the same text for `<w:`. | There is none. |
| 10 | Check for errors. | No error. |

## Journey 4 · type, suggest and start lists
Sample files: copies of `01-plain-paragraphs.docx` and `09-nested-lists.docx`.
| Step | Do | Expected |
|---|---|---|
| 1 | Open the first copy. It opens for reading. Press `Edit`, click in the first paragraph and type `ZQ` | `ZQ` appears where the text cursor is |
| 2 | Undo, then redo | `ZQ` goes and comes back |
| 3 | Press `Bulleted list`, then click the last paragraph and press `Numbered list` | The first paragraph has a bullet and the last a number |
| 4 | Save, and open the file in Word or Pages | The same bullet and number show there |
| 5 | Open the second copy, press `Edit`, click a paragraph outside its lists, press `Numbered list` and save | The paragraph is numbered from 1. The lists that were in the file look the same as before |
| 6 | Press `Suggest`, type a word and save | The word is saved as a tracked insertion |

## Also check by eye

- After each save the title bar shows `Saved`.
- The saved `ledger.docx` is a whole ZIP: it starts with `PK` 0x03 0x04 and has an end-of-central-directory record (`PK` 0x05 0x06).
- Typing shows the dirty dot on the tab.

## Not observable from outside

- The saved DOCX is checked by reopening it in ViewRight. Opening it in Microsoft Word (#231) is a separate manual check and is not part of journeys 1 to 3.
