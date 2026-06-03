# CommandCode Feature Gap Review - Design Plan

## Product Outcome

ViewRight should feel like a credible local document app without drifting into a cloud office suite. The near-term job is simple: help users write and edit local documents with fewer avoidable mistakes, clearer document stats, and better source-editing ergonomics while preserving the existing local-first, manual-save model.

Success signal:
- Text-like editing surfaces have browser/native spellcheck enabled where safe.
- The existing word/character/read-time status is confirmed and extended only where useful.
- HTML Safe and Interactive modes both keep an ergonomic source editing path.
- Source editing for Markdown/HTML feels meaningfully better without replacing the app with an IDE.
- No new cloud, account, collaboration, or background sync surface is introduced.

Non-goals:
- Real-time collaboration.
- Cloud comments, cloud version history, or account-backed sync.
- Full PDF editing/annotation for V1.
- Replacing Word, Acrobat, VS Code, or Obsidian feature-for-feature.

## Context

CommandCode's "feature-gap" list mixed release-relevant items with future product scope. Current code already covers some of the list:

- Word count exists in `src/app/chrome.tsx` via `StatusBar`, shown for Markdown, TXT, HTML, and images' text-backed formats where the app has `text`.
- Find exists through the shared `SearchProvider` model, but it is active-document search, not cross-document or library search.
- HTML Interactive mode has a source drawer. Safe mode still renders through the same `HtmlDocument` shell and should keep source access through that drawer.
- PDF already has thumbnails and outlines/bookmarks (`PdfToolbar`, `PdfThumbnails`, `PdfOutline`).
- DOCX vendor code includes comments, tracked changes, outline/sidebar infrastructure, and a Word-compatible agent bridge, but ViewRight must verify which of those controls are exposed and styled in its current wrapper.
- Current textarea/contentEditable editors explicitly set `spellCheck={false}` in `TxtEditor.tsx` and `ViewRightTextEditor.tsx`.

## Decision

Implement a focused V1.0 improvement pass:

1. Enable local spellcheck on user-editable text surfaces.
2. Keep manual save and in-memory edits as the V1 model; do not add auto-save-to-disk or file-backed draft recovery in this pass.
3. Confirm and polish word count/status behavior instead of rebuilding it.
4. Expose only format-native comments/annotations already supported by embedded engines: DOCX comments first; PDF annotations remain read-only unless pdf.js exposes them cleanly.
5. Treat version history, collaboration, and cross-document search as roadmap, not V1 blockers.
6. Add export via small, format-specific first steps only where the implementation is cheap and deterministic.
7. Improve source editing first with low-risk textarea ergonomics; treat syntax-highlighting/editor replacement as a separate gated spike.

Delivery rule:
- Do not ship all phases as one release. Ship P1 plus the Markdown-only P4 validation slice first. P3 DOCX exposure and P5 export are separate follow-up PRs that start only after their spike/checklist passes.

## Detailed Answers

### Spell Check

Need it. The current text editors disable it:
- `src/documents/txt/TxtEditor.tsx`
- `src/documents/txt/ViewRightTextEditor.tsx`

Plan:
- Add a user setting: `spellcheck: true` by default.
- Enable `spellCheck={settings.spellcheck}` only on document-body editing surfaces.
- Apply to Markdown source, HTML source drawer, TXT rich editor, and TXT/plain source textareas.
- Keep spellcheck off for URL fields, command palette, page-number inputs, code-like controls, and file/path fields.
- Investigate Eigenpal DOCX spellcheck separately; if ProseMirror/contentEditable already supports it, avoid custom spellcheck logic.

Do not build a dictionary engine. WebView2's platform spellcheck is the right V1 path.

Fallback:
- If WebView2/platform spellcheck is unavailable on a user's system, the app simply shows no spellcheck underlines. Do not add custom dictionary downloads or network calls.

### Word Count

Already present. `StatusBar` computes words/chars/read time for non-PDF, non-DOCX, non-web documents.

Plan:
- Keep it.
- Verify it is visible on Markdown source/preview, TXT, HTML source/preview.
- Consider adding DOCX stats later only if Eigenpal exposes document text cheaply.
- Do not duplicate word count inside editor panes.

### Auto-Save

Do not auto-save to disk by default. For local files, automatic disk writes can overwrite an external editor's changes and make users nervous.

V1 approach:
- Keep explicit Save / Save As as the disk-write boundary.
- Continue keeping edits in React state while the app is open.
- Preserve the existing crash/session recovery for untitled buffers only.
- Do not silently restore or apply drafts for file-backed documents.

Preferred model: "draft safety" rather than "auto-save."

Roadmap only:
- File-backed draft recovery needs a separate ADR before implementation. It must define storage location, privacy copy, cleanup, fingerprint conflict handling, and an explicit recovery prompt that never writes to disk until the user confirms.

### Collaboration

Skip for now. Roadmap only.

Rationale:
- It conflicts with local-first/no-account positioning.
- Eigenpal may support collaboration internally, but enabling it would introduce identity, storage, conflict, and privacy questions.

### Comments And Annotations

Where comments make sense:
- DOCX: yes. Eigenpal appears to support comments, replies, resolving, tracked changes, and sidebar UI in the vendor package. ViewRight should expose and theme this if the current wrapper does not.
- PDF: not V1. Viewing existing PDF annotations is plausible; creating annotations is PDF-editor territory and should not be implied while ViewRight positions PDF as read-only.
- Markdown/TXT/HTML: not as app-level side comments in V1. Inline source comments already exist naturally in Markdown/HTML. App-level annotations would need a sidecar format, which complicates portability.
- Images: not comments; text overlays already exist as image editing.

V1 action:
- Audit current `DocxPane` and Eigenpal props to confirm whether comments UI is already enabled.
- If hidden, expose the comment/sidebar controls with ViewRight theming.
- If already present, add a short DOCX comments dogfood checklist.

### Version History

This means document version history, not app version history.

Decision:
- Do not build document version history for V1.
- App version/changelog is separate and already belongs in release docs.

Roadmap option:
- Local snapshots before each explicit save, stored beside app data and scoped per brokered path token.
- Needs storage limits, privacy copy, cleanup UI, and restore UX.

### Export To Formats

Easy first exports:
- Markdown/HTML/TXT source: export/copy as existing text is already available through Save As.
- Image edits: already have export-like Save As to image formats.

Moderate:
- Markdown to HTML: use existing rendered Markdown pipeline, but must decide whether to export full standalone HTML or body-only.
- Markdown to PDF: possible through print-to-PDF/WebView, but native app automation and styling fidelity need dogfood.

Hard:
- Markdown to DOCX: needs a Markdown-to-DOCX serializer or Pandoc-like pipeline; avoid adding heavyweight or GPL tooling.
- DOCX to other formats: Eigenpal may provide bytes for DOCX only; conversion is a separate engine.
- PDF export/edit: out of scope.

V1.0 action:
- Add "Export as HTML" for Markdown only if it can reuse existing rendering safely.
- Leave MD->PDF and MD->DOCX as V1.1 research.

### Full-Text Search

Current Find means search within the active document.

CommandCode likely meant:
- Search across all open documents.
- Possibly search across recents/library folders.

Decision:
- Across all open docs is a reasonable V1.1 feature.
- Across the filesystem/library is not V1; it needs indexing, permissions, and privacy/storage decisions.

V1 action:
- Keep current active-document Find.
- Add a roadmap item for "Search open tabs" using each document's existing `SearchProvider` where possible.

### Split View

Current split-like behavior:
- Markdown has Preview/Source modes, not side-by-side split.
- HTML has preview plus source drawer in Interactive and should retain source access in Safe.
- DOCX/PDF/image do not need split view for V1.

V1 action:
- Confirm HTML Safe mode source drawer behavior and fix if missing.
- Consider Markdown side-by-side source/preview as a V1.1 feature, because it changes layout and scroll-sync.

### Outlines And Minimap

Definitions:
- Outline: structured navigation by headings/bookmarks.
- Minimap: code-editor style tiny document overview on the side.

Current state:
- Markdown has outline/TOC behavior.
- PDF has outline/bookmarks and thumbnails.
- DOCX vendor appears to include an outline sidebar.
- HTML has page navigation/history, not a DOM heading outline.
- TXT has none, which is fine.

Decision:
- Do not build minimaps for V1; they are code-editor affordances, not core document-reader affordances.
- Audit and expose DOCX outline if present.
- Consider HTML heading outline later if users edit long HTML docs.

### Better Source Editing And Syntax Highlighting

Good improvements:
- V1-safe textarea improvements: Tab/Shift+Tab indentation, line/column indicator in the status bar, optional line numbers if CSS/layout stays simple, bracket/quote pairing only if it does not fight normal typing, and better paste/selection handling.
- Gated editor-spike requirements: syntax highlighting, line numbers toggle, soft wrap, Tab/Shift+Tab indentation, bracket/quote pairing, search integration, spellcheck setting, and accessibility.

Candidate libraries:
- CodeMirror 6: best fit; modular, permissive MIT, mature Markdown/HTML highlighting.
- Lightweight textarea enhancers: possible fallback if CodeMirror feels too IDE-like or too heavy.
- Monaco: too large/heavy for this app.
- Shiki-only overlay: nice highlighting, poor editing semantics unless we build an editor ourselves.

Decision:
- Do not ship CodeMirror in the main V1 improvement pass.
- Ship low-risk textarea ergonomics first.
- Run a separate CodeMirror 6 spike only after spellcheck/status/DOCX audits are done.
- Keep the existing `TextEditor` API as the adapter boundary so rollback is easy if the spike graduates.
- Do not ship any editor replacement unless it stays within the performance and bundle gates below.

## Alternatives Considered

- Add auto-save-to-disk now: rejected. It creates clobber risk with external editors and undermines the clear Save mental model.
- Add file-backed draft recovery in this same pass: rejected. It is valuable, but the data-loss/privacy failure modes need a separate design.
- Build our own spellchecker: rejected. Platform spellcheck is better for V1 and avoids dictionary maintenance.
- Add custom dictionaries or dictionary downloads: rejected. This would add language/data maintenance and network/privacy questions. If platform spellcheck is unavailable, ViewRight degrades to no underlines.
- Add Hunspell or another bundled offline spellchecker: rejected for V1. It increases binary/dictionary size, language maintenance, and UI complexity; platform spellcheck is enough for the local editor pass.
- Build comments for every format: rejected. Sidecar annotations would complicate local-file portability.
- Add library-wide indexed search: rejected for now. It changes the security and storage model.
- Use Monaco for source editing: rejected for now due to size and IDE feel.
- Use a textarea caret/helper library for Tab handling: considered as a fallback if custom textarea handling proves fragile, but do not add a dependency before the Markdown-only slice measures actual risk.
- Use heavy rich-text frameworks like TinyMCE/Slate for source text: rejected. They are aimed at rich document editing, not plain source text, and would increase integration surface more than textarea ergonomics.

## Riskiest Assumption

The riskiest assumption is that source-editing improvements can be added without breaking the existing FindBar focus/provider lifecycle or making large local files feel slower.

If this is wrong, the plan should fall back to:
- Platform spellcheck only on existing textareas/contentEditable.
- Textarea-only ergonomics; no editor replacement.
- No CodeMirror rollout until a separate prototype proves bundle/performance and search integration.
- If the large-file benchmark fails, ship spellcheck/status verification only and defer all Tab/Shift+Tab and line/column work to a separate source-editor spike.

Early validation slice:
1. Enable spellcheck on TXT and Markdown source only.
2. Add Tab/Shift+Tab indentation to Markdown source only, including multi-line selection indent/outdent.
3. Add a local `editor-large-file` benchmark script/test that opens a generated 1 MB Markdown file, measures initial render/update timing, and emits pass/fail against the gates below.
4. Run the FindBar focus/provider tests and the large-file typing benchmark before expanding the same behavior to HTML source.

## Test Scope

Smallest MVP:
1. Toggleable spellcheck on Markdown source and TXT editor first, then HTML source drawer once the setting path is proven.
2. Markdown-source Tab/Shift+Tab indentation with multi-line selection support, IME composition protection, and FindBar focus verification.
3. Status bar verified for text-like formats.
4. DOCX comments/outline audit completed, with either UI exposed or a documented "already present" result.
5. Textarea-only source ergonomics expanded to HTML source after the Markdown slice passes; if it fails, do not expand.
6. No CodeMirror dependency in the shipping pass.

Performance gates:
- Current production build baseline (2026-05-30): main app chunk `index-*.js` is 87.29 kB / 26.30 kB gzip; `TxtEditor` is 7.90 kB / 3.20 kB gzip; `ViewRightTextEditor` is 7.29 kB / 3.08 kB gzip; `HtmlDocument` is 30.31 kB / 10.25 kB gzip. Total built JS is 10,824.97 kB / 2,634.02 kB gzip across 198 files. Preserve these as the comparison point for editor changes.
- Total built JS gzip should stay below 5 MB for this improvement plan, and the shipping pass should not increase total JS gzip by more than 5% without explicit approval.
- Opening a 1 MB Markdown file in source mode must not add more than 250 ms to the current source-mode open timing in a local benchmark.
- Source typing benchmark: insert 100 single characters into the middle of a 1 MB Markdown source textarea with `performance.now()` around each synthetic input/update cycle. Pass if p95 is under 50 ms and max is under 150 ms on the developer machine.
- Manual dogfood must show no visible multi-second stalls while typing in a 1 MB Markdown file.
- Vite output should not introduce any new cold-start editor chunk in the shipping pass.
- A later editor-replacement spike must be lazy-loaded behind source mode and must not add more than 250 KB gzip to the source-editor path without a separate approval.
- Find/replace must keep focus in the FindBar and must not re-register the provider on every keystroke.

Required regression tests:
- Markdown source: open FindBar, type a query, continue typing in the FindBar; focus remains in the FindBar.
- Text source provider: an `onChange` prop whose identity changes every render does not cause provider churn.
- Tab indentation: pressing Tab indents the current line or every selected line and marks the document dirty; Shift+Tab outdents selected lines without deleting non-indent characters; undo/redo remains browser-native.
- IME composition: Tab/Shift+Tab handling must not intercept active composition input.
- Spellcheck setting: toggling off sets `spellCheck={false}` on document body editors and does not affect URL/command/page inputs.
- HTML Safe source drawer: spellcheck follows the setting in Safe mode as well as Interactive mode.
- Large-file benchmark: generated 1 MB Markdown source passes the open/update thresholds before HTML source ergonomics are enabled.
- DOCX comments/outline spike: fixture checklist covers read-only comments, comment editing, save/reopen integrity, and the fallback matrix outcome; if no stable API exists, the test artifact is the documented deferral.
- HTML export, if built: output contains no `viewright-stream://`, no local filesystem paths, no app-only CSS variables, no executable scripts, and the export path uses DOMPurify or an equally explicit allowlist sanitizer rather than raw preview HTML.

## Rollback

- Spellcheck can be disabled through the setting and by reverting `spellCheck` prop changes.
- File-backed draft recovery is not part of this implementation plan. If later prototyped, it must be behind a feature flag with a cleanup migration.
- Textarea ergonomics rollback is deleting the small keyboard/status additions.
- If a later CodeMirror spike ships, it must sit behind `TextEditor` so reverting means switching the adapter back to textarea.
- Export actions should be additive menu items; removal does not affect existing save/open data.

## Operational Cost

Low for spellcheck and status verification.
No new V1 operational cost for auto-save/draft recovery because file-backed recovery is deferred.
Low-medium for textarea source ergonomics.
Medium for a later CodeMirror spike because it adds dependencies and bundle weight; that spike is not part of the shipping pass.
Medium-high for exports because correctness varies by format and output fidelity.

No server, account, sync, or monitoring cost should be introduced.

## Integration Risk

Touched areas:
- `src/documents/txt/TxtEditor.tsx`
- `src/documents/txt/ViewRightTextEditor.tsx`
- `src/documents/html/HtmlDocument.tsx`
- `src/app/chrome.tsx`
- `src/settings/settings.tsx` and `SettingsPanel.tsx`
- `src/documents/docx/DocxPane.tsx`
- `src/documents/DocumentRouter.tsx`
- Search provider integration in `src/app/useSearchController.tsx`

Rejected coupling concern:
- A separate `useEditorSettings` extraction from `useDocuments.ts` is not required before spellcheck. `TxtEditor.tsx` already reads `useSettings()` directly for word wrap, and `HtmlDocument.tsx` reads `useSettings()` for theme data. Spellcheck should follow that existing pattern instead of passing new state through `useDocuments`.

Likely breakpoints:
- Find/replace provider registration if TextEditor is replaced in a later spike.
- Source drawer focus behavior.
- Bundle size/chunk warnings if an editor dependency is added carelessly in a later spike.
- DOCX comment support may be read-only, hidden behind unstable Eigenpal APIs, or fail save/reopen integrity checks.
- HTML export can become an XSS or privacy leak if it serializes rendered preview output instead of a sanitized standalone document.

## Hidden Coupling

- FindBar focus and editor selection behavior are tightly coupled for source textareas.
- HTML source drawer and Interactive preview rebuild timing depend on `onChange` identity and provider lifecycle.
- DOCX features depend on the vendored Eigenpal package and its local overrides. If comments/outline are missing or broken in Eigenpal, ViewRight should not invent a DOCX sidecar comment model; it should defer.
- Site/marketing claims must not imply PDF editing or cloud collaboration if those features remain absent.

## Phased Plan

### P0 - Validate Existing Claims

1. Confirm StatusBar visibility and correctness for Markdown, TXT, and HTML.
2. Confirm whether HTML Safe mode exposes the same source drawer as Interactive. Code check: it does; `HtmlDocument.tsx` renders `HtmlNavChrome` and the drawer outside the `mode === "interactive"` branch.
3. Confirm DOCX comments and outline availability in the current wrapper.
4. Measure and record bundle-size baseline before editor work. Baseline from `pnpm exec vite build --mode production` on 2026-05-30 is recorded in Test Scope.
5. Document which CommandCode feature gaps are already covered.

Acceptance:
- A short checklist is added to docs or tests cover the behavior.
- No UI regressions.

### P1 - Spellcheck

1. Add a persisted `spellcheck` setting defaulting to true.
2. Wire spellcheck only to document-body editing surfaces:
   - Markdown source textarea.
   - HTML source drawer textarea in both Interactive and Safe modes.
   - TXT rich editor and TXT/plain source textarea.
3. Never enable spellcheck for preview/interactive rendering surfaces, URL fields, command palette input, PDF page boxes, find/replace inputs, or code-like controls.
4. Add tests for setting persistence and prop wiring where practical.
5. Dogfood in WebView2 because platform spellcheck behavior may differ from browser-engine defaults.

Acceptance:
- Misspelled words receive platform spellcheck in editable document surfaces.
- The setting disables spellcheck everywhere it was enabled.
- `pnpm exec tsc --noEmit` and `pnpm test` pass.

### P2 - Preserve Manual Save, Document Draft-Recovery ADR

1. Keep explicit disk save.
2. Keep current in-memory open-session edits.
3. Keep current untitled draft/session recovery.
4. Write a separate ADR for file-backed draft recovery before any implementation.
5. The ADR must specify:
   - App-data storage path, not renderer localStorage.
   - Fingerprint and external-change conflict behavior.
   - Explicit restore/discard prompt.
   - Never write recovered content back to disk until the user presses Save.
   - Cleanup limits and privacy copy.
   - Tests for crash, external modification while closed, discard, save, and cleanup.

Acceptance:
- No new auto-save-to-disk behavior exists.
- No file-backed draft is silently restored.
- A follow-up ADR exists before any file-backed recovery implementation.

### P3 - DOCX Comments/Outline Exposure

1. Run a small DOCX comments/outline spike before committing to UI work.
2. Audit `DocxPane` props and Eigenpal docs/types for comments, track changes, and outline/sidebar toggles.
3. If present but hidden, expose controls in the DOCX action/menu surface.
4. If already present, add dogfood fixtures and docs.
5. If Eigenpal support is unavailable or unstable, defer DOCX comments rather than adding a ViewRight sidecar model.
6. Use this fallback matrix:
   - Outline works, comments absent: expose outline only and document comments as deferred.
   - Existing comments can be read but not edited safely: expose read-only comments only.
   - Comment editing works but save/reopen fails in Word or LibreOffice: do not expose editing.
   - Comments API is unstable or undocumented: ship no new DOCX comments UI and record the exact Eigenpal gap.

Acceptance:
- Existing DOCX comments can be viewed.
- New DOCX comments can be added only if Eigenpal supports it cleanly.
- Saved DOCX preserves comments after reopen in Word/LibreOffice where feasible.
- If support is missing, the outcome is a documented deferral with the exact Eigenpal gap named.

### P4 - Source Editor Ergonomics

1. Add Tab/Shift+Tab indentation to Markdown source first, then HTML source after the tests pass.
2. Preserve the existing `SearchProvider` behavior.
3. Preserve find/replace, dirty tracking, save, and toolbar wrapping commands.
4. Add line/column status if it can be derived without layout churn.
5. Do not add a source-editor dependency in this phase.
6. Verify Tab/Shift+Tab does not intercept active IME composition.
7. Multi-line selections must indent/outdent whole selected lines and preserve the expected selection range.
8. Do not add DOM measurement or layout-observer code for line/column status; derive it from text and selection indexes only, or skip it.

Acceptance:
- Markdown and HTML source have better keyboard ergonomics.
- Find/replace still works.
- No bundle-size change from editor dependencies.
- Rollback is a small textarea behavior revert.

### P4b - Syntax Highlighting Spike (Separate Approval)

1. Prototype CodeMirror 6 for Markdown source only behind the existing `TextEditor` adapter.
2. Measure bundle impact and source-mode typing responsiveness on a 1 MB Markdown file.
3. Verify FindBar focus, replace, toolbar wrapping, save, and dirty-state behavior.
4. If CodeMirror exceeds the gates, test a smaller textarea-enhancement/highlight overlay alternative.

Acceptance:
- The spike produces a measured go/no-go note.
- No dependency ships to main unless the gates pass.

### P5 - Export First Slice

1. Add Markdown -> standalone HTML export if it can reuse the existing Markdown render pipeline safely.
2. Defer Markdown -> PDF and Markdown -> DOCX until separate research.
3. Sanitize exported HTML with the existing DOMPurify-based approach or an explicit allowlist equivalent.
4. Strip app-only transport/protocol details, local filesystem paths, app CSS variables, and executable scripts.
5. Threat model the exporter before implementation: hostile Markdown/HTML input must not execute script when opened offline, must not preserve local absolute paths, must not include ViewRight broker URLs, and must not depend on renderer-only globals or CSS variables.

Acceptance:
- Exported HTML opens offline and matches ViewRight preview styling closely enough.
- Export output is sanitized as a standalone document.
- No unsafe scripts, local filesystem tokens, broker URLs, app internals, or renderer-only CSS variables leak into export.

### P6 - Roadmap Items

Keep these out of V1 implementation:
- Collaboration.
- Document version history.
- Cross-library/full-filesystem search.
- PDF annotation authoring.
- Markdown split view unless user demand is clear.
- Minimap.

## Acceptance Criteria

Overall plan is done when:
- Spellcheck ships behind a setting and is on by default.
- Word count is verified rather than duplicated.
- Auto-save-to-disk is explicitly rejected; file-backed draft recovery is split into a separate ADR.
- DOCX comments/outline status is known and either exposed or documented.
- Source editor ergonomics ship without an editor dependency; syntax highlighting remains a separate measured spike.
- Export scope is limited to a safe first slice.
- Tests pass: `pnpm exec tsc --noEmit`, `pnpm test`, and relevant runtime dogfood.
