# ReadRight State

Last updated: 2026-05-24
Current commit: `b006725` (HTML local-site preview: Interactive/Code/Safe modes + Live URL; root-boundary
containment; theme-following preview scrollbar). Prior: `9344035` (EigenPal currency tracking).

## HTML local-site preview — shipped 2026-05-24

One HTML tab = a local-site session. `entryPath` (opened file) is the trusted root; `activePath` roams
to sub-pages. Modes (title-bar toggle + View menu): **Interactive** (default; scripts in an
opaque-origin `allow-scripts` sandbox + no-network CSP; in-page nav contained under the entry root by
Rust), **Code** (source of active page; entry editable, navigated pages read-only), **Safe** (scriptless
render). `web` format is now Open-URL/localhost only. Ctrl+F **and Ctrl+G** swallowed (no WebView2 native
find leak). Cross-page `#anchor` links scroll to the fragment after nav. Preview scrollbar follows the app
theme (rebuilds on theme change).

### Parked / deferred (documented so it's not lost)
- **Find inside Interactive mode is NOT implemented** — the interactive iframe is opaque-origin
  (`allow-scripts`, no `allow-same-origin`), so the app can't read its DOM for the shared FindBar like it
  does in Safe mode. Ctrl+F in Interactive currently does nothing (no provider). To add later: inject a
  find-in-iframe script into the built srcdoc that receives query/next/prev via `postMessage` and reports
  match counts back — a self-contained in-iframe find, bridged to the FindBar. Non-trivial; deferred.
- **DOCX complex round-trip**: manual dogfood gate (no fixtures, vendor-owned fidelity, needs Word/LO).
- **Export to PDF / Protect PDF / image viewer / MD exports / TXT encoding+large-file**: see Known Product Gaps.

## Scope notes / planned (read before "fixing" perceived bugs)

**HTML preview is a SCRIPTLESS static-document reader BY DESIGN — not a mini-browser.** The iframe is
`sandbox="allow-same-origin"` (never `allow-scripts`) + strict CSP (`default-src 'none'`), forms are
stripped, scripts never run. So **interactive elements do nothing** — a `<button onclick>` is inert,
JS widgets won't work, `<form>` won't submit. Only `<a>` links work (brokered: in-doc anchors scroll,
local relative links open as tabs, scheme links → system browser). This is intentional safety, not a
bug. Find + local-asset styling + link navigation are the supported feature set. Interactive / live
pages are the separate **Live Web Preview** feature below.

**Planned (NOT built): Live Web Preview (localhost / URLs).** Scoped with Codex; deferred until after
the safe reader + ideally after the shell refactor. It is a SEPARATE mode, not additive to the safe
HTML reader (opposite trust posture):
- New `DocumentKind: "web-live"` slotting into the existing tab/DocumentRouter pane (not a separate
  app/pane). Opened via **"Open URL…"** (File/Open menu + command palette) → new tab.
- Trust model: scripts + network ALLOWED for that origin; NO Tauri bridge, no file authority, no
  save path; sandbox `allow-scripts allow-forms` but no top-navigation; it's a lightweight web view,
  not the sanitized reader.
- UI: a read-only URL pill + reload (+ "open in system browser"), NOT a full address bar (don't make
  it feel like Chrome). Find may be limited/native there.
- localhost / 127.0.0.1 / [::1] special-cased with a setting: ask / open-in-RR-live / system browser.
- Hand-off point: the HTML reader's link broker (Phase 3) is where a `http://localhost:…` link would
  offer "Open as Live Preview". That's the only coupling to the safe reader.

## Shared Find v2 + DOCX toolbar/outline/find (2026-05-24, late) — self-verified, dogfood deferred

One Find/Replace surface across every format (Codex spec). All gated (tsc + 51 vitest + vite build);
**runtime dogfood deferred**.

- **DOCX toolbar slicked:** Unicode-glyph buttons (blank in the mono font) → app-style SVG icons
  (`toolbarIcons.tsx`); toolbar is one responsive row (`flex-nowrap` + hidden `overflow-x`); outline
  is docked in the toolbar (vendor floating button hidden via `showOutlineButton={false}`, panel
  driven by the live `showOutline` prop).
- **Find v2 contract** (`types.ts`): `SearchOptions{matchCase,wholeWord}`, `SearchResult{count,
  activeIndex}`, capability flags; find/next/prev/replace/replaceAll return `SearchResult`. The
  PROVIDER owns the active index; the FindBar reads it (no local drift). `searchUtils.findLiteralMatches`
  is options-aware (word boundaries via `\p{L}\p{N}_`).
- **FindBar v2:** match-case + whole-word toggles (per capability), real count/active-index, replace +
  replace-all. 180ms debounce.
- **All non-DOCX providers migrated** (TXT/source/Markdown-preview/HTML-preview/PDF); options enabled
  where supported (all support case+word; PDF stores original-case page text; replace recomputes).
- **DOCX find/replace = NO vendor edits.** `docxFind.ts` builds a controller over the editor's live
  `EditorView` (via the `onEditorViewReady` prop), scans textblocks (incl. table cells) with an
  offset→PM-position map (matches span split/marked runs, never cross paragraphs), highlights via a
  ReadRight-owned decoration plugin appended to the view. Crucial enabler: the vendor dist
  EXTERNALIZES prosemirror, and the vendor is `unbuildable here` (no tsup/bun/node_modules), so I
  added `prosemirror-state/view/model` as direct deps at the vendor's versions → pnpm dedupes to the
  SAME single instances (verified by realpath) → the plugin/decorations interoperate. `DocxPane` sets
  `disableFindReplaceShortcuts` (vendor dialog dormant, not deleted), registers a "docx" provider on
  view-ready, floats the shared FindBar. Replace preserves the active run's marks; replaceAll last→first.
- Tests: `searchUtils.test.ts` (options) + `docxFind.test.ts` (scan: cross-run positions, paragraph
  boundaries, case, whole-word).

### Deferred runtime dogfood for Find v2 (spec acceptance — do with the app running)
- Ctrl+F / Ctrl+H open the ReadRight FindBar (NOT the EigenPal dialog) on DOCX.
- DOCX: count/next/prev, match-case, whole-word, **highlights visible on the paged surface**, active
  match visually distinct, replace current, replace all, **save→reopen yields a valid DOCX**; test
  repeated words, mixed case, formatted runs, and **table text**.
- Non-DOCX: confirm match-case/whole-word toggles + replace still behave per format (no regression).
- Risk to watch: an externally-appended PM plugin could be dropped if the editor reconfigures its own
  plugins on some action — if highlights vanish after certain edits, re-assert the plugin on find
  (the controller's `ensurePlugin` already re-checks each paint).

## Autonomous run (2026-05-24, late) — HTML reader + App.tsx extraction + DOCX finding

Built while the user was away; **runtime dogfood is DEFERRED** (self-verified only: tsc + 40 vitest +
vite build + 14 cargo tests green after each commit). Commits `7748588`→ HEAD.

**Full HTML reader (greenlit, Codex-validated) — all 3 phases shipped:**
- Phase 1 (`7748588`/prior): in-preview find. `iframe sandbox="allow-same-origin"` (NEVER allow-scripts)
  + injected strict CSP (`default-src 'none'`; inline styles + data: assets) → scriptless, no-network.
  `html-preview` SearchProvider highlights via the CSS Custom Highlight API in the iframe's window.
  Robust load handling (load listener + already-loaded check + document-swap rAF watch); in-iframe
  Ctrl+F intercepted → app FindBar (suppresses WebView2 native find).
- Phase 2 (styling): Rust `read_relative_asset(doc_path, rel)` reads a stylesheet/image/font confined to
  the doc's directory (canonicalize + containment check; asset-type allowlist; 8 MB cap) → base64+MIME.
  `htmlInline.ts buildPreviewHtml()` inlines local `<img>`/`url()` as data: and folds external local
  CSS into `<style>`; HtmlViewer builds its srcDoc async (inline → DOMPurify → CSP/highlight/scrollbar).
- Phase 3 (link broker): Rust `grant_relative_file(doc_path, rel)` grants a doc-relative, dir-confined,
  openable-type link target; HtmlViewer intercepts iframe clicks → #anchors native, local links open as
  tabs (via App.open), scheme links → system browser.

**Viewer-keying lifecycle fix (jury + self-council, Option A):** every DocumentRouter viewer is
`key={doc.path}` → switching docs remounts the viewer so its search provider re-registers normally.
Fixes "find doesn't open after a same-format doc switch (html→html / pdf→pdf / txt→txt)". Removed the
fragile cleanup-only reset + the usePdfSearch url re-register hack.

**#9 App.tsx extraction — DONE (738→200):** extracted into focused hooks, each behavior-preserving +
gated (tsc + 40 vitest after every step): `useLibrary` (recents/pins), `useViewState` (view mode +
scroll/PDF location), `useDocumentTabs` (shared openDocs/activePath + TXT edit buffers + docxDirty),
`useDocuments` (open/save/save-as/print, dirty model, close/quit confirm, conflict, session persistence,
launch restore, OS/drag/watcher), `useSearchController` (provider + find-bar + FindBar element),
`useCommandPalette` (palette entries via capabilitiesFor). App.tsx is now a ~200-line shell with no
format branching except through capabilities. Bodies were relocated verbatim (same-name destructuring)
so the move is low-risk; the App workflow tests (open/save/save-as/close-dirty/new) cover the core.
**Still recommend a runtime dogfood** of the not-unit-covered flows (watcher reload/conflict, docx
save/dirty, drag-drop, single-instance, session restore). Working backup at `src/app/App.tsx.bak`
(gitignored; git history also has it).

**#10 DOCX — INVESTIGATED, no code change (correct outcome):** the vendored Eigenpal editor already
provides full find/replace (match-case/whole-word/replace) via its own Ctrl+F (`useFindReplace` +
`useFindReplaceBridge`; `disableFindReplaceShortcuts` defaults off; DocxPane doesn't disable it).
ReadRight's window-level Ctrl+F preventDefault blocks only WebView2 native find, not the editor's own
keymap. So DOCX find isn't missing; the audit's #10 was a unification-onto-shared-FindBar nicety, and
bridging would DOWNGRADE a richer working UI. Defer to the broader DOCX toolbar/outline re-look (runtime).

### Deferred runtime dogfood (do with the app running)
- HTML: find across same-format doc switches; preview styling on a page with external CSS/images
  (e.g. site/index.html → assets/site.css); internal relative-link navigation opening tabs; confirm
  remote assets stay blocked; confirm no WebView2 native find on first-paint render.
- PDF: the earlier sweep (page box, switch-PDFs find, reopen restore) if not already confirmed.
- Then: finish #9 (IO/dirty/tabs) and the DOCX re-look.

## PDF + Find session (2026-05-24) — shipped, dogfooded live

PDF reader basics (#21) and the find/replace unification (#10 PDF half + cross-format placement) are
done and verified in the running app:

- `6bee7c0` #21a — **rotate** (±90°, normalized 0/90/180/270): applied to render viewport, text layer,
  fit-width/page math, and rotation-aware placeholders; persisted in `ViewMeta.rotation`.
- `eef373a` #21b — **outline/bookmarks** side panel (`getOutline` + named/explicit dest → `getPageIndex`
  nav, nested collapse). Toolbar `outline` toggle (disabled when the PDF has none).
- `b9e9858` #21c — **thumbnail rail** (`pages` toggle): lazy per-page canvas render via IntersectionObserver,
  rotation-aware, click-to-nav, current-page highlight + auto-scroll.
- `03b2391` #10 (PDF half) — PDF find migrated onto the shared `FindBar` via a read-only `SearchProvider`
  (removed the internal find bar + Ctrl+F handler).
- `f94f7ab` #23 — **PdfViewer split** (660→467 lines): `pdfShared.ts` (types/constants/highlightSpan),
  `usePdfSearch.ts` (find model + provider + active-match scroll), `PdfToolbar`, `PdfOutline`,
  `PdfThumbnails`, `PdfPasswordPrompt`.
- `7748588` find polish + **jitter fix** (jury-reviewed via `/review-code`, Approach A): FindBar floats as a
  compact panel inside the PDF page area; provider registration race fixed (DocumentRouter reset is
  cleanup-only; `usePdfSearch` re-registers on `url`); 180ms query debounce; active-match scroll only when
  off-screen; translucent highlights (canvas glyph shows through); **dropped `committedQuery` from the
  virtualization deps** so pages no longer tear down per keystroke (the jitter), re-highlighting rendered
  text layers in place instead.
- `ba0dd8c` find **in-page for all formats** + **WebView2 native find disabled** (Ctrl+F/H always
  preventDefault'd). Scroll-owning viewers (PDF, rich-TXT, source editor) place the FindBar in their own
  page area via a `findBar` prop; Markdown preview (no internal scroll) renders it at the content-region top.

Restore page/zoom already shipped earlier (#11); rotation now persists too. PDF annotations still not done.

### Next planned
- **Full HTML reader** (greenlit): preview find + styling + internal link broker. Codex-validated approach —
  `<iframe sandbox="allow-same-origin">` (NEVER `allow-scripts`) + strict CSP (keeps network blocked) +
  CSS Custom Highlight API for find; inline local CSS/images/fonts via the path broker for styling; broker
  relative-link clicks to open linked local files as tabs. Build in phases, each gated + dogfooded.
- **#9** App.tsx extraction (still 732 lines — target <200 via hooks/capabilities).
- **#10 (DOCX half)** find/replace bridge — LAST. DOCX toolbar/outline integration needs a re-look anyway.

### Test-infra follow-up
`vitest run` (full suite) intermittently reports 5 failures in `App.test.tsx` (passes 5/5 in isolation and on
most full runs) — a cross-file isolation flake (timers/global leakage), not a product bug. Worth stabilizing.

## Audit Remediation (deep-dive audit, see `audit.md`)

Worked through the validated audit findings as a phased tasklist. **28 of 35 tasks done**
across these commits (each gated: tsc, vitest, vite build, cargo check/test):

- `b4fa283` P0 — DOCX-open data loss (vendor open removed from the DOCX menu, routed through
  the brokered open), rich-TXT HTML injection (DOMPurify on render + paste), rich-TXT save flush,
  Markdown toolbar `](url)` bug, site deploy preflight, DOCX "experimental" label, QA matrix.
- `e751fd8` P1 — list_recent clamp, toggle_pin authorize-first, one-shot known-file tokens,
  non-UTF-8 lossy flag + warning, Save-As format-scoped filters, Uint8Array byte-range slice,
  window.open external-link guard, watcher conflict dialog, PDF password modal, DOCX save (no
  redundant download).
- `26bef40` P1 — per-format view-state persistence (scroll + PDF page/zoom/fit).
- `a70bd9b` P1 — app-shell workflow tests (RTL + mocked bridge).
- `3209c74` P1 — App.tsx extraction step 1 (chrome.tsx, capabilities map, useGlobalShortcuts);
  760 → 682 lines. Further extraction is incremental + gated (see Remaining).
- `f791b6e` P2 — per-document heading slugs, removed dead ProvidersSection, externalized boot
  script (CSP), in-memory DB fallback, DOCX in unsupported-file msg, documented watcher/search/
  binary-save designs, Markdown-first positioning (removed "split view" claims), repo cleanup + CI.

**Live dogfood polish (done after the audit commits, in the running app):** rich-TXT caret
visibility; Ctrl+Z/Y undo in the source editor (textarea made uncontrolled + execCommand); removed
the redundant "Open…" from all File menus; DOCX Save As (writes a copy, replaces the active tab);
Notepad-style Link dialog (Display text + Address) for TXT + MD with edit/unlink; links open exactly
as typed (https:// assumed at open-time only via toOpenableUrl in bridge.ts); "Ctrl+Click to follow
link" affordance; frontmatter values render inline Markdown; window controls (min/max/close) lifted
verbatim from MailRight (.tb-btn/.tb-close CSS in index.css + SVG glyphs in Toolbar.tsx — full-height
wrappers so the close hover fills the whole button). Commits `74a57a5`→`b8d9aba`.

Editor link wiring (for the next agent): the shared dialog is `src/documents/txt/LinkDialog.tsx`;
rich TXT uses it in `RrTextEditor.tsx` (inserts an <a>, edit/unlink via selection), MD source uses it
in `TxtEditor.tsx` (inserts `[text](url)` via execCommand so undo works — the textarea is uncontrolled
for native undo/redo). External opening goes through `openExternal`/`toOpenableUrl` in `state/bridge.ts`.

**Remaining (the heavy features — best done in a focused chat with the app running):**

- ✅ #21 PDF reader basics — DONE (rotate/outline/thumbnails; restore page/zoom in #11). See the
  "PDF + Find session" block at the top.
- ✅ #10 (PDF half) — DONE: PDF find on the shared FindBar. **DOCX half still open** (vendor find API
  unconfirmed — do LAST; DOCX toolbar/outline needs a re-look anyway).
- ✅ #23 Split PdfViewer into hooks/components — DONE.
- #9 Finish App.tsx extraction (document IO / dirty / tabs-session / library / view-search hooks).
  Step 1 done (chrome.tsx, capabilities map, useGlobalShortcuts); **App.tsx is 732 lines**. Continue as
  small gated steps (tests-first) with runtime checks; target <200 lines.
- **Full HTML reader (NEW, greenlit)** — preview find + styling + internal link broker (see top block).
- #29 Share more text-search provider scaffolding; #30 icon buttons (design-taste pass).

**Open dogfood follow-ups (small):** the markdown Preview "outline" button reportedly still overlaps
the toolbar when it wraps to two lines (a sticky reposition was attempted in `4223677` but not
confirmed fixed — needs a repro screenshot); optional local-image path-picker for MD/TXT (images are
URL/path references, not embeds); Alt+F,A letter mnemonics for menu items.

## Current Repo State

- Working tree was clean immediately after commit `79a75ac`.
- The interrupted Antigravity find/replace work was stabilized, verified, staged, and committed.
- `vendor/docx-editor/` is now intentionally tracked as the reproducible DOCX editor vendor copy.
- Older upstream repo junk was removed from the vendor tree: no nested `.git`, no `.github`, no nested `node_modules`.
- Website files live under `site/`.
- **EigenPal vendor strategy decided + mechanized (2026-05-24).** Keep vendoring (offline/reproducible
  dev builds); the `file:` override blinds Dependabot/Renovate, so currency is tracked by
  `scripts/check-eigenpal-currency.mjs` (informational step in CI on every PR) + a weekly
  `.github/workflows/eigenpal-currency.yml` that opens an issue when behind. Adoption is human-gated
  via `scripts/re-vendor-eigenpal.mjs <version> --apply` (matched set, prebuilt tarballs — no rebuild).
  Guard tests in `src/documents/docx/vendor-upgrade-guard.test.ts` fail loud if a bump drops our
  public props or un-dedupes ProseMirror. Full procedure + rationale: `docs/EIGENPAL_UPGRADE.md`.
  Currently up to date (vendored 1.0.2 = npm `latest`).

## Find / Replace Task State

Status: **Phase 1 done**.

Implemented:

- Shared `FindBar` for provider-backed document search.
- Provider lift through `DocumentRouter`.
- Rendered markdown preview search with CSS Custom Highlight API.
- Source textarea search/replace for md/html source via literal offsets and active-match selection.
- Rich TXT editor search/replace with CSS Custom Highlight API and turndown re-serialization.
- Literal case-insensitive search, safe empty-query handling, stable provider lifecycle.

Not done:

- PDF has its own internal find UI; it has not yet been migrated onto the shared `FindBar`.
- DOCX find/replace bridge is not implemented.
- Regex, whole-word, match-case, and cross-document search are out of scope.
- Desktop runtime dogfooding is still needed for the shared bar.

Verification (current, post-audit-remediation):

- `tsc --noEmit` clean
- `vitest` clean: 32/32 (added sanitizer, toolbar, and app-shell workflow tests)
- `vite build` clean, with chunk-size / browser-compat warnings only
- `cargo check` clean, one pre-existing dead-code warning (`display_name_for_path`)
- `cargo test` clean: 9/9 (added recents-limit clamp + one-shot-token tests)

## App State

Implemented at a high level:

- Tauri 2 + React + TypeScript + Vite desktop app.
- Local-first multi-document workspace.
- Formats:
  - Markdown/MDX: preview/source, semantic renderer, source editing.
  - TXT: rich editable reader/editor.
  - HTML: rendered/code modes, source editing.
  - PDF: pdf.js viewer with virtualization, text layer, zoom/page nav/password support, internal find.
  - DOCX: Eigenpal-based client-side editor, vendored permissive packages, ReadRight toolbar/chrome work in progress.
- Path-security broker and asset protocol are implemented for file access.
- Site exists in `site/` with multi-page static pages and Cloudflare Pages handoff README.

## Known Product Gaps

- Runtime QA is still needed on real files across all formats.
- PDF still needs competitive dogfooding against SumatraPDF:
  - very large PDFs
  - mixed page sizes
  - scanned/image-only PDFs
  - password/corrupt PDFs
  - text-layer selection/find alignment
- PDF follow-ups:
  - shared find bar migration
  - thumbnails
  - outline/bookmarks
  - rotate
  - restore last page/zoom
  - annotations are not implemented.
- DOCX follow-ups:
  - real Word document round-trip testing
  - finish decoupling from Eigenpal chrome where possible
  - ~~decide long-term vendor strategy~~ DONE (2026-05-24): vendored + currency mechanism, see `docs/EIGENPAL_UPGRADE.md`
  - DOCX find/replace bridge
- HTML follow-ups:
  - relative local images/links need careful asset-scope behavior review.
- Search follow-ups:
  - runtime dogfood shared `FindBar`
  - migrate PDF to shared UI
  - implement DOCX provider
- Website follow-ups:
  - review copy and screenshots once product runtime is stable
  - connect waitlist form/email backend if needed.

## Next Recommended Deep Dive

Run a structured audit like the MailRight example, but for ReadRight:

- Security: Tauri command surface, path broker, asset protocol scope, CSP, DOMPurify/SVG/Mermaid/HTML rendering, file writes, drag-drop, dialog grants, persistence, localStorage/session data.
- Feature: per-format completeness versus best-in-class tools for MD/TXT/HTML/PDF/DOCX.
- Frontend architecture: App state, component boundaries, provider lifecycles, bundle/chunking, CSS/theme system, accessibility, keyboard behavior.
- Backend architecture: Rust command boundaries, broker invariants, persistence, watcher, error handling, binary streaming, installer/file associations.
- UX/design: document workflow, first-run, empty state, find/replace, toolbar/menu consistency, PDF/DOCX expectations, website positioning.
