# ReadRight State

Last updated: 2026-05-23
Current commit: `b8d9aba` (deep-dive audit remediation + live dogfood polish; 28/35 audit tasks done). Tree clean.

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

- #9 Finish App.tsx extraction (document IO / dirty / tabs-session / library / view-search hooks).
  Step 1 done (chrome.tsx, capabilities map, useGlobalShortcuts); App.tsx ~700 lines. Continue as
  small gated steps (tests-first) with runtime checks; target <200 lines.
- #10 Migrate PDF find onto the shared FindBar; DOCX find/replace bridge (vendor find API
  unconfirmed — may be infeasible without a vendor change).
- #21 PDF reader basics: outline/bookmarks, thumbnails, rotate (restore page/zoom already shipped
  in #11). Product work — needs real PDFs + visual dogfooding.
- #23 Split PdfViewer into hooks/components (delicate search/highlight timing — wants runtime verify).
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
  - decide long-term vendor strategy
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
