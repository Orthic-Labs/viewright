# ViewRight UX & Premium Feel Review

Evaluation of ViewRight as a premium desktop document viewer/editor. All findings backed by code references.

---

## A. UX FINDINGS

### A.1 Startup Responsiveness

**Verdict: Excellent — triple-layered anti-flash system.**

ViewRight implements a production-grade launch sequence that eliminates the white-flash problem endemic to WebView apps:

1. **Tauri `visible: false`** (`src-tauri/tauri.conf.json:25`) — window spawns invisible
2. **CSS boot-paint** (`index.html:12-16`) — `background: var(--vr-boot-bg, #0f0f0e)` paints with last-known ink color before JS runs
3. **`boot.js` pre-paint** (`public/boot.js:1-10`) — reads `localStorage.getItem("rr.lastInk")` and sets `--vr-boot-bg` on `<html>` before the bundle loads (CSP-safe external script)
4. **Ink caching** (`src/settings/settings.tsx:72-76`) — `localStorage.setItem("rr.lastInk", t.ink)` persists every theme change
5. **`useReadyShow()`** (`src/app/useReadyShow.ts:1-34`) — double-`requestAnimationFrame` after mount (lands after React commits + browser paints), with 4s safety timeout. Idempotent (guards with `shown` boolean). Logs `"app:shown"` perf metric from `bootStartedAt`.

Heavy viewers are `React.lazy()` for code-splitting. KaTeX CSS is statically imported into the markdown chunk. Shiki highlighter + WASM lazy-loaded on first code block.

### A.2 File Opening Speed

| Finding | Severity | Location |
|---------|----------|----------|
| `list_recent`/`list_pinned` do 2 filesystem syscalls per entry (metadata + canonicalize) — 140 syscalls for 70 entries | **High** | `src-tauri/src/commands/library.rs:19-26` |
| 6 sequential IPC calls per file open (`readDocument` → `watchFile` → `fileFingerprint` → `recordRecent` → `syncPinned` → `refreshLibrary`) | **Medium** | `src/app/useDocuments.ts` (`open`) |
| ~7 filesystem syscalls per HTML asset — 140 syscalls for 20-asset page | **Medium** | `src-tauri/src/commands/html_assets.rs:71-97` |
| Tab activation fires 2 IPC calls unconditionally per switch | **Medium** | `src/app/useDocuments.ts` (`activate`) |

### A.3 Navigation Smoothness

**Sidebar** — Snap toggle between `w-12` (collapsed rail) and `w-64` (expanded sidebar). **No width transition animation.** Manual toggle only — no hover auto-expand (verified by `Sidebar.test.tsx:59`). State persisted to `localStorage.rr.sidebar.pinned`.

**Tab switching** — Instant document swap via `DocumentRouter` keyed by `doc.path`. No content transition animation. View state (scroll position, PDF page/zoom) restored on activation.

**PDF page navigation** — `goToPage` via `scrollIntoView({ block: "start" })`. Current page tracking via rAF-debounced scroll listener. Initial page restore uses rAF polling loop (up to 30 frames).

**HTML navigation** — Full history stack with forward-trimming (`useHtmlNavigation.ts:29-32`). Back/forward buttons in `HtmlDocumentChrome.tsx:53-54`. `BlockedLinkPrompt` with "Locate file…", "Copy link", "Dismiss" options.

### A.4 Editing Responsiveness

| Finding | Severity | Location |
|---------|----------|----------|
| Every keystroke cascades re-renders: `setEdits` → `titleFor` depends on entire `edits` record → all tab consumers re-render | **High** | `src/app/useDocuments.ts` (`titleFor`), `src/app/useDocumentTabs.ts:33-36` |
| `isDirty` identity churns on every DOCX/image dirty toggle (new `Set` created each time) | **High** | `src/app/useDocuments.ts` (`isDirty`), `src/app/useFormatDirtyState.ts:38` |
| `JSON.stringify` comparison on every image edit operation including slider drags at 60fps | **Medium** | `src/documents/image/ImageViewer.tsx:69-74` |
| WYSIWYG `turndown` serializes full `innerHTML` on 200ms debounce | **Medium** | `src/documents/txt/ViewRightTextEditor.tsx:58-62` |

### A.5 Search Responsiveness

| Finding | Severity | Location |
|---------|----------|----------|
| PDF search iterates ALL pages sequentially for text extraction — blocks UI for seconds on large PDFs | **High** | `src/documents/pdf/usePdfSearch.ts:68-83` |
| Full re-parse of markdown on every source change (no debounce) | **High** | `src/documents/markdown/MarkdownView.tsx:31-38` |
| `getVisibleTextNodes` calls `getComputedStyle` on every DOM element during search | **Medium** | `src/documents/searchUtils.ts:44-46` |
| `findLiteralMatches` uses `toLocaleLowerCase()` (3-10× slower than `toLowerCase()`) | **Medium** | `src/documents/searchUtils.ts:29-30` |
| FindBar debounce: 180ms on non-empty queries, immediate on empty — well-guarded against stale results | Good | `src/app/FindBar.tsx:67-71` |
| DOCX search uses custom ProseMirror plugin with mark-preserving replace | Good | `src/documents/docx/docxFind.ts:102-107` |

---

## B. READER FINDINGS

### B.1 Text Readability

**Typography system** — Strong. Five bundled variable fonts (Source Serif 4, Newsreader, Inter, Geist, JetBrains Mono) served locally as woff2 with `font-display: swap` (`index.css:6-37`). No CDN dependency.

**Reading defaults** — Source Serif 4 at 16px / 1.7 line-height (`src/settings/settings.tsx:31-33`). Reading column constrained to `max-w-5xl` (672px, ~65-70 characters per line). `text-pretty` CSS for orphaned word avoidance (`renderNodes.tsx:57`). Text color at 90% paper opacity (`settings.tsx:115-118`) — muted but legible.

**User-configurable** — Font family (5 bundled + system), size (14/16/18/20), line height (1.3–2.1 slider), contrast (normal/high), word wrap, spell check. All in `SettingsPanel.tsx:137-175`.

| Finding | Severity | Location |
|---------|----------|----------|
| Heading sizes are absolute Tailwind sizes (24/20/18/16/14px), not relative to `var(--doc-size)` — hierarchy collapses at 20px body text | **Medium** | `src/documents/markdown/renderNodes.tsx:52` |
| Section headers use refined `font-mono text-[10px] uppercase tracking-[0.2em]` | Good | `src/app/Sidebar.tsx:132`, `src/settings/SettingsPanel.tsx:203` |
| Footnote section uses `font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2` — elegant | Good | `src/documents/markdown/MarkdownView.tsx:125` |

### B.2 Markdown Rendering Quality

**Code blocks** — Dual-theme Shiki (`github-light` / `github-dark`) with CSS switching via `[data-theme]` (`index.css:104-109`). Language badge, copy button on hover. Container: `rounded-lg border border-line`. `font-size: 13px; line-height: 1.6` (`index.css:100-101`).

**Tables** — `border-collapse text-sm`. No column alignment from GFM spec (`renderNodes.tsx:120-124` — `node.align` ignored). No alternating row shading. Rich tables get sortable columns and numeric bar visualization.

**Blockquotes** — `border-l-2 border-line pl-4 text-muted` (`renderNodes.tsx:97`). The `border-line` color is near-invisible in dark mode — only 2px wide on a near-black background.

**Math** — KaTeX lazy-loaded, `throwOnError: false` — silently falls back to raw TeX with no error indicator (`src/documents/markdown/Math.tsx:26`).

**Mermaid** — `theme: "neutral"` hardcoded — always renders light-themed diagrams in a `bg-white` container, jarring in dark mode (`src/documents/markdown/MermaidBlock.tsx:13,44`).

| Finding | Severity | Location |
|---------|----------|----------|
| GFM task list checkboxes (`- [x]`) not rendered — shows plain bullet points | **Medium** | `renderNodes.tsx:110-111` |
| Table column alignment from GFM spec ignored | **Medium** | `renderNodes.tsx:120-124` |
| Relative links (`./other-doc.md`) passed raw to `openExternal` — fail silently | **Medium** | `renderNodes.tsx:75-90` |
| Mermaid diagrams always light-themed — no dark mode support | **Low** | `MermaidBlock.tsx:13,44` |
| KaTeX errors silently fall back to raw TeX — no visual error indicator | **Low** | `Math.tsx:26` |
| No `loading="lazy"` on images, no CLS prevention, `node.title` ignored | **Low** | `renderNodes.tsx:108` |
| Inline footnotes (`^[text]`) not supported | **Low** | Missing `remark-footnotes` plugin |

### B.3 PDF Reading Comfort

**Page presentation** — `bg-white shadow` pages against `bg-ink/40` scroll area — paper metaphor with dark surround. `gap-4` (16px) between pages. Mixed-orientation handled via per-page measured sizes.

**Scrollbars** — Thin, track-less, `var(--line)` thumb with `var(--copper)` hover accent (`index.css:57-73`). Consistent across all viewers.

**Thumbnails** — 130px width, DPR-aware, lazy-rendered via `IntersectionObserver`. Current page: `border-copper` with `text-copper-hi` page number. Rotation-aware cache clearing.

**Zoom** — 0.25× to 5×. Discrete 0.15-step jumps — no smooth animation. Fit-to-width / fit-to-page with `ResizeObserver` auto-recompute. **Zoom tears down all rendered pages before re-rendering — visible flash.**

**Password-protected PDFs** — React modal with retry support (`PdfPasswordPrompt.tsx`), not a `window.prompt`.

| Finding | Severity | Location |
|---------|----------|----------|
| Zoom tears down all rendered pages — visible flash on zoom change | **Medium** | `src/documents/pdf/PdfViewer.tsx:198-211` |
| Search text cache never cleared — 10-50 MB for 500-page PDF | **Medium** | `src/documents/pdf/usePdfSearch.ts:22` |
| Thumbnails never evicted — ~50-100 MB for 500-page PDF | **Medium** | `src/documents/pdf/PdfThumbnails.tsx:24` |
| No loading indicator for thumbnails being rendered | **Low** | `PdfThumbnails.tsx` |
| Home/End keyboard navigation only works when scroll area is focused | **Low** | `PdfViewer.tsx:222-231` |

### B.4 HTML Safe Mode Usability

**Smart design minimizes breakage.** DOMPurify strips `script`, `iframe`, `object`, `embed`, `form` + event handlers (`HtmlViewer.tsx:79-83`). CSP blocks all network (`default-src 'none'`). Remote stylesheets are removed from DOM (not left half-loaded). Local assets inlined as data URIs (budget: 250 assets).

**What breaks:** Remote images/fonts, interactive elements (menus, carousels), JS-dependent CSS animations, `<form>` elements vanish entirely.

### B.5 HTML Interactive Mode — Browser-Like Behavior

**Verdict: ~80% of a real browser tab.**

- **Full back/forward navigation** with history stack and forward-trimming
- **Address bar** (read-only span, not editable)
- **Device viewport switcher**: Desktop / Tablet (768px) / Mobile (390px) — mimics Chrome DevTools
- **Stop/Reload** — stop unmounts iframe (kills scripts), reload forces rebuild
- **"Scripts run" badge** — `border-copper/40` with security explanation tooltip
- **Live CSS hot-apply** — CSS-only edits pushed via postMessage without iframe rebuild
- **Link brokering** — relative links resolved via Rust containment check, external opens in system browser
- **Blocked link prompt** — "Locate file…", "Copy link", "Dismiss"

**Missing vs real browser:** No address bar editing, no bookmarks, no history dropdown, no devtools/inspector, no console forwarding.

---

## C. EDITOR FINDINGS

### C.1 Text Editor

**Source editor** — `<textarea>` with uncontrolled pattern for native undo/redo. `execCommand("insertText")` for programmatic edits preserves undo stack (`TxtEditor.tsx:101`). `scrollbarGutter: "stable"` reserves scrollbar space. Markdown toolbar with Tab indent/outdent, Ctrl+B/I/K shortcuts. Focus safety via Escape → toolbar navigation.

**WYSIWYG editor** — `contentEditable` with `document.execCommand`. Custom copper caret (`index.css:85-86`). 200ms debounced serialize to Markdown with `flush()` on save/close. Round-trip is inherently lossy (marked → HTML → turndown).

| Finding | Severity | Location |
|---------|----------|----------|
| Entire WYSIWYG depends on deprecated `document.execCommand` | **High** | `ViewRightTextEditor.tsx:76-81` |
| No virtualization for large files — `turndown`, `marked`, `DOMPurify` all process full document | **High** | `ViewRightTextEditor.tsx:54-57` |
| Replace in rich text destroys inline formatting across boundaries | **Medium** | `useRichTextSearch.ts:62-73` |
| No error boundary around `mdToSafeHtml` in useEffect | **Low** | `ViewRightTextEditor.tsx:49` |

### C.2 DOCX Editor

**Toolbar** — Remarkably close to Word's ribbon for a single strip. Covers ~90% of daily formatting:

- **Font picker**: 12 curated fonts rendered in their own typeface (`ViewRightDocxToolbar.tsx:15-18`)
- **Font size**: 14 sizes (8-72pt) with OOXML half-point conversion
- **Paragraph styles**: dropdown from `context.documentStyles`
- **Character formatting**: Bold, Italic, Underline, Strikethrough, Superscript, Subscript
- **Colors**: 16 text colors + 8 highlight colors via swatch grid with hover scale
- **Alignment**: Left, Center, Right, Justify with SVG icons
- **Lists & Indent**: Bullet, numbered, increase, decrease
- **Insert**: Table (with hover-to-size 8×10 grid picker), Image, Link, Page break, TOC, Page setup
- **Zoom**: 50%-200% with percentage as reset button
- **Undo/Redo**: Proper disabled states

**`focusSafe` pattern** (`ui.tsx:13-16`) — All toolbar interactions use `onMouseDown + preventDefault` to avoid stealing document selection. Critical for ProseMirror selection-driven commands.

**Theme integration** — `eptheme.ts:20-67` generates ~35 CSS variables re-theming the vendor editor to match ViewRight's palette.

| Finding | Severity | Location |
|---------|----------|----------|
| `injectReplyRangeMarkers` mutates document in-place — corrupted model on save failure | **Medium** | `useFileIO.ts:59-61` |
| No ribbon tabs (Home/Insert/Layout/References/Review/View) — single strip | Design | `ViewRightDocxToolbar.tsx` |
| No header/footer editing surfaced in toolbar | Design | Absent |
| No track changes or comments UI | Design | Absent |
| No spacing controls (line spacing, paragraph before/after) | Design | Absent |

### C.3 Image Editor

**Tools**: Crop, Adjust, Text, Size — each is a toggle returning to "view" mode.

**Adjustments** — Seven sliders: brightness, contrast, saturation, hue, grayscale, sepia, blur. CSS filter on display; `ctx.filter` on export.

**Text overlay** — Fabric.js canvas with `fabric.Textbox`. Normalized coordinates (0-1). ViewRight + system font sources. Color picker, size spinner, bold toggle.

**Cropping** — `react-image-crop` with rule-of-thirds overlay, aspect ratio presets (free/1:1/4:3/3:2/16:9/9:16), 82% default centered crop.

**Zoom** — Logarithmic wheel zoom (`Math.exp(-deltaY * 0.0015)`) anchored at cursor. 10%-800% range. Point-anchored zoom is the correct professional behavior.

| Finding | Severity | Location |
|---------|----------|----------|
| View rotation vs edit rotation desync — zoom/pan bounds compute wrong after rotation | **High** | `ImageViewer.tsx:92-95`, `imageViewerState.ts:12,85-89` |
| No undo stack — "reset" wipes everything with no confirmation | **High** | `ImageViewer.tsx:124-130` |
| Double canvas serialization on every save (toDataURL + toBlob) | **High** | `nativeImageEdit.ts:188-191` |
| Export word-wrap differs from Fabric Textbox word-wrap | **Medium** | `nativeImageEdit.ts:204-221` vs `FabricTextOverlay.tsx:130` |
| No EXIF/metadata preservation on export | **Medium** | `nativeImageEdit.ts:126-191` |
| 4-5 simultaneous copies of image in memory | **Medium** | Multiple files |
| JPEG quality hardcoded at 0.92, no user control | **Info** | `nativeImageEdit.ts:188` |

---

## D. PREMIUM FEEL FINDINGS

### D.1 Does It Feel Native?

**Mostly yes.** Key native qualities:

| Quality | Evidence |
|---------|----------|
| Custom title bar | `decorations: false` (`tauri.conf.json:28`), custom minimize/maximize/close with native-feeling hover colors |
| Native window drag | `data-tauri-drag-region` (`Toolbar.tsx:47`) |
| File associations | `.md`, `.txt`, `.pdf`, `.html`, `.docx`, images (`tauri.conf.json:37-43`) |
| Single-instance enforcement | `tauri-plugin-single-instance` (`src-tauri/src/lib.rs:31`) |
| Quiet scrollbars | Thin, track-less, copper hover (`index.css:53-69`) |
| No CDN dependencies | All fonts, all assets local-first |
| No white flash | Triple-layered anti-flash system |

**Web-app giveaways:**
- No entrance/exit animations on overlays (dialogs, menus, palette)
- CSS scrollbar styling (can feel inconsistent with OS)
- No `prefers-reduced-motion` support
- No native notification toasts
- No window snap/resize cursor styling beyond OS defaults

### D.2 Does It Feel Lightweight?

**Yes.** The cold launch is fast (hidden window, lazy-loaded viewers, boot.js pre-paint). The sidebar is compact. The toolbar is minimal. The reading column is constrained. The theme is dark and subdued.

**Weighing it down:**
- Library listing triggers 140 filesystem syscalls (`commands/library.rs:19-26`)
- 6 sequential IPC per file open
- DOCX/HTML/PDF are heavy formats regardless — but virtualization and lazy loading are properly used

### D.3 Does It Feel Polished?

**Partially.** There are strong polish signals and notable gaps.

**Polished:**
- Consistent hover state language (`hover:text-paper`, `hover:text-copper-hi`, `hover:bg-ink/40`)
- Copper accent used uniformly across all viewers
- `transition-colors` on every interactive element
- Focus states via `focus:border-copper` — visible but subtle
- `font-mono text-[10px] uppercase tracking-[0.2em]` section headers — refined
- `text-pretty` and `text-balance` CSS for reading
- Dual-theme Shiki code blocks
- `focusSafe` pattern in DOCX toolbar
- Quiet, on-brand scrollbars

**Not polished:**
- **Zero entrance/exit animations** — Every overlay (dialogs, command palette, find bar, settings panel, menus) appears/disappears instantly. This is the #1 gap.
- **No sidebar width transition** — Snaps between `w-12` and `w-64`
- **No loading/skeleton states** for heavy formats
- **No toast/snackbar system** — Save confirmation is inline text
- **No micro-interactions** — Pin/star toggle is instant, no scale pulse
- **No `prefers-reduced-motion` support**
- **No keyboard shortcut tooltips** on sidebar buttons, toolbar actions, dialog buttons

### D.4 Does It Feel Professional?

**Yes, for reading.** The typography system (5 bundled variable fonts, configurable size/spacing/contrast, book-quality defaults) is genuinely professional. The dark themes have warm, editorial tones — not the cold grey of most dev tools. The PDF viewer with page shadows on a dark surround is a strong reading metaphor. The DOCX toolbar covers 90% of daily Word formatting.

**Less professional for editing.** The text editor is a `contentEditable` div using deprecated `execCommand`. No undo for image edits. No header/footer editing for DOCX. No track changes. The HTML source drawer has no syntax highlighting or line numbers.

### D.5 Does It Feel Unfinished?

**In places, yes.** The reading experience is the most complete surface. The editing surfaces have visible gaps:

| Unfinished Signal | Location |
|-------------------|----------|
| `App.tsx.bak` backup file tracked in repo | `src/app/App.tsx.bak` |
| `$pdf` small stray file in repo root (595 bytes) | `$pdf` |
| GFM task list checkboxes not rendered | `renderNodes.tsx:110-111` |
| Table column alignment ignored | `renderNodes.tsx:120-124` |
| Mermaid always light-themed | `MermaidBlock.tsx:13` |
| KaTeX errors silently swallowed | `Math.tsx:26` |
| Relative markdown links broken | `renderNodes.tsx:75-90` |
| Image "reset" wipes all edits with no undo or confirmation | `ImageViewer.tsx:124-130` |
| No image undo stack | Absent |
| No EXIF preservation | `nativeImageEdit.ts:126-191` |
| No syntax highlighting in HTML source drawer | Absent |
| `execCommand` deprecation acknowledged but not mitigated | `ViewRightTextEditor.tsx:76-77` |
| JPEG quality hardcoded, no user control | `nativeImageEdit.ts:188` |

---

## E. RECOMMENDED IMPROVEMENTS

### E.1 Immediate Polish Wins (Low effort, high impact)

1. **Add entrance/exit animations to all overlays** — 200ms `ease-out fade + translateY(4px)` on dialogs, command palette, find bar, settings panel, menus. This single change would transform the perceived quality. (`chrome.tsx`, `CommandPalette.tsx`, `FindBar.tsx`, `SettingsPanel.tsx`)

2. **Add sidebar width transition** — `transition-[width] duration-200 ease-in-out` on the `<aside>` in `Sidebar.tsx:65`. One CSS class.

3. **Render GFM task list checkboxes** — Check `node.checked` in `renderNodes.tsx:110-111` and render `<input type="checkbox" checked={node.checked} disabled />`. Small change, fixes a visible feature gap.

4. **Fix relative link resolution** — In `renderNodes.tsx:75-90`, resolve relative URLs against the document's directory before passing to `openExternal`. Use `new URL(node.url, documentBaseUrl).href`.

5. **Fix table column alignment** — Apply `text-align` from `node.align` array in `renderNodes.tsx:120-124`. The data is already parsed by remark-gfm.

6. **Dark mode for Mermaid** — Pass `theme: document.documentElement.dataset.theme === "light" ? "neutral" : "dark"` in `MermaidBlock.tsx:13`. Swap `bg-white` to `bg-panel` at `MermaidBlock.tsx:44`.

### E.2 Responsiveness Fixes (Medium effort, high impact)

7. **Debounce `setEdits` while keeping `editsRef` synchronous** — In `useDocumentTabs.ts:33-36`, debounce `setEdits` by 150ms while updating `editsRef.current` immediately. Change `titleFor` to read from `editsRef.current` instead of `edits`. Eliminates keystroke re-render cascade.

8. **Use `useRef` for dirty sets** — In `useFormatDirtyState.ts`, use `useRef` for `docxDirty` and `imageDirty` (mirroring the `editsRef` pattern). Read synchronously in `isDirty`. Eliminates dirty-toggle re-render cascade.

9. **Debounce markdown re-parse** — In `MarkdownView.tsx:31-38`, debounce `parseToTree(source)` by 150ms. Keeps preview snappy without re-parsing on every keystroke.

10. **Parallelize file-open IPC** — In `useDocuments.ts` (`open`), change `await recordRecent(loaded); await syncPinned(loaded.path); await refreshLibrary()` to `await Promise.all([...])`.

11. **Cache canonical paths for library entries** — Store canonical path in SQLite alongside display path. Skip `normalize_existing_file` on list, only verify on open. Eliminates 140 syscalls per library panel open.

### E.3 Reading Experience (Medium effort, medium impact)

12. **Relative heading sizes** — Use `em`-based or CSS-variable-relative sizes for headings in `renderNodes.tsx:52`, so they scale with `--doc-size`.

13. **Add `loading="lazy"` to markdown images** — One attribute on `renderNodes.tsx:108`.

14. **Surface KaTeX errors** — Show a red-tinted raw TeX block instead of plain fallback in `Math.tsx:26`.

15. **PDF zoom animation** — Add `transition: transform 150ms ease-out` to page containers in `PdfViewerBody.tsx`.

### E.4 Editing Experience (Higher effort, medium impact)

16. **Image undo stack** — Maintain a `[NativeImageEdit, ...]` history array. Ctrl+Z pops.

17. **Remove double canvas serialization** — In `nativeImageEdit.ts:188-191`, remove the `toDataURL` call. Use only `toBlob` → `ArrayBuffer`. The `dataUrl` field is unused by the write path.

18. **Add syntax highlighting to HTML source drawer** — Reuse the Shiki `CodeBlock` component or a lightweight highlighter for the source editor in `HtmlDocument.tsx:261-270`.

19. **Replace `execCommand` with modern alternatives** — For the WYSIWYG text editor, consider migrating to `InputEvent` / `beforeinput` events, or adopting a lightweight editor framework.

20. **PDF search streaming** — In `usePdfSearch.ts`, yield results incrementally (show matches as each page is extracted) instead of blocking until all pages are done.

### E.5 Accessibility (Low effort, medium impact)

21. **Add `@media (prefers-reduced-motion: reduce)` guards** — Disable transitions/animations when the OS preference is set. Add to `index.css`.

22. **Add tooltips with keyboard shortcuts** — On sidebar buttons, toolbar actions, dialog buttons. Shows discoverability.

23. **Wrap launch restore in try/catch** — In `useDocumentRuntimeEffects.ts:56-86`, set `hydrated.current = true` in a `finally` block to prevent silent persistence failure.

---

## Summary Verdict

**ViewRight is a strong reading app with an emerging editing story.** The reading experience — typography, themes, PDF presentation, markdown rendering — is genuinely premium. The dark editorial aesthetic is cohesive and distinctive. The triple-layered anti-flash system and offline-first asset strategy show production-grade engineering.

The main barriers to "premium desktop app" feel are:
1. **Zero entrance/exit animations** on all overlays (the single biggest gap)
2. **Keystroke re-render cascade** degrading editing responsiveness
3. **Unfinished editing surfaces** (no image undo, no DOCX track changes, no HTML syntax highlighting)
4. **GFM rendering gaps** (task lists, table alignment, relative links)

The app reads like a polished product. It edits like a capable prototype.
