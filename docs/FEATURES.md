# ViewRight Features

Updated: 2026-10-12 (reconciled against source 0.1.167)

ViewRight is a local-first desktop (Windows and macOS) document app for opening, reading, editing, and searching across the document formats that usually force people into several separate apps. Linux has only a local unsigned AppImage and deb build config and no release target, and there is no iOS, iPadOS, or Android build.

## Product Promise

One app for:

- Markdown and MDX
- plain text and common code-like text files
- HTML
- DOCX
- images
- PDF viewing and editing

No account. No cloud upload. No remote analytics. No remote telemetry.

## Format Matrix

| Format | View | Edit | Notes |
|---|---:|---:|---|
| Markdown | yes | yes | single live rendered editor plus editable raw-source fallback |
| MDX | yes | yes | sandboxed preview plus source editing; rendered MDX hybrid editing is deferred |
| TXT | yes | yes | plain CodeMirror editing, Notepad-style |
| Code-like text | yes | yes | JSON, YAML, XML, TOML, INI, logs, CSV/TSV, CSS, JS/TS, shell, SQL, Python, Rust, Go, and related text formats |
| HTML | yes | yes | interactive preview, safe preview, Safe scoped block editing, source drawer |
| DOCX | yes | yes | experimental real-world fidelity; save writes DOCX bytes |
| Images | yes | yes | crop, rotate, flip, adjust, resize, text overlay, export |
| PDF | yes | yes | existing-text edit & add text via a source-graph editor with font embedding, plus FreeText, Ink, Highlight, & Stamp; broader fixed-layout editing remains staged |
| Web URLs (Open URL) | yes | no | any http or https address, including `localhost` dev servers, in a sandboxed frame; not limited to loopback |

Files open for reading. One Edit button (Cmd/Ctrl+E, Esc to leave) starts editing & Done ends it; a
new untitled document opens in editing. PDFs are read & edited with PDF.js on Mac & Windows; clean
Save As preserves original PDF bytes. Native installed performance acceptance is tracked in `state.md`.

## Markdown

Markdown is the product wedge.

Built:

- one live rendered editor by default; one Source action opens editable raw Markdown over the same
  core and history, then returns without remounting the live surface
- source-authoritative rendered editing through `MarkdownDocumentCore`; bounded Markdown chrome sits
  inside a theme-aware sticky guard, never overlays scrolled prose, & leaves a 24px first-block gap
- rendered Ctrl/Cmd+A selects the complete Markdown document; toolbar and popover inputs retain their
  own native selection behavior
- URL-first link popover for insert, edit, remove, title, safe URL validation, local-file references,
  and heading fragments
- structural GFM tables in rendered editing with row/column controls, keyboard cell navigation,
  scroll-contained wide tables, alignment that survives column changes, undo, and exact-range
  source fallback for unsupported tables
- image insertion from local picker, URL, pasted bitmap/copied file, and rendered-canvas drop;
  transactional local assets, alt/title editing, multi-image order, and non-image open-file fallback
- remote Markdown images start blocked. In read and edit mode, allow an origin for the selected document
  to display static PNG or JPEG through native HTTP. Switching documents clears this permission.
  Print reuses approved images already displayed in the current document. Standalone HTML can preserve
  the original links without loading them during export.
  Installed Windows and macOS verification is pending.
- rich toolbar: H1-H6, bold, italic, strikethrough, inline code, semantic `==highlight==`, bullet,
  ordered, and task lists, quote, link, image, fenced code, math, Mermaid, and insert menu
- GitHub-style tables, task lists, heading anchors, and slug de-dupe
- opt-in Safe HTML (setting off by default): raw HTML in Markdown renders through an allowlist
  sanitizer that removes scripts, frames, forms, SVG/MathML, event handlers, inline style and
  dangerous URL schemes; only local relative images load, via brokered reads (remote images blocked);
  invariants in [MARKDOWN_SECURITY_INVARIANTS.md](MARKDOWN_SECURITY_INVARIANTS.md), tests not yet run
- YAML frontmatter
- smart typography in the live view and in HTML export: straight quotes show as curly quotes, `--` as an em dash and `...` as an ellipsis; the saved Markdown keeps the characters as typed
- footnotes and backlinks
- floating outline/TOC with scroll spy
- Shiki code highlighting
- KaTeX math
- Mermaid diagrams
- shared protected frames for code, math, Mermaid, raw, and semantic blocks with Edit/Source actions,
  Done/Cancel keyboard controls, exact-range source selection, and rendered errors that preserve source
- semantic block detectors for callouts, step lists, comparisons, FAQ sections, and rich tables
  (rendered in the hybrid editor as protected blocks, so a GFM callout shows as an admonition
  rather than a blockquote containing a literal `[!NOTE]` marker)
- Markdown toolbar
- image paste/drop through transactional local assets
- sandboxed MDX preview with live component rendering; MDX editing remains source-owned for now
- export commands for HTML and plain text
- rendered-editor Enter/paste round-trips preserve Markdown paragraph breaks
- focused M5 performance corpus passes for 10k, 50k, and 250k-character fixtures; enforced p95 ceilings
  are 32ms input/local patch, 50ms undo/redo, 100ms 500-word paste, and 150ms source/render switch;
  normal typing, undo, and redo avoid whole-document LCS

Source-level image/drop tests pass. Packaged Windows native clipboard/drop acceptance remains pending.

Detector rule: high-confidence structures render as designed components; low-confidence structures fall back to ordinary Markdown.

## Source Editing

Source surfaces use CodeMirror 6.

Built:

- TXT, Markdown source, and HTML source editing
- match-case and whole-word find
- replace and replace-all in source surfaces
- word wrap and spellcheck controls
- source font-size controls
- unsaved draft persistence
- close-tab dirty prompts, including TXT tabs
- opt-in 1-second idle autosave for file-backed editable formats; untitled drafts wait for first Save

## HTML

HTML support is intentionally view-first and local-first.

Built:

- interactive sandboxed preview with scripts allowed
- safe scriptless preview
- Safe scoped block editing for eligible HTML bodies, entered in flow by Safe-mode double-click
  (exact source-range + checksum validation); Interactive double-click switches the exact source-backed
  target into Safe editing or offers Source when exact mapping is unavailable
- full rich toolbar: block type, font family, font size, bold, italic, inline code, strikethrough,
  underline, text color, highlight color, add/edit/remove link, insert/replace image, table/list
  structure, properties/source/wrap/unwrap/delete, Cancel, and Done
- mixed Safe documents keep unsupported/unsafe content as inert raw islands; ambiguous or runtime-only content shows Edit in Source
- known limit: an image placed directly in the page body, outside a paragraph, can be edited only in Source
- known limit: a page script that never stops looping freezes the whole window, because the system web view runs page and app on one thread; the next launch opens that page with scripts off
- Safe parse, paste, and attribute paths use explicit sanitization for elements, attributes, URL protocols, and dangerous content; scripts never execute in the block editor
- Safe block Done patches exactly one source range, records one history entry, and advances one rendered revision (one preview + ≤1 iframe load); Cancel writes nothing; saving same rendered revision does not reload
- source drawer with live editing
- relative local links and assets through the broker
- linked local sub-page navigation under the entry folder
- loopback links open as ViewRight web preview tabs
- external links open in a ViewRight web tab; right-click offers the system browser
- inactive-tab policy (issue #341, option b): when an Interactive preview's tab is not selected or the
  window is hidden, its audio/video is paused (resumed on return if it was playing), `setTimeout` and
  `requestAnimationFrame` callbacks are deferred until the tab is active again, and `setInterval` ticks
  run at most once per second. Nothing is torn down; page state, network, cookies and popups are
  untouched. WebAudio contexts and CSS animations are not suspended. Installed Mac/Windows recording
  and approval remain open on #341
- HTML-preview DevTools via Cmd+Opt+I (macOS) or Ctrl+Shift+I / F12 (Windows). Shortcuts open only
  while keyboard focus is inside an HTML preview; ViewRight chrome plus every non-HTML surface consume
  them without opening. Non-HTML right-clicks use ViewRight's curated document menu, never native
  Inspect Element.

Security boundary: interactive HTML runs in an opaque-origin sandbox. The sandbox is the wall; the renderer does not get filesystem or IPC access from the page.

## PDF

Built:

- pdf.js viewer plus annotation editor layer
- virtualized page rendering
- positioned text layer
- thumbnails
- outline/bookmarks
- shared Find provider
- zoom, fit-width, fit-page
- page navigation
- rotate
- password prompt
- print
- restore last page/zoom/view state
- native rendering for scanned/image PDFs through stable `/pdfjs/` decoder WASM assets
- manual per-page OCR & sequential whole-document OCR for scanned pages, with progress, searchable
  recognized-text overlays, & page/document performance/error diagnostics
- recognized text remains selectable/searchable; scanned-image text rewriting is deferred from
  the release UI (existing PDF text editing & added-text annotations remain available)
- explicit Edit PDF mode over an authoritative Rust source graph: stable stream/operator/glyph
  locators & digests identify exact editable text islands, including repeated/split-run text
- click-to-edit existing text & click-to-add text, inline page-positioned, with exact-instance
  targeting (no occurrence-index/first-match fallback)
- font catalog with bundled WOFF2 fonts decoded to SFNT plus system fonts; embedding/subsetting permission checks, Type0/CID
  subset embedding, & generated ToUnicode; original-font reuse only when its encoding provably
  round-trips the edit, else a typed rejection — no silent Base14 substitution
- sparse content-stream mutation (exact-operand patch, local text-object rewrite, appended text
  stream) instead of full-page clear/rebuild
- unified undo: source-text edits & annotations share one pdf.js command history
- committed-but-unsaved edits recompose & re-render in memory on every commit/undo/redo
- two-phase Save/Save As: candidate composition, structural + expected-text verification, then
  atomic commit; failure before commit writes nothing
- FreeText, Ink, Highlight, & Stamp annotations
- fill in AcroForm fields on the page or in a list; fields without a name take the words printed beside them
- draw & place a signature, move, turn, delete & extract pages, present full screen
- redaction removes the content under each marked area & saves a checked new copy; the open file is
  never written
- FreeText size control
- browser QA coverage (no native app needed): annotation editing + two-phase Save/Save As is
  exercised end to end in the headless `qa:functional:browser` harness against a deterministic
  in-memory PDF "disk" (`src/state/browserQaPdf.ts`) mirroring the Rust save protocol's rules
  (stale-source/incremental-update/single-use-token checks); existing-text/add-text editing stays
  native-only in that harness (no Rust content-stream walker outside Tauri)

Not built:

- existing-text paragraph reflow & neighbor-aware layout beyond verified same-baseline bounds
- base-page image/vector object editing
- form filling
- page insert/delete/reorder
- automatic persistent OCR layers for untouched recognized text & replace-all
- right-to-left, vertical, & complex-script text shaping

## DOCX

Built:

- editable DOCX surface using `@rightkit/docx-editor` (EigenPal upstream)
- save and Save As through Rust document IO
- active-pane save registration
- shared Find/Replace provider through ProseMirror
- read-only extracted-text fallback for known blank-render risk cases

Caveat: DOCX is still experimental for complex real-world Word files. Tables, images, tracked changes, comments, headers/footers, and typography need broad dogfood before strong public claims.

## Images

Built:

Note: rotate, flip, adjustments, resize and folder paging are implemented in the external `@rightkit/media-ui` package (`package.json:103`), which is not installed in this checkout, so they were not re-verified here. The crop, adjust, add-text and export-size panels are exercised by `scripts/qa-toolbar-popovers.mjs:336-342`.

- open PNG, JPG/JPEG, WebP, GIF, BMP, SVG, ICO, AVIF
- zoom, pan, fit
- folder paging with arrow keys and chevrons
- natural sibling sort
- same-folder symlink containment checks
- crop
- rotate
- flip horizontal/vertical
- brightness, contrast, saturation, hue, grayscale, sepia, and blur adjustments
- resize on export
- text overlay
- export/save flows

## Tabs, Sessions, And Workflow

Built:

- multi-document sidebar
- pinned files and folders in the Explorer sidebar (pinning applies to files and folders, not to tabs)
- recents
- immediate active-tab mounting with bounded active + recent viewer resources
- session restore across relaunches
- unsaved draft restore
- close-tab confirmation
- quit guard for dirty work
- automatic Windows installer handoff: dirty text/HTML buffers and serialized DOCX/image edits are
  held in a temporary recovery snapshot; ViewRight closes, setup installs, then relaunches with the
  same work restored as dirty. Failed/interrupted upgrades restore the last installed executable and
  relaunch against the same recovery snapshot; setup never force-terminates the app
- drag/drop open
- command palette
- keyboard shortcut help
- compact viewport-safe context menus plus toast and aria-live feedback
- coordinated Dark/Light starting points plus independently configurable Shell, Body, Interface
  accent, and Code accent palettes; legacy theme selections remain compatible
- Mermaid diagrams re-render from the active light/dark theme tokens
- four theme presets (Paper is light; Black & Grey, Copper and Obsidian are dark), an Auto setting that follows the OS, and eight accent colors
- bundled and system fonts

## Find

Built:

- shared toolbar Find/Replace row across Markdown, MDX, TXT/source, HTML, PDF, and DOCX
- match-case and whole-word toggles
- F3 and Shift+F3 navigation
- replace and replace-all in rendered Markdown, editable source, and DOCX surfaces
- cross-document search across open mounted tabs
- expanded-sidebar content-search action opens Find directly in all-tabs scope; the sidebar filter
  remains a filename/path filter

Not built:

- regex search
- filesystem-wide search
- live web/loopback DOM search across external origins

## Privacy And Network Behavior

Built:

- local file opens by explicit user action
- PathBroker limits app access to granted files
- no remote analytics
- no remote telemetry
- optional local diagnostics log that stays on-device and can be turned off
- no account for the free app
- opening, editing, and saving local files does not require a network connection
- outbound calls happen only on named paths: update checks to `api.orthiclabs.com` (Settings button, or at launch if Auto-check is turned on; off by default), license activation and refresh to `viewright.cc` after a purchased key is entered, Open URL web previews of any http or https address, external links opened in the system browser, remote resources referenced by content opened in Markdown or Interactive HTML (Safe HTML injects a no-network policy), and the Windows installer's WebView2 bootstrapper download when WebView2 is missing

## Pricing Behavior

The app is free, all features, forever.

Paid product:

| Plan | Standard | Founder | Devices |
|---|---:|---:|---:|
| Personal | $39 one-time | $29 | 3 |
| Household | $59 one-time | $39 | 5 |

The license unlocks lifetime access to the paid update stream. It does not unlock hidden features.
