# ViewRight Deep-Dive Handover

Use this in a fresh chat. The goal is to perform a ViewRight audit like the MailRight example: validate claims against code, find bugs, identify release blockers, and produce a multi-level action plan.

## Context

Repo: `D:\Claude\viewright`

Current checkpoint: latest `main`; **verify the working tip with `git log -1 --oneline`**. Current verified pre-audit tip during the 2026-06-12 audit/remediation pass: `32240b1` (`docs(viewright): record final installer smoke`). Latest local verification from that pass: `pnpm exec vitest run` 287/287 (57 files), `cargo test` 51/51, `tsc` clean, Vite build clean, `cargo fmt --all --check` clean, `cargo clippy -- -D warnings` clean, `pnpm preflight:site` clean, `pnpm build:mac` clean. Re-run before making release claims.

Read first:

- `state.md`
- `CLAUDE.md`
- `docs/HANDOVER.md`
- `docs/FIND_REPLACE_PLAN.md`
- `docs/viewright-v1-finished.md` (current Markdown architecture/as-built, including Mac bring-up checklist)
- `docs/pdf-viewer-spec.md`
- `docs/DOCX_FORK_IMPLEMENTATION.md`
- `docs/DOCX_UI_REBUILD_PLAN.md`

Do not trust docs blindly. Verify against current code.

## What Was Just Finished

Antigravity had an in-progress find/replace implementation. Codex took it over and committed the stabilized version; later work added CodeMirror 6 source editing, shared PDF/DOCX find, theme/default-brand cleanup, installer/icon fixes, an AA contrast guard, and the minimal settings/interaction polish pass.

Done:

- Shared `FindBar`.
- Search provider registration through `DocumentRouter`.
- Markdown preview search.
- MD/TXT/HTML source find/replace through CodeMirror 6.
- Interactive HTML preview find via in-frame TreeWalker + postMessage bridge.
- Safe HTML preview search.
- PDF migration onto the shared read-only provider.
- DOCX provider/bridge through the vendored ProseMirror editor view.
- Literal search, match-case, whole-word, safe empty queries, stable provider lifecycle.
- Verified with TypeScript, tests, Vite build, and Rust check.

Still pending for find/replace:

- Runtime dogfood across DOCX, interactive HTML, and PDF edge cases.
- Live web / loopback preview find (no DOM authority over external origins).
- Regex search, plus broader filesystem/repository-wide search beyond the shipped mounted-open-tab cross-document scope.

## Deep-Dive Assignment

Run parallel or structured reviews similar to:

1. Security Auditor
2. Feature Reviewer
3. Frontend Architecture Reviewer
4. Backend/Tauri Architecture Reviewer
5. UX/Product Reviewer

The output should validate every finding against code and produce a severity-ranked plan.

## Review Areas

### 1. Security

Inspect:

- `src-tauri/src/path_broker.rs`
- `src-tauri/src/commands.rs`
- `src-tauri/src/documents.rs`
- `src-tauri/src/persistence.rs`
- `src-tauri/src/watcher.rs`
- `src-tauri/capabilities/default.json`
- `src-tauri/tauri.conf.json`
- `src/state/bridge.ts`
- HTML/Markdown/PDF/DOCX rendering code

Questions:

- Can renderer-controlled input read/write/watch arbitrary files?
- Are all file opens/saves/drag-drops/recents/session restores brokered?
- Are revocable binary stream tokens unguessable, scoped fail-closed, and revoked on tab close?
- Are external links restricted to safe schemes?
- Are HTML/SVG/Mermaid/KaTeX/Markdown outputs sanitized or isolated properly?
- Can local HTML load arbitrary file/image paths?
- Is CSP too permissive? Respect `docs/HTML_SECURITY_INVARIANTS.md`: Interactive HTML's
  `script-src 'unsafe-inline'` + `dangerousDisableAssetCspModification:["script-src"]` is a
  packaged WebView2 runtime requirement, not an audit cleanup target.
- Are SQLite inputs parameterized?
- Are localStorage/session/draft contents acceptable for a local-first reader?
- Are installer/file associations safe?

### 2. Feature Completeness

Compare ViewRight to best-in-class tools:

- Markdown: Typora, MarkText, Obsidian preview, VS Code preview/extensions.
- TXT: Windows Notepad, Notepad++, Sublime/TextMate-style editors.
- HTML: browser + code editor workflows, preview/source tools.
- PDF: SumatraPDF, Acrobat Reader, PDF-XChange.
- DOCX: Microsoft Word, LibreOffice, OnlyOffice, Google Docs, and permissive embeddable alternatives.

For each format, produce:

- Must-have features.
- Current ViewRight support.
- Quality level: ours better / theirs better / missing.
- Release blockers.
- V1.1/V2 candidates.

### 3. Frontend Architecture

Inspect:

- `src/app/App.tsx`
- `src/app/FindBar.tsx`
- `src/documents/DocumentRouter.tsx`
- `src/documents/*`
- `src/settings/*`
- `src/styles/index.css`
- `vite.config.ts`

Questions:

- Is state too centralized?
- Are provider lifecycles stable?
- Are components split at the right boundaries?
- Does lazy-loading keep startup fast?
- Are huge chunks acceptable?
- Are keyboard shortcuts consistent?
- Are menus/toolbars discoverable?
- Is CSS tokenized and maintainable?
- Is accessibility acceptable?
- Are there runtime risks hidden by compile-only verification?

### 4. Backend / Tauri Architecture

Inspect:

- Rust command surface
- path broker invariants
- SQLite persistence
- watcher/self-save guard
- revocable binary streaming
- installer hooks and associations

Questions:

- Is the path broker designed correctly?
- Are opaque tokens truly opaque to the renderer?
- Can stale recents/pinned paths bypass grants?
- Are binary size caps and error paths sane?
- Are panics/unwraps present in command handlers?
- Are DB migrations and app data paths robust?

### 5. UX / Product

Test real workflows:

- Install and launch.
- Open files via app.
- Open files via file association.
- New unsaved text -> type -> close -> reopen.
- Save / Save As.
- Close dirty tab.
- Window close with dirty docs.
- Markdown preview/source switch.
- TXT CodeMirror source editor: word wrap, save/reopen, encoding banner, and no revived rich-text/WYSIWYG path.
- HTML source/rendered.
- PDF navigation/find/zoom/password.
- DOCX open/edit/save/reopen.
- Settings/theme/font changes.
- Site pages under `site/`.

Look for:

- Confusing labels.
- Broken affordances.
- Visual polish issues.
- Layout at narrow/wide windows.
- Slow startup.
- White flashes.
- Modal/prompt rough edges.
- Anything that feels less than "premium local-first document workstation."

## Required Verification

Run at minimum:

```powershell
& 'C:\Users\adrds\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' .\node_modules\typescript\bin\tsc --noEmit
& 'C:\Users\adrds\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' .\node_modules\vitest\vitest.mjs run
& 'C:\Users\adrds\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' .\node_modules\vite\bin\vite.js build
$env:PATH="$env:USERPROFILE\.cargo\bin;$env:PATH"; cargo check
```

Then runtime-test the desktop app where possible.

## Expected Output

Produce:

- Executive verdict: release-ready / public alpha / not ready.
- Top 10 release blockers.
- Security findings with severity and exact file references.
- Per-format feature matrix.
- Architecture risks.
- UX/design findings.
- Recommended sequencing:
  - P0 before public release
  - P1 before wider beta
  - P2 later
- Specific tests to add.

Do not soften findings. The point is to catch what would embarrass a public launch.
