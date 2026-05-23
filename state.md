# ReadRight State

Last updated: 2026-05-23
Current commit: `79a75ac Checkpoint ReadRight app, site, and DOCX vendor`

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

Verification after takeover:

- `tsc --noEmit` clean
- `vitest` clean: 13/13
- `vite build` clean, with chunk-size / browser-compat warnings only
- `cargo check` clean, with two pre-existing dead-code warnings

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
