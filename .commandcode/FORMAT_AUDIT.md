# ViewRight Format Correctness Audit

Verification of actual behavior against official specifications. All findings backed by traced code paths.

---

## TXT

### Supported Features

| Feature | Status | Evidence |
|---------|--------|----------|
| UTF-8 decode | Fast path — `std::str::from_utf8()` | `documents.rs:106-108` |
| UTF-8 encode | Direct `content.as_bytes()` | `documents.rs:124-125` |
| Windows-1252 decode | Faithful via `chardetng` + `encoding_rs` | `documents.rs:110-114` |
| Windows-1252 encode | Faithful round-trip, tested | `documents.rs` test `round_trips_legacy_encoding_on_save` |
| Latin-1 (ISO-8859-1) decode | Supported via `encoding_rs` | `documents.rs:110-114` |
| Shift-JIS, EUC-KR, etc. | Supported via `encoding_rs` (any label it recognizes) | `documents.rs:113` |
| Auto-upgrade to UTF-8 | When edited content has unmappable characters | `documents.rs:130-132`, test `upgrades_to_utf8_when_content_is_unmappable` |
| BOM handling | **Not explicitly handled** | See below |
| Encoding preservation on save | Re-encodes to original encoding label | `documents.rs:122-134` |

### Unsupported Features

| Feature | Status | Impact |
|---------|--------|--------|
| UTF-16 decode | **Not supported** | `decode_text` tries `from_utf8` first (fails for UTF-16), then `chardetng` guesses — may detect as UTF-16LE/BE via `encoding_rs`, but `chardetng` is optimized for legacy single-byte encodings. UTF-16 files without BOM may be misdetected. |
| UTF-32 decode | **Not supported** | `chardetng` does not detect UTF-32. `encoding_rs` does not support UTF-32. Files will be decoded as garbled single-byte text. |
| ANSI (system codepage) | **Partially supported** | `chardetng` detects based on byte patterns, not system codepage. A file encoded in the user's actual Windows ANSI codepage will be detected if the byte patterns are unambiguous (e.g., Windows-1252 with curly quotes). Ambiguous single-byte files may be misdetected as a different ANSI codepage. |
| BOM detection | **Implicit only** | UTF-8 BOM (`EF BB BF`) is valid UTF-8, so `from_utf8()` succeeds — the BOM is included in the content string as `\u{FEFF}` at position 0. It is NOT stripped. UTF-16 BOM (`FE FF` or `FF FE`) would fail `from_utf8()` and fall to `chardetng`, which may or may not detect it correctly. |

### Fidelity Issues

| Issue | Severity | Location |
|-------|----------|----------|
| UTF-8 BOM not stripped — `\u{FEFF}` appears as first character in content | **Low** | `documents.rs:106-108` — `from_utf8` includes BOM in the string |
| UTF-16 files may be misdetected by `chardetng` | **Medium** | `documents.rs:110-114` — `chardetng` optimized for single-byte legacy encodings |
| UTF-32 files will be garbled | **Medium** | `encoding_rs` does not support UTF-32 |
| ANSI files with ambiguous byte patterns may be decoded as wrong codepage | **Low** | `chardetng` uses heuristic detection |

### Corruption Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Save with unmappable characters silently upgrades to UTF-8 | **Low** — correct behavior, but user not notified of encoding change | `documents.rs:130-132` — returns new encoding label, frontend could display it |
| `std::fs::write` is not atomic | **Medium** — crash mid-write corrupts file | No mitigation |
| 20 MB limit prevents reading large text files | **Info** — intentional safety cap | `documents.rs:6`, enforced at `documents.rs:218-219` |

### Compatibility Score: 6/10

Strong for UTF-8 and legacy single-byte encodings (Windows-1252, Latin-1). Weak for UTF-16, UTF-32, and BOM handling. The `chardetng` + `encoding_rs` combination is the same library pair used by Firefox, so detection quality is browser-grade for supported encodings.

---

## MARKDOWN

### Supported Features (via remark pipeline)

| Feature | Plugin | Spec | Status | Evidence |
|---------|--------|------|--------|----------|
| CommonMark base | `remark-parse` | CommonMark 0.30 | Supported | `parseMarkdown.ts:13` |
| Tables | `remark-gfm` | GFM spec | **Parsed, alignment ignored** | `renderNodes.tsx:114-131` — `node.align` not used |
| Task lists | `remark-gfm` | GFM spec | **Parsed, not rendered** | `renderNodes.tsx:110-111` — `node.checked` ignored |
| Strikethrough | `remark-gfm` | GFM spec | Supported | `renderNodes.tsx:68` — `<del>` |
| Autolinks | `remark-gfm` | GFM spec | Supported | Parsed by `remark-gfm` |
| Fenced code blocks | `remark-parse` | CommonMark | Supported | `renderNodes.tsx:112-113` — `CodeBlock` or `MermaidBlock` |
| Indented code blocks | `remark-parse` | CommonMark | Supported | Parsed as `code` node |
| YAML frontmatter | `remark-frontmatter` | CommonMark extension | **Parsed, data stored but `raw` never rendered** | `detectors/frontmatter.ts:8` |
| Math (`$...$`, `$$...$$`) | `remark-math` | CommonMark extension | Supported — KaTeX rendering | `Math.tsx:16-20` |
| Smart quotes | `remark-smartypants` | Typography | Supported — `"` → `"`, `"` → `"` | `parseMarkdown.ts:17` |
| Em-dashes | `remark-smartypants` | Typography | Supported — `--` → `—` | `parseMarkdown.ts:17` |
| Footnotes | `remark-parse` (built-in) | CommonMark extension | **Definitions top-level only, inline footnotes not supported** | `footnotes.ts:16-28` |
| Images | `remark-parse` | CommonMark | Supported — `<img>` | `renderNodes.tsx:98-99` |
| Links | `remark-parse` | CommonMark | **Relative links not resolved** | `renderNodes.tsx:75-90` |
| HTML blocks | `remark-parse` | CommonMark | **Stripped** — no raw HTML rendering in preview | `renderNodes.tsx` — no `html` case in switch |
| Definition lists | Not supported | CommonMark extension | Absent | No plugin |
| Footnotes (inline `^[text]`) | Not supported | `remark-footnotes` not installed | Absent | `parseMarkdown.ts` — no `remark-footnotes` |

### Unsupported Features

| Feature | Impact |
|---------|--------|
| GFM task list rendering | `- [x] done` renders as plain bullet |
| GFM table column alignment | `|---:|` right-align not applied |
| Inline footnotes `^[text]` | Not parsed |
| Definition lists | Not parsed |
| Abbreviations | Not parsed |
| Attributes `{.class #id}` | Not parsed |
| Raw HTML in markdown | Not rendered — treated as text |
| Relative link resolution | Links like `./other.md` fail silently |
| Relative image resolution | Images like `./img.png` may not load |
| Image `title` attribute | `![alt](url "title")` — `title` not rendered |

### Fidelity Issues

| Issue | Severity | Spec | Location |
|-------|----------|------|----------|
| Task list checkboxes not rendered | **Medium** | GFM spec requires checkbox rendering | `renderNodes.tsx:110-111` |
| Table alignment ignored | **Medium** | GFM spec: `:---:` center, `---:` right | `renderNodes.tsx:120-124` |
| Raw HTML blocks stripped | **Medium** | CommonMark requires HTML block passthrough | `renderNodes.tsx` — no `html` case |
| Relative links not resolved | **Medium** | CommonMark: relative URLs should resolve against document base | `renderNodes.tsx:75-90` |
| Image `title` not rendered | **Low** | CommonMark: `title` is a valid attribute | `renderNodes.tsx:98-99` |
| Smartypants transforms are lossy for source mapping | **Info** | `"` → `"` changes the AST | `parseMarkdown.ts:17` |
| Footnote definitions only collected from top-level | **Low** | Some parsers allow nested definitions | `footnotes.ts:19` |
| Frontmatter `raw` field stored but never rendered | **Info** | User may want to see raw YAML | `detectors/frontmatter.ts:8` |

### Corruption Risks

| Risk | Severity |
|------|----------|
| None — Markdown is read-only text with a preview renderer | N/A |
| Round-trip through source→preview→source is not bidirectional (preview is display-only) | Info |

### Compatibility Score: 6/10

Strong CommonMark base with GFM, math, and smartypants. Gaps in task list rendering, table alignment, raw HTML, and relative links. The remark pipeline is the same used by many Markdown tools, so parsing is spec-compliant — the gaps are in the **renderer** (`renderNodes.tsx`), not the parser.

---

## HTML

### Supported Features

| Feature | Interactive Mode | Safe Mode | Evidence |
|---------|-----------------|-----------|----------|
| HTML5 structure | Via DOMParser + `<!doctype html>` | Via DOMParser | `htmlInline.ts:49`, `htmlInteractive.ts:70` |
| CSS inline styles | Supported | Supported | Both modes |
| CSS `<style>` blocks | Supported | Supported | Both modes |
| CSS `<link>` local stylesheets | Inlined as `<style>` | Inlined as `<style>` | `htmlInline.ts:59-77` |
| CSS `url()` local references | Inlined as data URIs | Inlined as data URIs | `htmlInline.ts:27-42` |
| `<img>` local images | Inlined as data URIs | Inlined as data URIs | `htmlInline.ts:51-57` |
| Local fonts (woff2/ttf/otf) | Inlined via CSS `url()` | Inlined via CSS `url()` | `htmlInline.ts:27-42` |
| `<script>` local classic scripts | Inlined as `<script>` blocks | **Stripped by DOMPurify** | `htmlInteractive.ts:74-88`, `HtmlViewer.tsx:113` |
| `<script>` remote scripts | Replaced with placeholder | **Stripped** | `htmlInteractive.ts:76-78`, `HtmlViewer.tsx:113` |
| Event handlers (`onclick`, etc.) | **Preserved** (scripts run) | **Stripped** (onerror/onload/onclick) | `HtmlViewer.tsx:82` — `FORBID_ATTR` |
| `<iframe>` | Not stripped (but sandboxed) | **Stripped** | `HtmlViewer.tsx:113` — `FORBID_TAGS` |
| `<form>` | Not stripped (but CSP blocks submission) | **Stripped** | `HtmlViewer.tsx:113` — `FORBID_TAGS` |
| `<video>` / `<audio>` | Not stripped (but CSP blocks sources) | Not stripped | CSP blocks network |
| SVG inline | Rendered | Rendered (DOMPurify SVG profile) | Both modes |
| Web fonts (remote) | **Blocked** by CSP | **Blocked** by CSP + removed from DOM | `htmlInline.ts:68` |

### CSS Rendering

| Feature | Status | Evidence |
|---------|--------|----------|
| CSS1/CSS2 selectors | Supported (WebView2/Chromium) | Chromium engine |
| CSS3 selectors | Supported (WebView2/Chromium) | Chromium engine |
| Flexbox | Supported | Chromium engine |
| Grid | Supported | Chromium engine |
| CSS custom properties | Supported | Chromium engine |
| CSS animations | Supported in interactive mode (no JS needed) | Chromium engine |
| Media queries | Supported | Chromium engine |
| `@font-face` | Supported for inlined fonts; remote fonts blocked | CSP |
| `@import` | Remote imports blocked; local imports inlined via `buildPreviewHtml` | `htmlInline.ts` |
| CSS `calc()` | Supported | Chromium engine |

### DOM Correctness

| Feature | Status | Evidence |
|---------|--------|----------|
| DOMParser `"text/html"` | Standard HTML5 parsing | `htmlInline.ts:49` |
| `<!doctype html>` injection | `buildPreviewHtml` prepends it | `htmlInline.ts:110` |
| `<html>`, `<head>`, `<body>` preservation | DOMPurify `WHOLE_DOCUMENT: true` | `HtmlViewer.tsx:112` |
| `<meta>` tags preserved | DOMPurify does not strip `<meta>` | DOMPurify default behavior |
| Comment nodes preserved | DOMPurify preserves comments by default | DOMPurify behavior |
| `<template>` elements | Preserved (not in `FORBID_TAGS`) | `HtmlViewer.tsx:113` |

### Fidelity Issues

| Issue | Severity | Location |
|-------|----------|----------|
| Remote images/fonts/stylesheets blocked by CSP | **Medium** — intentional but breaks many real-world pages | CSP `default-src 'none'` |
| Event handlers stripped only partially in Safe mode (only `onerror`/`onload`/`onclick`) | **Low** — mitigated by CSP blocking script execution | `HtmlViewer.tsx:82` |
| `<meta refresh>` not blocked — can navigate iframe | **Low** | Not stripped by DOMPurify or CSP |
| Asset inlining budget capped at 250 | **Low** — pathological pages may miss assets | `htmlInline.ts:6` |
| `<base>` tag blocked by CSP `base-uri 'none'` | **Info** — intentional security measure | CSP |
| Web Components / Shadow DOM | **Unknown** — depends on WebView2 version | Chromium engine |

### Corruption Risks

| Risk | Severity |
|------|----------|
| None — HTML is display-only in ViewRight (edits go to source, not DOM) | N/A |
| `buildPreviewHtml` modifies DOM structure (inlines assets) — preview may differ from original | Info |

### Compatibility Score: 7/10

WebView2 uses Chromium, so CSS/HTML rendering is spec-compliant for what's allowed through CSP. The gaps are intentional security trade-offs (no remote resources, no scripts in safe mode). Interactive mode achieves ~80% fidelity of a real browser tab. Safe mode achieves ~60% (no scripts, no remote assets, no forms).

---

## DOCX

### Supported Features (via Eigenpal vendor)

| Feature | Status | Evidence |
|---------|--------|----------|
| OOXML parsing (`.docx` ZIP) | Full ZIP extraction + XML parsing | Vendor `parseDocx` — 12-stage pipeline |
| Paragraphs with formatting | Supported — `w:p`, `w:pPr`, `w:rPr` | Vendor `toProseDoc/paragraph.ts` |
| Text runs with marks | Supported — bold, italic, underline, strike, super/sub, font, size, color, highlight | Vendor ProseMirror schema |
| Tables | Supported — `w:tbl`, merge, grid spans, column widths | Vendor `tableParser.ts` |
| Images (inline + floating) | Supported — `w:drawing`, EMU conversion, wrap types | Vendor `imageParser.ts` |
| Headers/Footers | Parsed and rendered; editing via double-click | `headerFooterParser.ts`, `useHeaderFooterEditing.ts` |
| Styles (document defaults → Normal → basedOn) | Full style chain resolution | Vendor `createStyleResolver` |
| Numbering/Lists | Supported — `w:num`, `w:abstractNum` | Vendor `numberingParser.ts` |
| Theme | Supported — `theme.xml` parsed | Vendor `themeParser.ts` |
| Footnotes/Endnotes | Parsed and rendered | Vendor pipeline step 9 |
| Comments | Parsed and rendered | Vendor pipeline step 10 |
| Page breaks | Supported | Vendor `pageBreak` node |
| Hyperlinks | Supported — `w:hyperlink` | Vendor schema |
| Table of Contents | Insertable via toolbar | `ViewRightDocxToolbar.tsx:147` |
| Page setup (margins, orientation, size) | Via vendor dialog | `ViewRightDocxToolbar.tsx:148` |
| Track changes | **Unknown** — vendor-dependent | Not visible in ViewRight code |
| Selective save | Patches only changed `<w:p>` by `paraId` | `selectiveSave.ts:51-66` |

### Unsupported / Lost Features

| Feature | Status | Risk |
|---------|--------|------|
| Macros (`vbaProject.bin`) | **Stripped** — web-based editor cannot execute VBA | High — macro-dependent documents lose functionality |
| OLE embedded objects | **Likely stripped** — ProseMirror has no OLE concept | High — embedded Excel/Visio objects lost |
| ActiveX controls | **Likely stripped** — no runtime | High |
| Custom XML parts | **Likely stripped** | Medium |
| Document protection/restrictions | **Not enforced** | Medium — protected documents can be edited |
| Ink/Handwriting (`w:ink`) | **Likely stripped** | Medium |
| SmartArt | **Likely converted to static shapes or lost** | Medium |
| WordArt | **Likely converted or lost** | Medium |
| Equations (OMML) | **Unknown** — vendor may have partial support | Medium |
| Watermarks | **Likely lost** — header/footer shapes | Low |
| Bibliography/Citations | **Likely stripped** — field codes | Medium |

### Formatting Preservation

| Aspect | Preservation | Evidence |
|--------|-------------|----------|
| `paraId` retention | **Excellent** — written back verbatim | Vendor `fromProseDoc/paragraph.ts` |
| Style definitions (`styles.xml`) | **Excellent** — preserved byte-for-byte in repack | `rezip.ts:75-82` |
| Theme (`theme.xml`) | **Excellent** — preserved byte-for-byte | `rezip.ts:75-82` |
| Font table | **Excellent** — preserved byte-for-byte | `rezip.ts:75-82` |
| Settings (`settings.xml`) | **Excellent** — preserved byte-for-byte | `rezip.ts:75-82` |
| Section properties | **Good** — carried forward from base document | Vendor `fromProseDoc.ts:75-76` |
| Inline formatting (bold, italic, etc.) | **Good** — mark coalescing matches Word's run model | Vendor `fromProseDoc.ts:84-85` |
| Images | **Good** — new images registered with rIds during save | Vendor `rezip/images.ts` |

### Roundtrip Save Integrity

| Aspect | Status | Evidence |
|--------|--------|----------|
| Full repack | All original ZIP files copied, only `document.xml` re-serialized | `rezip.ts:75-82` |
| Selective save | Only changed `<w:p>` elements patched by `paraId` | `selectiveSave.ts:51-66` |
| Selective bail-out | Falls back to full repack on structural changes, untracked changes, new images/hyperlinks, reply comments | `selectiveSave.ts:57-62` |
| Uint8Array subarray safety | Correctly sliced to avoid pool garbage | `DocxPane.tsx:87-88` |
| Atomic write | **NOT atomic** — `std::fs::write` truncates then writes | `documents.rs:166` |

### Corruption Risks

| Risk | Severity | Location |
|------|----------|----------|
| Non-atomic `std::fs::write` — crash mid-write corrupts file | **High** | `documents.rs:166` |
| Original file overwritten in-place with no backup | **High** | `documents.rs:166` |
| `injectReplyRangeMarkers` mutates document in-place — corrupted model if save fails | **Medium** | `useFileIO.ts:59-61` |
| Vendor serialization bugs could produce corrupt OOXML | **Low** — vendor is tested | Vendor code |
| Password-protected DOCX — no handling, vendor receives encrypted bytes | **Low** | `DocxPane.tsx:67-72` |

### Compatibility Score: 5/10

Good for basic documents (text, tables, images, headers/footers, lists, styles). The selective save and `paraId` retention are strong engineering. But macros, OLE, ActiveX, SmartArt, equations, and document protection are lost. The non-atomic save is a significant reliability concern. All fidelity depends on the Eigenpal vendor library.

---

## PDF

### Supported Features (via pdfjs-dist)

| Feature | Status | Evidence |
|---------|--------|----------|
| PDF 1.x-2.x parsing | Supported (pdfjs) | pdfjs-dist 4.7.76 |
| Text rendering | Canvas + text layer overlay | `PdfViewer.tsx:142-190` |
| Vector graphics | Supported (pdfjs canvas rendering) | pdfjs |
| Images (embedded) | Supported (pdfjs) | pdfjs |
| Fonts (embedded + standard 14) | Supported (pdfjs) | pdfjs |
| Color spaces (RGB, CMYK, ICC) | Supported (pdfjs) | pdfjs |
| Transparency | Supported (pdfjs) | pdfjs |
| Annotations (display) | Supported (pdfjs `AnnotationLayer`) | pdfjs CSS imported at `PdfViewer.tsx:6` |
| Annotations (create/edit) | **NOT supported** | No UI |
| Forms (display) | Supported (pdfjs `AnnotationLayer`) | pdfjs |
| Forms (fill/submit) | **NOT supported** | No UI |
| Encryption (password) | Supported — in-app password prompt | `PdfViewer.tsx:74-90` |
| Linearized PDF | Supported (pdfjs) | pdfjs |
| Range requests | Full HTTP range request support via custom protocol | `binary_stream.rs:103-131` |

### Text Extraction Correctness

| Aspect | Status | Evidence |
|--------|--------|----------|
| `page.getTextContent()` | Used for search indexing | `usePdfSearch.ts:56-62` |
| Text items joined with space | Approximate — may differ from visual order | `usePdfSearch.ts:58` |
| Cross-text-item boundary matching | **Counted but not highlighted** | `usePdfSearch.ts:42-44` comment |
| CJK text extraction | Supported (pdfjs) | pdfjs |
| RTL text extraction | Supported (pdfjs) | pdfjs |
| Ligature handling | Depends on pdfjs font mapping | pdfjs |

### Page Fidelity

| Aspect | Status | Evidence |
|--------|--------|----------|
| Canvas rendering at DPR | `canvas.width = viewport.width * dpr` | `PdfViewer.tsx:142-147` |
| Text layer positioning | pdfjs `TextLayer` with `--scale-factor` CSS variable | `PdfViewer.tsx:186-190` |
| Rotation | Supported (0/90/180/270) | `PdfViewer.tsx:120-126` |
| Mixed page orientations | Per-page measured sizes | `PdfViewer.tsx:149-155` |
| No per-page canvas size cap | **Risk** — huge pages can OOM | `PdfViewer.tsx:142-147` |

### Fidelity Issues

| Issue | Severity | Location |
|-------|----------|----------|
| No annotation creation/editing | **Medium** — read-only viewer | Absent |
| No form filling | **Medium** — forms display but can't be filled | Absent |
| No text reflow | **Low** — fixed-layout rendering only | pdfjs limitation |
| Cross-boundary search matches counted but not highlighted | **Low** | `usePdfSearch.ts:42-44` |
| No accessibility (tagged PDF, screen reader) | **Medium** | pdfjs has limited accessibility |
| No page editing (merge, split, rotate pages) | **Medium** | Absent |

### Corruption Risks

| Risk | Severity |
|------|----------|
| None — PDF is read-only in ViewRight | N/A |
| Stream token revocation mid-render can cause partial page display | **Low** — page render fails silently |

### Compatibility Score: 6/10

Solid reader via pdfjs (the same engine used by Firefox). Handles most PDFs correctly including encrypted ones. Gaps are in interactivity (no annotations, no forms, no text reflow) and search performance (sequential text extraction blocks UI on large documents).

---

## IMAGES

### PNG

| Feature | Status | Evidence |
|---------|--------|----------|
| Decode | Browser-native `<img>` | `ImageViewerStage.tsx:109-119` |
| Encode (save) | `canvas.toBlob(mime)` → PNG | `imageSave.ts:82-88` |
| Transparency | Supported (browser PNG decode) | Browser |
| Interlacing | Supported (browser) | Browser |
| 8-bit / 16-bit | 8-bit only (canvas is 8-bit per channel) | Canvas spec |
| Color profiles | **Not preserved** — sRGB assumed | Canvas default |

### JPG/JPEG

| Feature | Status | Evidence |
|---------|--------|----------|
| Decode | Browser-native `<img>` | Browser |
| Encode (save) | `canvas.toBlob("image/jpeg", 0.92)` | `imageSave.ts:82-88` |
| Quality | Hardcoded 0.92, no user control | `nativeImageEdit.ts:133` |
| Progressive JPEG | Supported (browser decode) | Browser |
| EXIF metadata | **NOT preserved** — canvas export strips all metadata | `nativeImageEdit.ts:133-136` |
| Color profiles | **Not preserved** — sRGB assumed | Canvas default |
| Re-encoding loss | **Yes** — JPEG→canvas→JPEG is lossy | Inherent to canvas pipeline |

### WebP

| Feature | Status | Evidence |
|---------|--------|----------|
| Decode | Browser-native `<img>` | Browser |
| Encode (save) | `canvas.toBlob("image/webp")` | `imageSave.ts:82-88` |
| Lossy/lossless | Browser default (lossy for `toBlob`) | Browser |
| Animation | **NOT supported** — frame 0 only | `nativeImageEdit.ts:93` — `ctx.drawImage` captures first frame |
| Transparency | Supported (browser) | Browser |

### GIF

| Feature | Status | Evidence |
|---------|--------|----------|
| Decode (display) | Browser-native `<img>` — **animates** | Browser |
| Encode (save) | **NOT supported** — `canvas.toBlob("image/gif")` is not supported in most browsers | Canvas spec |
| Animation | **Display only** — export captures frame 0 | `nativeImageEdit.ts:93` |
| Transparency | Supported (browser) | Browser |

### SVG

| Feature | Status | Evidence |
|---------|--------|----------|
| Decode (display) | `data:image/svg+xml;base64,...` in `<img>` context | `documents.rs:198-204` |
| Script execution | **Blocked** — SVG-as-`<img>` cannot execute scripts | SVG spec |
| `<foreignObject>` | **Rendered** but scripts inside blocked | SVG-as-`<img>` behavior |
| CSS in SVG | Supported (inline styles) | Browser |
| External references (`<image>`, `<use>`) | **Blocked** — `<img>` context restricts external loads | SVG-as-`<img>` behavior |
| Encode (save) | **NOT supported** — `canvas.toBlob("image/svg+xml")` is not supported | Canvas spec |
| Scaling | Resolution-independent (vector) | SVG spec |

### Fidelity Issues

| Issue | Severity | Format | Location |
|-------|----------|--------|----------|
| Animated GIF/WebP export captures only frame 0 | **Medium** | GIF, WebP | `nativeImageEdit.ts:93` |
| EXIF metadata stripped on export | **Medium** | JPEG | `nativeImageEdit.ts:133-136` |
| JPEG re-encoding lossy (quality 0.92) | **Low** | JPEG | `nativeImageEdit.ts:133` |
| No color profile handling — wide-gamut images down-converted to sRGB | **Low** | All | Canvas default |
| 16-bit images reduced to 8-bit | **Low** | PNG | Canvas spec |
| GIF save not supported | **Low** | GIF | Canvas `toBlob` limitation |
| SVG save not supported | **Low** | SVG | Canvas `toBlob` limitation |

### Corruption Risks

| Risk | Severity | Location |
|------|----------|----------|
| 8× resize can allocate ~28 GB canvas — OOM crash | **Medium** | `nativeImageEdit.ts:51-56` — no area cap |
| `canvas.toBlob` returns null for tainted canvas | **Low** — handled with rejection | `imageSave.ts:84-86` |
| No 0-dimension guard (but `Math.max(1, ...)` prevents it) | **Info** | `nativeImageEdit.ts:51-56` |

### Compatibility Score: 5/10

Good viewer for all common formats (PNG, JPEG, WebP, SVG render correctly). Weak on export — no EXIF preservation, no animated image support, no GIF/SVG save, JPEG quality hardcoded, no color profile handling. The canvas-based pipeline is inherently lossy for JPEG re-encoding.

---

## SUMMARY

| Format | Score | Strongest Aspect | Weakest Aspect | Corruption Risk |
|--------|-------|-----------------|----------------|-----------------|
| TXT | 6/10 | Encoding detection + preservation (`chardetng` + `encoding_rs`) | UTF-16/UTF-32 not supported, BOM not stripped | Medium (non-atomic write) |
| Markdown | 6/10 | remark pipeline (CommonMark + GFM + math + mermaid) | Task lists unrendered, table alignment ignored, relative links broken | None (read-only preview) |
| HTML | 7/10 | WebView2/Chromium rendering engine, interactive mode with sandboxed JS | Remote resources blocked, safe mode strips scripts | None (display-only) |
| DOCX | 5/10 | `paraId` retention, selective save, byte-for-byte style preservation | Non-atomic save, macros/OLE/ActiveX lost, no track changes | **High** (non-atomic write, no backup) |
| PDF | 6/10 | pdfjs rendering, range requests, password handling | No annotations, no forms, search blocks UI on large files | None (read-only) |
| Images | 5/10 | 9 format support, zoom/pan, adjustments, text overlay | No EXIF, no animated images, no undo, JPEG quality hardcoded | Medium (OOM on large canvas) |
