# ViewRight Features

Updated: 2026-07-10

ViewRight is a local-first cross-platform (Windows, macOS, and Linux) document app for opening, reading, editing, and searching across the document formats that usually force people into several separate apps.

## Product Promise

One app for:

- Markdown and MDX
- plain text and common code-like text files
- HTML
- DOCX
- images
- PDF viewing

No account. No cloud upload. No remote analytics. No remote telemetry.

## Format Matrix

| Format | View | Edit | Notes |
|---|---:|---:|---|
| Markdown | yes | yes | hybrid rendered editing plus source editing |
| MDX | yes | yes | sandboxed preview plus source editing; rendered MDX hybrid editing is deferred |
| TXT | yes | yes | plain CodeMirror editing, Notepad-style |
| Code-like text | yes | yes | JSON, YAML, XML, TOML, INI, logs, CSV/TSV, CSS, JS/TS, shell, SQL, Python, Rust, Go, and related text formats |
| HTML | yes | yes | interactive preview, safe preview, source drawer |
| DOCX | yes | yes | experimental real-world fidelity; save writes DOCX bytes |
| Images | yes | yes | crop, rotate, flip, adjust, resize, text overlay, export |
| PDF | yes | no | read-only; annotations and form editing are not built |
| Loopback web URLs | yes | no | local dev preview for `localhost` and loopback URLs |

## Markdown

Markdown is the product wedge.

Built:

- preview/source toggle
- GitHub-style tables, task lists, heading anchors, and slug de-dupe
- YAML frontmatter
- smart typography
- footnotes and backlinks
- floating outline/TOC with scroll spy
- Shiki code highlighting
- KaTeX math
- Mermaid diagrams
- semantic block detectors for callouts, step lists, comparisons, FAQ sections, and rich tables
  (rendered in the hybrid editor as protected blocks, so a GFM callout shows as an admonition
  rather than a blockquote containing a literal `[!NOTE]` marker)
- Markdown toolbar
- image paste as data URI markdown
- sandboxed MDX preview with live component rendering; MDX editing remains source-owned for now
- export commands for HTML and plain text
- rendered-editor Enter/paste round-trips preserve Markdown paragraph breaks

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
- source drawer with live editing
- relative local links and assets through the broker
- linked local sub-page navigation under the entry folder
- loopback links open as ViewRight web preview tabs
- external links open in the system browser
- DevTools via Cmd+Opt+I (macOS) or Ctrl+Shift+I / F12 (Windows). Bare F12 is a Windows-only
  path: macOS holds F12 as volume-up unless the user enables standard function keys, and for an
  HTML document F12 is bound to the source drawer instead.

Security boundary: interactive HTML runs in an opaque-origin sandbox. The sandbox is the wall; the renderer does not get filesystem or IPC access from the page.

## PDF

Built:

- read-only pdf.js viewer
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

Not built:

- annotation
- form filling
- PDF content editing
- OCR

## DOCX

Built:

- editable DOCX surface using vendored Eigenpal packages
- save and Save As through Rust document IO
- active-pane save registration
- shared Find/Replace provider through ProseMirror
- read-only extracted-text fallback for known blank-render risk cases

Caveat: DOCX is still experimental for complex real-world Word files. Tables, images, tracked changes, comments, headers/footers, and typography need broad dogfood before strong public claims.

## Images

Built:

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
- pinned tabs
- recents
- keep-alive open tabs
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
- bundled and system fonts

## Find

Built:

- shared Find bar across Markdown, source, HTML, PDF, and DOCX
- match-case and whole-word toggles
- F3 and Shift+F3 navigation
- replace in editable source and DOCX surfaces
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
- outbound calls are user-driven: update/license checks, web preview/external links, and remote resources referenced by content opened in browser-parity modes

## Pricing Behavior

The app is free, all features, forever.

Paid product:

| Plan | Standard | Founder | Devices |
|---|---:|---:|---:|
| Personal | $39 one-time | $29 | 3 |
| Household | $59 one-time | $39 | 5 |

The license unlocks lifetime access to the paid update stream. It does not unlock hidden features.
