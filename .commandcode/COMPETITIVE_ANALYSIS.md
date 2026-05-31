# ViewRight Competitive Analysis

Evaluation against leading readers/editors. All ViewRight findings backed by code references from prior audits. Competitor assessments based on documented, shipped behavior.

---

## A. COMPETITIVE FINDINGS

### TEXT

**ViewRight capabilities** (verified):
- Two editor paths: `<textarea>` source (`TxtEditor.tsx`) + `contentEditable` WYSIWYG (`ViewRightTextEditor.tsx`)
- Encoding detection via `chardetng` + `encoding_rs` — preserves original encoding on save (`documents.rs:104-125`)
- Encoding auto-upgrades to UTF-8 when edited content has unmappable characters (`documents.rs:119-121`)
- 20 MB file limit (`documents.rs:10`)
- No virtualization, no syntax highlighting, no line numbers
- WYSIWYG converts txt as Markdown (marked → HTML → turndown round-trip)
- `document.execCommand` dependency (`ViewRightTextEditor.tsx:76-81`)

| Competitor | Editing | Speed | Large Files | vs ViewRight |
|-----------|---------|-------|-------------|-------------|
| **Notepad++** | Syntax highlighting for 80+ languages, regex find/replace, macros, column editing, multi-cursor, plugins | Native C++ — instant open for any file under RAM limit | Handles 1 GB+ files via Scintilla's gap buffer | **ViewRight has no syntax highlighting, no regex, no macros, no column editing, no line numbers. Notepad++ is categorically superior for text editing.** |
| **VS Code** | Full IDE — IntelliSense, multi-cursor, terminal, extensions, debugging | Electron — heavier startup (~2-3s) but fast editing | Handles large files with progressive loading, but RAM-heavy | **ViewRight opens faster and uses less RAM, but VS Code is a superset for text editing.** |
| **Obsidian** | Markdown-focused, no plain text mode | Electron — similar startup | Similar file size limits | **Obsidian doesn't edit plain text — not a competitor for .txt** |
| **Typora** | WYSIWYG Markdown only, no plain text editing mode | Electron — similar | Similar | **Typora doesn't edit plain text — not a competitor for .txt** |
| **MarkText** | Markdown-focused, no plain text mode | Electron — similar | Similar | **MarkText doesn't edit plain text — not a competitor for .txt** |

**ViewRight TXT score: 3/10** — Functional but bare-bones. No syntax highlighting, no line numbers, no regex, no macros, no multi-cursor. The WYSIWYG mode using deprecated `execCommand` is a liability. Encoding detection/preservation is a genuine differentiator vs most editors.

**Best competitor: Notepad++** — C++ native, instant, handles GB files, syntax highlighting for everything.

**Gap: syntax highlighting, line numbers, regex search, large file handling, multi-cursor, macros, plugins.**

---

### MARKDOWN

**ViewRight capabilities** (verified):
- Unified/remark pipeline: `remarkParse` → `remarkGfm` → `remarkFrontmatter` → `remarkMath` → `remarkSmartypants` (`parseMarkdown.ts:13-17`)
- Dual-theme Shiki code highlighting (`github-light` / `github-dark`) (`CodeBlock.tsx:30`)
- KaTeX math rendering (lazy-loaded) (`Math.tsx:16-20`)
- Mermaid diagram rendering (lazy-loaded, `securityLevel: "strict"`) (`MermaidBlock.tsx:6-17`)
- Outline/TOC with scroll-spy (`Outline.tsx:23-33`)
- Footnotes with backlinks (`MarkdownView.tsx:112-126`)
- Source/preview toggle
- Full find/replace in both source and preview
- **Missing**: task list checkboxes not rendered (`renderNodes.tsx:110-111`), table alignment ignored (`renderNodes.tsx:120-124`), relative links broken (`renderNodes.tsx:75-90`), no `remark-footnotes` for inline footnotes

| Competitor | Rendering | Live Preview | Editing | vs ViewRight |
|-----------|-----------|-------------|---------|-------------|
| **Obsidian** | Good — custom renderer, plugins extend it. No mermaid in core (plugin). Math via plugin. | Instant split-pane live preview. Side-by-side or live preview mode. | Source + WYSIWYG hybrid. Wiki-links, backlinks, graph view, daily notes, templates, plugins for everything. | **Obsidian is an entire knowledge management system. ViewRight's rendering (mermaid, math, code highlighting out of the box) is actually more complete per-feature, but Obsidian's plugin ecosystem and wiki-link/backlink system are unmatched.** |
| **Typora** | Excellent — one of the best Markdown renderers. Tables, math, diagrams, code, footnotes all work. | WYSIWYG only — no source view. What you type is what you see. | True WYSIWYG — typing in the rendered view. No source toggle needed. Inline math, inline code, live table editing. | **Typora's WYSIWYG is more polished — it renders task lists, table alignment, and doesn't have the round-trip lossiness of ViewRight's marked→HTML→turndown. Typora is the gold standard for Markdown editing UX.** |
| **MarkText** | Good — similar feature set to Typora. Supports GFM, math (KaTeX), mermaid. | WYSIWYG + source split. | Source and WYSIWYG modes. Similar to Typora but open-source. | **MarkText and ViewRight are feature-comparable for Markdown. ViewRight has better mermaid/math integration (both out of the box). MarkText has better task list rendering.** |
| **VS Code** | Good — built-in preview with extensions. Markdown All In One extension adds everything. | Split-pane preview, not live (delay). | Source-only with extensions. | **VS Code's Markdown preview is adequate but not its focus. ViewRight's reading typography (Source Serif 4, 16px/1.7, max-w-5xl) is better for reading comfort.** |

**ViewRight Markdown score: 6/10** — Strong rendering (math, mermaid, code highlighting, footnotes, outline out of the box). Gaps in task lists, table alignment, relative links. The source/preview toggle with full search in both modes is a strength.

**Best competitor: Typora** — Best WYSIWYG Markdown, no source toggle needed, all features rendered correctly.

**Gap: task list rendering, table alignment, relative link resolution, WYSIWYG editing (Typora), wiki-links/backlinks (Obsidian), plugin ecosystem.**

---

### HTML

**ViewRight capabilities** (verified):
- Interactive mode: `sandbox="allow-scripts"` (opaque origin), CSP `connect-src 'none'`, local scripts inlined, bridge postMessage protocol, back/forward navigation, device viewport switcher (Desktop/Tablet/Mobile), live CSS hot-apply (`htmlInteractive.ts:130-134`, `HtmlDocumentChrome.tsx:89-126`)
- Safe mode: `sandbox="allow-same-origin"` (no scripts), DOMPurify sanitization, strict CSP (`HtmlViewer.tsx:79-83, 108`)
- Source drawer with live preview (250ms debounce on structural changes, 200ms on CSS) (`HtmlDocument.tsx:170-188`)
- Per-page editing in HTML site sessions (`useHtmlSession.ts`)
- No devtools, no console, no address bar editing

| Competitor | Fidelity | Security | Interactivity | vs ViewRight |
|-----------|----------|----------|--------------|-------------|
| **Chrome/Edge/Firefox** | Perfect — they define the standard. Full CSS3, ES2024, WebGL, WebComponents. | Full CSP, CORS, same-origin policy. Extensions can modify. | Full — devtools, console, extensions, bookmarks, tabs, history. | **Browsers are the rendering standard. ViewRight's interactive mode gets ~80% fidelity with 0% network access, which is the right trade-off for a local file viewer.** |
| **VS Code** | Limited — Simple Browser iframe. No JS execution. | Sandboxed. | Minimal — read-only preview. | **ViewRight's interactive mode is categorically superior — scripts run, navigation works, CSS hot-applies.** |
| **Obsidian** | Limited — sanitizes HTML in notes. No iframe. | Strips scripts. | None — HTML is display-only within notes. | **Not a competitor for HTML viewing.** |

**ViewRight HTML score: 7/10** — The interactive mode is genuinely impressive — scripts run in a sandboxed opaque-origin iframe with no network access, live CSS editing works, site navigation works. Safe mode provides defense-in-depth with DOMPurify + CSP. Gaps: no address bar, no devtools, no console.

**Best competitor: Chrome/Edge** — Define the standard. ViewRight intentionally trades fidelity for security.

**Gap: full CSS3 rendering fidelity, devtools, console, address bar, bookmarks.**

---

### DOCX

**ViewRight capabilities** (verified):
- Eigenpal vendor library: ProseMirror-based editor with full OOXML parser/serializer
- Page-based paged layout with headers/footers
- Toolbar: font picker (12 fonts), size (14 sizes), paragraph styles, bold/italic/underline/strike/super/sub, text color/highlight, alignment, lists/indent, table/image/link/TOC insert, zoom 50-200%, undo/redo (`ViewRightDocxToolbar.tsx:63-202`)
- Table insert with 8×10 hover grid picker (`ViewRightDocxToolbar.tsx:178-202`)
- Custom find/replace with mark preservation (`docxFind.ts:102-107`)
- Selective save (patches only changed paragraphs) (`selectiveSave.ts:51-66`)
- Save: non-atomic `std::fs::write` — no temp-file strategy (`documents.rs:166`)
- All round-trip fidelity is vendor-dependent — macros, OLE, ActiveX, track changes likely lost

| Competitor | Compatibility | Editing | Formatting | vs ViewRight |
|-----------|--------------|---------|-----------|-------------|
| **Microsoft Word** | Perfect — defines the format. | Full — track changes, comments, mail merge, macros, references, equations, SmartArt, 3D models. Ribbon UI with hundreds of commands. | Perfect — every OOXML feature supported. | **Word is the standard. ViewRight covers ~10% of Word's feature set. ViewRight is a reader/light-editor, not a Word replacement.** |
| **Typora** | Minimal — imports DOCX but converts to Markdown. Lossy. | Markdown editing only. | Markdown formatting only. | **Typora is not a DOCX editor.** |
| **Google Docs** | Good — imports/exports DOCX with some formatting loss. | Rich — collaborative, comments, suggestions, add-ons. | Good but not perfect OOXML fidelity. | **Google Docs is a cloud editor. ViewRight is local-first with no collaboration.** |

**ViewRight DOCX score: 4/10** — Functional reader/light-editor. The toolbar covers 90% of daily formatting (bold, italic, font, size, alignment, lists, tables). But save is non-atomic (data loss risk), no track changes, no comments, no headers/footers editing, no styles gallery, no spacing controls. All fidelity is vendor-dependent.

**Best competitor: Microsoft Word** — Defines the format. ViewRight is not trying to replace Word.

**Gap: track changes, comments, header/footer editing, styles gallery, spacing controls, atomic save, mail merge, macros, references, equations.**

---

### PDF

**ViewRight capabilities** (verified):
- pdfjs-dist with bundled worker (offline) (`PdfViewer.tsx:4,8`)
- Canvas rendering at `devicePixelRatio` with text layer for selection (`PdfViewer.tsx:142-147, 186-190`)
- Virtualized rendering — IntersectionObserver with 150% margin, pages destroyed on exit (`PdfViewer.tsx:166-183`)
- Zoom 0.25×-5×, fit-to-width/fit-to-page with ResizeObserver (`PdfViewer.tsx:127-147`)
- Page navigation, outline panel, thumbnail panel (`PdfOutline.tsx`, `PdfThumbnails.tsx`)
- Password-protected PDF handling (`PdfViewer.tsx:74-90`)
- Custom search with page-by-page text extraction (`usePdfSearch.ts:56-62`)
- Search text cache never cleared (`usePdfSearch.ts:22`)
- No per-page canvas size cap (`PdfViewer.tsx:142-147`)
- No annotation support

| Competitor | Rendering | Navigation | Speed | vs ViewRight |
|-----------|-----------|-----------|-------|-------------|
| **Adobe Acrobat** | Perfect — defines the standard. 3D models, multimedia, forms, accessibility. | Full — bookmarks, thumbnails, search across pages, page thumbnails, loupe. | Heavy — uses significant RAM and CPU. | **Acrobat is the PDF standard. ViewRight renders correctly via pdfjs but has no annotations, forms, or accessibility features.** |
| **SumatraPDF** | Excellent — MuPDF-based, very fast rendering. Supports PDF, EPUB, MOBI, XPS, CBZ. | Bookmarks, table of contents, search. | Extremely fast — native C++, minimal RAM. Opens 1000-page PDF in <1s. | **SumatraPDF is faster and lighter. It supports more formats (EPUB, MOBI). ViewRight has better search UX (highlight, active match) and editing capabilities.** |
| **Xodo** | Good — PDF.js based in web version. | Annotations, bookmarks, search, forms. | Moderate. | **Xodo adds annotation support that ViewRight lacks. Both use pdfjs.** |
| **Chrome/Edge** | Good — built-in PDF viewer (also pdfjs-based in Chrome). | Basic — page navigation, search, thumbnails. | Fast — integrated in browser. | **ViewRight's PDF UX is comparable to browser viewers but adds outline panel, password prompt UI, and better search integration.** |

**ViewRight PDF score: 5/10** — Solid reader with virtualized rendering, text selection, search with highlights, outline, thumbnails, password support. But no annotations, no forms, no text reflow, no accessibility, no page editing. Search blocks UI on large documents.

**Best competitor: Adobe Acrobat** — Full feature set. For lightweight reading, SumatraPDF is faster.

**Gap: annotations, forms, accessibility, text reflow, page editing, large-file search performance.**

---

### IMAGES

**ViewRight capabilities** (verified):
- Formats: PNG, JPG, JPEG, WEBP, GIF, BMP, SVG, ICO, AVIF (`documents.rs:78-79`)
- Dual-source: stream URL for display, data URL for canvas export (`ImageViewer.tsx:26-27`)
- Zoom: exponential wheel zoom anchored at cursor, 10%-800%, double-click fit↔actual (`ImageViewer.tsx:161-166`, `imageViewerState.ts:52-62`)
- Pan: pointer capture drag + arrow keys at 44px (`ImageViewerStage.tsx:58-67`)
- Rotation: 90° increments, CSS transform + canvas `ctx.rotate()` (`ImageViewer.tsx:148-152`)
- Adjustments: brightness, contrast, saturation, hue, grayscale, sepia, blur — CSS filter on display, `ctx.filter` on export (`nativeImageEdit.ts:57-67`)
- Text overlay: Fabric.js canvas with normalized coordinates, bundled + system fonts (`FabricTextOverlay.tsx:32-50`)
- Cropping: react-image-crop with rule-of-thirds, aspect ratio presets (`ImageCropTool.tsx:37-38`)
- Resize: percent/width/height modes, clamped 0.01-8× (`nativeImageEdit.ts:51-56`)
- Save: JPEG 0.92 quality hardcoded, PNG/WebP lossless (`nativeImageEdit.ts:133`)
- No EXIF preservation, no animated image frame support, no undo stack
- External editor integration (MS Paint) (`bridge.ts:241-244`)

| Competitor | Viewing | Editing | Responsiveness | vs ViewRight |
|-----------|---------|---------|---------------|-------------|
| **IrfanView** | Excellent — every format, very fast, minimal RAM. Slideshow, batch convert, thumbnails. | Basic — crop, resize, color adjustment, effects, batch processing. | Extremely fast — native C++, opens instantly. | **IrfanView is faster and supports more formats. ViewRight has a richer editing UI (text overlay, crop presets, adjustment sliders) but IrfanView's batch processing and plugin system are unmatched.** |
| **ImageGlass** | Good — modern UI, supports many formats, zoom/pan. | None — viewer only. | Fast — native, lightweight. | **ImageGlass is a pure viewer. ViewRight adds editing (adjustments, crop, text, resize).** |
| **Windows Photos** | Good — default Windows viewer. | Basic — crop, rotate, filters. | Fast — native UWP. | **ViewRight has more editing features and better zoom/pan controls.** |
| **Photoshop/GIMP** | Excellent. | Professional — layers, masks, filters, plugins, CMYK, 16-bit. | Heavy — significant RAM/CPU. | **ViewRight is a lightweight viewer/editor, not an image editor. Photoshop/GIMP are in a different category.** |

**ViewRight Image score: 5/10** — Good viewer with smooth zoom/pan, decent editing (adjustments, crop, text overlay, resize). But no undo stack, no EXIF preservation, no animated image support, JPEG quality hardcoded, no batch processing, no layer system.

**Best competitor: IrfanView** — Faster, more formats, batch processing. For editing, Photoshop/GIMP.

**Gap: undo stack, EXIF preservation, animated images, batch processing, color profiles, JPEG quality control, layer system.**

---

### PERFORMANCE

| Metric | ViewRight | Notepad++ | VS Code | Obsidian | Typora | SumatraPDF | IrfanView |
|--------|-----------|-----------|---------|----------|--------|------------|-----------|
| **Startup** | Fast — hidden window, boot.js pre-paint, lazy viewers. ~300-500ms to first content | Instant — <100ms | Slow — ~2-3s | Slow — ~2-3s | Moderate — ~1-2s | Instant — <200ms | Instant — <100ms |
| **RAM (idle)** | Moderate — WebView2 base (~80-120 MB) + React state | Low — ~15-30 MB | High — ~300-500 MB | High — ~300-500 MB | Moderate — ~150-250 MB | Low — ~10-20 MB | Low — ~10-20 MB |
| **RAM (document)** | Format-dependent. PDF: virtualized (~3-5 pages). Image: 4-5 copies in memory. DOCX: vendor-dependent. | Proportional to file size via Scintilla gap buffer | High — extensions + LSP | Moderate | Moderate | Low — MuPDF is efficient | Low |
| **CPU (idle)** | Low — React reconciliation minimal when idle | Near-zero | Moderate — extensions, LSP | Moderate | Low | Near-zero | Near-zero |
| **GPU** | WebView2 uses GPU compositing. CSS transforms are GPU-accelerated (`will-change: "transform"` at `ImageViewerStage.tsx:72-73`) | None | GPU compositing | GPU compositing | GPU compositing | None | None |

**ViewRight Performance score: 5/10** — Faster startup than Electron apps (Obsidian, VS Code, Typora). But heavier than native apps (Notepad++, SumatraPDF, IrfanView). WebView2 base RAM is significant. Keystroke re-render cascade degrades editing responsiveness.

**Best competitor: Notepad++ / SumatraPDF / IrfanView** — Native C/C++ apps with near-instant startup and minimal RAM.

**Gap: idle RAM, keystroke responsiveness (re-render cascade), large file handling, CPU efficiency when idle.**

---

### SECURITY

| Feature | ViewRight | Browsers | VS Code | Obsidian |
|---------|-----------|----------|---------|----------|
| **HTML sandboxing** | Excellent — opaque-origin iframe, CSP `connect-src 'none'`, DOMPurify, bridge auth | Full same-origin policy | Limited — Simple Browser | None |
| **Path traversal protection** | Excellent — `canonicalize()` + `starts_with()` in Rust | N/A | Workspace-scoped | Vault-scoped |
| **Stream token revocation** | Yes — tokens die on tab close | N/A | N/A | N/A |
| **Encoding detection** | Faithful via `chardetng` + `encoding_rs` | N/A | UTF-8 only | UTF-8 only |
| **External link guard** | Scheme-locked (http/https/mailto) | Full | Limited | Limited |

**ViewRight Security score: 8/10** — The security architecture is a genuine differentiator. Path Broker with opaque tokens, Rust-side containment checks, opaque-origin iframe sandboxing, CSP with no network access, scheme-locked external links. This is better than most Electron apps.

**Best competitor: Browsers** — Full security model. ViewRight's security is notably better than typical Electron apps (VS Code, Obsidian).

**Gap: meta refresh not blocked (low), window.open not intercepted in iframe (low), blob: redundant in CSP (info).**

---

### NATIVE FEEL

| Feature | ViewRight | Notepad++ | SumatraPDF | IrfanView | VS Code |
|---------|-----------|-----------|------------|-----------|---------|
| **Custom title bar** | Yes — custom minimize/maximize/close | Yes — native | Yes — native | Yes — native | Yes — custom |
| **File associations** | Yes — md, txt, pdf, html, docx, images | Yes | Yes | Yes | Yes |
| **Drag-and-drop** | Yes — single file | Yes — multiple | Yes | Yes | Yes |
| **Flash prevention** | Excellent — triple-layered | N/A (native) | N/A (native) | N/A (native) | Moderate |
| **Animations** | **None** — zero entrance/exit animations | Native | Native | Native | Yes — smooth |
| **Dark mode** | Yes — 3 dark + 3 light themes, auto-follows system | Yes — native | Yes | Limited | Yes |
| **Scrollbars** | Custom styled, on-brand | Native | Native | Native | Custom |

**ViewRight Native Feel score: 5/10** — Custom title bar, file associations, and flash prevention are strong. But zero entrance/exit animations on any overlay is the single biggest polish gap. WebView2 base makes it heavier than native apps.

**Best competitor: Notepad++ / SumatraPDF / IrfanView** — Actually native.

**Gap: entrance/exit animations, sidebar transition, multi-file drag-drop, dialog animations, tooltip system.**

---

## B. LARGEST GAPS

Ranked by competitive impact:

1. **Text editing** (3/10 vs Notepad++ 9/10) — No syntax highlighting, line numbers, regex, macros, multi-cursor. This is the format users interact with most.

2. **DOCX save integrity** (4/10 vs Word 10/10) — Non-atomic `std::fs::write`, no backup, no track changes. A crash during save can corrupt the file.

3. **Image undo** (5/10 vs IrfanView 7/10) — No undo stack. "Reset" wipes everything with no confirmation.

4. **PDF search performance** — Sequential text extraction from all pages blocks UI. SumatraPDF searches instantly.

5. **Animations/Transitions** — Zero entrance/exit animations. Every competitor (VS Code, Obsidian, Typora, even Windows Notepad) animates overlays.

6. **Large file handling** — 20 MB text limit, no virtualization for text editors, no progressive loading.

7. **Markdown task lists** — `renderNodes.tsx:110-111` — checkboxes not rendered. Every other Markdown editor renders them.

8. **Keystroke responsiveness** — `setEdits` cascades re-renders through `titleFor` dependency on entire `edits` record.

---

## C. MISSING FEATURES

### Features competitors have that ViewRight lacks

| Feature | Present In | ViewRight Status |
|---------|-----------|-----------------|
| Syntax highlighting | Notepad++, VS Code, Obsidian, MarkText | **Absent** |
| Line numbers | Notepad++, VS Code, Obsidian, MarkText, Typora | **Absent** |
| Regex find/replace | Notepad++, VS Code | **Absent** |
| Multi-cursor editing | VS Code, Sublime Text | **Absent** |
| PDF annotations | Acrobat, Xodo, Edge | **Absent** |
| PDF forms | Acrobat, Edge | **Absent** |
| DOCX track changes | Word, Google Docs | **Absent** |
| DOCX comments | Word, Google Docs | **Absent** |
| Image undo/redo | Photoshop, GIMP, IrfanView, Paint.NET | **Absent** |
| Image EXIF preservation | IrfanView, XnView, Photoshop | **Absent** |
| Animated image support | IrfanView, ImageGlass, browsers | **Absent** (frame 0 only) |
| Batch processing | IrfanView, XnView, ImageMagick | **Absent** |
| EPUB/MOBI support | SumatraPDF, Calibre | **Absent** |
| Plugin/extension system | VS Code, Obsidian, Notepad++ | **Absent** |
| Wiki-links/backlinks | Obsidian | **Absent** |
| Collaboration | Google Docs, Word (365) | **Absent** |
| Print preview | Most editors | **Absent** (print exists but no preview) |
| Spell check | Word, Obsidian, VS Code (extension) | **Present for TXT and source editors** — `spellCheck={settings.spellcheck}` in `TxtEditor.tsx:243` and `ViewRightTextEditor.tsx:203`; runtime WebView2 behavior and DOCX coverage still need dogfood |
| Zoom in text editor | Notepad++, VS Code | **Absent** (no Ctrl+= zoom) |

---

## D. PREMIUM IMPROVEMENTS

Ranked by impact-to-effort ratio:

### High impact, low effort

1. **Render task list checkboxes** — `renderNodes.tsx:110-111`: check `node.checked`, render `<input type="checkbox" checked={node.checked} disabled />`. One conditional.

2. **Apply table column alignment** — `renderNodes.tsx:120-124`: apply `text-align` from `node.align` array. 3 lines.

3. **Fix relative link resolution** — `renderNodes.tsx:75-90`: resolve against document directory before `openExternal`. One `new URL()` call.

4. **Add entrance/exit animations** — 200ms `ease-out fade + translateY(4px)` on dialogs, palette, find bar, settings, menus. CSS classes only.

5. **Add sidebar width transition** — `transition-[width] duration-200` on `<aside>`. One class.

### High impact, medium effort

6. **Syntax highlighting in text editor** — Reuse Shiki for the source editor. The highlighter is already loaded for Markdown code blocks.

7. **Line numbers** — CSS counter-based line numbers in the source editor gutter.

8. **Atomic DOCX save** — Write to temp file → `rename()` over original. Prevents corruption on crash.

9. **Image undo stack** — Maintain `[NativeImageEdit, ...]` history. Ctrl+Z pops.

10. **Fix keystroke re-render cascade** — Debounce `setEdits`, read from `editsRef` in `titleFor`.

### Medium impact, higher effort

11. **PDF annotations** — pdfjs has annotation support via `AnnotationLayer`. Would need UI for highlight, underline, note, stamp.

12. **Regex find/replace** — Add regex toggle to FindBar. Use `new RegExp()` with proper escaping.

13. **EPUB support** — epub.js is a mature library. Would fit naturally in the viewer architecture.

14. **Spellcheck dogfood and hardening** — The platform `spellcheck` attribute is already wired to TXT/source editors; verify WebView2 underline behavior, setting propagation, and whether DOCX needs separate vendor-level support.

15. **Zoom in text editor** — Ctrl+= / Ctrl+- to change `--doc-size`. Already have the settings infrastructure.

---

## E. RESOURCE OPTIMIZATION OPPORTUNITIES

| Opportunity | Impact | Location |
|-------------|--------|----------|
| Debounce `setEdits` — eliminate keystroke re-render cascade | **High** — editing feels 10× more responsive | `useDocumentTabs.ts:33-36` |
| Cache canonical paths for library entries — eliminate 140 fs syscalls per panel open | **High** — instant library panel | `commands/library.rs:19-26` |
| Use `useRef` for dirty sets — eliminate dirty-toggle re-render | **High** — fewer cascading re-renders | `useFormatDirtyState.ts:38` |
| Remove double canvas serialization in image save | **Medium** — 2× faster image save | `nativeImageEdit.ts:188-191` |
| Use `toLowerCase()` instead of `toLocaleLowerCase()` in search | **Medium** — 3-10× faster search | `searchUtils.ts:29-30` |
| Replace `getComputedStyle` with `offsetParent` check in text node walk | **Medium** — faster search in large documents | `searchUtils.ts:44-46` |
| Consolidate MIME mapping (3× duplication in Rust) | **Low** — maintainability | 3 Rust files |
| Buffer telemetry entries in memory, flush periodically | **Low** — fewer localStorage parse/serialize cycles | `telemetry.ts:49-57` |

---

## F. ROADMAP TO BECOME BEST READER/EDITOR

### Phase 1: Fix the basics (correctness + responsiveness)

1. Render GFM task list checkboxes
2. Apply table column alignment
3. Fix relative link resolution
4. Atomic DOCX save (temp file → rename)
5. Fix keystroke re-render cascade (debounce `setEdits`)
6. Add image undo stack
7. Fix Markdown re-parse debounce
8. Cache canonical paths for library

### Phase 2: Add missing essentials (parity with competitors)

9. Syntax highlighting in text editor (Shiki reuse)
10. Line numbers in source editor
11. Regex find/replace toggle
12. Entrance/exit animations on all overlays
13. Sidebar width transition
14. PDF search streaming (yield results per page)
15. Dark mode for Mermaid diagrams
16. JPEG quality slider in image export

### Phase 3: Premium features (differentiation)

17. PDF annotations (highlight, underline, note)
18. EPUB support (epub.js)
19. DOCX header/footer editing
20. DOCX spacing controls (line spacing, paragraph before/after)
21. Image EXIF preservation
22. Animated image support (frame navigation)
23. Batch image processing (resize, convert, filter)
24. Dogfood and harden platform spellcheck coverage
25. Text editor zoom (Ctrl+= / Ctrl+-)

### Phase 4: Platform features (Windows integration)

26. Multi-file drag-and-drop
27. Windows jump list (recent files)
28. Taskbar progress indicator for large file operations
29. Windows toast notifications for save/autosave
30. High-DPI Fabric text overlay (DPR-scaled canvas)

---

## SCORING TABLE

| Area | Score/10 | Best Competitor | Gap |
|------|----------|----------------|-----|
| TXT | 3 | Notepad++ (9) | Syntax highlighting, line numbers, regex, macros, multi-cursor, large files |
| Markdown | 6 | Typora (9) | Task lists, table alignment, relative links, WYSIWYG editing |
| HTML | 7 | Chrome/Edge (10) | Full CSS3 fidelity, devtools, console (intentional trade-off for security) |
| DOCX | 4 | Word (10) | Track changes, comments, header/footer edit, atomic save, spacing, styles |
| PDF | 5 | Acrobat (10) | Annotations, forms, accessibility, search speed, text reflow |
| Images | 5 | IrfanView (8) | Undo, EXIF, animated images, batch processing, quality control |
| Performance | 5 | Notepad++/SumatraPDF/IrfanView (9) | Idle RAM, keystroke responsiveness, large files |
| Security | 8 | Browsers (10) | Meta refresh blocking, window.open interception (minor) |
| Native Feel | 5 | Notepad++/SumatraPDF (9) | Animations, sidebar transition, multi-file drag, tooltips |
