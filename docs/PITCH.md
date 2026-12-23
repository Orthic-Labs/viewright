# viewright: product pitch, reconciled against the code (2026-10-15)

> Source of weight for every marketing page and for any agent writing about the product. Each line is the founder's claim checked against the code; lines marked contradicted, unsupported or not shipped must not be stated as present. Companion: [COMPETITORS.md](COMPETITORS.md) (the 2026-10-15 comparison is its dated section).


Sources: `~/sites/.work/rs-docs/truth/viewright.json` (24 shipped features, all in the free tier, each with file:line), the phase-one report, and the clone.

| # | Your claim | Documented? | Code says | Verdict |
|---|---|---|---|---|
| 1 | Opens and edits Markdown, TXT, images, HTML | Yes. "Markdown live rendered editor with Source toggle, GFM tables, frontmatter, footnotes, outline, Shiki, KaTeX, Mermaid"; "Plain text and code editing (CodeMirror 6)"; "Image viewing and editing (crop, adjust, add text, export size, rotate, flip)"; HTML below. | `MarkdownDocumentCore`, CodeMirror 6, `@rightkit/media-ui`. | Documented. The page said "open"; the sheet says edit on every line. |
| 2 | Markdown has inline editing | Yes. "live rendered editor with Source toggle"; `state.md`: "0.1.143 inline editing restored after R2 audit". | `readEdit.ts canEdit ? "edit" : "read"`. | Documented. Not on the page as a sentence. |
| 3 | HTML has inline editing, like Gutenberg: double-click a block and edit | Yes. "HTML: Interactive (opaque-origin sandbox), Safe (scriptless, no-network CSP), Safe scoped block editing, source drawer". | `HtmlViewer.tsx` script-src 'none' for Safe; block editing in Safe mode. | Documented as "scoped block editing". Nobody translated that into "double-click a block on the page and type". The page never mentions it. |
| 4 | PDF is new; mark it experimental | Partly disagrees. The sheet records PDF viewing, Edit mode (existing text, added text, two-phase verified save), annotations, OCR, all shipped, none labelled experimental; the app labels **DOCX** experimental, not PDF. The live Windows download (0.1.48) has no PDF editing; the Mac (0.1.123) does. | `capabilities.ts`, `PdfToolbar.tsx`. | Decide which word the app uses. If PDF editing is experimental in your judgement, the app label and the legal schedule should say so; today the app says DOCX is. |
| 5 | DOCX | Yes. "DOCX editing (vendored EigenPal 1.9.0), labelled Experimental in the app, with read-only extracted-text fallback". | As stated. | Documented, experimental. |
| 6 | Cross-OS | Yes. Windows x64 and macOS signed builds; file associations on both. | Platforms. | Documented. The Windows build lags on PDF features (owner item). |
| 7 | HTML like a browser at a fraction of the resources | Partly. Interactive HTML runs scripts in an opaque-origin sandbox; Open URL previews any http(s) address in a sandboxed frame. No resource figure exists anywhere in the repo for ViewRight, and no Chrome comparison. | Sandboxed frames inside a Tauri WebView (the OS WebView: WebView2 on Windows, WKWebView on macOS). | The "like a browser" half is documented. The "fraction of the resources" half has no measurement. Note the engine is the OS WebView, so a memory comparison with Chrome is a real test, not a given; measure one page in both and record it. |
| 8 | "We make it seem like you open three formats" | Correct, and the fault is the page, not the docs. The sheet's `formats_or_sources` lists md, mdx, txt and about 60 code types, html, docx, nine image types, PDF, and web URLs. | | The round-five headline fixed the count ("documents, PDFs, code and images") and kept the weakest verb. |

## What the page should carry, from the sheet alone

- Edit, not open: a Markdown file renders as a page and you type on it; an HTML page is editable block by block; a DOCX opens for editing (experimental); an image opens with crop, adjust and text tools; a PDF opens with text editing, annotations and OCR on a Mac.
- All of it free, no account, on Windows and Mac.
- The competitor questions you asked (Obsidian, Typora, iA Writer, Marked, Chrome for HTML, Preview, Acrobat; who is cross-OS, who is cross-format, who edits HTML in place) go to the same sourced-table process as HeardRight's, one Sonnet pass, after HeardRight's finishes.
- The resource comparison with Chrome needs a measurement on one machine: open the same HTML file in Chrome and in ViewRight, record memory in Activity Monitor or Task Manager after thirty seconds, note versions and date. I cannot run either here; if you do it once, the number goes on the page with its method.
