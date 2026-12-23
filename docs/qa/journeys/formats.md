# Main document formats: open, edit and save

Covers: none · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.

Sample files, in `docs/qa/fixtures/formats/`:

| File | Content | Bytes | SHA-256 |
|---|---|---|---|
| `edit.md` | `# Title`, empty line, `first paragraph`, newline | 25 | `2073464072302b63f5606a3c12b2d2851d1a7ca5973abf98d7d6e2a2ee5f2bb8` |
| `note.txt` | `plain note text`, newline | 16 | `c36454ffc620ecc4dbab11bd3bcb763bee8598ddb443fedba6a57f303a0d2806` |
| `page.html` | `<!doctype html><title>t</title><main><h1>Hello page</h1><p>para</p><p><a href="/next.html">next</a></p></main>`, no newline | 110 | `d75002d3191334c887b88eba220d7fe8e6e1605ecbee57427d93efe1b63c32b1` |
| `deck.mdx` | `# MDX preview heading`, empty line, `mdx body paragraph`, newline | 42 | `588c4507e0051c9d41001e16fce7a612837a9a66312ac629b81d94c5ebadeb42` |
| `pic.png` | 8 × 8 pixels, 8-bit RGB, no interlace. Pixel (x, y) is RGB (x × 32, y × 32, 160) | 166 | `db1bd039b30a6860554c888cacf2c1a978bb496fb99d25003825398f2741b897` |
| `doc.docx` | See below | 1348 | `2bdb904c0e72a7b86cd860ad0d3d00a4b5d8a3a61db25c9043eb2a4cab51c5d4` |

`doc.docx` is a ZIP with stored (uncompressed) entries, in this order: `[Content_Types].xml`, `_rels/.rels`, `word/document.xml`. The document body is `<w:p><w:r><w:t>Docx hello paragraph</w:t></w:r></w:p>` then `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr>`.

## 1. Main document formats open, edit and save in the real app

| Step | Do | Expected |
|---|---|---|
| 0 | Copy the six files into the scratch folder's `docs` folder. Set the window to 1440 × 900 (`set_viewport`). Open `docs/edit.md` with `right-ctl viewright open <absolute path>`. | The window shows. |
| 1 | If the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]`, click `.rk-legal-gate input[type="checkbox"]`, then click `.rk-legal-gate__agree:enabled`. | The radio and checkbox read checked. The workspace (`[data-vr-content-plane]`) shows and the gate is gone. |
| 2 | Look at the selected tab (`[data-vr-tab-path][aria-selected="true"]`). | Within 90 seconds its path ends `/docs/edit.md` (read `\` as `/` in every path on this page). |
| 3 | Click `button[aria-label="Show raw Markdown source"]`. | The button has `aria-pressed="true"`. Within 30 seconds the source editor (`[data-vr-pane-state="active"] .cm-content`, one `.cm-line` per line) shows `first paragraph`. |
| 4 | If the Edit toggle (`[data-vr-edit-toggle]`) reads Edit, press it (Cmd+E on Mac, Ctrl+E on Windows). | It reads Done. |
| 5 | Click the empty last line below `first paragraph` and type `VRQA-markdown-7f3a91`. | Within 15 seconds the editor shows `VRQA-markdown-7f3a91`. |
| 6 | Press Cmd+S or Ctrl+S. Read `docs/edit.md` from disk. | Within 90 seconds the file contains `VRQA-markdown-7f3a91`. With CRLF read as a newline, removing that one string leaves exactly `# Title`, empty line, `first paragraph`, newline. |
| 7 | Look at the tab for up to 30 seconds. | Record whether the dirty dot (`[data-vr-tab-dirty-indicator]` in the selected tab) goes. This is evidence only, not a pass or fail. |
| 8 | Check for error messages. | No error toast (`[role="alert"]`) and no crashed-view card. This is what "no error" means below. |
| 9 | Click the `note.txt` row in the sidebar (`aside [role="treeitem"][data-vr-tree-path]` whose path ends `/docs/note.txt`). | Its tab is selected. Within 30 seconds the editor shows `plain note text`. |
| 10 | If the Edit toggle reads Edit, press it. Click the empty line below the text and type `VRQA-text-2c8d44`. | Within 15 seconds the editor shows `VRQA-text-2c8d44`. |
| 11 | Press Cmd+S or Ctrl+S. Read `docs/note.txt` from disk. | Within 90 seconds the file contains `VRQA-text-2c8d44`. With CRLF read as a newline, removing that string leaves exactly `plain note text` and a newline. |
| 12 | Look at the tab for up to 30 seconds. Check for errors. | Record whether the dirty dot goes (evidence only). No error. |
| 13 | Click the `pic.png` row in the sidebar. | Its tab is selected. Within 60 seconds `[data-vr-pane-state="active"] img.rk-iv-img` is there, fully loaded: a screenshot shows the gradient (red rising left to right, green rising top to bottom, blue tint), not a blank or broken image. |
| 14 | Check for errors. | No error. |
| 15 | Click the `doc.docx` row in the sidebar. | Its tab is selected. Within 90 seconds `[data-vr-pane-state="active"] .paged-editor__pages` is there. Within 60 more seconds the active pane (`[data-vr-pane-state="active"]`) shows `Docx hello paragraph`. |
| 16 | Check for errors. | No error. |
| 17 | If the Edit toggle reads Edit, press it. Click just past the end of `Docx hello paragraph` on the page. When the text cursor is there, type ` DOCXSAVED` (leading space). | The text cursor shows within 30 seconds. Within 15 seconds of typing the active pane shows `DOCXSAVED`. |
| 18 | Press Cmd+S or Ctrl+S. Read `docs/doc.docx` from disk. | Within 90 seconds the file differs from the original and is not empty. It starts with the bytes `50 4B 03 04` and contains the end record `50 4B 05 06`. |
| 19 | Look at the tab. Check for errors. | Within 30 seconds the dirty dot is gone. No error. |
| 20 | List the saved file's entries (for example `unzip -l docs/doc.docx`). | `[Content_Types].xml`, `_rels/.rels` and `word/document.xml` are all there. |
| 21 | Press Cmd+W or Ctrl+W. | Within 30 seconds no tab path ends `/docs/doc.docx`. |
| 22 | Click the `doc.docx` row in the sidebar again. | Its tab is selected. Within 90 seconds `.paged-editor__pages` is there, and within 60 more seconds the active pane shows `DOCXSAVED`. |
| 23 | Check for errors. | No error. |
| 24 | Click the `page.html` row in the sidebar. | Its tab is selected. Within 60 seconds the active pane has `iframe[title="HTML preview"]` or `iframe[title="Interactive HTML preview"]`. |
| 25 | Take a screenshot. Check for errors. | Record whether the frame shows `Hello page` (evidence only). No error. |
| 26 | `dom` `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]` and read `src`. | Within 30 seconds the frame is there and `src` starts `viewright-preview://` or `http://viewright-preview.localhost/`. |
| 27 | `wait` for `[data-vr-pane-state="active"] [data-vr-site-root-notice]`. | Within 30 seconds the site-root notice is there. The folder has no site marker. |
| 28 | Click the `deck.mdx` row in the sidebar. | Its tab is selected. Within 60 seconds `[data-vr-pane-state="active"] iframe[title="MDX preview"]` is there with `src` starting `viewright-preview://` or `http://viewright-preview.localhost/`. |
| 29 | Wait 2 seconds. | No `[data-vr-mdx-error-card]` anywhere. |
| 30 | Check for errors. | No error. |
| 31 | Click the `page.html` row in the sidebar again. | Its tab is selected. |
| 32 | `dom` `[role="tablist"] [data-vr-tab-path]` with `all`. | Exactly 6 tabs. Each of `/docs/edit.md`, `/docs/note.txt`, `/docs/pic.png`, `/docs/doc.docx`, `/docs/page.html` and `/docs/deck.mdx` ends one tab path. |
| 33 | Look at the selected tab. | Within 10 seconds it is `/docs/page.html` (`aria-selected="true"`). |
| 34 | Check for errors. | No error. |

## Also check by eye

- After each save the title bar shows `Saved`. For `edit.md` and `note.txt` the dirty dot is evidence only (steps 7 and 12).
- The saved `doc.docx` is a whole ZIP: it starts with `PK` 0x03 0x04 and has an end-of-central-directory record (`PK` 0x05 0x06).
- The site-root notice reads `Site root not detected — root-relative links may not load.` and has a `Choose site root…` button.
- `page.html` shows the heading `Hello page` and the paragraph `para`.
- `deck.mdx` shows the heading `MDX preview heading` and the paragraph `mdx body paragraph`.

## Not observable from outside

- That `pic.png` is decoded, with its natural width above 0: judged only from the screenshot.
