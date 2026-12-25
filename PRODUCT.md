# ViewRight — Product, Moat & Marketing

> **25 December 2026: ViewRight is free and open source (Apache-2.0). There is no paid plan and no licence; every update is free.** Pricing, paid-update and revenue text below is retired.

Last updated: 2026-12-23. Reconciled against source 0.1.167 (`package.json`). The document UI now lives in RightKit packages (`rightkit/packages/`); cites below name those packages, and file:line cites were dropped where they no longer point at the code.

Each section tags its claims:

- **[code]** — verified by reading the source file in this session (file:line cited where it matters).
- **[doc]** — taken from a canonical product doc (`docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `docs/MOAT-AND-DISRUPTION.md`, `docs/MARKET-PLACEMENT.md`, `docs/COMPETITORS.md`, `docs/GO-TO-MARKET.md`) without re-reading the implementation. Treat as second-tier; verify before publishing.
- **[policy]** — a positioning decision, not an implementation fact (e.g. "DOCX is experimental" is policy + code-supported).

The marketing collateral in §10 lifts claims from §1–§9. Anything tagged [doc] or [policy] should be sanity-checked before it leaves the repo.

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
annotations, form filling, signatures, page moves and deletes, redaction, and OCR).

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
  still need current native dogfood [doc / policy] (`docs/qa/ACCEPTANCE.md`: Mac checks pass; Windows checks mostly not run). Builds are a Windows x64 NSIS installer (`src-tauri/tauri.windows.conf.json`) and a macOS DMG (Apple silicon only for the next build; the published 0.1.123 is universal); there is no iOS, iPadOS, Android or Linux release target [code: `src-tauri/tauri.windows.conf.json`, `right-release.config.mjs`, `scripts/check-release-truth.mjs`].

---

## 3. Format Coverage (code-verified)

| Format     | View | Edit | Engine (RightKit package, unless noted)                                              |
|------------|:----:|:----:|---------------------------------------------------------------------------------|
| Markdown   |  ✓   |  ✓   | `rightkit/packages/markdown-editor`, `rightkit/packages/document-workspace` (CodeMirror 6 source + remark/MDX preview); `rightkit/packages/doc-render` (detectors, Shiki) |
| MDX        |  ✓   |  ✓   | `rightkit/packages/document-workspace/src/documents/mdx/` (sandboxed preview, source-owned editing) |
| TXT / code |  ✓   |  ✓   | `rightkit/packages/document-workspace/src/documents/txt/` (CodeMirror 6 source editor) |
| HTML       |  ✓   |  ✓   | `rightkit/packages/html-editor`, `rightkit/packages/document-workspace` (interactive, safe, source drawer) |
| DOCX       |  ✓   |  ✓   | `rightkit/packages/docx-editor`, DOCX pane in `rightkit/packages/document-workspace` |
| Images     |  ✓   |  ✓   | `rightkit/packages/media-ui` (image editor) |
| PDF        |  ✓   |  ✓ (scoped) | `rightkit/packages/pdf-ui`, `rightkit/packages/document-workspace/src/documents/pdf/`; native `rightkit/crates/rightkit-pdf` (source graph, fonts, sparse compose, forms, two-phase save); OCR `rightkit/crates/rightkit-ocr`, called from `rightkit/crates/rightkit-document-workspace/src/tauri_host/ocr.rs`; `src/documents/pdf/pdfWorker.ts` in this repo |
| Web URL    |  ✓   |  no  | sandboxed frame for any http or https address, including localhost (`rightkit/packages/document-core/src/index.ts` exports; `rightkit/crates/rightkit-document-workspace/src/tauri_host/pdf_adapter.rs` is PDF only) [not rechecked: exact file] |

### Per-surface receipts

**Markdown** [code]:
- Hybrid preview + source in `rightkit/packages/markdown-editor` and `rightkit/packages/document-workspace`.
- Six semantic detectors in `rightkit/packages/doc-render/src/detectors/` (`stepper.ts` and the others listed in `index.ts`): `frontmatter`, `callout`, `richTable`, `faq`, `comparison`, `stepper`.
- Code highlighting via Shiki from `@rightkit/doc-render`.
- Math via KaTeX, sanitized via DOMPurify [doc — exact files not rechecked].
- Mermaid block, footnotes with backlinks, and the outline / TOC: [not rechecked — the old `src/documents/markdown/` files are gone].

**TXT / code** [code]:
- `rightkit/packages/document-workspace/src/documents/txt/useCodeMirrorSourceEditor.ts` mounts CodeMirror 6 with language profiles for Markdown, HTML and plain text.
- Shared Find: `useSourceSearch.ts` in the same package [not rechecked].
- "Pasted image → base64 data URI" is real for HTML and Markdown source [doc — the old `sourceFormatting.ts:196-198` cite is gone; not rechecked in RightKit].

**HTML** [code]:
- Three surfaces — Interactive (scripts on, opaque-origin sandbox), Safe (DOMPurify, scripts off), Source drawer (CodeMirror) — in `rightkit/packages/html-editor`.
- Confinement is `sandbox="allow-scripts"`, never `allow-same-origin` [doc — `docs/HTML_SECURITY_INVARIANTS.md`; the old `htmlInteractive.ts` cite is gone].
- F12 opens native devtools inside an HTML preview frame; elsewhere it is consumed with no action [code: `rightkit/packages/document-workspace/src/app/useGlobalShortcuts.ts`]. It does not toggle the source drawer, which is a separate explicit control.

**DOCX** [code + policy]:
- Editor surface via `rightkit/packages/docx-editor` (EigenPal upstream), wired into the DOCX pane in `rightkit/packages/document-workspace`.
- Find/Replace via ProseMirror.
- **Read-only extracted-text fallback** for blank-render risk cases, with a CJK short-circuit [doc — the old `docxFallback.ts` cite is gone; not rechecked].
- "Experimental" is policy + the fallback exists for a reason: real-world Chinese/English DOCX files have rendered blank in the past; the fallback is the mitigation, not a fix [doc — `git show 6d6e9262:state.md`].

**Images** [code]:
- The image editor is `rightkit/packages/media-ui`, a dependency of `rightkit/packages/document-workspace`. The old `src/documents/image/**` files are gone.
- Adjustments (brightness, contrast, saturation, hue, grayscale, sepia, blur), crop, rotate and flip, text overlay, resize on export, undo/redo and folder paging are in that package [doc — feature list from `docs/FEATURES.md`; not rechecked file by file].

**PDF** [code]:
- pdf.js viewer in `rightkit/packages/pdf-ui` and `rightkit/packages/document-workspace/src/documents/pdf/`; the worker is bundled through Vite; no CDN, fully offline.
- Find: `rightkit/packages/document-workspace/src/documents/pdf/usePdfSearch.ts` (`supportsRegex: true`).
- Edit PDF mode: `usePdfEditor.ts` in the same package. The native editor core (`rightkit/crates/rightkit-pdf`) owns the source graph, font catalog and embedding checks, sparse content-stream composition, and the two-phase save (candidate composed and structurally verified, then atomic commit). A failure before commit writes nothing.
- Forms, signature, page moves/turns/deletes and redaction: built in `rightkit/crates/rightkit-pdf` (`src/forms.rs`, `src/host/forms_fill.rs`) and checked on Mac in `docs/qa/ACCEPTANCE.md`; Windows not run.
- Annotations: FreeText, Highlight, Stamp and Ink, sharing one command history with source-text edits.
- OCR: per-page and whole-document recognition into a searchable, selectable text layer. The native backends are Apple Vision on macOS and Windows.Media.Ocr on Windows, in `rightkit/crates/rightkit-ocr`, called from `rightkit/crates/rightkit-document-workspace/src/tauri_host/ocr.rs`.
- Not built: paragraph reflow and neighbor-aware layout, base-page image/vector editing, page insert, RTL/vertical/complex-script shaping (`docs/FEATURES.md` → PDF → Not built).

---

## 4. Workflow Features (code-verified)

- **Tab-first shell.** Recently used tabs stay mounted under a weighted budget of 8 (`rightkit/packages/document-workspace/src/app/tabMountPolicy.ts`, `LIVE_TAB_LIMIT`); inactive panes are kept out of the way so WebView2 iframes do not reload. [doc — `docs/ARCHITECTURE.md`; older record in `git show 6d6e9262:state.md`.]
- **MRU tab close.** Closing the active tab focuses the most-recently-used still-open tab, VS Code's `focusRecentEditorAfterClose` default [doc — the old `useDocuments.ts` cite is gone; not rechecked].
- **Session restore.** Setting `restoreSession: true` by default (`rightkit/packages/document-core/src/settings/settings.tsx:114`). [code]
- **Explorer sidebar.** Pinned, Recent and Locations sections in `src/app/Sidebar.tsx`; open tabs are a titlebar strip. [code]
- **Command palette + shortcuts** [code — `rightkit/packages/document-workspace/src/app/useGlobalShortcuts.ts`; the line numbers in the earlier revision are stale, and the list below was not rechecked line by line]:
  - `Ctrl+N` new doc; `Ctrl+O` open dialog; `Ctrl+Shift+P` command palette
  - `Ctrl+Shift+F` distraction-free reading; `Ctrl+0` reset zoom
  - `Ctrl+F` or `Ctrl+G` find; both open ViewRight Find so WebView2 find-on-page never opens
  - `Ctrl+H` replace; `Ctrl+W` close; `Ctrl+P` print (routed through `DocxMenuApi.print()` for DOCX)
  - `Ctrl+S` save; `Ctrl+Shift+S` save as; DOCX and HTML have format-aware save paths
  - `F5` / `Ctrl+R` browser-style refresh; never reloads the app shell
  - `F12` opens native devtools in an HTML preview; elsewhere it is consumed with no action
  - `F3` / `Shift+F3` find next/prev; `Alt+Z` toggle word wrap, suppressed in text fields; `?` show help
  - `Ctrl+Tab` / `Ctrl+Shift+Tab` cycle tabs; `Ctrl+1-9` jump to Nth tab; `Ctrl+Shift+T` reopen most-recently-closed tab; `Ctrl+E` toggle sidebar
  - `Ctrl+V` / `Ctrl+Shift+V` open from clipboard — suppressed in text fields so editor paste keeps working

- **Clipboard paste** [code — `src-tauri/src/commands/clipboard.rs`]: files (CF_HDROP → broker grant), image (CF_DIB → `dib_to_bmp` → temp `.bmp` in `%TEMP%/viewright-clipboard/`), text (CF_UNICODETEXT → new untitled draft).
- **Paste image as base64 data URI in source editor** [doc — the old `sourceFormatting.ts` cite is gone]: returns an inline `<img>` for HTML and a Markdown image for Markdown, so pasted screenshots are self-contained.
- **Drag-drop** with diagnostics [code: `src-tauri/src/lib.rs`, `grant_dropped_file_paths`]: dropped files grant through the broker and emit `open-file` events.
- **Look and accent** [code: `src/theme/appearance.ts`, `rightkit/packages/document-core/src/settings/settings.tsx`]. Looks: `suite-light` (Light) and `suite-dark` (Dark); an Auto setting follows the OS and is the default for new installs. Nine accent presets (Green is the default interface accent; the wordmark's "RIGHT" is blue). Ids saved by earlier versions move to the matching look.
- **Bundled fonts** [code — `src/theme/appearance.ts`]: Source Serif 4, Newsreader (serif); Inter, Geist (sans); Spline Sans Mono, JetBrains Mono (mono). Stack defaults: `--font-sans: "Inter"`, `--font-serif: "Newsreader"` in `src/styles/index.css`. The wordmark is drawn as outlines in src/brand. Sentient, Switzer and Tanker are not shipped (their licence forbids distribution in a public repository); saved choices move to Newsreader and Inter (`src/theme/retiredFonts.ts`).
- **Typography roles** (Adrian's decision 2026-08-09, supersedes the earlier chrome default): application chrome is set in **Inter** — chosen over Geist because dense 16px UI wants a neutral screen face rather than a display one, and over `system-ui` because ViewRight ships screenshot/contrast regression lanes that need deterministic cross-platform rendering and the Right suite shares one designed chrome. **Monospace (Spline Sans Mono) is an ACCENT role only** — file paths, keyboard shortcuts, technical badges, encodings, hashes, and code. Mono-as-chrome-default was what made the app read as a terminal. Document text keeps its own typography: DOCX uses DOCX fonts, HTML uses CSS, PDF owns its own, and Markdown/TXT use fixed Newsreader reading typography. Settings font selection applies to ViewRight's interface; bundled and system families remain user-selectable there.
- **Icons** (Adrian's decision 2026-08-09): **Phosphor** is the canonical UI icon vocabulary — matches HeardRight, so the Right suite shares one icon language (`@phosphor-icons/react` is a dependency of `rightkit/packages/document-core`); `regular` weight for chrome, `fill` for active states. Custom SVG is permitted only for product-specific concepts with no standard glyph (notably the per-format `FileTypeIcon` badges, which are a product feature drawn once in RightKit).

### Search [code]

The shared FindBar talks to whichever provider the active surface registers. The regex toggle appears only where a provider sets `supportsRegex`.

| Surface                       | Find | Replace | Regex |
|-------------------------------|:----:|:-------:|:-----:|
| TXT / MD source / HTML source |  ✓   |   ✓     |   ✓   |
| Markdown preview              |  ✓   |   —     |   ✓   |
| HTML interactive / safe       |  ✓   |   —     |   [not rechecked] |
| PDF                           |  ✓   |   —     |   ✓   |
| DOCX                          |  ✓   |   ✓     |   ✓   |

Each surface registers a `SearchProvider` with the shell (`rightkit/packages/document-core/src/documents/types.ts`); the shell renders the floating FindBar against that provider. Cross-document search across mounted tabs is supported by the find model itself (each open tab can be searched via `Ctrl+F`). [doc — `docs/FEATURES.md`, Find section]

Not built: filesystem-wide search, live cross-origin DOM search. [doc]

---

## 5. Security & Trust Pillars

The renderer cannot manufacture file access. Every command that touches a file path
flows through `PathBroker`. [code]

### Trust model — verified by reading `rightkit/crates/rightkit-document-workspace/src/tauri_host/path_broker.rs` and `rightkit/crates/rightkit-tauri-shell/src/broker.rs`

`rightkit/crates/rightkit-document-workspace/src/tauri_host/path_broker.rs` is a 175-line adapter over the shared broker in `rightkit/crates/rightkit-tauri-shell/src/broker.rs`. The rules below are implemented there.

- **The renderer holds opaque tokens, never raw paths.** The struct exposes
  `grant_known_token` (one-shot recent-file token), `grant_stream_token` (one live
  per file, drop-on-regrant), and `require_existing_file`/`require_write_target`
  (path normalization + allowed-set check). [code — `rightkit/crates/rightkit-document-workspace/src/tauri_host/path_broker.rs`]
- **`grant_existing_file_path` is an internal method on the broker struct** (`rightkit/crates/rightkit-document-workspace/src/tauri_host/path_broker.rs`),
  not a Tauri command. The only grant commands registered in `src-tauri/src/lib.rs` are
  `grant_known_file_token`, `open_linked_document`, `regrant_saved_target`.
- **`open_linked_document`** refuses to grant a target when `from` is provided and
  isn't already granted; when `from` is absent, `target` is treated as user-typed
  text in a ViewRight-owned surface (Open URL dialog, clipboard paste) — the same
  trust level as a native open dialog. [code — `rightkit/crates/rightkit-document-workspace/src/tauri_host/dialogs.rs`]
- **`regrant_saved_target`** refuses any path outside the last 8 written targets
  (`WRITE_TARGET_RING_CAP = 8`, `rightkit/crates/rightkit-tauri-shell/src/broker.rs:21`). It cannot be used to grant
  an arbitrary file.
- **One-shot recent-file tokens.** `KNOWN_TOKEN_CAP = 256` bounded LRU; consumed on
  use via `grant_known_token`, can't replay (`rightkit/crates/rightkit-tauri-shell/src/broker.rs:19`).
- **Revocable binary stream tokens.** One live per file; dropped on re-grant;
  `revoke_path` removes all tokens for a path so old URLs die immediately.
- **Atomic writes with backup.** `write_document` writes through a temp file, fsyncs, renames, and keeps a `.bak`; a crash mid-save can't truncate the file. [doc — `git show 6d6e9262:state.md`; not rechecked in code]
- **Opaque-origin HTML sandbox.** Interactive mode runs in an iframe with
  `sandbox="allow-scripts"`, never `allow-same-origin`. Documented as
  product-canonical in `docs/HTML_SECURITY_INVARIANTS.md`.
- **Local diagnostics only.** Diagnostics are on by default (`rightkit/packages/document-core/src/settings/settings.tsx:115`) and toggleable in Settings → Privacy. The log is local; the network paths are listed in `README.md` under "Privacy and file access". [code]

### Honest boundaries (claim guardrails)

Allowed in public copy [doc — `docs/GO-TO-MARKET.md`]:
- "Windows and Mac"
- "Local-first / no account / no remote telemetry"
- "Edit existing PDF text, add text, and annotate (FreeText, highlight, ink, stamp)"
- "OCR for scanned PDFs"
- "DOCX editing is experimental"
- "Free app, all features, forever"
- "Paid lifetime update access"

Not allowed today [doc + code-verified gap]:
- "Fill PDF forms, sign, move and delete PDF pages, and redact" — not until a version that has them is published and its Windows checks have run. Customers have macOS 0.1.123 and Windows 0.1.48, which do not have them. The sample copy below already names them: do not use those lines before then.
- "Acrobat replacement" / "full PDF editor" (no reflow or page insert; `docs/FEATURES.md` → PDF → Not built)
- "Word replacement" / "perfect DOCX fidelity" (DOCX is experimental — fallback exists for a reason)
- "Mac runtime fully dogfooded" (signed/notarized local builds work; broad native release validation still pending — `docs/ARCHITECTURE.md`)
- "PDF reorder" beyond move, turn and delete, or "reflow PDF paragraphs" (not built)
- "Regex search across all surfaces" (regex is only on surfaces that offer the toggle, §4) or "filesystem-wide search" (not built)
- "Fastest" / "lower RAM than Typora" (unproven)
- "AI document assistant" (not built; not positioning)

---

## 6. Pricing

Locked 2026-06-28 [doc — `docs/GO-TO-MARKET.md`]:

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

- Not Acrobat. PDF editing is scoped to existing-text edits, added text, annotations, form filling, signatures, moving, turning and deleting pages, redaction, and OCR; no reflow, page insert, or image/vector object editing. Mac checks pass for the form, signature, page and redaction work; Windows checks for these are not run (`docs/qa/ACCEPTANCE.md`).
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
| md / txt / HTML / DOCX / images / PDF | PathBroker, no remote telemetry, no document upload | PDF editing is scoped (no reflow or page insert). DOCX is experimental. |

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
   `allow-scripts`, never `allow-same-origin`.
5. **The atomic save.** Temp → fsync → rename + `.bak`. Crash mid-save can't lose work.
6. **CTA.** "Read the architecture, then download it."

### Carousel 3 — "What you actually get" (9 slides)

1. **Markdown that renders.** Hybrid preview+source, semantic detectors (callout,
   stepper, comparison, FAQ, rich table, frontmatter), KaTeX, Mermaid, code
   highlighting, outline.
2. **Plain text + code.** CodeMirror 6 for JSON, YAML, XML, TOML, shell, SQL, Python,
   Rust, Go, and others. Paste an image into the source → it embeds inline.
3. **HTML three ways.** Interactive (scripts on, opaque-origin sandboxed),
   safe (DOMPurify, scripts off), source drawer with live edit. F12 opens devtools
   for HTML previews; the source drawer is a separate control.
4. **DOCX that opens.** Editable surface via `@rightkit/docx-editor`. Read-only extracted-
   text fallback for the blank-render edge cases (incl. CJK).
5. **PDF that reads — and takes quick fixes.** pdf.js with stable WASM decoders
   (`/pdfjs/`): jbig2 for B&W scans, openjpeg for JPEG2000, qcms for color
   management. Thumbnails, outline, page navigation, zoom, fit, rotate, password,
   Find. Edit PDF mode: fix existing text, add text, FreeText/highlight/ink/stamp,
   with a verified two-phase save. Fill forms, sign, move and delete pages, and
   redact (Mac-checked). OCR makes scanned pages searchable.
6. **Images that edit.** Crop, rotate, flip, brightness/contrast/saturation/hue/
   grayscale/sepia/blur, resize on export, text overlay, undo/redo,
   folder paging like Photos.
7. **Find across everything.** Shared Find bar; cross-document search across loaded
   (warm) open tabs. Regex where the bar offers it. Replace in source and DOCX.
8. **Tabs + session restore.** Recently used tabs stay mounted. Close the app, reopen
   tomorrow — file-backed tabs come back (controlled by `restoreSession` in Privacy,
   default on). Closing the active tab jumps to the most-recently-used tab.
9. **CTA.** "Free forever. Lifetime updates $39."

### Carousel 4 — "Free / Lifetime / Honest" (5 slides)

1. **Free.** Every feature in the free app. No upsell banners. No "Pro" lockout.
2. **Lifetime.** One payment, every future update. No monthly.
3. **Honest.** PDF editing covers text fixes, annotations, forms and page moves, not reflow or page insert. DOCX is experimental. We tell you in the app and the docs.
4. **Small.** Tauri + OS WebView. Installer size: not yet measured for this release — measure before publishing.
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
6. "Built-in Find bar that searches Markdown preview, source, HTML preview, PDF, and DOCX through the same UI. Cross-document search across loaded open tabs."
7. "Sandbox trade-off worth knowing: interactive HTML in ViewRight runs in an opaque-origin iframe with allow-scripts, never allow-same-origin. Scripts can run; they can't reach the app or your disk."
8. "We removed Chromium. The installer is smaller for it."
9. "The hidden cost of subscriptions for things you do every day. ViewRight is $39 one-time, lifetime updates, free if you don't want updates at all."
10. "What's not built yet (so you know before you install): PDF page insert and paragraph reflow, filesystem-wide search. Listed in the app and the docs."

---

### LinkedIn posts

- **Founders / operators.** "Your contract is a PDF. Your notes are Markdown. Your screenshots are PNG. Your meeting brief is a DOCX. You bounce between five apps and three update banners. ViewRight is one app, free, no cloud, $39 for lifetime updates. Windows and Mac."
- **Technical writers.** "If you write in Markdown, hand off DOCX, ship screenshots, and render local HTML previews — you can probably stop opening Word, your Markdown editor, and a browser. ViewRight does all of that in one window."
- **Privacy-aware teams.** "Most 'private' apps make a promise. ViewRight makes the architecture: the renderer holds opaque file tokens, never raw paths. The Rust path broker grants access per file, per session."

---

### Reddit (r/windowsapps, r/SideProject, r/software)

- "I built a local-first document app that opens md/txt/HTML/DOCX/images/PDF in one window. Tauri, no Chromium, no cloud, free with $39 lifetime updates. AMA on the architecture."
- "Stop bouncing between five apps to work on local files. ViewRight does it all and doesn't ship Chromium."
- "Honest constraints: PDF editing covers text fixes, annotations, forms and page moves, not reflow or page insert. DOCX is experimental. We tell you in the app and the docs. Free app forever."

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
- "Honest: PDF editing is scoped (text fixes, annotations, forms, page moves, redaction, OCR; no reflow or page insert), DOCX is experimental, and the PDF form and page work is Mac-checked so far."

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
  `rightkit/crates/rightkit-document-workspace/src/tauri_host/path_broker.rs` and `rightkit/crates/rightkit-tauri-shell/src/broker.rs`."
