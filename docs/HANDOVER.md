---
title: ViewRight — Session Handover (cold-start ready)
date: 2026-06-12
repo: github.com/adrdsouza/viewright (private)
path: D:\Claude\viewright
---

# ViewRight — Handover

## Current checkpoint

Last updated: 2026-06-12

Current checkpoint: latest `main`; **verify the working tip with `git log -1 --oneline`** (doc-sync commits land after code, so a hash here is a milestone, not the tip). Current verified tip during the 2026-06-12 audit pass: `dccefc9` (`fix(viewright): make macOS menu bar actually compile`). Tests from this tree: `pnpm exec vitest run` **272/272 (56 files)**, `pnpm exec tsc --noEmit` clean, `pnpm exec vite build` clean, `cargo test` **54/54**, `cargo fmt --all --check` clean, `cargo clippy -- -D warnings` clean. `pnpm build:exe` copies the Windows installer to the repo root.

> **Working tree note (2026-06-04):** source/workflow changes are committed and pushed. Check `git status --short` before editing. Build artifacts are gitignored.

> **2026-06-04 session** (see `state.md` for detail): HTML find highlight rewritten to span-wrap (Chrome-tight); source font size made deterministic (`data-vr-density` global CSS); full keyboard backlog (Ctrl+Tab/1–9/Shift+T/E/0, Alt+Z, F3/Shift+F3, `?` help + a command palette already exists); toast + aria-live system; sidebar tab filter; skip-to-content; cold-start splash; drag-drop diagnostics; dev baseline (Biome + CI fmt/clippy); dead-export cleanup. Backlog source: `newaudit.md`.

Find/replace status: unified on the shared `FindBar` across **all** surfaces — md/html source (CodeMirror 6), markdown preview, interactive HTML, **PDF** (read-only `SearchProvider`), and **DOCX** (ProseMirror `EditorView` bridge). HTML find now span-wraps matches (tight, Chrome-like); markdown preview stays on the CSS Custom Highlight API. F3/Shift+F3 step matches. Match-case + whole-word supported. Cross-document search is available across currently mounted/warm open tabs via `useCrossDocSearch`. Not yet: regex, filesystem/repository-wide search, live web / loopback preview search.

DevTools: **F12 opens the real WebView2 (Chromium) inspector** — enabled in release via the `tauri` `devtools` Cargo feature + the `open_devtools` command (`commands/external.rs`), bound in `useGlobalShortcuts`. It inspects the whole webview, so it covers both the disk-HTML and localhost previews (the only browser-parity inspect for cross-origin localhost — the in-app JS-injection inspect can't cross origins). Live Preview has shared device viewport controls and shared chrome primitives with HTML preview. A custom integrated CDP overlay inspector remains deferred.

Start with:

- `state.md`
- `CLAUDE.md`
- `docs/FIND_REPLACE_PLAN.md`
- `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md`

> Cold-start brief for a fresh Claude session. Read this, then **verify everything against the current code** — the repo moved fast across two assistants (Claude + Codex) and line-level details below may have drifted. Treat `docs/viewright-v1-finished.md` (current Markdown architecture/as-built) + `docs/pdf-viewer-spec.md` + `docs/viewright-architecture.html` (visual companion) as companions; this file is the orientation + the open task list.

## ⟶ Next Cold-Chat Focus

1. Finish real runtime dogfooding using `docs/DOGFOOD_RUNBOOK.md`, especially PDF/DOCX fidelity and installer/file-association flows.
2. If public distribution is next, configure Apple Developer signing/notarization secrets for macOS and run the desktop installer workflow.
3. Keep theme/source-editor regressions guarded: `pnpm test` should include the CodeMirror, SettingsPanel, and theme AA tests.
4. If changing site deployment, use `docs/CLOUDFLARE_PAGES_DEPLOY.md`; the site deploy workflow publishes only `site/`.

(Use WebSearch for competitor research. `/review`, `/security-review`, `/debug-code` all run in *this* environment — see "Workflow gotchas".)

---

## What ViewRight is

Local-first **document reader + editor**, Tauri 2 + React 19 + TS + Vite 8 + Rust, standalone at `D:\Claude\viewright`. Positioning (Adrian-locked): replace Notepad + VS-Code-for-md + browser-html-view + Word + Acrobat-PDF-view with one calm, fast, offline app. **Edits** md/mdx/txt/html/docx; **reads** pdf. The product wedge is **markdown rendered like a premium typeset document** (semantic detectors + confidence gate). Commercial venture → **permissive licenses only** (Apache/MIT/BSD); no GPL/AGPL code.

## Feature inventory (built, dev-verified)

- **Markdown engine**: unified+remark(+gfm,+frontmatter,+math,+smartypants) → 6 detectors (frontmatter, callout, stepper [multi-signal scored], comparison, faq, richTable) → confidence gate (high→component, low→silent plain fallback, `<!-- viewright: KIND -->` hint→force, dev-mode→metadata). 9 fixture tests.
- **Typesetting**: smart quotes/dashes, balanced headings, footnotes (+back-links), heading anchors via **github-slugger** (GFM parity), floating **TOC/outline** with scroll-spy.
- **Code**: **Shiki** highlighting (dual-theme, lazy, copy button; output DOMPurify-sanitized 2026-06-02). **Math**: **KaTeX** (lazy, DOMPurify-sanitized). **Diagrams**: **Mermaid** (lazy, securityLevel:strict + DOMPurify).
- **Per-format views**: md/mdx Preview⇄Source (CodeMirror 6 source, live preview, markdown toolbar); txt editable as plain CodeMirror source (word-wrap toggle — the old WYSIWYG rich-txt editor was removed 2026-06-02, view-first direction); html **Interactive ⇄ Safe** with an in-place source drawer (sandboxed iframe; Safe mode = DOMPurify; "Code mode" no longer exists) — the Interactive/Safe (scripts ON/OFF) toggle is the **`ScriptsSwitch` knob in the action bar** (red ON / green OFF), NOT the page URL chrome (moved 2026-06-05); the URL chrome keeps back/forward, address, reload, device-frame viewports, and the `source` drawer button; pdf **viewer** (pdf.js, virtualized pages, positioned text layer, zoom fit-width/page, page nav, password, thumbnails, outline, rotate, restore-last-page; scanned/JBIG2/JPEG2000 pages render natively via `/pdfjs/` decoder WASM); image **viewer** with **Windows-Photos-style folder paging** (←/→ arrows, horizontal trackpad swipe / Shift+wheel, hover prev/next chevrons, `n / total` counter; keyed by folder + decode-gated swap = seamless; `list_sibling_images` Rust command grants same-folder image siblings with symlink-containment); docx editable (`@eigenpal/docx-editor-react`, Apache-2.0, themed, explicit File→Save → writes bytes).
- **Multi-doc**: open-list sidebar (copper ribbon active, per-row pin/close, pin/auto-collapse rail), recents menu, built-in high-contrast file-type badges, names shown without extension.
- **Editing/sessions**: New/Open/Save/Save As/Print, unsaved-draft cache (localStorage) + **session restore** (untitled buffers persist across restart, Notepad-style), **close-tab confirm** (Save/Don't save/Cancel), **window-close quit guard**.
- **Appearance**: 8 ViewRight-local themes (4 dark/4 light) + Auto + custom primary/secondary; bundled fonts (Source Serif 4, Newsreader, Inter, Geist, JetBrains Mono) + any system font; size/line-height/contrast; settings panel with first-level Theme, Typography, Editor, Privacy, and About sections.
- **External links** open in system browser via restricted `open_external` (http(s)/mailto only); relative links inert (don't hijack webview).
- **Packaging**: `pnpm build:exe` (= `tauri build` + `scripts/copy-installer.mjs`) → NSIS installer + Start-menu shortcut (via `src-tauri/windows/hooks.nsi`) + file associations (md/mdx/txt/pdf/html/docx + image types png/jpg/jpeg/webp/gif/bmp/svg/ico/avif), and copies the installer to the repo root for easy access (`ViewRight_<ver>_x64-setup.exe`, gitignored). Plain `pnpm tauri build` still works but won't copy. Cold file-association launch wired (`initial_open_path`). Dev (no installer): `pnpm dev:tauri`.

## Who did what

- **Claude (me)**: scaffold; markdown engine + all detectors; multi-doc/sidebar/themes/settings/editing/session; txt/html/docx viewers; PDF viewer increment-1; render pass (smartypants/footnotes/TOC/Shiki/KaTeX/Mermaid); GFM anchors; external-link safety; a11y; installer + Start shortcut; docs.
- **Codex** (Adrian routed to it): caught & fixed 4 PDF runtime bugs I shipped compile-only (stale state on doc-switch, password-cancel error, render/text-layer cancellation races, current-page tracking); fixed cold file-association launch; **built the path-security broker** (`src-tauri/src/path_broker.rs`) and rewired ALL file entry points (CLI/assoc, second-instance, **Rust-owned open/save dialogs**, drag-drop) through it; **removed frontend dialog permissions**; made `FileEntry.path` an **opaque backend token (not a filesystem path)**; added `is_pinned_path`. Ran a local review pass (its sandbox blocks external review egress — NOT a constraint here).

## Architecture note — 2026-05-29 maintainability refactor

The largest frontend files were decomposed (behavior-preserving, gated by the suites). Where the HTML logic lives now: `useDocuments.ts` → **`useHtmlSession.ts`** (HTML site-session engine); `htmlInteractive.ts` → **`htmlInteractiveProtocol.ts`** (postMessage protocol) + **`htmlBridgeScript.ts`** (in-iframe script), with `htmlInteractive.ts` barrel re-exporting the protocol; `HtmlDocument.tsx` → **`useHtmlNavigation.ts`** + **`useHtmlPreviewFind.ts`** (preview-build effects stay in `HtmlDocument`); `Sidebar.tsx` popovers → shared `NewOpenMenu`/`RecentsMenu`. Full detail + the not-done follow-ups (`PdfViewer` split, `useHtmlPreviewBuild`, `?raw` bridge) are in `state.md` (top section).

## Verification (last known clean; RE-VERIFY)

Latest local verification (2026-06-12): `pnpm exec vitest run` **272/272** across 56 files, `pnpm exec tsc --noEmit` clean, `pnpm exec vite build` clean, `cargo test` **54/54**, `cargo fmt --all --check` clean, `cargo clippy -- -D warnings` clean. **Re-run before release claims** — the tree moves fast across Claude, Codex, and GitHub Actions work.

## Known gaps / release blockers

1. **PDF runtime dogfooding** — viewer is built but needs real testing on: normal text PDF, 100+ page, scanned/image, mixed portrait/landscape, password PDF. Check text-layer alignment + scroll perf vs Sumatra. (Mixed page-size jump addressed 2026-05-22 — each slot reserves its own measured size. Scanned/JBIG2/JPEG2000 blank-page bug fixed 2026-06-02 — decoder WASM now served at `/pdfjs/`; confirmed at build-artifact level, runtime dogfood still owed.)
2. **Binary IPC** — ✅ RESOLVED 2026-05-22; hardened 2026-05-24. DOCX/images stream from disk via revocable OS-random `viewright-stream` tokens; no base64 over IPC on load. **PDF note (corrected 2026-06-02):** `PdfViewer.tsx` fetches the full PDF buffer once via `fetch(url).arrayBuffer()` and hands pdf.js a `Uint8Array` — it does **not** use range/on-demand requests (range fetching through the custom protocol was fragile for scanned pages). DOCX fetches the full buffer (the editor needs it) but keeps the 150 MB open cap. The docx *save* path still uses `write_document_base64` (acceptable — capped, user-initiated). Closing a tab revokes its stream tokens so old viewer URLs stop resolving and do not revive on reopen.
3. **Path broker residue**: legacy DB-known paths still trusted for restore/migration; recents/pinned paths visible as metadata to the renderer. The big hole (arbitrary renderer file r/w/watch) is closed.
4. **PDF increment-2**: in-app find w/ highlight+count — ✅ built 2026-05-22 (now on the shared `FindBar`). Thumbnails, rotate, outline/bookmarks, and restore-last-page are also ✅ built (see `src/documents/pdf/Pdf{Thumbnails,Outline}.tsx` + rotation/`initialView.page` in `PdfViewer.tsx`). All pending runtime visual confirm.
5. **DOCX = experimental** until real-Word-doc fidelity testing (tables/images/footnotes/tracked-changes).
6. **Brand clearance**: View Right is the working public brand after the rename; complete final trademark clearance before public release.
7. Runtime dogfood remains the gating gap: installer/file-association flows, PDF edge cases, DOCX fidelity, and image editing/save-as need real desktop passes before a public release claim. Release-exe dogfood on 2026-06-12 covered native startup/session persistence for disposable txt/md/html/pdf/image/docx fixtures and fixed `.txt` cold-open rejection, but it did not exercise the installer lifecycle or Explorer double-click associations. (Command palette/quick-open EXISTS — `CommandPalette.tsx`, Ctrl+Shift+P. Multi-digit page-number editing fixed 2026-05-22 — commits on Enter/blur. PDF password uses the app-native `PdfPasswordPrompt`, not `window.prompt`.)

## Workflow gotchas (so you don't repeat mistakes)

- **DON'T offload testing.** GUI/dev-window won't stay up reliably (single-instance bounce). Build a harness: vitest+jsdom, a node script driving pdf.js, or a native exe smoke test. See memory `feedback-complete-end-to-end`.
- **`/review` API council WORKS here** (NIM/Groq). Cerebras is **disabled** project-wide (2026-05-27, 8K context + free-tier 429s) — ignore older notes about Cerebras fallback. Keep review packets small/chunked (≤~30KB). "Tenant policy blocked" was Codex's sandbox, not this env.
- **Foreground GUI/installer launches are opt-in.** PowerShell itself works in this workspace, but visible native windows and installer runs can steal focus; use them only when Adrian asks or when native-window behavior is the thing being tested.
- **Installer rebuild**: `rm` the old `setup.exe` first (Explorer locks it). Path: `src-tauri/target/release/bundle/nsis/ViewRight_0.1.0_x64-setup.exe`.
- **cargo** is at `~/.cargo/bin` (prepend to PATH). Use `py -3.11` for council/python.
- **Reinstall to test**: Settings→Apps uninstall, or `%LOCALAPPDATA%\ViewRight\uninstall.exe`, then run the new setup; launch from Start.

## Pointers

- Current Markdown architecture/as-built: `docs/viewright-v1-finished.md` · PDF spec: `docs/pdf-viewer-spec.md` · architecture diagram: `docs/viewright-architecture.html` · historical plan: `docs/viewright-plan.md`.
- Memory: `viewright_project.md`, `feedback_complete_end_to_end.md`.
