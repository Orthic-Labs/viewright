# DOCX find, replace, regex find and Copy as Markdown

Covers: #91, #114, #231, #246 (the DOCX save part) · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.

Sample files (all three are generated ZIP packages; nothing is built by hand, the tester creates them from this description or copies them from a test folder):

- `docs/ledger.docx` (source: `src-tauri/qa-e2e/tests/docx_find_save.rs:217-228` for the body, `:189-215` for the package, `:455-456` for the file). A Letter-size document (12240 × 15840 twips, margins 1440 on all sides, header and footer 708) with one page. Parts: `[Content_Types].xml`, `_rels/.rels`, `word/_rels/document.xml.rels`, `word/styles.xml` (styles `Normal` and `Heading1`), `word/document.xml`. The body is three paragraphs:
  1. Heading 1: `Ledger Summary`
  2. Normal: `Alpha invoice line one. Alpha total due.`
  3. Normal: `Beta section cites Alpha again.`
- `docs/orders.docx` (source `:230-240`, `:642`). The same package layout, one page. The body is two paragraphs:
  1. `Order Ref-1001 shipped.`
  2. `Orders Ref-1002 and Ref-1003 followed.`
- `docs/report.docx` (source `:242-256`, `:728-729`). The same package layout, one page. The body is three paragraphs:
  1. Heading 1: `Quarterly Report`
  2. Normal: a bold run `Total due`, then a plain run ` 4200 units` (leading space).
  3. Normal: `Plain body text for the copy check.`

The package byte sizes are not measured.

## Typing in a file that opened for reading
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/ledger.docx`. Press `Edit`. Click inside the first line and type `ZQ` | `ZQ` shows at the cursor and the tab is marked as changed |
| 2 | Press `Cmd+S` or `Ctrl+S`, then `Done`, and type again | The file holds `ZQ`. After `Done` nothing is typed |

## 1. DOCX find, replace and replace all on the paged surface, saved and reopened with the change

| Step | Do | Expected |
|---|---|---|
| 0 | Put `docs/ledger.docx` in a test folder's `docs` folder. Start ViewRight and open it with File > Open. | The window shows. (`docx_find_save.rs:451-458`) |
| 1 | If the legal gate appears: choose Individual (`.rk-legal-gate input[type="radio"][value="individual"]`), tick the checkbox (`.rk-legal-gate input[type="checkbox"]`), press `.rk-legal-gate__agree`. | The workspace shows. (`common/mod.rs:103-138`) |
| 2 | Look at the tab strip (`[role="tablist"] [data-vr-tab-path]`). | The `ledger.docx` tab is selected (path ends `/docs/ledger.docx`). (`docx_find_save.rs:459-463`) |
| 3 | Wait for the pages to lay out and the paragraph text to show. The painted pages are `[data-vr-pane-state="active"] .paged-editor__pages`. | The page shows `Alpha invoice line one. Alpha total due.` (`docx_find_save.rs:464-482`) |
| 4 | Press `Cmd+F` on Mac or `Ctrl+F` on Windows. | The find bar opens: a region labelled `Find in document` (`[role="search"][aria-label="Find in document"]`). (`docx_find_save.rs:484-486`) |
| 5 | Click the `Find text` field (`[aria-label="Find text"]`), then type `Alpha`. | The find status (`[role="status"]` inside the find bar) reads exactly `Match 1 of 3`. (`docx_find_save.rs:487-488`) |
| 6 | Look at the page. | Three highlights are painted on the page, one on each `Alpha`, and one of them is the active match. (`docx_find_save.rs:489-496`, see "Not observable" for the class names) |
| 7 | Click `Next match` (`button[aria-label="Next match"]`). | The find status reads exactly `Match 2 of 3`. The active match moves to the second `Alpha`. (`docx_find_save.rs:498-505`) |
| 8 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows): the replace row is an editing control. Then click `Show replace field` (`button[title="Show replace field"]`). | The replace row appears (`[data-vr-find-replace-row]`) with the field `Replace with` (`[aria-label="Replace with"]`). The Edit button reads Done. (`docx_find_save.rs:507-514`) |
| 9 | Click `Replace with` and type `Gamma`. | The field reads `Gamma`. (`docx_find_save.rs:515`) |
| 10 | Click `Replace current match` (`button[title="Replace current match"]`). | The page reads `Alpha invoice line one. Gamma total due.` and `Alpha` appears twice on the page (line one and the Beta paragraph) while `Gamma` appears once. Only the active match changed. (`docx_find_save.rs:516-526`, counts `Alpha` = 2 and `Gamma` = 1) |
| 11 | Click `Replace all matches` (`button[title="Replace all matches"]`). | `Alpha` appears 0 times on the page, `Gamma` appears 3 times, and the find status reads exactly `No matches`. (`docx_find_save.rs:528-539`) |
| 12 | Click `Close find` (`button[title="Close find"]`). | The find bar is hidden. (`docx_find_save.rs:540-546`) |
| 13 | Check for error messages. | No error toast (`[role="alert"]`) and no crashed-view card appears. (`docx_find_save.rs:547`) |
| 14 | Press Save: Cmd+S on Mac, Ctrl+S on Windows. Then read `docs/ledger.docx` on disk (a ZIP package). | Within 90 seconds the file changes. It starts with `PK` 0x03 0x04, contains an end-of-central-directory record (`PK` 0x05 0x06), and is not byte-identical to the original. (`docx_find_save.rs:551-553`, `:338-368`) |
| 15 | Check the tab and title bar. | The dirty dot is gone (`[data-vr-tab-dirty-indicator]` absent) and the title bar shows `Saved`. (`docx_find_save.rs:554-561`) |
| 16 | List the `docs` folder including hidden files (for example `ls -la docs`). | No file whose name contains `.rktmp-` or ends in `.tmp` is present beside the saved `ledger.docx`. (`docx_find_save.rs:370-393`, `:562`) |
| 17 | Check for error messages. | No error toast or crashed-view card appears. (`docx_find_save.rs:563`) |
| 18 | Press Close: Cmd+W on Mac, Ctrl+W on Windows. | The `ledger.docx` tab is gone from the tab strip. (`docx_find_save.rs:566-575`) |
| 19 | Click the `ledger.docx` row in the sidebar (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/ledger.docx`). | The paged editor shows its page again. (`docx_find_save.rs:576-587`) |
| 20 | Read the page text. | The page shows `Gamma invoice line one. Gamma total due.` (`docx_find_save.rs:588-595`) |
| 21 | Read the whole page. | `Alpha` does not appear anywhere on the page. The page still shows `Ledger Summary`, `Gamma invoice line one. Gamma total due.` and `Beta section cites Gamma again.`. (`docx_find_save.rs:596-617`) |
| 22 | Check for error messages. | No error toast or crashed-view card appears. (`docx_find_save.rs:618`) |

## 2. DOCX regex find on the paged surface: the pattern matches with Regex on, not with it off, and an invalid pattern is reported

| Step | Do | Expected |
|---|---|---|
| 0 | Put `docs/orders.docx` in a test folder's `docs` folder. Start ViewRight and open it with File > Open. Complete the legal gate if it appears (as in journey 1, steps 1). | The `orders.docx` tab is selected. (`docx_find_save.rs:645-650`) |
| 1 | Wait until the page shows `Order Ref-1001 shipped.` | The text is painted on the page. (`docx_find_save.rs:651-658`) |
| 2 | Press `Cmd+F` (Mac) or `Ctrl+F` (Windows). | The find bar opens (`[role="search"][aria-label="Find in document"]`). (`docx_find_save.rs:660-661`) |
| 3 | Click `Find text` (`[aria-label="Find text"]`) and type `Ref-[0-9]+`. Leave the `Regex` button off. | The find status reads exactly `No matches`. The pattern is searched literally, so it matches nothing. (`docx_find_save.rs:662-665`) |
| 4 | Click `Regex` (`button[aria-label="Regex"]`). | The `Regex` button reads pressed (`aria-pressed="true"`). (`docx_find_save.rs:668-674`) |
| 5 | Look at the find status and the page. | The find status reads exactly `Match 1 of 3`. Three highlights are painted on the page, one on each of `Ref-1001`, `Ref-1002` and `Ref-1003`, and one of them is the active match. (`docx_find_save.rs:675-683`) |
| 6 | Click into the `Find text` field, select the pattern, and type `(Ref`. | The field shows an `Invalid` marker and the find status reads exactly `Invalid regular expression`. It is reported, not shown as `No matches`. (`docx_find_save.rs:686-694`) |
| 7 | Read `docs/orders.docx` on disk (checksum, for example `shasum -a 256 docs/orders.docx`) and compare it with the checksum before you started. | The checksum is unchanged. Finding did not change the file. (`docx_find_save.rs:696-706`) |
| 8 | Check for error messages. | No error toast or crashed-view card appears. (`docx_find_save.rs:707`) |

## 3. DOCX Copy as Markdown from the command palette puts the Markdown on the clipboard (run only by name)

This journey is marked `#[ignore]` in the source (`docx_find_save.rs:840`) and replaces the real clipboard. Run it on a machine nobody is using, and do not run it as part of the default sweep.

| Step | Do | Expected |
|---|---|---|
| 0 | Put some text in the clipboard that is not a Markdown copy. Type `VRQA-clipboard-sentinel-7c1e` into a text editor, select it and copy it (Cmd+C or Ctrl+C). | The clipboard holds `VRQA-clipboard-sentinel-7c1e`. (`docx_find_save.rs:722-724`) |
| 1 | Put `docs/report.docx` in a test folder's `docs` folder. Start ViewRight and open it with File > Open. Complete the legal gate if it appears. | The `report.docx` tab is selected. (`docx_find_save.rs:731-736`) |
| 2 | Wait until the page shows `Plain body text for the copy check.` | The text is painted on the page. (`docx_find_save.rs:737-744`) |
| 3 | Press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows). | The command palette opens (`[role="dialog"][aria-label="Command palette"]`). (`docx_find_save.rs:746-755`) |
| 4 | Click the palette search box (`[role="combobox"][aria-label="Search files and commands"]`) and type `Copy as Markdown`. | The palette lists the option `Copy as Markdown` (`[role="option"][data-command="cmd:copy-as-markdown"]`). (`docx_find_save.rs:756-764`) |
| 5 | Click the `Copy as Markdown` option. | A toast reads `Markdown copied`. (`docx_find_save.rs:766-773`) |
| 6 | Paste the clipboard into a text editor (Cmd+V or Ctrl+V). | Within 30 seconds the pasted text contains the line `# Quarterly Report`. (`docx_find_save.rs:776-795`) |
| 7 | Read the pasted text. | It contains `# Quarterly Report`, `**Total due** 4200 units` (the bold run in Markdown bold), and `Plain body text for the copy check.`. (`docx_find_save.rs:796-810`) |
| 8 | Check the pasted text for package markup. | The text is Markdown, not package XML: it contains no `<w:` tag. (`docx_find_save.rs:811-819`) |
| 9 | Check for error messages. | No error toast appears. (`docx_find_save.rs:820`) |

## Journey 4 · type, suggest and start lists
Sample files: copies of `dogfood-fixtures/docx/corpus/01-plain-paragraphs.docx` (no lists) and `09-nested-lists.docx` (has lists).
| Step | Do | Expected |
|---|---|---|
| 1 | Open the first copy. It opens for reading. Press `Edit`, click in the first paragraph and type `ZQ` | `ZQ` appears where the text cursor is |
| 2 | Undo, then redo | `ZQ` goes and comes back |
| 3 | Press `Bulleted list`, then click the last paragraph and press `Numbered list` | The first paragraph has a bullet and the last a number |
| 4 | Save, and open the file in Word or Pages | The same bullet and number show there |
| 5 | Open the second copy, press `Edit`, click a paragraph outside its lists, press `Numbered list` and save | The paragraph is numbered from 1. The lists that were in the file look the same as before |
| 6 | Press `Suggest`, type a word and save | The word is saved as a tracked insertion |
## Not observable from outside

- `docx_find_save.rs:37-39` · the failure report (tab list, find status text, palette state, alerts) is written by the harness when a step fails. It is not shown in the app.
- `docx_find_save.rs:58-61`, `:82-90` · the counts of `Alpha`, `Gamma` and `Match` are read from the text of the painted pages. The tester counts the visible words on the page, which gives the same result.
- `docx_find_save.rs:92-103`, step 6 of journey 1 and step 5 of journey 2 · the three highlights are checked by their CSS class names (`vr-docx-search-active`, `vr-docx-search-match`) and by a non-transparent background. The tester sees the highlights only. That one of the highlights is the active one is taken from the class name; the visual difference between active and other highlights is not separately checked here.
- `docx_find_save.rs:444-628` · the harness records `saved DOCX <n> bytes` and the reopened page text as a note. The byte count can be read from the file size on disk; the note itself is not shown.
- `docx_find_save.rs:619-622` and `:821` · the harness notes for the clipboard text after the copy and the saved byte count are recorded for the run only.
- `docx_find_save.rs:370-393` · the temporary-file check is done by listing the folder. The tester can do the same listing (step 16 of journey 1).
- `docx_find_save.rs:16-17`, `:396-442` · the harness writes the clipboard sentinel and reads the clipboard with `pbcopy`/`pbpaste` (Mac) or `clip`/`Get-Clipboard` (Windows). The tester does the same with the text editor paste in journey 3.
- `docx_find_save.rs:1-10` · the Word check of #231 (opening the saved file in Microsoft Word) is not part of this journey. The source says it stays a manual check. The saved file is reopened in ViewRight only.
