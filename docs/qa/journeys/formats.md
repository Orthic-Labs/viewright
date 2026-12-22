# Main document formats: open, edit and save

Covers: none · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.

Sample files:
- `docs/qa/fixtures/formats/edit.md`: text, exact bytes in the fixture (source: `src-tauri/qa-e2e/tests/formats.rs:74`)
- `docs/qa/fixtures/formats/note.txt`: text, exact bytes in the fixture (source: `src-tauri/qa-e2e/tests/formats.rs:79`)
- `docs/qa/fixtures/formats/page.html`: text, exact bytes in the fixture (source: `src-tauri/qa-e2e/tests/formats.rs:81`)
- `docs/qa/fixtures/formats/deck.mdx`: text, exact bytes in the fixture (source: `src-tauri/qa-e2e/tests/formats.rs:76`)
- `pic.png`: binary PNG, described under "Sample files for binary sources" below (source: `src-tauri/qa-e2e/tests/formats.rs:201-237`)
- `doc.docx`: binary DOCX, described under "Sample files for binary sources" below (source: `src-tauri/qa-e2e/tests/formats.rs:240-311`)

Sample files for binary sources (the tester creates them, or copies them from the fixtures; nothing is built by hand):
- `docs/pic.png`: an 8 × 8 pixel truecolor PNG (8-bit RGB, no interlace). Pixel at column x, row y is RGB (x × 32, y × 32, 160): red rises left to right, green rises top to bottom, blue is constant 160. It has a visible diagonal gradient, not a blank image. (source: `src-tauri/qa-e2e/tests/formats.rs:202-237`)
- `docs/doc.docx`: a one-paragraph Word package written as a ZIP with uncompressed (stored) entries in this order: `[Content_Types].xml`, `_rels/.rels`, `word/document.xml`. The document has one paragraph whose only text is `Docx hello paragraph`. The page size is 12240 × 15840 twips (US Letter, 8.5 × 11 in). It has one page. The `word/document.xml` body is `<w:p><w:r><w:t>Docx hello paragraph</w:t></w:r></w:p>` with `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr>`. The byte size is not measured. (source: `src-tauri/qa-e2e/tests/formats.rs:240-311`, text at line 66)

## 1. Main document formats open, edit and save in the real app

| Step | Do | Expected |
|---|---|---|
| 0 | Set up a test folder with a `docs` folder in it, with the sample files: `docs/edit.md`, `docs/note.txt`, `docs/pic.png`, `docs/doc.docx`, `docs/page.html`, `docs/deck.mdx`. Start ViewRight and open `docs/edit.md` with File > Open. | The app window shows. (source: `formats.rs:319-332`) |
| 1 | If the legal gate appears: choose the Individual option (`.rk-legal-gate input[type="radio"][value="individual"]`), tick the checkbox (`.rk-legal-gate input[type="checkbox"]`), then press the agree button (`.rk-legal-gate__agree`). | The gate closes and the workspace shows. (source: `common/mod.rs:103-138`) |
| 2 | Look at the tab strip (`[role="tablist"] [data-vr-tab-path]`). | The tab for `edit.md` is selected (`aria-selected="true"`) and ends in `/docs/edit.md`. (`formats.rs:336-337`) |
| 3 | Press the view toggle `button[aria-label="Show raw Markdown source"]` (the Source button in the document bar at the bottom). | The Source button is pressed and the raw source shows `# Title`, `first paragraph`. (`formats.rs:338-346`, the text `first paragraph` must be visible) |
| 4 | Press Edit (`[data-vr-edit-toggle]`, Cmd+E on Mac, Ctrl+E on Windows). | The button reads Done. Editing is on. |
| 5 | Click at the very end of the source text (the empty last line below `first paragraph`) and type `VRQA-markdown-7f3a91`. | The text `VRQA-markdown-7f3a91` shows at the end of the source. The tab shows a dirty dot (`[data-vr-tab-dirty-indicator]`) and the title bar shows a Save button (`.vr-save`, aria-label "Unsaved changes. Save"). (`formats.rs:119-151`) |
| 6 | Press Save: Cmd+S on Mac, Ctrl+S on Windows. Then open `docs/edit.md` in a text editor. | Within 90 seconds the file contains `VRQA-markdown-7f3a91`. Removing that one string leaves the file byte-identical to `# Title`, empty line, `first paragraph`, newline. (`formats.rs:348-353`) |
| 7 | Check the tab and title bar after the save. | The dirty dot is gone (`[data-vr-tab-dirty-indicator]` absent) and the title bar shows `Saved` (`[data-vr-doc-status-bar]`). (`formats.rs:354`) |
| 8 | Check for error messages on screen. | No error toast (`[role="alert"]`) and no crashed-view card appears. (`formats.rs:356`) |
| 9 | Click the `note.txt` row in the sidebar (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/note.txt`). | Its tab is selected and the editor shows `plain note text`. (`formats.rs:361-363`) |
| 10 | Press Edit (`[data-vr-edit-toggle]`). Click at the end of the text and type `VRQA-text-2c8d44`. | The text `VRQA-text-2c8d44` shows in the editor, the tab shows the dirty dot, and the Save button shows. (`formats.rs:364`) |
| 11 | Press Save (Cmd+S or Ctrl+S). Open `docs/note.txt` in a text editor. | Within 90 seconds the file contains `VRQA-text-2c8d44`. Removing that string leaves exactly `plain note text` followed by a newline. (`formats.rs:365-369`) |
| 12 | Check the tab and title bar. | The dirty dot is gone and `Saved` shows. No error message appears. (`formats.rs:370`, `372`) |
| 13 | Click the `pic.png` row in the sidebar. | Its tab is selected, and the picture shows in the viewer as a small 8 × 8 pixel image: a gradient with red increasing left to right, green increasing top to bottom, and a blue tint. The image is decoded, not blank. (`formats.rs:377-380`, selector `[data-vr-pane-state="active"] img.rk-iv-img`) |
| 14 | Check the image size: compare with the sample description above. | The image is 8 × 8 pixels. The source reads `naturalWidth` and `naturalHeight` from the DOM; the tester sees only the rendered picture. (see "Not observable from outside") |
| 15 | Check for error messages. | No error toast or crashed-view card. (`formats.rs:385`) |
| 16 | Click the `doc.docx` row in the sidebar. | Its tab is selected. The paged editor shows a page with the paragraph `Docx hello paragraph`. The page container is `[data-vr-pane-state="active"] .paged-editor__pages`. (`formats.rs:390-394`) |
| 17 | Press Edit. Click at the end of `Docx hello paragraph` on the page and type ` DOCXSAVED` (leading space). | The page shows `Docx hello paragraph DOCXSAVED`. The source's editing surface is `.paged-editor__hidden-pm .ProseMirror[contenteditable="true"]`, which the tester does not see; the tester types on the visible paragraph. The tab shows the dirty dot and the Save button. (`formats.rs:403-416`) |
| 18 | Press Save (Cmd+S or Ctrl+S). Read `docs/doc.docx` from disk. | Within 90 seconds the file changes. It is a valid ZIP package: its first bytes are `PK` 0x03 0x04 and it has an end-of-central-directory record (`PK` 0x05 0x06). It is no longer byte-identical to the generated original. (`formats.rs:417-434`) |
| 19 | Check the tab and title bar. | The dirty dot is gone and `Saved` shows. (`formats.rs:435-436`) |
| 20 | In the saved file (for example `unzip -l docs/doc.docx` or a ZIP reader), list the entries. | The entries `[Content_Types].xml`, `_rels/.rels` and `word/document.xml` all appear by name. (`formats.rs:438-443`) |
| 21 | Check for error messages. | No error toast or crashed-view card. (`formats.rs:437`) |
| 22 | Close the `doc.docx` tab (Cmd+W on Mac, Ctrl+W on Windows). | The `doc.docx` tab is gone from the tab strip. (`formats.rs:445-448`) |
| 23 | Click the `doc.docx` row in the sidebar again. | The paged editor mounts and the paragraph shows `DOCXSAVED` in it. (`formats.rs:449-453`) |
| 24 | Check for error messages. | No error toast or crashed-view card. (`formats.rs:454`) |
| 25 | Click the `page.html` row in the sidebar. | Its tab is selected. A preview frame (titled `Interactive HTML preview` or `HTML preview`) mounts in the active pane. (`formats.rs:458-460`, selector `[data-vr-pane-state="active"] iframe[title="HTML preview"]` or `iframe[title="Interactive HTML preview"]`) |
| 26 | Look at the preview frame. | The page shows a heading `Hello page` and a paragraph `para`. The source records this as evidence only and does not fail on it. (`formats.rs:461-468`) |
| 27 | Check for error messages. | No error toast or crashed-view card. (`formats.rs:469`) |
| 28 | Look at the active pane for a notice. | A status line `Site root not detected — root-relative links may not load.` shows with a `Choose site root…` button (`[data-vr-site-root-notice]`). The folder has no site marker and the page has a link that starts with `/`, so this notice must appear. (`formats.rs:475-476`) |
| 29 | Click the `deck.mdx` row in the sidebar. | Its tab is selected. A preview frame titled `MDX preview` shows the rendered page with the heading `MDX preview heading` and paragraph `mdx body paragraph`. (`formats.rs:479-481`) |
| 30 | Wait 2 seconds and look at the preview. | No MDX error card appears (`[data-vr-mdx-error-card]` absent). (`formats.rs:482-488`) |
| 31 | Check for error messages. | No error toast or crashed-view card. (`formats.rs:489`) |
| 32 | Click the `page.html` row in the sidebar again. | The `page.html` tab is selected. (`formats.rs:490`) |
| 33 | Look at the tab strip. | There are exactly 6 tabs, one for each opened file: `edit.md`, `note.txt`, `pic.png`, `doc.docx`, `page.html`, `deck.mdx`. Each tab path ends with its `/docs/<name>` suffix (`[role="tablist"] [data-vr-tab-path]`). (`formats.rs:494-507`) |
| 34 | Check which tab is selected. | The `page.html` tab has `aria-selected="true"`. (`formats.rs:508-509`) |
| 35 | Check for error messages. | No error toast or crashed-view card appears after all formats are open. (`formats.rs:510`) |
| 36 | Take a screenshot of the whole window. | Optional audit evidence only (the source writes it only when `VIEWRIGHT_QA_VISUAL=1`). The tester judges the screenshot. (`formats.rs:522-527`) |

## Not observable from outside

- `formats.rs:233` · `ctl.record_page_errors()`: page errors are recorded by the harness, not shown in the UI.
- `formats.rs:378-383` · `naturalWidth` and `naturalHeight` of `img.rk-iv-img` are read from the DOM. The rendered picture is visible (step 13), but the exact natural size is only read from the DOM.
- `formats.rs:473` · the preview frames' `src` must start with `viewright-preview://` or `http://viewright-preview.localhost/`. The tester sees the rendered frame, not its `src` attribute.
- `formats.rs:462-468` · the frame's text is read through the frame's own document. The tester reads the visible text (step 26), which the source records as evidence only.
- `formats.rs:518-520` · `formats-metrics.json` is written by the harness into the scenario folder. It is not part of the app.
- `formats.rs:523-527` · the final screenshot is written only in a visual run and only as audit evidence.
- `formats.rs:36-100` · the failure report (page errors, app log tail, state of tabs and panes) is written by the harness when a step fails. It is not shown in the app.
