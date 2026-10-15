# ViewRight versus the field, 2026-10-15

Competitor cells are the first word of a sourced answer; full sentences and URLs are in `~/sites/.work/rs-docs/reports/viewright-competitors-2026-10-15.md` (`no*` = inferred from an explicit platform or format list, not a denial; `info` = a statement without a yes/no). ViewRight's column is from the truth sheet.

| # | Feature | ViewRight | Obsid | Typora | iA | Marked | MarkTxt | Zettlr | Preview | Pages | Chrome | Acrobat | PDFExp | Word | NPP | VSCode | Sumatra |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Windows desktop app (installable; engine in row 20) | yes | yes | yes | yes | no* | yes | yes | no* | no* | yes | yes | no* | yes | yes | yes | yes |
| 2 | macOS desktop app (installable; engine in row 20) | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | no* | yes | no |
| 3 | Opens Markdown rendered | yes | yes | yes | yes | yes | yes | yes | unknown | unknown | unknown | unknown | unknown | unknown | unknown | partial | no* |
| 4 | Edits Markdown in place on the rendered page (not split sour | yes (live rendered editor, source toggle) | yes | yes | no | no | yes | yes | unknown | unknown | unknown | unknown | unknown | unknown | unknown | partial | no* |
| 5 | MDX | yes (sandboxed preview, source edit) | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | no* |
| 6 | Plain text and code with syntax colouring | yes (CodeMirror, ~60 types) | no* | partial | unknown | unknown | unknown | partial | unknown | unknown | unknown | unknown | unknown | unknown | yes | yes | no* |
| 7 | Opens HTML rendered like a browser | yes (Interactive and Safe modes) | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | yes | unknown | unknown | unknown | unknown | unknown | no* |
| 8 | Edits HTML in place by clicking a block on the rendered page | yes (Safe scoped block editing) | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | unknown | no* |
| 9 | Opens DOCX | yes | no* | partial | unknown | unknown | unknown | partial | unknown | yes | unknown | unknown | unknown | yes | unknown | unknown | no* |
| 10 | Edits DOCX | yes (experimental) | no* | partial | unknown | unknown | unknown | unknown | unknown | partial | unknown | unknown | unknown | yes | unknown | unknown | no* |
| 11 | Opens images | yes (9 types) | yes | unknown | unknown | unknown | unknown | yes | yes | unknown | unknown | unknown | unknown | unknown | unknown | unknown | yes |
| 12 | Edits images (crop, adjust, add text, export size) | yes (crop, adjust, text, export size, rotate) | no* | unknown | unknown | unknown | unknown | unknown | partial | unknown | unknown | unknown | unknown | unknown | unknown | unknown | no* |
| 13 | Opens PDF | yes | yes | unknown | unknown | unknown | unknown | yes | yes | unknown | yes | yes | yes | partial | unknown | unknown | yes |
| 14 | Edits existing PDF text | yes (Mac today; Windows build lags) | unknown | unknown | unknown | unknown | unknown | unknown | no* | unknown | no* | no | yes | partial | unknown | unknown | no* |
| 15 | PDF annotations | yes (Mac) | unknown | unknown | unknown | unknown | unknown | unknown | yes | unknown | yes | yes | yes | unknown | unknown | unknown | yes |
| 16 | OCR of scanned PDFs on device | yes (Mac, on device) | unknown | unknown | unknown | unknown | unknown | unknown | partial | unknown | yes | no* | partial | unknown | unknown | unknown | no* |
| 17 | One app for all formats (rows 3-16: yes count / partial coun | 14 of 14 | 4 yes / 0 partial | 2 yes / 3 partial | 1 yes / 0 partial | 1 yes / 0 partial | 2 yes / 0 partial | 4 yes / 2 partial | 3 yes / 2 partial | 1 yes / 1 partial | 4 yes / 0 partial | 2 yes / 0 partial | 3 yes / 1 partial | 2 yes / 2 partial | 1 yes / 0 partial | 1 yes / 2 partial | 3 yes / 0 partial |
| 18 | Free, and account required? | free, no account | yes | no | no | no | yes | yes | unknown | partial | unknown | yes | no | no | yes | yes | yes |
| 19 | Published price and model | free; updates $29/$39 once (founders) | info | info | info | info | info | info | unknown | info | unknown | info | info | info | info | info | info |
| 20 | Published memory/resource figures; Electron/Chromium/WebView | OS WebView (WebView2 / WKWebView); no figure published | info | unknown | unknown | unknown | info | info | unknown | unknown | info | unknown | unknown | info | info | info | info |

## Both directions, read from the cells

**What ViewRight has that nobody in the fifteen matches:** one app for all fourteen format rows; the best competitor covers four (Obsidian, Zettlr, Chrome) and none edits HTML in place on the rendered page (row 8 is unknown for fourteen and no for Sumatra, so nobody advertises it). Markdown edited on the rendered page is shared with Obsidian, Typora, MarkText and Zettlr; PDF text editing with PDF Expert, Acrobat and Word; image editing with Preview and Pages; none of them does more than one family.

**What they have that ViewRight does not:** Obsidian's vault, links and plugin ecosystem; Typora's and iA Writer's writing focus and export pipelines (Pandoc, publishing); Word's and Pages' full document layout and collaboration; Acrobat's forms, signatures and redaction; Chrome's full web platform; VS Code's language tooling; Sumatra's size. ViewRight's Windows build lags its Mac build on PDF editing and OCR. Published memory figures: Chrome (148 MB saved by Memory Saver, "up to 40%"), Word (4 GB RAM minimum); ViewRight publishes none.

**Memory context for the "fraction of Chrome" claim:** no vendor or reputable benchmark measures a simple HTML page; the closest third-party numbers put a Tauri/WebView2 app at rough parity with Electron on Windows (both Chromium) and well under Electron on macOS (WKWebView). So "a fraction of Chrome's resources" is plausible on a Mac and unproven on Windows; measure both once and publish the method.

