---
title: ViewRight — Session Handover (cold-start ready)
date: 2026-05-22
repo: github.com/adrdsouza/viewright (private)
path: D:\Claude\viewright
---

# ViewRight — Handover

## Current checkpoint

Last updated: 2026-05-29

Current commit: `0ed3b3d` (build: `pnpm build:exe` copies the installer to root). This session also landed the find-in-interactive work, a maintainability refactor (`eb3264e`), and a warning cleanup (`6a19db8`) — see `state.md` (top sections).

Working tree carries only the parallel `site/blog/` effort + a modified `site/sitemap.xml` (not this session's); build artifacts are gitignored.

Recent correction: the Antigravity find/replace task is **done for Phase 1** and committed. It added the shared `FindBar`, provider registration through `DocumentRouter`, markdown preview search, md/html source textarea find/replace, and rich TXT find/replace. PDF still uses its own internal find UI; DOCX find/replace is not implemented.

Start with:

- `state.md`
- `CLAUDE.md`
- `docs/FIND_REPLACE_PLAN.md`
- `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md`

> Cold-start brief for a fresh Claude session. Read this, then **verify everything against the current code** — the repo moved fast across two assistants (Claude + Codex) and line-level details below may have drifted. Treat `docs/viewright-v1-finished.md` (as-built) + `docs/pdf-viewer-spec.md` + `docs/viewright-architecture.html` as companions; this file is the orientation + the open task list.

## ⟶ YOUR TASKS THIS SESSION (from Adrian)

1. **What's pending to make this release-ready today?** Give a concrete, ordered punch list.
2. **Competitor best-in-class, per format** — research and make a table: `.md`, `.txt`, `.html` (something that is *both editor and viewer*), `.pdf` (SumatraPDF is the bar). Best-in-class tool(s) for each.
3. **Per-format feature gap matrix** — for each format, list the key features the competitors have, and mark: ✅ we have it / ❌ we don't / ⚖ we have it but whose implementation is better (ours vs theirs) and why.
4. **Full `/security-review`** of the app, end-to-end (Tauri command surface, path broker, HTML/SVG sanitization, IPC, capabilities, file write paths).
5. **`/debug-code` session** — shake out any issues that pop up.

(Use WebSearch for competitor research. `/review`, `/security-review`, `/debug-code` all run in *this* environment — see "Workflow gotchas".)

---

## What ViewRight is

Local-first **document reader + editor**, Tauri 2 + React 18 + TS + Vite 5 + Rust, standalone at `D:\Claude\viewright`. Positioning (Adrian-locked): replace Notepad + VS-Code-for-md + browser-html-view + Word + Acrobat-PDF-view with one calm, fast, offline app. **Edits** md/mdx/txt/html/docx; **reads** pdf. The product wedge is **markdown rendered like a premium typeset document** (semantic detectors + confidence gate). Commercial venture → **permissive licenses only** (Apache/MIT/BSD); no GPL/AGPL code.

## Feature inventory (built, dev-verified)

- **Markdown engine**: unified+remark(+gfm,+frontmatter,+math,+smartypants) → 6 detectors (frontmatter, callout, stepper [multi-signal scored], comparison, faq, richTable) → confidence gate (high→component, low→silent plain fallback, `<!-- viewright: KIND -->` hint→force, dev-mode→metadata). 9 fixture tests.
- **Typesetting**: smart quotes/dashes, balanced headings, footnotes (+back-links), heading anchors via **github-slugger** (GFM parity), floating **TOC/outline** with scroll-spy.
- **Code**: **Shiki** highlighting (dual-theme, lazy, copy button). **Math**: **KaTeX** (lazy). **Diagrams**: **Mermaid** (lazy, securityLevel:strict + DOMPurify).
- **Per-format views**: md/mdx Preview⇄Source (source editable, live preview, markdown toolbar); txt editable (word-wrap toggle); html Rendered⇄Code (sandboxed iframe + DOMPurify, themed); pdf **viewer** (pdf.js, virtualized pages, positioned text layer, zoom fit-width/page, page nav, password); docx editable (`@eigenpal/docx-editor-react`, Apache-2.0, themed, explicit File→Save → writes bytes).
- **Multi-doc**: open-list sidebar (copper ribbon active, per-row pin/close, pin/auto-collapse rail), recents menu, file-type icons (`react-file-icon`), names shown without extension.
- **Editing/sessions**: New/Open/Save/Save As/Print, unsaved-draft cache (localStorage) + **session restore** (untitled buffers persist across restart, Notepad-style), **close-tab confirm** (Save/Don't save/Cancel), **window-close quit guard**.
- **Appearance**: 8 ViewRight-local themes (4 dark/4 light) + Auto + custom primary/secondary; bundled fonts (Source Serif 4, Newsreader, Inter, Geist, JetBrains Mono) + any system font; size/line-height/contrast; settings panel (Appearance + About; AI Providers hidden for V1).
- **External links** open in system browser via restricted `open_external` (http(s)/mailto only); relative links inert (don't hijack webview).
- **Packaging**: `pnpm build:exe` (= `tauri build` + `scripts/copy-installer.mjs`) → NSIS installer + Start-menu shortcut (via `src-tauri/windows/hooks.nsi`) + file associations (md/mdx/txt/pdf/html/docx), and copies the installer to the repo root for easy access (`ViewRight_<ver>_x64-setup.exe`, gitignored). Plain `pnpm tauri build` still works but won't copy. Cold file-association launch wired (`initial_open_path`).

## Who did what

- **Claude (me)**: scaffold; markdown engine + all detectors; multi-doc/sidebar/themes/settings/editing/session; txt/html/docx viewers; PDF viewer increment-1; render pass (smartypants/footnotes/TOC/Shiki/KaTeX/Mermaid); GFM anchors; external-link safety; a11y; installer + Start shortcut; docs.
- **Codex** (Adrian routed to it): caught & fixed 4 PDF runtime bugs I shipped compile-only (stale state on doc-switch, password-cancel error, render/text-layer cancellation races, current-page tracking); fixed cold file-association launch; **built the path-security broker** (`src-tauri/src/path_broker.rs`) and rewired ALL file entry points (CLI/assoc, second-instance, **Rust-owned open/save dialogs**, drag-drop) through it; **removed frontend dialog permissions**; made `FileEntry.path` an **opaque backend token (not a filesystem path)**; added `is_pinned_path`. Ran a local review pass (its sandbox blocks external review egress — NOT a constraint here).

## Architecture note — 2026-05-29 maintainability refactor

The largest frontend files were decomposed (behavior-preserving, gated by the suites). Where the HTML logic lives now: `useDocuments.ts` → **`useHtmlSession.ts`** (HTML site-session engine); `htmlInteractive.ts` → **`htmlInteractiveProtocol.ts`** (postMessage protocol) + **`htmlBridgeScript.ts`** (in-iframe script), with `htmlInteractive.ts` barrel re-exporting the protocol; `HtmlDocument.tsx` → **`useHtmlNavigation.ts`** + **`useHtmlPreviewFind.ts`** (preview-build effects stay in `HtmlDocument`); `Sidebar.tsx` popovers → shared `NewOpenMenu`/`RecentsMenu`. Full detail + the not-done follow-ups (`PdfViewer` split, `useHtmlPreviewBuild`, `?raw` bridge) are in `state.md` (top section).

## Verification (last known clean; RE-VERIFY)

Latest (2026-05-29, after the maintainability refactor + warning cleanup): `cargo check` **0 warnings** · `tsc --noEmit` clean · `vite build` clean (no chunk-size warning) · `vitest` **113/113** · `tauri build` clean — **warning-clean end to end**. (Earlier baseline was `vitest` 9/9; the suite has grown to 113.) **Re-run them first thing** before new work — the tree moved fast across sessions.

## Known gaps / release blockers

1. **PDF runtime dogfooding** — viewer is built but needs real testing on: normal text PDF, 100+ page, scanned/image, mixed portrait/landscape, password PDF. Check text-layer alignment + scroll perf vs Sumatra. (Mixed page-size jump addressed 2026-05-22 — each slot now reserves its own measured size; pending visual confirm.)
2. **Binary IPC** — ✅ RESOLVED 2026-05-22; hardened 2026-05-24. PDF/DOCX now stream from disk via revocable OS-random `viewright-stream` tokens; no base64 over IPC on load. PDF uses range requests (on-demand pages); DOCX fetches the full buffer (the editor needs it) but keeps the 150 MB open cap. The docx *save* path still uses `write_document_base64` (acceptable — capped, user-initiated). Closing a tab revokes its stream tokens so old viewer URLs stop resolving and do not revive on reopen.
3. **Path broker residue**: legacy DB-known paths still trusted for restore/migration; recents/pinned paths visible as metadata to the renderer. The big hole (arbitrary renderer file r/w/watch) is closed.
4. **PDF increment-2**: in-app find w/ highlight+count — ✅ built 2026-05-22 (Ctrl+F, all-page text search, `k/N` count, ↑/↓ nav, copper highlight + active-match scroll; pending visual confirm). Still not built: thumbnails, rotate, outline/bookmarks, restore-last-page.
5. **DOCX = experimental** until real-Word-doc fidelity testing (tables/images/footnotes/tracked-changes).
6. **Brand clearance**: View Right is the working public brand after the rename; complete final trademark clearance before public release.
7. UX: window.prompt for PDF password (unpolished); no command palette/quick-open. (Multi-digit page-number editing fixed 2026-05-22 — page box now commits on Enter/blur instead of per-keystroke.)

## Workflow gotchas (so you don't repeat mistakes)

- **DON'T offload testing.** GUI/dev-window won't stay up reliably (single-instance bounce). Build a harness: vitest+jsdom, a node script driving pdf.js, or a native exe smoke test. See memory `feedback-complete-end-to-end`.
- **`/review` API council WORKS here** (NIM/Groq/Cerebras). Caveat: big packets make NIM primaries fall back to Cerebras which **HTTP 400s on length** — keep review packets small/chunked (≤~30KB). "Tenant policy blocked" was Codex's sandbox, not this env.
- **PowerShell is blocked** in the agent sandbox (can't create shortcuts / launch GUIs directly). Launch installers via `cmd.exe //c start "" "<path>"`.
- **Installer rebuild**: `rm` the old `setup.exe` first (Explorer locks it). Path: `src-tauri/target/release/bundle/nsis/ViewRight_0.1.0_x64-setup.exe`.
- **cargo** is at `~/.cargo/bin` (prepend to PATH). Use `py -3.11` for council/python.
- **Reinstall to test**: Settings→Apps uninstall, or `%LOCALAPPDATA%\ViewRight\uninstall.exe`, then run the new setup; launch from Start.

## Pointers

- As-built spec: `docs/viewright-v1-finished.md` · PDF spec: `docs/pdf-viewer-spec.md` · architecture diagram: `docs/viewright-architecture.html` · historical plan: `docs/viewright-plan.md`.
- Memory: `viewright_project.md`, `feedback_complete_end_to_end.md`.
