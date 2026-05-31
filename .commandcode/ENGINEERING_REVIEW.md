# ViewRight Engineering Review

Comprehensive code-level audit of every subsystem. All findings are backed by actual code references.

---

## 1. TEXT SYSTEM (TXT)

### 1.1 Loading & Editing

ViewRight has **two editor paths** for `.txt` files:

- **`TextEditor`** (`src/documents/txt/TxtEditor.tsx`) — `<textarea>`-based plain-text editor with optional Markdown source toolbar. Uses uncontrolled `<textarea>` (`defaultValue`) to preserve native undo/redo. Syncs DOM only on external changes via `useEffect` comparing `ta.value !== text`.
- **`ViewRightTextEditor`** (`src/documents/txt/ViewRightTextEditor.tsx`) — `contentEditable`-based WYSIWYG editor that treats `.txt` as Markdown, converting between HTML and Markdown on load/save. Uses `document.execCommand` for formatting. **Not ProseMirror** — the WYSIWYG editor uses the browser's native `contentEditable` API.

### 1.2 Encoding Detection

End-to-end flow:

1. **Rust** (`src-tauri/src/documents.rs:133-142`): Fast-path UTF-8 → `chardetng` + `encoding_rs` for legacy encodings
2. **Bridge** (`src/state/bridge.ts:69`): `encoding: raw.encoding ?? "UTF-8"` passed to `LoadedDocument`
3. **Save** (`src-tauri/src/documents.rs:148-165`): Preserves original encoding; **silently upgrades to UTF-8** if edited content has unmappable characters

**Finding: No encoding indicator in the editor UI.** Neither `TextEditor` nor `ViewRightTextEditor` receive the `encoding` field — no user indication of active encoding, no override mechanism.

### 1.3 Large File Handling

**Hard limit:** 20 MB for text files (`src-tauri/src/documents.rs:16`). Enforced in Rust.

**No virtualization or chunking.** Neither editor uses virtualization. The `<textarea>` and `contentEditable` div both hold the entire document content.

**Performance benchmark** (`src/documents/txt/editorLargeFile.test.ts`): Tests 1 MB string operations only — not actual DOM rendering. **No benchmark for the `contentEditable` WYSIWYG editor.**

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `ViewRightTextEditor.tsx:54-57` | WYSIWYG runs `turndown.turndown(ref.current.innerHTML)` on 200ms debounce on full DOM — no virtualization for large files |
| **High** | `ViewRightTextEditor.tsx:76-81` | Entire WYSIWYG depends on deprecated `document.execCommand` |
| **Medium** | `ViewRightTextEditor.tsx:49` | `mdToSafeHtml(text)` in `useEffect` with no error boundary — `marked.parse()` can throw |
| **Medium** | `ViewRightTextEditor.tsx:58-62` | `serialize()` runs on `setTimeout(fn, 200)` — not `requestIdleCallback`, causes jank during rapid typing |

### 1.4 WYSIWYG ↔ Markdown Conversion

- **Markdown → HTML** (`src/documents/txt/richTextMarkdown.ts:20-22`): `marked.parse()` + `DOMPurify.sanitize()` (forbids `<style>` tags and `style` attributes)
- **HTML → Markdown** (`ViewRightTextEditor.tsx:54-57`): `TurndownService` with GFM plugin, configured for ATX headings, fenced code blocks, `-` bullet lists, `*` emphasis
- **Round-trip is inherently lossy.** `marked` normalizes whitespace; `turndown` produces standardized Markdown regardless of input style.

### 1.5 Search

**Source search** (`src/documents/txt/useTextSearch.ts`): `findLiteralMatches()` with backdrop `<mark>` overlay behind textarea.

**Rich text search** (`src/documents/txt/useRichTextSearch.ts`): DOM tree walk via `getVisibleTextNodes()`, matches via `findLiteralMatches()`, highlights via CSS Custom Highlight API.

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `useRichTextSearch.ts:62-73` | Replace destroys inline formatting across boundaries — `range.deleteContents()` + `insertNode(text)` removes formatting |
| **Medium** | `useRichTextSearch.ts:75-88` | `replaceAll` uses stale DOM node refs after first mutation |
| **Medium** | `searchUtils.ts:97` | CSS Custom Highlight API has no fallback — invisible matches in older webviews |
| **Medium** | `searchUtils.ts:29-30` | `toLocaleLowerCase()` without locale — Turkish İ/ı and German ß edge cases |
| **Low** | `searchUtils.ts:78-83` | `mapOffsetToDOM` fallback silently returns wrong position instead of failing |

---

## 2. MARKDOWN SYSTEM

### 2.1 Parsing Pipeline

**File:** `src/documents/markdown/parseMarkdown.ts`

Unified/remark pipeline built once at module scope:
```
remarkParse → remarkGfm → remarkFrontmatter(["yaml"]) → remarkMath → remarkSmartypants
```

Extensions: GFM (tables, strikethrough, task lists, autolinks), YAML frontmatter, math (`$...$` / `$$...$$`), smartypants (typographic substitutions).

**Not supported:** remark-directive, remark-gemoji, remark-obsidian-callout (custom detector instead), inline footnotes (`^[text]`).

### 2.2 Code Blocks — Shiki

**File:** `src/documents/markdown/CodeBlock.tsx`

Lazy singleton highlighter, on-demand language loading, dual themes (`github-light` / `github-dark`), CSS variable-based colors. Copy button with 1.2s toast.

| Severity | Location | Issue |
|----------|----------|-------|
| **Low** | `CodeBlock.tsx:12` | `langs: []` in `createHighlighter` — first block per language pays lazy-load latency |
| **Info** | `CodeBlock.tsx:38-42` | No line numbers support |

### 2.3 Math — KaTeX

**File:** `src/documents/markdown/Math.tsx`

Static CSS import at build time, lazy JS engine. `katex.renderToString()` with `throwOnError: false` — **silently falls back to raw TeX on error** with no visual error indicator.

### 2.4 Mermaid Diagrams

**File:** `src/documents/markdown/MermaidBlock.tsx`

Lazy singleton, `securityLevel: "strict"`, `htmlLabels: false` (SVG `<text>` not `<foreignObject>`). Output sanitized with DOMPurify (`ADD_TAGS: ["style"]`).

| Severity | Location | Issue |
|----------|----------|-------|
| **Low** | `MermaidBlock.tsx:13` | Theme hardcoded to `"neutral"` — no dark mode support, `bg-white` container clashes in dark themes |
| **Low** | `MermaidBlock.tsx:25` | Global counter increments forever (very minor) |
| **Low** | `MermaidBlock.tsx:55` | No resize/responsive handling — large diagrams require horizontal scrolling |

### 2.5 Tables

**Plain renderer** (`src/documents/markdown/renderNodes.tsx:131-148`): First row always `<th>`. **GFM column alignment (`:---:`, `---:`) is ignored** — `node.align` array is available but not used.

**Rich table** (`src/documents/markdown/detectors/richTable.ts`): Sortable columns, numeric bar visualization, sticky header.

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `renderNodes.tsx:120-124` | Table column alignment from GFM spec is ignored |
| **Low** | `detectors/richTable.ts:25` | `isNumeric` false positive: whitespace-only cells pass `Number("") === 0` |
| **Low** | `components/index.tsx:127` | Sticky header has no `z-index` — may be overlapped during scroll |

### 2.6 Links & Images

**Links** (`renderNodes.tsx:87-107`): All non-anchor links call `openExternal(url)` on Ctrl/Cmd+click. Plain clicks do nothing (no in-app navigation).

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `renderNodes.tsx:75-90` | Relative links (`./other-doc.md`) passed raw to `openExternal` — will fail silently |
| **Low** | `renderNodes.tsx:108` | Relative image paths not resolved |
| **Low** | `renderNodes.tsx:108` | No `loading="lazy"`, no width/height (CLS), no error fallback, `node.title` ignored |

### 2.7 Footnotes

**File:** `src/documents/markdown/footnotes.ts`

Collects `footnoteDefinition` nodes from top-level only. Inline footnotes (`^[text]`) not supported (no `remark-footnotes` plugin). Undefined references render `[?]` with no warning.

### 2.8 Outline / TOC

**File:** `src/documents/markdown/Outline.tsx`

`IntersectionObserver` scroll-spy with `rootMargin: "0px 0px -70% 0px"`. Only headings with `depth <= 3` shown. Only renders when `headings.length >= 2`.

**Finding:** `tree.children.filter()` only considers top-level headings — headings nested inside blockquotes or lists are missed.

### 2.9 Dead Data

| Severity | Location | Issue |
|----------|----------|-------|
| **Low** | `detectors/richTable.ts:17` | `align` field computed but never rendered |
| **Low** | `detectors/frontmatter.ts:8` | `raw` YAML field stored but never rendered |
| **Low** | `footnotes.ts:31-34` | `slug()` re-export is a near-dead safety net (belongs in `headingSlugs.ts`) |

### 2.10 Correctness Gaps

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `renderNodes.tsx:110-111` | GFM task list checkboxes (`- [x]`) not rendered — shows plain bullet points |
| **Medium** | `MarkdownView.tsx:31-38` | Full re-parse on every source change — no incremental parsing or debouncing |
| **Low** | `CodeBlock.tsx:30` | N independent `useEffect`s for N code blocks — no batch highlighting |

---

## 3. HTML SYSTEM

### 3.1 Rendering Modes

**Interactive Mode** (`src/documents/html/HtmlDocument.tsx:155-165`):
- `sandbox="allow-scripts"` — opaque origin
- Local relative scripts inlined; remote scripts replaced with placeholders
- CSP: `default-src 'none'; connect-src 'none'` — **no network at all**
- Live CSS hot-apply via bridge postMessage

**Safe Mode** (`src/documents/html/HtmlViewer.tsx:136-143`):
- `sandbox="allow-same-origin"` — same-origin but no script execution
- DOMPurify strips: `script`, `iframe`, `object`, `embed`, `form`, event handlers
- CSP: `default-src 'none'` — no network, no inline scripts

### 3.2 Bridge Script Communication

**Frame side** (`src/documents/html/htmlBridgeScript.ts:17-174`): Session-scoped messages (UUID), link interception, Ctrl+F interception, in-frame find engine (CSS Custom Highlight API), scroll reporting.

**Host side** (`HtmlDocument.tsx:130-150`): Validates `event.source === iframe.contentWindow` AND `data.sessionId === sessionId`.

**Eight message types** defined in `htmlInteractiveProtocol.ts:8-16`.

### 3.3 Navigation

**State machine** (`src/documents/html/useHtmlNavigation.ts:22-110`): `activePath`, `history` stack, `historyIndex`. Navigation via `grantRelativeFile()` IPC with containment check. Blocked links show a prompt with "Locate file…", "Copy link", "Dismiss".

### 3.4 Source Editor Drawer

Right panel with draggable splitter (default 460px, min 280px). Uses `TextEditor` component. CSS-only edits hot-applied via bridge; structural edits trigger 250ms debounced full rebuild.

### 3.5 HTML Site Sessions

**File:** `src/app/useHtmlSession.ts`

One tab = one session identified by `entryPath`. Sub-pages get their own `HtmlPageBuffer` (`original`, `edited`, `encoding`, `fingerprint`). Save All iterates dirty pages, stops on first failure. Fingerprint re-check before write catches concurrent edits.

### 3.6 Security

**Defense in depth (Interactive):** Sandbox → opaque origin, CSP → no network, script containment → local only, session UUID, source validation, Rust-side path containment, link brokering.

**Defense in depth (Safe):** Sandbox → no scripts, DOMPurify, CSP → no network, asset inlining.

| Severity | Location | Issue |
|----------|----------|-------|
| **Info** | `htmlInteractive.ts:103` | `postMessage` uses target `"*"` — safe due to opaque origin but not best practice |
| **Info** | `htmlInteractiveProtocol.ts:29` | `requestId` is `Math.floor(Math.random() * 2^32)` — collision possible (UUID would be safer) |
| **Low** | `useHtmlNavigation.ts:58-59` | `openExternal` relies on Rust scheme-allowlist for JS URI filtering at click time |
| **Low** | `HtmlDocument.tsx:113-115` | `stopped` state doesn't propagate to preview iframe immediately (one extra render cycle) |

---

## 4. DOCX SYSTEM

### 4.1 Loading Pipeline

Multi-stage: Binary fetch → `fetch(url).arrayBuffer()` → vendor `parseDocx(buffer)` (12-stage pipeline: unzip, relationships, theme, styles, numbering, media, body, headers/footers, footnotes/endnotes, comments, template variables, font preloading) → `toProseDoc()` (ProseMirror conversion) → `PagedEditor` layout.

### 4.2 Editing Engine

**ProseMirror** with custom schema: `doc`, `paragraph`, `text`, `table`, `tableRow`, `tableCell`, `image`, `pageBreak`, `textBox`, `hardBreak`, `horizontalRule`, `shape`, `sdt`, `math` nodes; 18 marks including `bold`, `italic`, `underline`, `strike`, `hyperlink`, `comment`, `insertion`, `deletion`, etc.

Three modes: `'editing'` (direct), `'suggesting'` (track changes), `'viewing'` (read-only).

### 4.3 Formatting Preservation

Round-trip: `DOCX → parseDocx → Document → toProseDoc → PM → [edits] → fromProseDoc → Document → serializeDocument → document.xml → repackDocx → DOCX`

Key preservation: `paraId` retention (critical for selective save + comment anchoring), style chain round-trip, mark coalescing, section properties, theme/font table/settings preserved byte-for-byte.

**Selective save** (`vendor/docx-editor/packages/core/src/selectiveSave.ts`): Patches only changed `<w:p>` paragraphs by `w14:paraId` offset. Falls back to full repack on structural changes, untracked changes, new images/hyperlinks, or reply comments.

### 4.4 Tables, Images, Headers/Footers

**Tables:** Full `<w:tbl>` support — cell merge, grid spans, column widths, floating tables. PM schema: `table > tableRow > tableCell` with `colwidth`, `rowspan`, `colspan`.

**Images:** Inline and floating, EMU↔px conversion, wrap distances. New images registered with rIds during save.

**Headers/Footers:** Parsed per-relationship, double-click opens inline PM editor, serialized back to ZIP.

### 4.5 Bridge Architecture

`DocxHostToolbarContext` interface: ViewRight owns visible toolbar and menus; Eigenpal owns engine, layout, dialogs, selection restoration. `ctxRef` pattern prevents stale closures in menu callbacks.

### 4.6 Save

Selective vs full decision: Checks `getChangedParagraphIds`, `hasStructuralChanges`, `hasUntrackedChanges`. Reply comments force full repack. `Uint8Array` slicing prevents pool garbage. Vendor's own "Open" feature excluded from menus (data-loss guard).

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `useFileIO.ts:59-61` | `injectReplyRangeMarkers` mutates document in-place — if save fails after mutation, in-memory model is corrupted |
| **Info** | `DocxPane.tsx:118` | `Uint8Array` slicing correctly handles pooled ArrayBuffers |

### 4.7 DOCX Search

Custom ProseMirror plugin (`src/documents/docx/docxFind.ts`) attached to vendor's live `EditorView`. Walks all textblocks, flattens inline text, uses `findLiteralMatches`. Matches never span paragraph boundaries. **Replace preserves marks** — reads marks from `doc.resolve(r.from).marks()` and applies to replacement text. `replaceAll` applies last→first to preserve offsets.

### 4.8 Vendor Upgrade Guards

`vendor-upgrade-guard.test.ts` verifies 4 critical props still exist on vendor's `.d.ts` (`renderToolbar`, `onEditorViewReady`, `disableFindReplaceShortcuts`, `showOutline`) and that `prosemirror-*` resolves to exactly one version in `pnpm-lock.yaml`.

`docx-adapter-boundary.test.ts` verifies vendor's toolbar is stripped, host toolbar is rendered, and vendor's "Open" feature is excluded.

---

## 5. PDF SYSTEM

### 5.1 Loading

**Worker** (`src/documents/pdf/PdfViewer.tsx:4,8`): pdfjs worker imported as bundled URL via Vite's `?url` suffix — fully offline.

**Document loading** (`PdfViewer.tsx:85-123`): `pdfjs.getDocument({ url })` where `url` is `viewright-stream://localhost/{token}`. Backend resolves token via PathBroker, serves range requests with 206 Partial Content. `Cache-Control: no-store` prevents caching.

**Password-protected PDFs** (`PdfViewer.tsx:98-110`): `task.onPassword` intercepted; shows React modal (`PdfPasswordPrompt.tsx`) with retry support.

### 5.2 Rendering

**Canvas rendering** at `devicePixelRatio` for HiDPI. Text layer via `pdfjs.TextLayer` for native selection.

**Virtualization** (`PdfViewer.tsx:198-211`): `IntersectionObserver` with `rootMargin: "150% 0px"`. Pages leaving viewport are **destroyed** (render task canceled, DOM cleared). Only ~3-5 pages rendered at a time.

**Slot pre-allocation** (`PdfViewerBody.tsx:51-62`): All `numPages` slots as empty `<div>`s with explicit dimensions. Mixed-orientation handled via per-page measured sizes.

### 5.3 Zoom

Bounds: 0.25× to 5×. Manual zoom: ±0.15 per click. Fit-to-width / fit-to-page with `ResizeObserver` auto-recompute. **Zoom causes full re-render flash** — all rendered pages torn down and recreated.

### 5.4 Navigation

`goToPage` via `scrollIntoView`. Current page tracking: finds slot whose vertical center is closest to viewport center (rAF debounced). Initial page restore uses rAF polling loop (up to 30 frames). Outline destination supports named destinations and explicit page-ref.

### 5.5 Search

**Custom implementation** — NOT pdfjs's `PDFFindController`.

Text extraction: Iterates ALL pages sequentially, calling `page.getTextContent()`. **Blocks UI for several seconds on 500+ page PDFs.** Text cached in `pageTextRef` (never cleared except on URL change).

Approximate design: Match count from `getTextContent()` items joined with spaces; highlights applied per text-layer `<span>`. Queries straddling text-item boundaries counted but not highlighted.

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `usePdfSearch.ts:68-83` | Sequential text extraction from ALL pages blocks UI for seconds on large PDFs |
| **Medium** | `PdfViewer.tsx:198-211` | Zoom tears down all rendered pages — visible flash |
| **Medium** | `usePdfSearch.ts:22` | `pageTextRef` never cleared — 10-50 MB cached strings for 500-page PDF |
| **Medium** | `PdfThumbnails.tsx:24` | Thumbnails never evicted — ~50-100 MB GPU/CPU for 500-page PDF |
| **Low** | `PdfViewer.tsx:110-116` | No `page.cleanup()` calls — pages may hold internal resources |

---

## 6. IMAGE SYSTEM

### 6.1 Loading

Dual-source: `doc.assetUrl` (Tauri stream URL for display) and `doc.content` (base64 data URL for canvas export). Display uses stream URL; export uses data URL for same-origin canvas access.

### 6.2 Zooming/Panning

`ImageTransform` state: `zoom`, `offsetX/Y`, `rotation`, `flipX/Y`, `mode` ("fit" | "actual" | "free"). Zoom bounds: 0.1× to 8×. Exponential wheel zoom (`Math.exp(-deltaY * 0.0015)`) anchored at pointer. Double-click toggles fit↔actual.

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `ImageViewer.tsx:92-95`, `imageViewerState.ts:12,85-89` | View rotation vs edit rotation desync — `fitZoom` and `canPan` compute bounds using stale `transform.rotation` instead of actual `edit.rotation` |

### 6.3 Adjustments

`NativeImageEdit.adjustments`: brightness, contrast, saturation, hue, grayscale, sepia, blur. Applied as CSS filter on display; `ctx.filter` on export. CSS filter string: `brightness(%) contrast(%) saturate(%) hue-rotate(deg) grayscale(%) sepia(%) blur(px)`.

### 6.4 Text Overlay (Fabric.js)

`FabricTextOverlay.tsx`: Transparent canvas overlay sized to image. `fabric.Textbox` objects with normalized coordinates (0-1 fractions). `normalizeScale` bakes Fabric's `scaleX`/`scaleY` back into `width` and `fontSize` after drag-resize.

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `nativeImageEdit.ts:204-221` vs `FabricTextOverlay.tsx:130` | Export word-wrap algorithm differs from Fabric Textbox — different line breaks between preview and export |

### 6.5 Cropping

Uses `react-image-crop` library. Default crop: 82% centered. Aspect ratios: free, 1:1, 4:3, 3:2, 16:9, 9:16. Pixel↔percent bidirectional conversion with clamping.

### 6.6 Save

Pipeline: `loadImage(dataUrl)` → offscreen canvas → apply filters → rotate/flip/draw cropped region → render text layers → `toDataURL` + `toBlob`.

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `nativeImageEdit.ts:188-191` | Double canvas serialization — both `toDataURL` and `toBlob` called, doubling encoding time |
| **High** | `nativeImageEdit.ts:191`, `useFormatDirtyState.ts:63-71` | `dataUrl` in payload computed but never used for writing — wasted encoding time + memory |
| **Medium** | `ImageViewer.tsx:69-74` | `JSON.stringify` comparison on every edit (including slider drags at 60fps) |
| **Medium** | Multiple files | 4-5 simultaneous copies of image in memory (display img, crop img, Fabric canvas, export Image, data URL string) |
| **Medium** | `nativeImageEdit.ts:126-191` | No EXIF/metadata preservation on export |
| **Low** | `imageSave.ts:66-77` | `dataUrlToArrayBuffer` and `base64ToArrayBuffer` exported but never called |
| **Low** | `imageViewerState.ts:20-22` vs `nativeImageEdit.ts:65-67` | Duplicate `normalizeRotation` implementations |
| **Info** | `nativeImageEdit.ts:188` | JPEG quality hardcoded at 0.92, no user control |

---

## 7. ARCHITECTURE

### 7.1 Modularity

**Strengths:**
- Clean separation: Rust backend (security, I/O, persistence) ↔ React frontend (UI, editing)
- Document lifecycle fully encapsulated in hooks: `useDocuments`, `useDocumentTabs`, `useViewState`, `useLibrary`, `useHtmlSession`, `useFormatDirtyState`
- Each format has its own directory under `src/documents/`
- Path Broker security model is well-designed — opaque tokens prevent path injection
- Vendor DOCX editor cleanly isolated via `DocxHostToolbarContext` bridge

**Weaknesses:**
- `useDocuments.ts` is a monolith — owns open/save/close lifecycle, dirty model, conflict flows, format-specific save-as logic, and all three save-as patterns are copy-pasted
- `App.tsx` composes 10+ hooks — high cognitive load, though each hook is focused
- MIME mapping duplicated 3 times in Rust (`documents.rs`, `binary_stream.rs`, `html_assets.rs`)

### 7.2 Layering

```
Presentation (Sidebar, Toolbar, DocActionBar, chrome dialogs)
    ↓
Document Router (lazy-loaded viewers)
    ↓
Application Logic (hooks)
    ↓
State / Bridge (IPC wrapper)
    ↓
Tauri Backend (Rust)
```

Dependency direction is clean — lower layers never import from higher layers. The bridge layer (`bridge.ts`, `library.ts`) is the only coupling point.

**Finding:** `invoke` helper duplicated identically in `bridge.ts:8-11` and `library.ts:8-11`.

### 7.3 Maintainability

- TypeScript strict mode enabled
- Test coverage has grown beyond the earlier 13-test snapshot; the current tree contains 31 test/spec files, including TXT editor, large-file benchmark, text editing, SettingsPanel, adapter-boundary, and vendor-upgrade-guard tests.
- Encoding round-trip well-tested
- HTML interactive CSP tested with explicit security invariants

**Finding:** `capabilitiesFor` is the single source of truth for format permissions — well-designed.

### 7.4 Dead Code

| Location | Item |
|----------|------|
| `src/app/App.tsx.bak` | Backup file tracked in repo |
| `src/documents/searchUtils.ts:8-10` | `escapeRegExp` exported but unused |
| `src-tauri/src/commands/library.rs:55,65` | `format` params sent by frontend but ignored |
| `src-tauri/src/commands/common.rs:8-15` | `authorize_existing_for_read` duplicates `require_existing_file` |
| `src/documents/image/imageSave.ts:57-61` | `ensureImageOutputPath` exported but never called |
| `src/documents/image/imageSave.ts:66-77` | `dataUrlToArrayBuffer` and `base64ToArrayBuffer` exported but never called |
| `src/documents/markdown/detectors/richTable.ts:17` | `align` field computed but never rendered |
| `src/documents/markdown/detectors/frontmatter.ts:8` | `raw` field stored but never rendered |
| `src/documents/markdown/footnotes.ts:31-34` | `slug()` re-export is near-dead safety net |

---

## 8. PERFORMANCE

### 8.1 Startup

- Window starts hidden (`"visible": false`), revealed after first paint via `useReadyShow()`
- Heavy viewers are `React.lazy()` for code-splitting
- KaTeX CSS statically imported into markdown chunk (loaded even if no math)
- Shiki highlighter + WASM lazy-loaded on first code block

### 8.2 File Open Speed

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `commands/library.rs:19-26` | `list_recent`/`list_pinned` do 2 filesystem syscalls per entry (metadata + canonicalize) — 140 syscalls for 70 entries |
| **Medium** | `useDocuments.ts` (`open`) | 6 sequential IPC calls per file open — `recordRecent`, `syncPinned`, `refreshLibrary` could be parallel |
| **Medium** | `commands/html_assets.rs:71-97` | ~7 filesystem syscalls per HTML asset — 140 syscalls for 20-asset page |
| **Medium** | `documents.rs:179-184` | ~134 MB peak for a single 50 MB image (intermediate base64 + data URL alive simultaneously) |

### 8.3 Render Speed

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `MarkdownView.tsx:31-38` | Full re-parse on every source change — no incremental parsing or debouncing |
| **Medium** | `CodeBlock.tsx:30` | N independent highlight effects for N code blocks — no batch approach |
| **Medium** | `searchUtils.ts:44-46` | `getVisibleTextNodes` calls `getComputedStyle` on every DOM element during search |

### 8.4 Save Speed

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `nativeImageEdit.ts:188-191` | Double canvas serialization (toDataURL + toBlob) on every image save |
| **Medium** | `bridge.ts:130-136` | `arrayBufferToBase64` creates intermediate arrays per 32KB chunk — 1,600 temp arrays for 50MB DOCX |

### 8.5 Keystroke Performance

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `useDocumentTabs.ts:33-36` + `useDocuments.ts` (`titleFor`) | Every keystroke: `setEdits` → re-render → `titleFor` depends on entire `edits` record → cascading re-render of all tab consumers |
| **Medium** | `ImageViewer.tsx:69-74` | `JSON.stringify` comparison on every edit operation including slider drags at 60fps |
| **Medium** | `ViewRightTextEditor.tsx:58-62` | `turndown` serializes full `innerHTML` on 200ms debounce |

### 8.6 Memory Usage

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `usePdfSearch.ts:22` | `pageTextRef` caches extracted text for all pages — never cleared (10-50 MB for 500-page PDF) |
| **Medium** | `PdfThumbnails.tsx:24` | Thumbnails never evicted (~50-100 MB for 500-page PDF) |
| **Medium** | Multiple image files | 4-5 simultaneous copies of image in memory |
| **Medium** | `bridge.ts:54` | Data URL string held in React state for images (~27 MB for 20 MB image due to base64) |
| **Low** | `documents.rs:179-184` | Image read creates base64 + data URL simultaneously (~134 MB peak for 50 MB image) |

---

## 9. CROSS-CUTTING RESOURCE ISSUES

### 9.1 Re-render Cascades

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `useDocuments.ts` (`titleFor`) | Depends on entire `edits` record — every keystroke in any document re-renders all tab consumers |
| **High** | `useDocuments.ts` (`isDirty`) | `docxDirty`/`imageDirty` are `useState<Set>` — every toggle creates new Set → new `isDirty` identity → cascading re-render |
| **Medium** | `useSearchController.tsx:47-50` | `onClose` is unstable inline arrow — FindBar re-renders every parent render |
| **Medium** | `DocumentRouter.tsx:43-53` | `html` prop is fresh object every render; `DocumentRouter` not memoized |

### 9.2 Excessive IPC

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `useDocuments.ts` (`activate`) | 2 IPC calls per tab switch (`watchFile` + `fileFingerprint`) — no deduplication |
| **Medium** | `useDocuments.ts` (`open`) | 6 sequential IPC calls — could be parallelized |
| **Low** | `telemetry.ts:49-57` | JSON parse + serialize on every log call from localStorage |

### 9.3 Race Conditions

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `useDocuments.ts` (`activate`) | No cancellation — rapid tab switches race, stale `fileFingerprint` can trigger wrong-tab reload |
| **Medium** | `useDocumentRuntimeEffects.ts:55-86` | Launch restore IIFE has no cancellation guard — state setters called on unmounted component |
| **Medium** | `useDocuments.ts` (`open`) | Double-click triggers duplicate IPC for same path before deduplication |
| **Medium** | `path_broker.rs:142-192` | TOCTOU race between `revoke_path` and `grant_stream_token` |

### 9.4 Memory Leaks

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `documentPrinting.ts:9-25` | `printPdf` iframe leaks if `onload` never fires — no `onerror`, no timeout fallback |
| **Medium** | `telemetry.ts:97-104` | `installTelemetry` stacks duplicate event listeners on HMR |
| **Medium** | `bridge.ts:173-181` | `installExternalLinkGuard` wraps `window.open` repeatedly on HMR |
| **Medium** | `useSearchController.tsx:27-30` | Doesn't call `searchProvider?.close()` on path change — previous provider holds stale state |

### 9.5 Error Handling Gaps

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `useDocumentRuntimeEffects.ts:56-86` | If launch restore throws, `hydrated.current` stays `false` forever — silently disables session persistence |
| **Medium** | `useDocuments.ts` (`activate`) | `watchFile` failure not caught — propagates as unhandled rejection |
| **Medium** | `searchUtils.ts:79-82` | `mapOffsetToDOM` throws on empty documents — crashes find operation |
| **Low** | `documentPrinting.ts:6-8` | `printPdf` fetch failure is completely silent |
| **Low** | `binary_stream.rs:109,123` | All backend errors collapse to 404 |

---

## 10. RUST BACKEND ISSUES

### 10.1 Allocation Waste

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `documents.rs:76` | `format_of` allocates `String` via `to_ascii_lowercase()` on every call |
| **Medium** | `binary_stream.rs:21` | `stream_mime` allocates per request |
| **Medium** | `commands/html_assets.rs:19-34` | `asset_mime` allocates per asset |
| **Medium** | `binary_stream.rs:37-43` | `max_stream_bytes` double-allocates (`to_string_lossy` + `format_of`) |
| **Low** | `commands/document_io.rs:17-18` | `format_of` called redundantly (already computed inside `documents::read`) |

### 10.2 Lock Contention

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `persistence.rs:123-140` | `toggle_pin` acquires DB lock twice — TOCTOU between check and mutation |
| **Medium** | `persistence.rs:77+` | All DB methods use `.lock().unwrap()` — mutex poison crashes app |

### 10.3 File I/O

| Severity | Location | Issue |
|----------|----------|-------|
| **High** | `commands/library.rs:19-26` | `list_recent`/`list_pinned` do N×2 filesystem syscalls per call |
| **Medium** | `html_assets.rs:80,94` | Double `canonicalize` for doc path |
| **Medium** | `html_assets.rs:43` | Re-canonicalize same containment dir per asset call |
| **Low** | `commands/document_io.rs:44-49` | Double `stat` in `file_fingerprint` |

### 10.4 Redundant Code

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | 3 files | MIME mapping duplicated in `documents.rs`, `binary_stream.rs`, `html_assets.rs` |
| **Low** | `commands/library.rs:55,65` | `format` params sent by frontend but discarded and recomputed |
| **Low** | `commands/common.rs:8-15` | `authorize_existing_for_read` duplicates `path_broker::require_existing_file` |

### 10.5 Thread Safety

| Severity | Location | Issue |
|----------|----------|-------|
| **Medium** | `path_broker.rs:142-192` | TOCTOU race: `revoke_path` vs `grant_stream_token` — stream token can survive revocation |
| **Low** | `lib.rs:29` | `std::env::set_var` is unsafe in multi-threaded context — Rust 2024 edition makes this a hard error |

---

## 11. SUMMARY: ALL ISSUES BY SEVERITY

### Critical / High (17 issues)

1. **TXT**: WYSIWYG `contentEditable` has no virtualization — `turndown`, `marked`, `DOMPurify` process full document (`ViewRightTextEditor.tsx:54-57`)
2. **TXT**: Entire WYSIWYG depends on deprecated `document.execCommand` (`ViewRightTextEditor.tsx:76-81`)
3. **Markdown**: Full re-parse on every source change — no incremental parsing or debouncing (`MarkdownView.tsx:31-38`)
4. **Markdown**: GFM task list checkboxes not rendered (`renderNodes.tsx:110-111`)
5. **PDF**: Sequential text extraction from ALL pages blocks UI for seconds on large PDFs (`usePdfSearch.ts:68-83`)
6. **Image**: View rotation vs edit rotation desync — zoom/pan bounds compute wrong after rotation (`ImageViewer.tsx:92-95`)
7. **Image**: Double canvas serialization on every save (`nativeImageEdit.ts:188-191`)
8. **Image**: `dataUrl` in payload computed but never used (`nativeImageEdit.ts:191`)
9. **Performance**: Every keystroke cascades re-renders via `setEdits` → `titleFor` depends on entire `edits` record (`useDocuments.ts`, `useDocumentTabs.ts:33-36`)
10. **Performance**: `isDirty` identity churns on every DOCX/image dirty toggle (`useDocuments.ts`, `useFormatDirtyState.ts:38`)
11. **Race**: `activate` has no cancellation — rapid tab switches race (`useDocuments.ts`)
12. **Memory**: `printPdf` iframe leaks if `onload` never fires (`documentPrinting.ts:9-25`)
13. **Memory**: `installTelemetry` / `installExternalLinkGuard` stack on HMR (`telemetry.ts:97-104`, `bridge.ts:173-181`)
14. **Error**: Launch restore throws → `hydrated` never set → session persistence silently disabled (`useDocumentRuntimeEffects.ts:56-86`)
15. **Rust**: `list_recent`/`list_pinned` do N×2 filesystem syscalls per call (`commands/library.rs:19-26`)
16. **DOCX**: `injectReplyRangeMarkers` mutates document in-place — corrupted model on save failure (`useFileIO.ts:59-61`)
17. **HTML**: No encoding override UI for text files (no location — absent feature)

### Medium (38 issues)

Detailed in sections above. Key categories:
- Markdown: table alignment ignored, relative links broken, relative images unresolved
- PDF: zoom flash, search text cache never cleared, thumbnail memory
- Image: 4-5 copies in memory, JSON.stringify on every edit, export word-wrap mismatch, no EXIF preservation
- Architecture: 6 sequential IPC per file open, duplicate `invoke` helper, 3× MIME mapping in Rust
- Rust: `to_ascii_lowercase()` allocations per request, double lock in `toggle_pin`, mutex unwrap-panics, double canonicalize per asset, TOCTOU race in path broker

### Low (26 issues)

Detailed in sections above. Key categories:
- Dead code: backup file, benchmark in production, unused exports, unused params
- Minor UX: no line numbers in code blocks, mermaid no dark mode, no lazy image loading
- Minor safety: `javascript:` URLs not filtered at insertion time, `postMessage` target `"*"`
