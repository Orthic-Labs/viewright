# ViewRight Deep-Dive Audit

Date: 2026-05-23

Scope: ViewRight at `D:\Claude\viewright`, current `main` branch, `HEAD=90a7d0d`.

This audit validates the current repository state, build/test gates, security posture,
feature completeness, frontend architecture, backend/Tauri architecture, and UX/product
readiness. Findings below are tied to actual code, not inferred from roadmap claims.

## Executive verdict

ViewRight is not ready for public release.

It is close enough for controlled private alpha after the P0 fixes, but the current code
and validation evidence do not support shipping it as a reliable "one app for Notepad,
Markdown, browser HTML, Word, and Acrobat/Sumatra-style PDF" replacement.

The strongest foundations are:

- Tauri file access is brokered and materially safer than broad `fs` permissions.
- Markdown architecture is genuinely differentiated and reasonably modular.
- Heavy viewers are lazy-loaded by format.
- The local-first promise mostly matches implementation.

The main release risks are:

- A real security bug in rich TXT rendering.
- A shell-level frontend monolith in `App.tsx`.
- DOCX and PDF claims exceeding verified behavior.
- Incomplete unified find/replace.
- Thin test coverage for app workflows.
- Website/deploy hygiene artifacts in `site/_qa`.

## Repository validation

Current state:

- Branch: `main`
- Status before creating this audit file: clean after validation
- Remote: `main...origin/main [ahead 6]`
- Current commit: `90a7d0d Document ViewRight state and deep-dive handover`
- Previous checkpoint: `79a75ac Checkpoint ViewRight app, site, and DOCX vendor`

Required files read:

- `state.md`
- `CLAUDE.md`
- `docs/HANDOVER.md`
- `docs/FIND_REPLACE_PLAN.md`
- `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md`

Validation gates run:

| Gate | Result | Notes |
|---|---:|---|
| TypeScript, `tsc --noEmit` | Pass | No TS errors. |
| Frontend tests, `vitest run` | Pass | 3 files, 13 tests. |
| Vite production build | Pass | Large chunk warnings remain. |
| `cargo check` from repo root | Fail | Expected repo-layout issue: root has no `Cargo.toml`. |
| `cargo check` from `src-tauri` | Pass | Warnings only: unused helpers. |
| `cargo test` from `src-tauri` | Pass | 7 tests. |
| Tauri debug build | Pass | Produced NSIS debug installer. |
| Static site preflight | Fail for deploy hygiene | `site/_qa` contains screenshot artifacts. |

Build warnings that matter:

- Vite reports chunks over 500 kB, including DOCX/editor and PDF/worker chunks.
- Browser compatibility warning for `stream` imported by `sax`.
- Rust warns `known_token_path_string` and `display_name_for_path` are unused.

These are not release blockers by themselves, but they confirm the current app needs
runtime profiling, especially first-open latency for DOCX, PDF, Markdown diagrams, and
syntax-highlighted code.

## Release blockers

| Priority | Blocker | Evidence | Why it blocks release |
|---|---|---|---|
| P0 | Rich TXT mode injects untrusted HTML into app DOM | `src/documents/txt/ViewRightTextEditor.tsx:140` assigns `marked.parse(...)` to `innerHTML` without DOMPurify. | Local text files can inject arbitrary DOM/CSS. CSP reduces script execution risk, but this violates the app's "no raw HTML/XSS sink" security assumption. |
| P0 | DOCX is alpha-grade despite app positioning | `src/documents/docx/DocxPane.tsx:63-76` fetches full file into memory; `DocumentRouter.tsx:69-78` has no search provider; command palette only Save for DOCX, not Save As. | Complex Word round-trip fidelity is unproven. Public users will judge DOCX against Word/LibreOffice/OnlyOffice. |
| P0 | PDF is below default-reader expectations | `src/documents/pdf/PdfViewer.tsx:313-349` scans all pages on first search; toolbar lacks outline/thumbnails/rotate/restore. | It is a competent embedded viewer, not yet a Sumatra/Acrobat replacement. |
| P0 | No recorded real-file dogfood corpus | Tests cover detectors, theme vars, adapter boundary, path broker, external URL schemes. | Passing unit/build gates does not prove the app survives real PDFs/DOCX/HTML/Markdown. |
| P0 | Static site deploy would ship QA artifacts | `site/_qa` contains screenshots. | Direct upload of `site/` leaks internal QA files. |

## Security audit

### Security strengths

ViewRight has a good Tauri security skeleton:

- Capability file does not grant broad filesystem/dialog permissions:
  `src-tauri/capabilities/default.json:6`.
- Dialog selection is owned by Rust and grants selected paths through `PathBroker`:
  `src-tauri/src/commands.rs:34-53`.
- Save targets are also granted through the broker:
  `src-tauri/src/commands.rs:56-78`.
- File reads require a broker grant:
  `src-tauri/src/commands.rs:95-105`.
- File writes require a broker write target:
  `src-tauri/src/commands.rs:107-126`.
- The asset protocol scope starts empty and is extended only after broker grants:
  `src-tauri/tauri.conf.json:14-16`, `src-tauri/src/path_broker.rs:72-83`.
- External links are restricted to `http`, `https`, and `mailto`:
  `src-tauri/src/commands.rs:128-145`.
- Scheme tests block `file:`, `javascript:`, `ms-msdt:`, `data:`, and relative URLs:
  `src-tauri/src/commands.rs:150-166`.
- HTML preview is sanitized and sandboxed:
  `src/documents/html/HtmlViewer.tsx:22-31`.
- Mermaid runs with strict security and sanitized SVG:
  `src/documents/markdown/MermaidBlock.tsx:4-41`.
- Markdown rendering is AST-driven and does not render raw HTML through the normal
  `renderNodes` path.

### Security findings

| Sev | Finding | Evidence | Impact | Recommendation |
|---|---|---|---|---|
| P0 | Unsanitized rich TXT HTML injection | `src/documents/txt/ViewRightTextEditor.tsx:140` | Untrusted local `.txt` content can enter the app DOM as HTML/CSS. Current CSP likely blocks inline script/event handlers, but the app should not rely on CSP as the only guard. | Sanitize with DOMPurify before `innerHTML`, or configure `marked` to avoid raw HTML. Add hostile fixture tests. |
| P1 | Recent-file token blast radius under renderer compromise | `src-tauri/src/commands.rs:86-91`, `src-tauri/src/commands.rs:171-181`, `src-tauri/src/path_broker.rs:125-144` | A compromised renderer could request recents and exchange known tokens for grants. This requires renderer compromise, so fixing HTML injection lowers the risk. | Clamp `list_recent` server-side, consider one-shot/TTL tokens, and keep the renderer free of raw HTML sinks. |
| P2 | `toggle_pin` mutates DB before broker authorization for already-pinned paths | `src-tauri/src/commands.rs:193-205` | Renderer can unpin a guessed path already in the DB without first proving a broker grant. It does not read/write the file, but it violates the command-boundary model. | Require broker authorization before both pin and unpin branches. |
| P2 | Inline boot script may conflict with strict CSP | `src-tauri/tauri.conf.json:19`, `index.html` | If blocked, startup theme flash prevention does not run. If allowed implicitly, document the mechanism. | Runtime-check console. Move script external if needed. |

Non-findings:

- SQL injection was not found in the app DB layer; persistence methods use parameterized
  `rusqlite` calls.
- Arbitrary filesystem read/write was not found; reads/writes route through broker checks.
- HTML preview does not execute scripts because it is sanitized and rendered inside
  `iframe sandbox=""`.

## Feature completeness audit

### Per-format matrix

| Format | What works now | Competitive/release bar | Current gap |
|---|---|---|---|
| TXT | Rich editor, source-ish Markdown round-trip, shared find/replace, stats, drafts for untitled buffers. | Notepad/Notepad++ class basics: reliable plain text, encodings, giant-file tolerance, line numbers, simple editing that never corrupts input. | P0 HTML injection; no encoding selection; lossy UTF-8 read path; no line numbers; no giant-file mode. |
| Markdown/MDX | Preview/source modes, semantic detectors, GFM, anchors, Shiki, KaTeX, Mermaid, TOC, source find/replace, preview find. | Typora/VS Code/Obsidian-style basics: live preview/split, outline, source/preview sync, reliable links/images, export or copy workflows. | No true split view despite site copy; toolbar link/image bug; no export; relative image/local asset behavior needs dogfood. |
| HTML | Sanitized rendered preview in sandboxed iframe, source edit with find/replace. | Browser plus editor expectations: faithful preview, source/render switch, local asset behavior, search in rendered view, clear no-JS stance. | Rendered HTML has no shared search provider; dynamic pages intentionally do not work; source/render split absent. |
| PDF | pdf.js render, virtualized pages, DPR canvas, text layer, zoom, fit width/page, password prompt, internal find, print. | SumatraPDF/Acrobat basics: fast open, search, page nav, thumbnails, outline/bookmarks, rotate, restore location/zoom, annotations or clear no-annotation scope. | Missing thumbnails, outline/bookmarks, rotate, annotations, restore page/zoom; first search extracts all pages; native prompt UX. |
| DOCX | Eigenpal editor, ViewRight toolbar, formatting, tables/images/links/page setup/TOC, save in place. | Word/LibreOffice/OnlyOffice/Google Docs basics: robust round-trip, find/replace, Save As, comments/track changes handling, compatibility confidence. | No Save As, no app find/replace, no fidelity matrix, no comments/track-changes UX, full-buffer load/save. |

### Claim-vs-code issues

- The Markdown marketing page claims "Preview, source and split workflows":
  `site/markdown-reader/index.html:97`. The app currently offers preview/source switching
  through `Toolbar` and `DocumentRouter`, but no true side-by-side split view.
- `docs/viewright-v1-finished.md` says DOCX and HTML are implemented. They are implemented,
  but DOCX needs an explicit "experimental" label unless round-trip testing is complete.
- `docs/pdf-viewer-spec.md` already lists missing PDF outline/bookmarks and later features.
  The audit confirms those are still missing from the current viewer.

## Frontend architecture audit

### Does ViewRight have the MailRight "one big app" problem?

Yes, partially.

ViewRight is not one giant undifferentiated component. It has real format-level decomposition:

- `src/documents/DocumentRouter.tsx` selects format viewers.
- `src/documents/markdown/*` owns Markdown parsing/rendering.
- `src/documents/pdf/PdfViewer.tsx` owns PDF rendering/search UI.
- `src/documents/docx/*` owns the DOCX pane, toolbar, and bridge.
- `src/documents/txt/*` owns rich and source text editing.
- `src/app/Sidebar.tsx`, `Toolbar.tsx`, `DocActionBar.tsx`, `FindBar.tsx`,
  and `CommandPalette.tsx` are separate shell components.

However, `src/app/App.tsx` is a god shell component and is now a real architecture risk.

Measured facts:

- `App.tsx` is 658 lines.
- It owns 16 top-level `useState` slots.
- It owns file open/read/save/save-as/print flows.
- It owns tab/session state.
- It owns active document/view mode state.
- It owns dirty-state logic for text and DOCX.
- It owns recents and pinned-file interactions.
- It owns watcher reload behavior.
- It owns DOCX save/menu bridge state.
- It owns shared find bar state.
- It owns command palette construction.
- It owns global keyboard shortcuts.
- It owns close/quit confirmation modals.
- It owns status bar and empty state components at the bottom of the same file.

This is exactly the kind of shell monolith that produces cross-format regressions. The current
code already shows symptoms:

- Find/replace is only partially unified because PDF and DOCX sit outside the shared provider:
  `src/documents/DocumentRouter.tsx:60-78`.
- Save/Save As behavior has format-specific branches in the shell instead of a format command
  interface: `src/app/App.tsx:264-313`, `src/app/App.tsx:321-341`.
- View-state persistence is wired through the shell but only saves view mode and a hardcoded
  scroll value of `0`: `src/app/App.tsx:244-251`.
- Watcher reload replaces document content without a visible conflict model for dirty documents:
  `src/app/App.tsx:348-354`.
- Command palette behavior duplicates shell-level knowledge of supported actions per format:
  `src/app/App.tsx:457-481`.
- Keyboard shortcuts carry format checks inline:
  `src/app/App.tsx:483-537`.

Conclusion: ViewRight avoided the worst version of the MailRight issue at the viewer layer, but
it still has the problem at the app orchestration layer. This should be fixed before the app grows
more features.

This is optimizable, but "optimize" here mostly means reducing coupling and regression risk, not
micro-optimizing render speed. Splitting `App.tsx` will not automatically make PDFs render faster
or shrink DOCX chunks. It will make each feature safer to implement because save, close, search,
view-state, watcher, and command-palette behavior will stop being hand-coded in one component.

### Recommended frontend refactor

Target architecture:

- `AppShell.tsx`: layout only. No persistence or file semantics.
- `useDocumentTabs`: open docs, active path, activate, close, title derivation.
- `useDocumentIO`: open dialog, read, save, save-as, print, reload, self-save suppression.
- `useDirtyDocuments`: text dirty state, DOCX dirty state, close/quit guard.
- `useLibrary`: recents, pins, known-file opens, refresh.
- `useViewState`: preview/source/split, scroll/page/zoom persistence.
- `useSearchController`: shared provider, find bar open/replace mode, Ctrl+F/Ctrl+H routing.
- `useGlobalShortcuts`: keyboard shortcuts mapped to command objects, not direct app state.
- `ConfirmCloseDialog.tsx`, `ConfirmQuitDialog.tsx`, `StatusBar.tsx`, `EmptyState.tsx`
  moved out of `App.tsx`.
- Format modules expose a small `DocumentCapabilities` object:
  `canEdit`, `canSaveAs`, `canPrint`, `canFind`, `canReplace`, `canPersistViewState`.

Acceptance criteria for this refactor:

- `App.tsx` under 200 lines.
- No file-format branching in app shell except routing through capabilities.
- Search integration tested per format.
- Close/save/dirty state tested per format.
- View-state persistence tested for text, Markdown/HTML, and PDF.

### Other frontend architecture findings

| Sev | Finding | Evidence | Recommendation |
|---|---|---|---|
| P1 | Shared search architecture is good but incomplete | `SearchProvider` in `src/documents/types.ts:93-101`; PDF and DOCX do not register it. | Move PDF internal search to provider; bridge Eigenpal find/replace for DOCX. |
| P1 | Tests are too thin for shell behavior | Only 3 frontend test files under `src`. | Add tests for App/session/search/dirty/save flows before broad beta. |
| P1 | PDF viewer is another large local island | `src/documents/pdf/PdfViewer.tsx` is 484 lines and owns render, navigation, search, toolbar, password prompt. | Split into `usePdfDocument`, `usePdfSearch`, `PdfToolbar`, `PdfPageSlot`. |
| P2 | Text editor and rich TXT duplicate search logic | `TxtEditor.tsx`, `ViewRightTextEditor.tsx`, `MarkdownView.tsx` all map text nodes/matches. | Keep provider API but share more implementation helpers. |
| P2 | UI components still use many text labels where icons would be expected | `FindBar`, Markdown toolbar, PDF toolbar. | Use icon buttons with tooltips for common actions. |

## Backend/Tauri architecture audit

### Backend strengths

- The `PathBroker` is the strongest backend design choice. It canonicalizes file paths,
  stores grants, and mirrors grants into Tauri asset scope only after authorization:
  `src-tauri/src/path_broker.rs:58-84`.
- Read/write commands consistently route through broker checks:
  `src-tauri/src/commands.rs:95-126`.
- Recent/pinned rows are tokenized before crossing into the renderer:
  `src-tauri/src/commands.rs:21-29`.
- External opening is conservative and tested:
  `src-tauri/src/commands.rs:128-166`.
- PDF/DOCX stream through the asset protocol rather than base64-over-IPC on open:
  `src/state/bridge.ts:33-45`.

### Backend findings

| Sev | Finding | Evidence | Recommendation |
|---|---|---|---|
| P1 | `list_recent` trusts renderer-provided limit | `src-tauri/src/commands.rs:171-181` | Clamp to sane range server-side, e.g. 1..50. |
| P1 | Known-file tokens are not one-shot | `src-tauri/src/path_broker.rs:125-144` | Consider TTL or one-shot exchange after `open_known_file`. |
| P2 | Single active watcher model may surprise multiple-tab users | `src-tauri/src/watcher.rs`; `App.activate` calls `watchFile`. | Document as active-file-only or support multi-watch. |
| P2 | Launch can hard-crash on DB/app setup failures | `src-tauri/src/lib.rs` uses `expect` on DB/app run paths. | Surface a user-facing error path where possible. |
| P2 | Binary save uses base64 IPC | `src/state/bridge.ts:67-79`, `src-tauri/src/commands.rs:119-126` | Acceptable for now, but large DOCX save should be profiled or streamed. |

## UX and product audit

### Product positioning

The product promise is ambitious: replace several daily document tools with one calm,
local-first app. That is attractive, but dangerous if each format feels shallow.

The real wedge is Markdown. The app should lead with that and treat PDF/DOCX as "good enough
local companions" until they meet the default-app bar.

### UX findings

| Sev | Finding | Evidence | Recommendation |
|---|---|---|---|
| P0 | DOCX should be labeled experimental | DOCX lacks Save As, find/replace, fidelity matrix. | Make public copy honest or finish the missing basics. |
| P1 | PDF password prompt uses `window.prompt` | `src/documents/pdf/PdfViewer.tsx:99` | Replace with app-native dialog. |
| P1 | External file changes silently reload into doc state | `src/app/App.tsx:348-354` | If dirty, show conflict banner/dialog. |
| P1 | Restore location promise is incomplete | `src/app/App.tsx:248` saves scroll `0`; PDF page/zoom not persisted. | Persist per-format view state. |
| P1 | Find/replace UX changes by format | Shared bar for text/Markdown/source, internal bar for PDF, no DOCX. | One find UI everywhere. |
| P2 | No onboarding for unsupported binary formats beyond extension error | `src/app/App.tsx:137-144` | Provide clearer "supported formats" and safe fallback. |
| P2 | Site copy overstates split workflow | `site/markdown-reader/index.html:97` | Either implement split or remove the claim. |

## Test and QA audit

Current automated coverage:

- Frontend: 3 test files, 13 tests.
  - Markdown detectors.
  - DOCX adapter boundary.
  - DOCX theme var coverage.
- Rust: 7 tests.
  - External URL scheme allow/block.
  - Path broker grant/deny/token behavior.

Major missing tests:

- `ViewRightTextEditor` hostile HTML sanitization.
- Markdown toolbar commands.
- App shell open/save/save-as/close dirty flows.
- Recent/pinned token flows.
- Watcher reload and dirty conflict behavior.
- Unified search provider behavior.
- PDF search/page/zoom behavior.
- DOCX save, dirty state, and reopen round-trip.
- Static site deploy cleanliness.

Required dogfood corpus:

- TXT: plain text, UTF-8, non-UTF-8, huge file, Markdown-like content with raw HTML.
- Markdown: README with images, anchors, tables, code, Mermaid, KaTeX, frontmatter,
  malformed Markdown, large docs.
- HTML: static docs with inline CSS, relative images, forms/scripts, malformed HTML.
- PDF: large, mixed orientation, password protected, scanned/no text layer, outline/bookmarked,
  image-heavy, forms/annotations.
- DOCX: tables, images, headers/footers, footnotes, comments, track changes, different fonts,
  page breaks, TOC, round-trip open in Word/LibreOffice.

## Concrete P0/P1/P2 plan

### Issue-to-fix coverage

This table turns the audit findings into concrete execution units. It is the checklist to use
when converting the audit into implementation tickets.

| Issue | Fix approach | Acceptance criteria |
|---|---|---|
| Rich TXT HTML injection | Sanitize `marked.parse` output before `innerHTML`, or disable raw HTML in Markdown parsing for rich TXT. | Opening a TXT file containing `<script>`, event handlers, style tags, iframes, and malformed HTML does not inject executable or layout-breaking DOM. Regression test exists. |
| Markdown link/image toolbar bug | Change toolbar suffixes from `)(url)` to `](url)`. | Toolbar and keyboard shortcuts produce identical valid Markdown for link/image insertion. |
| Site deploy artifacts | Exclude/delete `site/_qa`; add preflight that fails on `_qa`, `.chrome*`, screenshots, and local machine paths in public HTML. | Static deploy source has no QA artifacts or local filesystem references. |
| No dogfood corpus | Create fixture folder or documented manual QA matrix covering TXT, MD, HTML, PDF, DOCX. | Each release candidate has a dated pass/fail matrix with screenshots/logs for key real files. |
| DOCX alpha gap | Either label DOCX experimental or implement Save As, find/replace, and round-trip fixture testing. | Public copy matches actual capability; complex DOCX fixtures reopen successfully in Word/LibreOffice after save. |
| `App.tsx` shell monolith | Extract shell responsibilities into hooks/services and capability objects. | `App.tsx` is under 200 lines; format branching moves behind capabilities; app workflow tests pass. |
| Incomplete unified find/replace | Move PDF search behind `SearchProvider`; expose DOCX find/replace bridge from Eigenpal. | Ctrl+F opens the same FindBar for TXT, MD preview/source, HTML source/rendered where supported, PDF, and DOCX; Ctrl+H appears only where replacement is safe. |
| View-state persistence is nominal | Persist per-format state: view mode, scroll, PDF page/zoom/fit mode. | Reopening a file restores the visible location and view state across app restarts. |
| Watcher reload conflicts | If file changes externally while dirty, show conflict UI instead of silently replacing content. | Dirty local edits are never overwritten by watcher reload without user choice. |
| Recent token blast radius | Clamp backend `list_recent`; consider one-shot or TTL tokens. | Renderer cannot request unbounded recent tokens; exchanged token behavior is covered by Rust tests. |
| `toggle_pin` authorization order | Require broker authorization before both pin and unpin paths. | Rust test proves guessed pinned paths cannot mutate DB without grant. |
| PDF default-reader gaps | Add outline/bookmarks, thumbnails/page list, rotate, restore page/zoom; profile search. | A real PDF corpus meets documented performance and navigation expectations. |
| PDF native prompt | Replace `window.prompt` password flow with app-native modal. | Password flow is keyboard accessible and styled like the app. |
| DOCX full-buffer load/save risk | Profile large DOCX files; decide cap, streaming, or explicit warning. | Large DOCX behavior is measured and documented; app does not freeze without feedback. |
| Thin app tests | Add tests around shell workflows and provider contracts. | Tests cover open/save/save-as/close, dirty prompts, recents/pins, search provider registration, and view-state persistence. |

### Execution sequence

1. Fix P0 correctness/security issues first: rich TXT sanitization, toolbar bug, site artifacts.
2. Add regression tests for those P0s before larger refactors.
3. Split `App.tsx` only after tests exist for the current shell behavior.
4. Move one responsibility at a time: library, dirty state, document IO, search, shortcuts.
5. After shell split, unify search and view-state behavior behind capabilities.
6. Then invest in PDF/DOCX parity work, because those features will be much safer once the shell
   no longer owns every format-specific branch.

Rollback rule: every extraction should be behavior-preserving and reversible. If a hook extraction
changes user-visible behavior, stop and add a failing test before continuing.

### P0 - before private alpha expansion

1. Sanitize rich TXT rendering.
   - Fix `ViewRightTextEditor.tsx:140`.
   - Add tests for script tags, event handlers, style injection, iframes, and malformed HTML.
2. Fix Markdown toolbar link/image bug.
   - `TxtEditor.tsx:235-236` should use `](url)`, not `)(url)`.
   - Add toolbar command tests.
3. Remove or exclude `site/_qa` from deploys.
   - Add a deploy preflight script that fails on `_qa`, `.chrome*`, local paths, or screenshots.
4. Build and run the real-file dogfood corpus.
   - Record results in a `docs/QA_MATRIX.md` or update this audit with pass/fail.
5. Decide DOCX product label.
   - Either call it "experimental DOCX editing" or complete Save As, find/replace, and fidelity verification.

### P1 - before public beta

1. Refactor `App.tsx` shell responsibilities into hooks/services.
2. Unify find/replace across PDF and DOCX.
3. Persist real view state.
   - Markdown/HTML scroll.
   - PDF page, zoom, fit mode.
   - View mode, including split if implemented.
4. Harden backend recent/pin boundaries.
   - Clamp `list_recent`.
   - Authorize before unpinning.
   - Evaluate one-shot/TTL known-file tokens.
5. Add app workflow tests.
   - Open/read/save/save-as.
   - Close/quit dirty prompts.
   - Recents/pins.
   - External change conflict.
6. Add PDF reader basics.
   - Outline/bookmarks.
   - Thumbnails or fast page list.
   - Rotate.
   - Restore page/zoom.
7. Add DOCX basics.
   - Save As.
   - Find/replace bridge.
   - Round-trip fixture matrix.

### P2 - before broad public release

1. Decide whether ViewRight is Markdown-first or true multi-format replacement.
   - If Markdown-first, reduce claims for PDF/DOCX.
   - If true replacement, invest in PDF/DOCX parity.
2. Add large-file strategies.
   - TXT giant-file mode.
   - PDF search/indexing improvements.
   - DOCX memory profiling.
3. Improve native-feeling UX.
   - Replace `window.prompt`.
   - Add focus traps and stronger keyboard behavior.
   - Replace text-heavy tool buttons with icons/tooltips where appropriate.
4. Add release engineering checks.
   - License/SBOM review.
   - Static site preflight.
   - Installer smoke test.
   - Runtime console error sweep.

## External benchmark sources

Benchmarks referenced during this audit:

- Typora Markdown live preview and writing features:
  https://support.typora.io/Quick-Start/
- VS Code Markdown preview, synchronized scrolling, outline:
  https://code.visualstudio.com/docs/languages/markdown
- SumatraPDF keyboard/search/navigation baseline:
  https://www.sumatrapdfreader.org/docs/Keyboard-shortcuts
- Microsoft Word track changes baseline:
  https://support.microsoft.com/en-us/office/track-changes-in-word-197ba630-0f5f-4a8e-9a77-3712475e806a
- Microsoft Notepad spellcheck/autocorrect baseline:
  https://blogs.windows.com/windows-insider/2024/03/21/spellcheck-in-notepad-begins-rolling-out-to-windows-insiders/

## Validation pass (verified against code 2026-05-23, HEAD 90a7d0d)

Every finding below was checked against the actual source. Legend: ✅ VALIDATED · ⚠️ PARTIAL (substance correct, detail off) · ❌ INCORRECT/OVERSTATED.

### Corrections

| Finding | Verdict | Correction |
|---|---|---|
| `App.tsx` is 658 lines | ❌ | Actual **704 lines**. "God shell component" conclusion still holds. |
| `PdfViewer.tsx` is 484 lines | ❌ | Actual **522 lines**. "Large local island" conclusion still holds. |
| P0 "DOCX Save wired to download" (data-loss/confusion blocker) | ❌ OVERSTATED → P1 | `ctx.save`→`handleDownloadDocument`→`handleSave()` **does fire the `onSave` prop (correct in-place disk write)**, then *also* triggers a blob download. The file on disk is written correctly. This is a redundant-download **nuisance**, not data loss. Reclassify P1. |
| Deploy preflight script described in `site/README.md` | ⚠️ | README documents a **manual** checklist (line 96), no executable script exists. (Audit's own fix "add a script" is therefore correct.) |
| `SearchProvider` at `types.ts:93-101` | ⚠️ | Interface ends at line 102. Substance correct. |
| Mermaid `MermaidBlock.tsx:4-41` | ⚠️ | File is 64 lines; sanitize at :41, component body to :64. `securityLevel:"strict"` + DOMPurify confirmed. |
| Backend line ranges `commands.rs:34-53`, `56-78` | ⚠️ | Functions start ~6 lines later (`open_file_dialog` 40-59, `save_file_dialog` 61-83). Substance correct. |
| Vendor tree "~11 MB" | ⚠️ | Actual **14 MB**, **1,260 files** (count exact). No nested `.git`/`.github`/`node_modules` (clean). |

### Validated as written (high-signal)

- ✅ **P0 (real data loss) — DOCX Open overwrites wrong file.** `DocActionBar.tsx:69` exposes vendor `Open…`→`ctx.open`→`handleOpenDocument` (`useFileIO.ts:205-221`) loads a new buffer with no path callback; `App.tsx:106-116` then writes to the unchanged original `doc.path`. **This is the most serious finding — prioritize above the TXT injection.**
- ✅ P0 — Rich TXT HTML injection (`ViewRightTextEditor.tsx:140`, no DOMPurify).
- ✅ P0 — Rich TXT save misses last keystrokes (200ms debounce `:167` + immediate Ctrl+S `:194`, `App.onSave` reads `edits[]`).
- ✅ Toolbar `)(url)` bug (`TxtEditor.tsx:235-236`); Ctrl+K at `:145` already correct.
- ✅ Non-UTF-8 corruption on save (`documents.rs:82`/`:39`).
- ✅ Save-As writes fake `.docx` (`commands.rs:73` unconditional Word filter).
- ✅ `list_recent` unbounded/negative limit (SQLite `LIMIT -1`); `persistence.rs` uses parameterized SQL (no SQLi).
- ✅ `toggle_pin` unpin branch skips broker auth (`commands.rs:203-206`).
- ✅ Known recent tokens never one-shot (`path_broker.rs:141` `.get` not `.remove`).
- ✅ DOCX hyperlinks bypass `openExternal` allowlist via `window.open` (`useHyperlinkActions.ts:72`).
- ✅ Dead `ProvidersSection` (`SettingsPanel.tsx:168`, never rendered).
- ✅ Duplicate heading IDs (stateless `slug()` in `footnotes.ts:32-34`, no per-doc GithubSlugger).
- ✅ `App.tsx` 16 `useState`; watcher reload ignores dirty (`:348-354`); view-state scroll hardcoded `0` (`:248`).
- ✅ PDF: `window.prompt` password (`:99`); first search extracts all pages (`:322-333`); count-vs-highlight drift risk.
- ✅ Backend strengths: empty asset scope, broker-gated read/write, scheme allowlist, tokenized recents, `expect()` startup crash paths.
- ✅ Security strengths: sandboxed HTML iframe (`sandbox=""`), strict Mermaid, AST markdown drops raw HTML (`renderNodes` has no html case).
- ✅ Test counts: 3 frontend files / 13 tests, 7 Rust tests.
- ✅ Hygiene: `site/_qa` (18 artifacts), root `docx.png` + `open doc conf.png`, unused 2.2 MB hero `.png` (only `.webp` referenced), site copy "split workflows" `markdown-reader/index.html:97`.
- ✅ `Uint8Array` save (`DocxPane.tsx:78`) returns `out.buffer` unsliced — real latent bug; only triggers if vendor `toBuffer()` returns a sub-view (unverified).

### Fix-table assessment

Proposed fixes (lines 339-355) and the P0/P1/P2 sequence are sound and accepted, with two priority changes: (1) **DOCX Open data-loss fix is #1**, ahead of TXT injection; (2) **DOCX Save→download is P1**, not P0.

## Bottom line

ViewRight has a promising core, especially for Markdown, and the Tauri file boundary is much
better than expected. But the app is not yet release-safe. The largest architectural issue is
not that everything is one component; it is that the document viewers are split while the shell
orchestration remains centralized in `App.tsx`. That makes every new format feature pass through
one overloaded component, which is already producing inconsistent save, search, view-state, and
dirty-state behavior.

Fix the P0s, split the shell, and verify real files before calling this release-ready.

## Appendix: Review-Self Code Audit

Verdict: BLOCKED for public release

Review kind: code

Context:

- Artifact: repository code at `D:\Claude\viewright`, excluding `node_modules` and build output
  except where vendored DOCX behavior is part of the shipped app.
- Success criteria: catch correctness, security, architecture, QA, runtime, and release-hygiene
  issues that could embarrass a public launch or cause user data loss.
- Non-goals: current CVE verification from registries. `pnpm audit --prod` could not run because
  `pnpm` is not available in this shell.

### Code-review blockers

| Sev | Finding | Evidence | Why it matters | Fix |
|---|---|---|---|---|
| P0 | DOCX File Open can overwrite the wrong file later | ViewRight exposes DOCX `Open…` through `DocActionBar.tsx:69`; `DocxPane.tsx:37` maps that to Eigenpal `ctx.open`; vendor context maps `open` to `handleOpenDocument` at `vendor/docx-editor/packages/react/src/components/DocxEditor.tsx:1514`; vendor file input loads a new buffer at `vendor/docx-editor/packages/react/src/components/DocxEditor/hooks/useFileIO.ts:205-217`. ViewRight's active `doc.path` does not change, and `App.tsx:106-116` writes DOCX bytes to the old path. | User can open `A.docx`, use DOCX menu Open to load `B.docx` inside the editor, then Save and overwrite `A.docx` with `B.docx` contents. This is a direct data-loss bug. | Disable Eigenpal `open` in ViewRight DOCX menus, or replace it with ViewRight's brokered open flow that creates/activates a new `LoadedDocument`. Add regression test/manual QA. |
| P0 | DOCX Save is wired to vendor "download document" flow | `DocxPane.tsx:35` maps `save` to `ctx.save`; vendor context maps `save` to `handleDownloadDocument` at `vendor/docx-editor/packages/react/src/components/DocxEditor.tsx:1512`; `handleDownloadDocument` saves then creates a Blob and clicks a download link at `vendor/docx-editor/packages/react/src/components/DocxEditor/hooks/useFileIO.ts:190-202`. | Ctrl+S/action-bar Save can both write in place and trigger a browser download. That is not a native document-save contract and can confuse users about which file is canonical. | Add a ViewRight-owned DOCX save method using `ref.current.save()` only; reserve vendor download for explicit Export/Download if kept. |
| P0 | Rich TXT Save can miss the user's last keystrokes | `ViewRightTextEditor.tsx:165-167` debounces DOM-to-Markdown serialization by 200ms; Ctrl+S calls `onSave()` immediately at `ViewRightTextEditor.tsx:191-194`; `App.tsx:266` saves from `edits[doc.path]`, not directly from the live contentEditable DOM. | Type, immediately save/close, and the last input can be absent from `edits`, causing stale saves or missing dirty prompts. | Flush `serialize()` synchronously before save, blur, close, and unmount; expose a `flush()`/`getCurrentText()` bridge for rich TXT. |
| P0 | Rich TXT still injects untrusted HTML | `ViewRightTextEditor.tsx:140` assigns `marked.parse(...)` directly to `innerHTML`. | Same as main audit: untrusted local text controls DOM/CSS. | Sanitize or disable raw HTML. |

### Role findings

#### Lead Architect

| Sev | Finding | Evidence | Recommendation |
|---|---|---|---|
| P1 | `App.tsx` is the orchestration bottleneck for every format | 658 lines; file IO at `App.tsx:137-313`; dirty/close at `App.tsx:189-225` and `321-346`; watcher reload at `App.tsx:348-354`; palette at `App.tsx:457-481`; shortcuts at `App.tsx:545`. | Split into `useDocumentTabs`, `useDocumentIO`, `useDirtyDocuments`, `useLibrary`, `useViewState`, `useSearchController`, and capability-driven commands. |
| P1 | Save/Save As capability is not typed by format | Text Save As uses `saveFileDialog`, while DOCX Save routes through editor context and PDF has no save. | Introduce per-format `DocumentCapabilities` and command implementations so the shell does not infer format behavior ad hoc. |
| P1 | DOCX still leaks vendor browser-app semantics into ViewRight | Vendor `open`, `save/download`, hyperlink navigation, and print all surface through the app. | Wrap or fork the host toolbar context so ViewRight exposes only native-safe commands. |
| P2 | Dead/stale app surfaces exist because unused code is not checked | `ProvidersSection` exists but is unreachable: `SettingsPanel.tsx:6`, `SettingsPanel.tsx:168`; unused exports include `formatColor`, `onDragDropFile`, `logEvent`, and `lastScrollPos` paths. | Add `noUnusedLocals`, ESLint, or a dead-code check once current unused code is cleaned up. |

#### Senior Developer

| Sev | Finding | Evidence | Recommendation |
|---|---|---|---|
| P1 | Text Save As can create fake `.docx` files | Backend save dialog always includes Word filter at `commands.rs:73`; text Save As writes UTF-8 with `writeDocument(target, text)` at `App.tsx:290`, then classifies target with `formatFromPath(target)` at `App.tsx:292`. | Scope save filters to the active format. Do not offer DOCX as a text Save As target unless converting to real DOCX. |
| P1 | Non-UTF-8 text files are silently corrupted on save | Read uses lossy decode at `documents.rs:82`; save writes UTF-8 at `documents.rs:39`. | Detect encoding, preserve bytes when possible, or warn that saving will convert to UTF-8. |
| P1 | `Uint8Array` DOCX save path can write the wrong byte range | `DocxPane.tsx:78` returns `out.buffer` for any `Uint8Array`. | Return `out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)`. |
| P1 | External changes overwrite dirty text state silently | `reload` replaces document content at `App.tsx:348-354` without checking `isDirty`. | If dirty, block reload and show conflict UI with reload/discard/keep-local choices. |
| P2 | Unsupported-file error omits DOCX | `App.tsx:141` says supported formats are Markdown, text, PDF, HTML. | Include DOCX or generate the string from `DocFormat` capabilities. |
| P2 | Duplicate Markdown headings produce duplicate IDs | `renderNodes.tsx:34`, `MarkdownView.tsx:27`, and stateless `slug()` in `footnotes.ts:32-33`. | Use a per-document `GithubSlugger` instance so repeated headings get `-1`, `-2`, etc. |
| P2 | Search result counts can drift from visible PDF highlights | PDF search counts matches from `getTextContent()` joined strings at `PdfViewer.tsx:313-349`, while highlights are applied per rendered text-layer span. | Build search/highlight from the same text item mapping, or accept and document approximate PDF search. |

#### QA/Test Lead

| Sev | Finding | Evidence | Recommendation |
|---|---|---|---|
| P0 | No tests cover the DOCX data-loss paths above | Existing DOCX tests are adapter/theme boundary tests only. | Add a host-level test or manual QA case for DOCX Open/Save semantics before allowing DOCX menus. |
| P0 | No test covers rich TXT save flushing | `ViewRightTextEditor` debounce behavior is untested. | Add a regression that types and immediately saves; assert last input persists. |
| P1 | Test suite does not exercise app shell workflows | Only 3 frontend test files; no `App.tsx` workflow tests. | Add tests for open, save, Save As, close dirty, quit dirty, recents/pins, view-state, search provider switching. |
| P1 | Vendor fork behavior is partly asserted by string tests, not runtime tests | `docx-adapter-boundary.test.ts` checks source/dist substrings. | Add runtime tests or QA scripts for the actual ViewRight/Eigenpal integration. |
| P1 | No deploy preflight is enforced | `site/README.md` describes checks, but there is no script; `site/_qa` is present. | Add a script and CI step that fails if QA artifacts/local paths are in the static root. |
| P2 | Dependency audit was not completed | `pnpm audit --prod` failed because `pnpm` is unavailable. | Add a reproducible package-manager path and run JS/Rust dependency audits before release. |

#### Security/Reliability Reviewer

| Sev | Finding | Evidence | Recommendation |
|---|---|---|---|
| P1 | DOCX hyperlinks bypass ViewRight's backend URL allowlist | Markdown links route through restricted `openExternal`, but vendor DOCX link navigation uses `window.open(href, ...)` at `vendor/docx-editor/packages/react/src/components/DocxEditor/hooks/useHyperlinkActions.ts:72`. | Patch vendor bridge to call ViewRight `openExternal` and enforce the same http/https/mailto policy. |
| P1 | Backend `list_recent` accepts unbounded/negative limits | `commands.rs:175-181`, `persistence.rs:64-71`; SQLite `LIMIT -1` can mean no limit. | Clamp server-side and add tests for negative/large limits. |
| P1 | Known recent tokens are reusable and long-lived in memory | `path_broker.rs:125-144`. | Consider one-shot or TTL tokens, especially after fixing renderer HTML sinks. |
| P2 | `toggle_pin` authorizes only one branch | Already-pinned path is checked/mutated before broker authorization at `commands.rs:203-205`. | Authorize normalized path before any DB mutation. |
| P2 | CSP posture is deliberately loosened but not runtime-verified | `tauri.conf.json:18-20` allows inline styles and `wasm-unsafe-eval`; `index.html:18-23` has an inline boot script while script CSP lacks `unsafe-inline`. | Runtime-check CSP console, document exact requirement, and move boot script external if blocked. |
| P2 | Startup failures can hard-crash instead of showing recovery UI | `lib.rs:20`, `lib.rs:59` use `expect`. | Gracefully report DB/open failures where feasible. |

### Additional improvement backlog

- Add line/encoding/large-file modes for TXT before positioning as a Notepad replacement.
- Add rendered HTML search provider or remove `html-preview` from `SearchProvider`.
- Remove or wire `ProvidersSection`; avoid shipping half-visible AI provider concepts.
- Remove tracked scratch screenshots at repo root if they are not product assets:
  `docx.png`, `open doc conf.png`.
- Remove unused `site/assets/hero-reading-atmosphere.png` if only `.webp` is used.
- Keep vendored DOCX source, but consider pruning unused dist/test/agents surfaces or documenting
  why they must remain. Current vendor tree is about 11 MB and 1,260 files.
- Add CI for `tsc`, Vitest, `cargo test`, Tauri build smoke, site preflight, dependency audits.

### Fix before external review

1. Disable DOCX vendor Open and replace DOCX Save with a ViewRight-owned in-place save.
2. Flush rich TXT edits synchronously before save/close and sanitize rich TXT HTML.
3. Fix text Save As filters so text cannot be written as fake DOCX.
4. Add regression tests for the above.
5. Re-run gates and then send the repo to an independent code review.

## Resolution log — 2026-05-24 (PDF + Find)

Shipped and dogfooded live (commits `6bee7c0`→`ba0dd8c`); see `state.md` "PDF + Find session" for detail:

- **PDF default-reader gaps (P1)** — RESOLVED: rotate (±90°, persisted), outline/bookmarks panel,
  thumbnail rail, current-page highlight. Restore page/zoom shipped earlier (#11); rotation now persists.
  Annotations remain out of scope.
- **Incomplete unified find/replace (P1)** — RESOLVED for PDF: PDF find runs through the shared
  `SearchProvider`/`FindBar` (read-only). Find is now in-page for every scroll-owning viewer; the app-level
  overlay is gone; WebView2's native find is suppressed. **DOCX find/replace bridge still open** (do last).
- **PdfViewer large island (P1, #23)** — RESOLVED: split into `pdfShared.ts`, `usePdfSearch.ts`,
  `PdfToolbar`, `PdfOutline`, `PdfThumbnails`, `PdfPasswordPrompt` (PdfViewer 660→467 lines).
- **PDF find jitter** (found during dogfood) — RESOLVED via `/review-code` jury (Approach A): the
  virtualization effect no longer re-renders all pages on query change; highlights re-apply in place.
- **PDF `window.prompt` password (P1)** — already replaced earlier with the app-native modal
  (`PdfPasswordPrompt`).

Still open from this audit: **#9 App.tsx shell extraction** (732 lines), **DOCX Save As / find / fidelity**,
TXT encoding/large-file modes, HTML rendered-asset behavior (being addressed by the planned Full HTML
reader: sandboxed-same-origin preview + CSP + asset inlining + link broker), and the intermittent
`App.test.tsx` full-suite flake.

## Resolution log — 2026-05-24 (late: HTML reader, #9, DOCX, Find v2)

All static-gated (tsc + vitest + vite build); **runtime dogfood deferred** (see state.md checklists).

- **#9 App.tsx shell monolith — RESOLVED.** 738 → ~200 lines; extracted useDocumentTabs, useDocuments
  (IO/dirty/close/conflict/session/watcher), useViewState, useLibrary, useSearchController,
  useCommandPalette. No format branching except via `capabilitiesFor`. App-workflow tests cover the
  moved core; not-unit-covered flows (watcher/docx/drag/single-instance) need a runtime pass.
- **HTML rendered-asset behavior — RESOLVED (safe-static scope).** Scriptless `allow-same-origin`
  iframe + strict CSP; local CSS/img/fonts inlined via a dir-confined Rust `read_relative_asset`;
  in-preview find via CSS Custom Highlight API; internal relative links brokered (`grant_relative_file`)
  to open as tabs. Interactive/live pages are deliberately out of scope → the planned Live Web Preview.
- **DOCX find/replace (audit #10) — RESOLVED on the shared FindBar.** ViewRight-owned ProseMirror
  controller over the editor's live view (no vendor edits; deduped prosemirror instances); match-case,
  whole-word, replace, replace-all; vendor dialog disabled (dormant, code intact). Save As was already
  done. **DOCX round-trip fidelity matrix still unverified** (needs real complex docs at runtime).
- **Unified find/replace (audit P1) — RESOLVED.** One shared FindBar across all formats (Find v2:
  provider-owned active index, match-case/whole-word, replace where editable).
- Still open: DOCX fidelity matrix; TXT encoding/large-file modes; `App.test.tsx` full-suite flake;
  Live Web Preview (planned, not built).
