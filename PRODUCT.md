# ViewRight — Product, Moat & Marketing

Last updated: 2026-10-12. Reconciled against source 0.1.165 (`package.json:3`). PDF claims refreshed 2026-09-29 against `docs/FEATURES.md` and the PDF/OCR source.

This revision grounds every claim in code. Each section tags its claims:

- **[code]** — verified by reading the source file in this session (file:line cited where it matters).
- **[doc]** — taken from a canonical product doc (`ARCHITECTURE.md`, `FEATURES.md`, `MOAT-AND-DISRUPTION.md`, `MARKET-PLACEMENT.md`, `COMPETITORS.md`, `GO-TO-MARKET.md`) without re-reading the implementation. Treat as second-tier; verify before publishing.
- **[policy]** — a positioning decision, not an implementation fact (e.g. "DOCX is experimental" is policy + code-supported).

The marketing collateral in §10 lifts claims from §1–§9. Anything tagged [doc] or [policy] should be sanity-checked before it leaves the repo.

An earlier audit file (`VR outside audit.md`, no longer in the repo root) was **out of date in places**:
- It claims `grant_existing_file_path` is a Tauri command — false. It's an internal
  method on the `PathBroker` struct (`src-tauri/src/path_broker.rs:108`). The only
  grant commands exposed to the renderer are `grant_known_file_token`,
  `open_linked_document`, `regrant_saved_target` (`src-tauri/src/lib.rs:581-583`).
  Comment at `src/state/tauriBridge.ts:455-462` confirms the migration history.
- It claims image editing has no undo/redo. That is false: the undo/redo state was in the since-deleted `src/documents/image/ImageViewer.tsx:60-63, 168-190`, now in `@rightkit/media-ui`
  ships `undoStackRef`/`redoStackRef` with `canUndoEdit`/`canRedoEdit` state.

---

## 1. Product Register

### product [policy]

ViewRight — local-first desktop document app.

### users [policy]

ViewRight is for people who handle local documents across several everyday formats and
do not want a separate app for each file type. The core user opens files from their own
disk, checks or edits them quickly, and expects the app to preserve file ownership,
privacy, and document state.

### product purpose [doc]

ViewRight is a local-first desktop document app for opening, viewing, editing, and
searching Markdown, TXT, HTML, DOCX, image files, and PDFs (view, scoped text editing,
annotations, and OCR).

### brand personality [policy]

Calm, exact, and capable. Quiet enough for long reading sessions, clear enough for
repeated work, and honest about format limits.

### anti-references [policy]

Do not feel like a generic SaaS dashboard, a cloud document suite, a decorative AI
landing page, or a code editor pretending every document is a project. Don't overclaim
DOCX fidelity, PDF editing, platform release readiness, analytics absence, or download
availability without current evidence.

### design principles [policy]

Document first · format truth visible · familiar desktop affordances · concrete privacy ·
polish in typography/spacing/focus/workflow.

### accessibility & inclusion [policy]

Practical WCAG AA behavior for product UI and public pages.

---

## 2. What It Is

ViewRight is a **local-first desktop app** for opening, reading, editing, and searching
across the document formats that make up an ordinary workday — Markdown, plain text and
code-like text, HTML, DOCX, images, and PDF — without bouncing between six apps,
without uploading files to the cloud, and without an account.

- **One app, six formats.** Markdown/MDX, plain text and code, HTML, DOCX, images, PDF.
- **Local-first.** No cloud upload, no account, no remote telemetry.
- **Free, forever.** Every feature is in the free app. Paid = lifetime update access.
- **Small footprint.** Tauri + the OS WebView, not Chromium. [doc — Tauri stack]
- **Windows and Mac.** Signed/notarized builds wire up cleanly; broad release claims
  still need current native dogfood [doc / policy]. Builds are a Windows x64 NSIS installer and a universal macOS DMG; there is no iOS, iPadOS, Android or Linux release target [code: `src-tauri/tauri.windows.conf.json`, `right-release.config.mjs`, `scripts/check-release-truth.mjs:185-189`].

---

## 3. Format Coverage (code-verified)

| Format     | View | Edit | Engine (file:line)                                                              |
|------------|:----:|:----:|---------------------------------------------------------------------------------|
| Markdown   |  ✓   |  ✓   | `src/documents/markdown/MarkdownEditor.tsx`, `MarkdownView.tsx`, `MarkdownSplitPane.tsx`; CodeMirror 6 source + remark/MDX preview |
| MDX        |  ✓   |  ✓   | `src/documents/mdx/{MdxPreviewFrame,MdxSplitPane,mdxCompiler,mdxResolver}.{tsx,ts}` |
| TXT / code |  ✓   |  ✓   | `src/documents/txt/TxtEditor.tsx`, `useCodeMirrorSourceEditor.ts`, `sourceExtensions.ts`, `sourceFormatting.ts` |
| HTML       |  ✓   |  ✓   | `src/documents/html/HtmlDocument*.tsx`, `HtmlViewer.tsx`, `htmlInteractive.ts`, `htmlBridgeScript.ts`, `useHtmlNavigation.ts` |
| DOCX       |  ✓   |  ✓   | `src/documents/docx/DocxPane.tsx`, `docxFallback.ts`, `eigenpalReact.ts` + vendored `vendor/docx-editor/` |
| Images     |  ✓   |  ✓   | `src/documents/ImageDocument.tsx` (ViewRight adapter) + `@rightkit/media-ui/image` (editor, `node_modules/@rightkit/media-ui/dist/image/`) |
| PDF        |  ✓   |  ✓ (scoped) | `src/documents/pdf/{PdfViewer,PdfToolbar,PdfOutline,PdfThumbnails,PdfPasswordPrompt,PdfInlineTextEditor,PdfOcrLayer}.tsx`, `usePdfDocumentLoader.ts`, `usePdfSearch.ts`, `usePdfViewControls.ts`, `usePdfEditSession.ts`, `pdfEditor.ts`, `pdfSave.ts`, `usePdfOcr.ts`; native `rightkit-pdf` 0.2.0 crate via `src-tauri/src/commands/pdf_adapter.rs` (lopdf source graph, fonts, sparse compose, two-phase save); OCR via `src-tauri/src/ocr_backend.rs` over `rightkit-ocr` 0.2.0; `vite.config.ts:17-23, 85-109` serves pdf.js WASM at `/pdfjs/` |
| Web URL    |  ✓   |  no  | `src/documents/web/LivePreviewPane.tsx`, `webUrl.ts` (any http or https address, including localhost; sandboxed iframe) |

### Per-surface receipts

**Markdown** [code]:
- Hybrid preview + source via `MarkdownEditor.tsx` + `MarkdownSplitPane.tsx`.
- Six semantic detectors, supplied by `@rightkit/doc-render` and wired through `src/documents/markdown/semanticBlocks.ts` (the local `detectors/` folder no longer exists):
  `frontmatter`, `callout`, `richTable`, `faq`, `comparison`, `stepper` (the set I claim
  in the marketing — verified by reading the file).
- Code highlighting via Shiki: `src/documents/markdown/CodeBlock.tsx` gets its highlighter from
  `@rightkit/doc-render` (`getShikiHighlighter`); themes `github-light` and `github-dark` are in
  `src/documents/markdown/shikiThemes.ts:3-4`.
- Math via KaTeX — `src/documents/markdown/Math.tsx` imports `katex` and calls
  `katex.renderToString(value, { displayMode, throwOnError: true })` (Math.tsx:37), sanitized via
  DOMPurify.
- Mermaid block present at `src/documents/markdown/MermaidBlock.tsx`.
- Footnotes with backlinks at `src/documents/markdown/footnotes.ts`.
- Outline / TOC at `src/documents/markdown/Outline.tsx`.

**TXT / code** [code]:
- `TxtEditor.tsx` + `useCodeMirrorSourceEditor.ts` mount CodeMirror 6 with language
  profiles: `markdown`, `html`, `plain` (`sourceFormatting.ts`, `sourceExtensions.ts`).
- "Pasted image → base64 data URI" is real: `sourceFormatting.ts:196-198`
  `buildImageEmbed(language, dataUrl, alt)` returns `<img src="${dataUrl}" alt="${alt}" />`
  for HTML and `![${alt}](${dataUrl})` for markdown.
- Shared Find: `useSourceSearch.ts` (`runFind`, `stepSearch`, `replaceAndFind`).
- Markdown source toolbar (toggle fold, invisibles, format, go-to-line) at
  `SourceEditorToolbar.tsx`; markdown formatting at `src/documents/txt/MarkdownSourceToolbar.tsx`.

**HTML** [code]:
- Three surfaces — Interactive (scripts on, opaque-origin sandbox), Safe (DOMPurify, scripts off), Source drawer (CodeMirror).
- `src/documents/html/htmlInteractive.ts:43-49` (comment in code): "Unlike HtmlViewer's
  safe mode this preserves inline scripts/event handlers, inlines same-folder classic
  script files, and lets remote http(s) scripts/styles/fonts load like a browser tab."
  Confinement is `sandbox="allow-scripts"`, never `allow-same-origin`.
- Same-folder classic scripts are INLINED via Rust broker (`readRelativeScript`,
  htmlInteractive.ts:67-91); remote http(s) scripts stay as `<script src>`; anything
  else becomes a `<script data-vr-blocked-script>` placeholder.
- F12: in the shell, `useGlobalShortcuts.ts:146-149` consumes bare F12 with no action. Inside an HTML preview frame it opens native devtools via `openDevtools()` (`HtmlViewer.tsx:473-478`, `htmlBridgeScript.ts:426-432`). It does not toggle the source drawer, which is a separate explicit control (`HtmlDocument.tsx:1344`).

**DOCX** [code + policy]:
- Editor surface via vendored Eigenpal packages (`vendor/docx-editor/`) wired through
  `eigenpalReact.ts` into `DocxPane.tsx`.
- Find/Replace via ProseMirror (`docxFind.ts`).
- **Read-only extracted-text fallback** (`docxFallback.ts:1-12`): `detectBlankDocxRender`
  checks for `.layout-page` elements with empty rendered text but non-empty source — if
  blank, returns source text. CJK content short-circuits to the fallback
  (`containsCjk` regex at line 14-16).
- "Experimental" is policy + the fallback exists for a reason: state.md 2026-06-12
  records that real-world Chinese/English DOCX files have rendered blank; the fallback
  is the mitigation, not a fix.

**Images** [code; editor moved to `@rightkit/media-ui`]:
- The `src/documents/image/**` files cited below were deleted in the RightKit port. The features are in `node_modules/@rightkit/media-ui/dist/image/` (feature names checked there; the line cites below were not re-checked).
- **Adjust panel** (`ImageViewerToolbarPanels.tsx:52-63`, `nativeImageEdit.ts:6-14`):
  brightness, contrast, saturation, hue, grayscale, sepia, blur. Confirmed by reading
  the file — exact verbatim list. Applied at export via
  `cssFilterForAdjustments()` → `ctx.filter` (`nativeImageEdit.ts:89-99, 168`).
- **Crop**: `ImageCropTool.tsx` uses `react-image-crop` with optional aspect ratios
  (1:1, 4:3, 3:2, 16:9, 9:16).
- **Rotate / Flip**: `ImageViewer.tsx:192-195, 314-315` — `rotate(-90|90)`,
  `flipX`, `flipY` on `NativeImageEdit` struct.
- **Text overlay**: `FabricTextOverlay.tsx` uses Fabric.js (`Canvas`, `Textbox` from
  `fabric`); supports font (ViewRight fonts + system via `listSystemFonts()`), size,
  color, bold.
- **Resize on export**: `ExportResize` type at `nativeImageEdit.ts:31-35` — `original`,
  `percent`, `width`, `height`.
- **Folder paging** (`useImageSiblingPaging.ts`):
  - Trackpad swipe / Shift+wheel with `SIBLING_WHEEL_THRESHOLD = 60` accumulator and
    320 ms cooldown (line 6-8) — one swipe = one image.
  - Left/Right arrow keys when image fits (line 68-81); disabled when zoomed (pan
    takes over).
  - Suppressed in input fields and in crop/text tools.
- **Undo/redo**: full history stack at `ImageViewer.tsx:60-63, 168-190` —
  `undoStackRef`, `redoStackRef`, `canUndoEdit`, `canRedoEdit`, JSON-stringify change
  detection at line 121. Each mutation forks the redo branch.

**PDF** [code]:
- pdf.js (`import * as pdfjs from "pdfjs-dist"`, `PdfViewer.tsx:2-5`); worker bundled
  via Vite (`pdfjs-dist/build/pdf.worker.min.mjs?url`); no CDN, fully offline (line 4
  comment).
- Virtualized page rendering per-slot (`PdfViewer.tsx:128-200`), DPR-aware
  `boundedCanvasDpr`, positioned text layer via `new pdfjs.TextLayer`.
- Find highlights: `usePdfSearch` + `highlightSpan` injected into each page's
  text-layer spans.
- Panel toggle: thumbnails + outline (`PdfToolbar.tsx:38-58`); `panel` state in
  `PdfViewer.tsx:51-62`, persisted to `localStorage["vr.pdf.panel"]`.
- Page navigation: jump-to-page input, zoom +/-, fit-width, fit-page, rotate
  (`PdfToolbar.tsx:38-76`).
- Password prompt: `PdfPasswordPrompt.tsx` mounted when `pwPrompt` is set by
  `usePdfDocumentLoader`.
- WASM decoders served at stable `/pdfjs/` path by Vite plugin
  (`vite.config.ts:35-54`): `jbig2.wasm`, `openjpeg.wasm`, `qcms_bg.wasm` +
  `*_nowasm_fallback.js` fallbacks. Comment: "Vite content-hashed them
  (`jbig2-CNFLgX9F.wasm`), so pdf.js's request for `/assets/jbig2.wasm` 404s and
  scanned pages paint blank. Serve them verbatim at a stable `/pdfjs/` path in both
  dev and build instead."
- Edit PDF mode (`usePdfEditSession.ts`, `PdfInlineTextEditor.tsx`): click existing
  text to change it or click to add text, inline on the page. The native editor core
  (published `rightkit-pdf` crate) owns the lopdf source graph (`model.rs`), font
  catalog + embedding/subsetting permission checks + Type0/CID/ToUnicode assembly
  (`font.rs`), sparse content-stream composition (`compose.rs`), and the two-phase
  save: candidate composed and structurally verified, then atomic commit (`save.rs`,
  orchestrated by `pdfSave.ts`). A failure before commit writes nothing.
- Annotations: pdf.js editor types FreeText, Highlight, Stamp, and Ink
  (`pdfEditor.ts:19-22`), sharing one command history with source-text edits.
- OCR (`pdfOcr.ts`, `usePdfOcr.ts`, `PdfOcrLayer.tsx`): per-page and whole-document
  recognition of scanned pages into a searchable, selectable text layer. The native
  backends are Apple Vision on macOS and Windows.Media.Ocr on Windows, both in
  `rightkit-ocr` 0.2.1 (`src-tauri/Cargo.toml`), called from `src-tauri/src/ocr_backend.rs`. Click-to-correct on
  near-uniform scan backgrounds is in `pdfOcrEdit.ts`.
- Not built: paragraph reflow and neighbor-aware layout, base-page image/vector
  editing, form filling, page insert/delete/reorder, RTL/vertical/complex-script
  shaping (`docs/FEATURES.md` → PDF → Not built).

---

## 4. Workflow Features (code-verified)

- **Tab-first shell.** Recently used tabs stay mounted (budget of 8, `src/app/tabMountPolicy.ts:27`); inactive panes are `visibility:hidden` so
  WebView2 iframes don't reload. [doc — `docs/ARCHITECTURE.md`, also referenced in
  state.md 2026-06-20 render-isolation work.]
- **MRU tab close (0.1.5).** `src/app/useDocuments.ts:42, 57` re-exports `pickNextActive`
  from `useDocumentWatcher.ts`; comment at line 76-79: "MRU activation history
  (most-recent LAST). Closing the active tab focuses the most-recently-used still-open
  tab — VS Code's `focusRecentEditorAfterClose` default — not nothing." [code]
- **Session restore.** Setting `restoreSession: true` default at
  `src/settings/settings.tsx:104`; toggled in `src/settings/sections/PrivacySection.tsx:22-23`; consumed in
  `src/app/useDocumentRuntimeEffects.ts:69, 131, 151`. [code]
- **Explorer sidebar.** Pinned, Recent and Locations sections in `src/app/sidebar/explorer/ExplorerSections.tsx`; open tabs are a titlebar strip (`src/app/tabs/TabStrip.tsx`). [code]
- **Command palette + shortcuts** [code — `src/app/useGlobalShortcuts.ts`]:
  - `Ctrl+N` new doc (line 213-214)
  - `Ctrl+O` open dialog (line 217-220)
  - `Ctrl+Shift+P` command palette (line 222-226)
  - `Ctrl+Shift+F` distraction-free reading (line 227-231)
  - `Ctrl+0` reset zoom (line 235-238)
  - `Ctrl+F` or `Ctrl+G` find; both open ViewRight Find so WebView2 find-on-page never opens (lines 253-260)
  - `Ctrl+H` replace (line 248-251)
  - `Ctrl+W` close (line 253-257)
  - `Ctrl+P` print, routed through `DocxMenuApi.print()` for DOCX (line 259-267)
  - `Ctrl+S` save; `Ctrl+Shift+S` save as; DOCX and HTML have format-aware save paths (line 268-282)
  - `F5` / `Ctrl+R` browser-style refresh; never reloads the app shell (line 134-142)
  - `F12` opens native devtools in an HTML preview; elsewhere it is consumed with no action (lines 146-149)
  - `F3` / `Shift+F3` find next/prev (line 158-162)
  - `Alt+Z` toggle word wrap, suppressed in text fields (line 164-168)
  - `?` show help (line 169-173)
  - `Ctrl+Tab` / `Ctrl+Shift+Tab` cycle tabs (line 191-194)
  - `Ctrl+1-9` jump to Nth tab (line 201-204)
  - `Ctrl+Shift+T` reopen most-recently-closed tab (line 196-199)
  - `Ctrl+E` toggle sidebar (line 206-209)
  - `Ctrl+V` / `Ctrl+Shift+V` open from clipboard (line 184-187) — suppressed in text
    fields so editor paste keeps working

- **Clipboard paste** [code — `src-tauri/src/commands/clipboard.rs:36, 60, 208, 339`]:
  files (CF_HDROP → broker grant), image (CF_DIB → `dib_to_bmp` → temp `.bmp` in
  `%TEMP%/viewright-clipboard/`), text (CF_UNICODETEXT → new untitled draft).
- **Paste image as base64 data URI in source editor** [code — `sourceFormatting.ts:196-198`]:
  returns `<img src="${dataUrl}" alt="${alt}" />` for HTML,
  `![${alt}](${dataUrl})` for markdown. So pasted screenshots are self-contained —
  no external file, no broken links.
- **Drag-drop** with diagnostics [code: `src-tauri/src/lib.rs:700, 731`,
  `grant_dropped_file_paths`]: dropped files grant through the broker and emit
  `open-file` events.
- **Four themes + Auto** [code: `src/settings/themes.ts:39-144`]. Theme IDs (4):
  `viewright-paper` (Paper), `black-grey`, `ink-copper` (Copper), `obsidian-iris` (Obsidian).
  Eight accent colors are a separate choice (`themes.ts:156-163`). "Auto" is set in
  `src/settings/sections/ThemeSection.tsx:25-28`; `prefersDark()` in `src/settings/settings.tsx:221`
  resolves it (`settings.tsx:228`).
- **Bundled fonts** [code — `src/settings/fonts.ts:10-19`]: Sentient, Source Serif 4,
  Newsreader (serif); Switzer, Inter, Geist (sans); Spline Sans Mono, JetBrains Mono
  (mono). Stack defaults: `--font-sans: "Inter"`, `--font-serif: "Sentient"` in
  `src/styles/index.css:19-23, 128-131`.
- **Typography roles** (Adrian's decision 2026-08-09, supersedes the Switzer chrome default):
  application chrome is set in **Inter** — chosen over Switzer/Geist because dense 16px UI wants a
  neutral screen face rather than a display one, and over `system-ui` because ViewRight ships
  screenshot/contrast regression lanes that need deterministic cross-platform rendering and the Right
  suite shares one designed chrome. **Monospace (Spline Sans Mono) is an ACCENT role only** — file
  paths, keyboard shortcuts, technical badges, encodings, hashes, and code. Mono-as-chrome-default was
  what made the app read as a terminal. Document text keeps its own typography: DOCX uses DOCX fonts,
  HTML uses CSS, PDF owns its own, and Markdown/TXT use fixed Sentient reading typography. Settings font selection applies to ViewRight's interface; bundled and system families remain user-selectable there. Switzer stays bundled and user-selectable.
- **Icons** (Adrian's decision 2026-08-09): **Phosphor** (`@phosphor-icons/react`) is the canonical UI
  icon vocabulary — matches HeardRight, so the Right suite shares one icon language; `regular` weight
  for chrome, `fill` for active states. Custom SVG is permitted only for product-specific concepts
  with no standard glyph (notably the per-format `FileTypeIcon` badges, which are a product feature
  guarded by `scripts/check-filetype-icons.mjs`).

### Search [code]

The shared FindBar talks to whichever provider the active surface registers.

| Surface                       | Find | Replace |
|-------------------------------|:----:|:-------:|
| TXT / MD source / HTML source |  ✓   |   ✓     |
| Markdown preview              |  ✓   |   —     |
| HTML interactive / safe       |  ✓   |   —     |
| PDF                           |  ✓   |   —     |
| DOCX                          |  ✓   |   ✓     |

Each surface owns a `registerSearchProvider` callback that hands a `SearchProvider`
to the shell (`types.ts`); the shell renders the floating FindBar against that
provider. Cross-document search across mounted tabs is supported by the find model
itself (each open tab can be searched via `Ctrl+F`). [doc — `docs/FEATURES.md:171-174`]

Not built: regex find, filesystem-wide search, live cross-origin DOM search. [doc]

---

## 5. Security & Trust Pillars

The renderer cannot manufacture file access. Every command that touches a file path
flows through `PathBroker`. [code]

### Trust model — verified by reading `src-tauri/src/path_broker.rs`

Note 2026-10-12: `src-tauri/src/path_broker.rs` is now a 139-line adapter over `rightkit_shell::broker` (`rightkit-shell` in `src-tauri/Cargo.toml`). The rules below are implemented upstream. The line cites in this section (for example `path_broker.rs:107-298`) and the constants `KNOWN_TOKEN_CAP` and `WRITE_TARGET_RING_CAP` predate the port and no longer appear in this repository.

- **The renderer holds opaque tokens, never raw paths.** The struct exposes
  `grant_known_token` (one-shot recent-file token), `grant_stream_token` (one live
  per file, drop-on-regrant), and `require_existing_file`/`require_write_target`
  (path normalization + allowed-set check). [code — `path_broker.rs:107-298`]
- **`grant_existing_file_path` is an internal method on the broker struct** (line 108),
  not a Tauri command. The only commands registered in `lib.rs:581-583` that
  intentionally grant access are `grant_known_file_token`, `open_linked_document`,
  `regrant_saved_target`. The renderer invokes these through purpose-scoped helpers
  in `src/state/tauriBridge.ts:455-473`.
- **`open_linked_document`** refuses to grant a target when `from` is provided and
  isn't already granted; when `from` is absent, `target` is treated as user-typed
  text in a ViewRight-owned surface (Open URL dialog, clipboard paste) — the same
  trust level as a native open dialog. [code — `commands/dialogs.rs:127-156`]
- **`regrant_saved_target`** refuses any path outside the last 8 written targets
  (`WRITE_TARGET_RING_CAP`, `path_broker.rs:14, 155-178`). It cannot be used to grant
  an arbitrary file.
- **Comment in `src/state/tauriBridge.ts:455-462`** explicitly documents the migration
  from a prior generic grant command to these purpose-scoped replacements — i.e. the
  security model was tightened, not loosened, in recent work.
- **One-shot recent-file tokens.** `KNOWN_TOKEN_CAP = 256` bounded LRU; consumed on
  use via `grant_known_token`, can't replay (`path_broker.rs:7-8, 244-253`).
- **Revocable binary stream tokens.** One live per file; dropped on re-grant;
  `revoke_path` removes all tokens for a path so old URLs die immediately
  (`path_broker.rs:215-283`).
- **Atomic writes with backup.** `write_document` uses `write_binary_with_backup`
  (temp → fsync → rename + `.bak`); a crash mid-save can't truncate the file.
  [code — `bbdf23a` referenced in `state.md` 2026-06-08]
- **Opaque-origin HTML sandbox.** Interactive mode runs in an iframe with
  `sandbox="allow-scripts"`, never `allow-same-origin`. Documented as
  product-canonical in `docs/HTML_SECURITY_INVARIANTS.md`; matching CSP written into
  the iframe's meta in `htmlInteractive.ts:95-100`.
- **Local diagnostics only.** `src/state/diagnostics.ts` is local-only and
  toggleable in Settings → Privacy. The log is on by default (`src/settings/settings.tsx:107`) and has no network call in the file. [code]

### Honest boundaries (claim guardrails)

Allowed in public copy [doc — `docs/GO-TO-MARKET.md:148-160`]:
- "Windows and Mac"
- "Local-first / no account / no remote telemetry"
- "Edit existing PDF text, add text, and annotate (FreeText, highlight, ink, stamp)"
- "OCR for scanned PDFs"
- "DOCX editing is experimental"
- "Free app, all features, forever"
- "Paid lifetime update access"

Not allowed today [doc + code-verified gap]:
- "Acrobat replacement" / "full PDF editor" (no reflow, forms, or page operations — `docs/FEATURES.md` → PDF → Not built)
- "Word replacement" / "perfect DOCX fidelity" (DOCX is experimental — fallback exists for a reason)
- "Mac runtime fully dogfooded" (signed/notarized local builds work; broad native release validation still pending — `docs/ARCHITECTURE.md:170-172`)
- "PDF form filling" / "reorder PDF pages" / "reflow PDF paragraphs" (not built)
- "Regex / filesystem-wide search" (not built)
- "Fastest" / "lower RAM than Typora" (unproven)
- "AI document assistant" (not built; not positioning)

---

## 6. Pricing

Locked 2026-06-28 [doc; the old `CLAUDE.md` §6 cite is stale, as `CLAUDE.md` is not in this repo / `docs/FEATURES.md:194-200` /
`docs/GO-TO-MARKET.md:39-49`]:

Free app, all features, forever. Paid = lifetime update access.

| Plan       | Standard | Founder | Devices |
|------------|---------:|--------:|--------:|
| Personal   | $39      | $29     | 3       |
| Household  | $59      | $39     | 5       |

Personal is the typical buyer. Founder is the early-bird price. "Lifetime" is
deliberate for a local-first app: the binary keeps working if dev stops.

---

## 7. The Moat — five layers [doc]

| Layer              | What it is                                                                                  | Copy risk                                                    |
|--------------------|---------------------------------------------------------------------------------------------|--------------------------------------------------------------|
| Format breadth     | One app for the daily mix (md / txt / HTML / DOCX / image / PDF)                             | Hard — single-format tools fight their identity to add it     |
| Local-first trust  | No cloud upload, no account, no remote telemetry                                            | Copyable in theory; incumbents monetize cloud and subs        |
| PathBroker model   | Concrete least-authority story (opaque tokens, purpose-scoped grant commands)               | Technically copyable; rare in consumer document apps         |
| Small footprint    | Tauri + OS WebView, not Chromium                                                             | Copyable by rebuilding stack, not by marketing               |
| Fair paid model    | Free app forever, paid lifetime updates                                                     | Hard for subscription-first incumbents                       |

The strongest single layer is **format breadth**. The other four make the breadth
more credible, more trusted, and more marketable.

### Why each competitor can't easily copy the wedge [doc]

- **Adobe / Foxit.** Deep PDF + subscriptions. Markdown / DOCX / HTML / image
  editing is off-strategy.
- **Typora.** Pure Markdown identity. PDF, DOCX, HTML, image would dilute it.
- **Obsidian.** Vaults / links / graph. Ordinary mixed local files are not the
  center.
- **SumatraPDF.** Excellent at reading; editing would change architecture.
- **Microsoft / Google.** Win on collaboration / cloud / accounts / ecosystem.

---

## 8. Competitive Wedge [doc]

ViewRight wins against the **app zoo** (Notepad + browser + Typora + Word + Acrobat
+ Photos/Paint) more than against any single competitor on its own turf.

---

## 9. Honest constraints summary

This is the cumulative list of things ViewRight explicitly does NOT claim today.
Treat this as the marketing copy firewall:

- Not Acrobat. PDF editing is scoped to existing-text edits, added text, annotations,
  and OCR; no reflow, forms, page operations, or image/vector object editing.
- Not Word. DOCX is experimental; a real-Word round-trip corpus is not built.
- Not Obsidian. No graph, no plugin ecosystem.
- Not VS Code. No LSP, no terminal, no project tooling.
- Not Google Docs. No collaboration, no cloud, no sharing.
- Not "fastest". Memory and installer-size claims need measurement before publishing.
- Not "Mac runtime fully dogfooded" until native release validation is current.

---

## 10. Marketing Collateral

All copy below is derived from §1–§9. Verify any [doc] or [policy] claim before
publishing.

### Website Hero

**Hero (above the fold):**

> **One app for the documents already on your machine.**
> Markdown, text, HTML, DOCX, images, and PDF — opened, edited, and searched
> without a cloud upload, an account, or a subscription.
>
> [Download for Windows]   [Download for Mac]   [See how it works →]

**Sub-hero (one line each):**

- "Six formats. One window. Files stay on your disk."
- "Built on Tauri — small installer, OS WebView, no Chromium." [doc — Tauri stack]
- "Free app, all features, forever. Paid = lifetime updates."

**Three-column proof row:**

| One app, six formats           | Local-first by design                 | Honest about what it doesn't do |
|--------------------------------|---------------------------------------|----------------------------------|
| md / txt / HTML / DOCX / images / PDF | PathBroker, no remote telemetry, no document upload | PDF editing is scoped (no forms or reflow). DOCX is experimental. |

### Carousel 1 — "The app zoo problem" (8 slides)

1. **Cover.** "You don't have a document problem. You have an app-zoo problem."
2. **The math.** "Six formats × one app each = six installs, six updaters, six menus."
3. **The cost.** Show: Notepad + browser + Typora + Word + Acrobat + Photos = app zoo.
4. **The replacement.** ViewRight opens all six formats in one window.
5. **The proof.** Screenshot: tabs for `.md`, `.html`, `.docx`, `.pdf`, `.png` open side by side.
6. **The privacy angle.** "Your files stay on your disk. No upload. No account."
7. **The pricing.** "Free app, all features. $39 one-time for lifetime updates."
8. **CTA.** "Download ViewRight — Windows and Mac."

### Carousel 2 — "Local-first, by architecture not by tagline" (6 slides)

1. **Cover.** "Most 'private' apps mean 'we pinky-promise not to look.' Document contents never go to ViewRight's servers."
2. **The mechanism.** PathBroker: renderer holds opaque tokens, never paths.
   `grant_existing_file_path` is an internal Rust method, not exposed to the JS layer.
3. **The boundary.** Three commands reach the broker from JS: `grant_known_file_token`,
   `open_linked_document`, `regrant_saved_target`. Each is purpose-scoped and refuses
   arbitrary paths.
4. **The sandbox.** Interactive HTML runs in an opaque-origin iframe with
   `allow-scripts`, never `allow-same-origin`. CSP pinned in `htmlInteractive.ts`.
5. **The atomic save.** Temp → fsync → rename + `.bak`. Crash mid-save can't lose work.
6. **CTA.** "Read the architecture, then download it."

### Carousel 3 — "What you actually get" (9 slides)

1. **Markdown that renders.** Hybrid preview+source, semantic detectors (callout,
   stepper, comparison, FAQ, rich table, frontmatter), KaTeX, Mermaid, code
   highlighting, outline.
2. **Plain text + code.** CodeMirror 6 for JSON, YAML, XML, TOML, shell, SQL, Python,
   Rust, Go, and others. Paste an image into the source → it embeds as a base64
   data URI.
3. **HTML three ways.** Interactive (scripts on, opaque-origin sandboxed),
   safe (DOMPurify, scripts off), source drawer with live edit. F12 opens devtools
   for HTML previews; the source drawer is a separate control.
4. **DOCX that opens.** Editable surface via vendored Eigenpal. Read-only extracted-
   text fallback for the blank-render edge cases (incl. CJK).
5. **PDF that reads — and takes quick fixes.** pdf.js with stable WASM decoders
   (`/pdfjs/`): jbig2 for B&W scans, openjpeg for JPEG2000, qcms for color
   management. Thumbnails, outline, page navigation, zoom, fit, rotate, password,
   Find. Edit PDF mode: fix existing text, add text, FreeText/highlight/ink/stamp,
   with a verified two-phase save. OCR makes scanned pages searchable.
6. **Images that edit.** Crop, rotate, flip, brightness/contrast/saturation/hue/
   grayscale/sepia/blur, resize on export, text overlay via Fabric, undo/redo,
   folder paging like Photos.
7. **Find across everything.** Shared Find bar; cross-document search across loaded
   (warm) open tabs. Replace in source and DOCX.
8. **Tabs + session restore.** Recently used tabs stay mounted. Close the app, reopen
   tomorrow — file-backed tabs come back (controlled by `restoreSession` in Privacy,
   default on). Closing the active tab jumps to the most-recently-used tab.
9. **CTA.** "Free forever. Lifetime updates $39."

### Carousel 4 — "Free / Lifetime / Honest" (5 slides)

1. **Free.** Every feature in the free app. No upsell banners. No "Pro" lockout.
2. **Lifetime.** One payment, every future update. No monthly.
3. **Honest.** PDF editing covers text fixes and annotations, not forms or reflow. DOCX is experimental. We tell you in the app and the docs.
4. **Small.** Tauri + OS WebView. Installer size [X MB] — measure before publishing.
5. **CTA.** "ViewRight on Windows and Mac."

### Carousel 5 — "For developers who hate that every file is a project" (5 slides)

1. **Cover.** "An editor that doesn't pretend your README is a codebase."
2. **Markdown + code, calm.** CodeMirror, no LSP, no terminal, no debug panel.
3. **Render as you write.** Hybrid Markdown; render the README inline, no extension needed.
4. **Live preview for local HTML.** Loopback URLs in a sandboxed iframe with F12 DevTools.
5. **CTA.** "Free app. $39 lifetime."

---

### Tweets / X posts (one claim per post)

1. "ViewRight opens Markdown, TXT, HTML, DOCX, images, and PDF in one window. No cloud. No account. No subscription. Windows and Mac. Free app, $39 for lifetime updates."
2. "The reason 'private' apps can't usually prove it: the renderer can just ask for any file. ViewRight's renderer holds opaque tokens, never paths. The Rust broker gates every read."
3. "Six formats. One app. Built on Tauri so the installer doesn't ship Chromium. Free forever, $39 one-time for lifetime updates."
4. "If your document day is md / docx / pdf / html / images / txt — you don't need five apps, three updaters, two accounts, and a subscription."
5. "The interesting thing about 'lifetime updates' for a local-first app: the binary keeps working if development stops. We're not selling features. We're selling maintenance."
6. "Built-in Find bar that searches Markdown preview, source, HTML preview, PDF, and DOCX through the same UI. Cross-document search across loaded open tabs. Regex find is not built yet."
7. "Sandbox trade-off worth knowing: interactive HTML in ViewRight runs in an opaque-origin iframe with allow-scripts, never allow-same-origin. Scripts can run; they can't reach the app or your disk."
8. "We removed Chromium. The installer is [X MB]. Cold start is [Y ms]. (Placeholders until we remeasure before launch.)"
9. "The hidden cost of subscriptions for things you do every day. ViewRight is $39 one-time, lifetime updates, free if you don't want updates at all."
10. "What's not built yet (so you know before you install): PDF form filling and page reordering, regex find, filesystem-wide search. Listed in the app and the docs."

---

### LinkedIn posts

- **Founders / operators.** "Your contract is a PDF. Your notes are Markdown. Your screenshots are PNG. Your meeting brief is a DOCX. You bounce between five apps and three update banners. ViewRight is one app, free, no cloud, $39 for lifetime updates. Windows and Mac."
- **Technical writers.** "If you write in Markdown, hand off DOCX, ship screenshots, and render local HTML previews — you can probably stop opening Word, your Markdown editor, and a browser. ViewRight does all of that in one window."
- **Privacy-aware teams.** "Most 'private' apps make a promise. ViewRight makes the architecture: the renderer holds opaque file tokens, never raw paths. The Rust path broker grants access per file, per session."

---

### Reddit (r/windowsapps, r/SideProject, r/software)

- "I built a local-first document app that opens md/txt/HTML/DOCX/images/PDF in one window. Tauri, no Chromium, no cloud, free with $39 lifetime updates. AMA on the architecture."
- "Stop bouncing between five apps to work on local files. ViewRight does it all and doesn't ship Chromium."
- "Honest constraints: PDF editing covers text fixes and annotations, not forms or reflow. DOCX is experimental. We tell you in the app and the docs. Free app forever."

---

### Product Hunt

- **Tagline.** "One app for Markdown, text, HTML, DOCX, images, and PDF — local-first, no account."
- **First comment (founder voice).** "Built because I was tired of opening six apps to work through the files on my own disk. Free app, all features. $39 one-time for lifetime updates. macOS signed/notarized, Windows installer signed. Honest about what isn't built yet."

---

### SEO blog angles (search-intent-matched)

- "open DOCX without Word" — ViewRight as the no-Microsoft-Office alternative.
- "Markdown editor with PDF viewer" — vs Typora (pure Markdown).
- "local document app no cloud" — privacy wedge.
- "free PDF reader that edits" — vs Acrobat and SumatraPDF.
- "DOCX viewer Mac free" — Mac niche without Word.

---

## 11. Talking Points Cheat Sheet

**When someone asks "what is ViewRight?":**

- "Local-first desktop app for md, txt, HTML, DOCX, images, and PDF."
- "Six formats in one window, tabs and session restore, shared Find across surfaces."
- "Free forever; $39 one-time for lifetime updates."
- "Tauri + OS WebView, not Electron. Small installer."
- "PathBroker gates every file access. No cloud upload. No account."
- "Honest: PDF editing is scoped (text fixes, annotations, OCR; no forms or reflow), DOCX is experimental, macOS needs more native dogfood."

**When someone asks "why not just use Word + Acrobat + VS Code?":**

- "If you only touch one format, sure. The pain is when Markdown is one of six
  formats in a workday — and you're bouncing between apps to move between them.
  ViewRight's value is the switch."

**When someone asks "why $39, not subscription?":**

- "Local-first apps have a unique advantage: the binary keeps working if dev stops.
  'Lifetime' is honest because there's no server cost to maintain. We sell
  maintenance, not feature gates."

**When someone asks "is it private?":**

- "Architecture, not promise. The renderer holds opaque file tokens. Rust grants
  access per file via three purpose-scoped commands. No remote telemetry, no cloud
  upload, no analytics. The network is used only for updates, license checks and
  web content you open. Diagnostics are local and toggleable. Open the repo and read
  `path_broker.rs`."
