# ViewRight test replacement inventory — 2026-10-06

Current cumulative inventory: **433 deleted cases**, comprising **380 browser-E2E replacements**, **40 integration replacements** & **13 redundant oracle cases**. Source-map replacement deleted 58 cases after verified native-input workflows passed.

Latest verification: full integrated browser suite PASS (`reduction-browser-integrated-r78.log`), including Markdown insertion, DOCX/PDF/image workflows, 32-document Markdown corpus, 58 source-map workflows & tab stress; runtime issues `[]`. Interactive HTML story separately PASS (`html-interactive-r82.log`). Current `pnpm verify:js` PASS (`reduction-verify-js-r86.log`), **272 files / 2,014 cases**. Earlier checkpoint receipts below preserve chronology.

Replacement counts classify deleted original cases, not newly added E2E workflow counts. One complete workflow can supersede multiple cases; parameterized rows count as individual cases.

## Cumulative file totals

Counts include initial 32-case tranche plus expanded journal. Exact names & receipts follow below.

| Original file | Deleted cases |
|---|---:|
| `src/app/App.test.tsx` | 20 |
| `src/app/DocActionBar.test.tsx` | 5 |
| `src/app/Sidebar.test.tsx` | 1 |
| `src/app/tabs/TabStrip.test.tsx` | 8 |
| `src/app/useGlobalShortcuts.test.tsx` | 3 |
| `src/documents/docx/ViewRightDocxToolbar.test.tsx` | 2 |
| `src/documents/html/htmlAddLink.test.ts` | 4 |
| `src/documents/html/HtmlBlockEditToolbar.test.tsx` | 8 |
| `src/documents/html/HtmlDocument.find.test.tsx` | 4 |
| `src/documents/html/HtmlDocument.test.tsx` | 11 |
| `src/documents/html/HtmlRichEditToolbar.test.tsx` | 7 |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | 23 |
| `src/documents/html/HtmlViewer.test.tsx` | 1 |
| `src/documents/html/htmlInteractive.test.ts` | 7 |
| `src/documents/html/htmlMutationEngine.test.ts` | 5 |
| `src/documents/html/htmlOperationPlanner.test.ts` | 44 |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | 9 |
| `src/documents/markdown/MarkdownEditor.behavior.test.tsx` | 6 |
| `src/documents/markdown/commands/MarkdownImageDialog.test.tsx` | 1 |
| `src/documents/markdown/insert/MarkdownInsertMenu.test.tsx` | 3 |
| `src/documents/markdown/insert/markdownInsertTemplates.test.ts` | 1 |
| `src/documents/markdown/MarkdownEditor.test.tsx` | 18 |
| `src/documents/markdown/MarkdownSplitPane.test.tsx` | 10 |
| `src/documents/markdown/MarkdownView.test.tsx` | 1 |
| `src/documents/markdown/Math.test.tsx` | 1 |
| `src/documents/markdown/blockEditing/ProtectedBlockHost.test.tsx` | 3 |
| `src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.test.tsx` | 2 |
| `src/documents/markdown/blockEditing/math/MarkdownMathBlockEditor.test.tsx` | 2 |
| `src/documents/markdown/blockEditing/mermaid/MarkdownMermaidEditor.test.tsx` | 2 |
| `src/documents/markdown/citations.test.ts` | 4 |
| `src/documents/markdown/core/MarkdownChangeMap.test.ts` | 13 |
| `src/documents/markdown/core/MarkdownDocumentCore.test.ts` | 13 |
| `src/documents/markdown/core/MarkdownHistory.test.ts` | 5 |
| `src/documents/markdown/core/MarkdownSourceAdapter.test.ts` | 1 |
| `src/documents/markdown/core/MarkdownTextBuffer.test.ts` | 22 |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | 58 |
| `src/documents/markdown/defListAbbr.test.ts` | 6 |
| `src/documents/markdown/markdownHighlight.test.ts` | 4 |
| `src/documents/markdown/markdownReadingMeasure.test.ts` | 6 |
| `src/documents/markdown/pmMarkdownCorpus.test.ts` | 9 |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | 11 |
| `src/documents/markdown/projection/pmProjectionSync.test.ts` | 5 |
| `src/documents/markdown/projection/pmSelectionBridge.test.ts` | 4 |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | 13 |
| `src/documents/markdown/renderNodes.test.tsx` | 3 |
| `src/documents/markdown/tables/markdownTable.test.ts` | 3 |
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | 11 |
| `src/documents/markdown/wikiLink.test.ts` | 5 |
| `src/documents/toolbarPrimitives.test.tsx` | 9 |
| `src/documents/txt/CodeMirrorSourceEditor.test.tsx` | 4 |
| `src/settings/SettingsPanel.test.tsx` | 9 |
| `src/styles/chromeContrast.test.ts` | 1 |
| `src/documents/image/ImageViewerToolbar.test.tsx` | 1 |
| `src/documents/pdf/PdfToolbar.test.tsx` | 1 |
| **Total — 50 files** | **420** |

Initial completed tranche: 32 smaller tests replaced by 5 browser E2E workflows: 8 cases in `86b712a0`, 24 cases in current cleanup. Counts refer to individual `it(...)` cases, not assertions. No new isolated test cases added. Two entire test files deleted; five test files pruned.

## Exact totals

| Original file | Removed cases | Replacement workflow |
|---|---:|---|
| `src/app/App.test.tsx` | 5 | Text disk lifecycle |
| `src/app/useGlobalShortcuts.test.tsx` | 3 | Keyboard overflow tabs |
| `src/settings/SettingsPanel.test.tsx` | 5 | Settings persistence & rendered geometry |
| `src/documents/html/HtmlDocument.find.test.tsx` | 4 | HTML Find/source round trip |
| `src/styles/chromeContrast.test.ts` | 1 | Settings persistence & rendered geometry |
| `src/documents/markdown/markdownReadingMeasure.test.ts` | 6 | Settings persistence & rendered geometry |
| `src/app/tabs/TabStrip.test.tsx` | 8 | Tab overview |
| **Total** | **32** | **5 workflows** |

## Replacement outcomes

| Workflow | Observable acceptance criteria |
|---|---|
| Tab overview | Pointer & keyboard opening, search focus, empty search, case-insensitive displayed-title search, Enter/row activation, Escape/focus return, format counts/filtering, bulk removal & exact surviving Markdown order/pane |
| Text disk lifecycle | Unicode edit, dirty state, Cancel retains unsaved content without changing disk, Save-on-close persists bytes/SHA, reopen clean, Don't save discards buffer, reopen/reload retain saved disk content |
| Keyboard overflow tabs | 21 real tabs, 42 forward switches, reverse cycling, digit selection, exact active path & pane, selected tab visible inside overflowing strip, close removes correct tab, file reopen restores identity/order, untitled buffers discarded & stress buffers cleaned |
| Settings persistence & rendered geometry | Spellcheck, session restore, source size, contrast & automatic update preference survive reload; source size affects rendered editor; 4 themes have readable selected controls/chrome; real theme rows fit without overlap; 900/1500px reading geometry, protected containment/local scroll, one ordinary table, full-width expansion & protected editor surface/contrast |
| HTML Find/source round trip | Preview matches, switching surfaces closes stale Find, source edit & source highlights, saved source appears in real sandboxed preview, real child-DOM match marks/active match, original fixtures restored through UI save |

## Full removed-case inventory

### `src/app/App.test.tsx` — 5 cases

1. marks dirty on edit and saves to the same path
2. keeps saved content through the full open, edit, save, close, and reopen lifecycle
3. prompts before closing a dirty document and saves on confirm
4. prompts before closing a dirty TXT tab
5. reopening a file closed without saving shows disk content, not the discarded edits

### `src/app/useGlobalShortcuts.test.tsx` — 3 cases

1. cycles tabs with Ctrl+Tab / Ctrl+Shift+Tab
2. jumps to a tab with Ctrl+<digit> (0-based)
3. reopens a closed tab with Ctrl+Shift+T

### `src/settings/SettingsPanel.test.tsx` — 5 cases

1. persists the spellcheck toggle
2. persists the session restore toggle
3. uses primary text color for selected segmented settings
4. lays theme controls out as four full-width rows
5. persists automatic update check preference

### `src/documents/html/HtmlDocument.find.test.tsx` — 4 cases

1. registers an html-preview provider in interactive mode with the drawer closed (find searches the rendered page)
2. hands find to the source drawer (a 'source' provider) when the drawer is open
3. the bound FindBar finds matches in the source once the drawer is open
4. re-finds in the source when the drawer is opened with find already active (provider switch)

### `src/styles/chromeContrast.test.ts` — 1 cases

1. prevents accent foreground tokens from becoming unreadable inside app chrome

### `src/documents/markdown/markdownReadingMeasure.test.ts` — 6 cases

1. centres prose on the persisted measure inside a full-width document
2. lets tables and code break out of the measure but never past the edge margin
3. keeps protected blocks within document width & scrollable locally
4. removes legacy prose measure breakout rules
5. keeps the supported table on the reader surface with no duplicate overlay editor
6. keeps protected block editors continuous with the reader surface

### `src/app/tabs/TabStrip.test.tsx` — 8 cases

1. renders the overview popover with a focused search field when overviewOpen
2. overview shows type chips with counts and hides zero-count groups
3. overview search narrows the list by filename (case-insensitive)
4. overview type chip narrows within its format group
5. Enter in the overview search field activates the first match and closes
6. overview bulk Close sends the filtered paths to onClosePaths
7. overview row click activates and closes
8. overview Escape closes via the shared popover dismiss

## Unconverted coverage — reduction backlog

These areas remain unconverted: source serialization/round-trip corpora, HTML mutation/sandbox safety, PDF save planning, native IPC authority, external-file conflicts, session restoration races, listener freshness, licensing/update failures & async preference hydration. This is a reduction backlog, not approval to keep every existing case. Replace overlapping cases with complete workflows; justify isolated cases individually by a unique failure they detect.

Removed CSS-rule spelling/legacy-selector checks now have rendered outcome coverage; former source syntax itself is not acceptance criteria. Browser persistence uses disposable session-storage disk at Tauri IPC boundary, with real app/editor/save/reopen paths; no native filesystem writes. Installed Mac/Windows behavior requires separate native acceptance. Production bundle must exclude QA disk/readback strings.

## Verification receipts

- Full compiled hidden-browser suite: `.cache/qa-functional/quality-journeys-final.log`; new receipts in `.cache/qa-functional/quality-journeys.json`; runtime issues `[]`.
- 21-tab stress: 42 forward switches, reverse/digit selection, actual pane identity, overflowing-strip visibility & cleanup passed.
- Four themes: selected reading-control contrast minimum 10.49:1; chrome minimum 13.34:1; protected editor 14.22:1, matching reader background.
- Reading geometry: 1500px viewport → 700px prose & 780px table/code rails; 900px viewport → 572.25px prose/rails; wide table scrolls locally; no document horizontal overflow or duplicate table editor.
- HTML preview: authored child content painted, 2 visible match marks, 1 active; source match count 2; both surface changes close stale Find.
- Production build, typecheck, changed-file Biome, 27 named guards/7 marker self-tests, explicit QA disk/readback bundle exclusion & all 32 named deletion checks passed.
- Project policy source updated in `docs/agent-rules.md`; generated `AGENTS.md` synchronized & checked. Workspace doctrine source unchanged.
- Vitest checkpoint: **276 files, 2,413 cases passed** in 149.86s (`quality-retained-tests.log`); previous tranche had 2,437 cases, so current cleanup removes exactly 24.

**Historical tranche verified; requested thousands-scale reduction remains open. Current upload decision: NO-GO.**

## Expanded reduction — ongoing

User correction: initial 32-case cleanup was too small. Thousands-scale reduction is still unfinished; these totals document work actually verified, not completion.

| Measure | This tranche | Including initial cleanup |
|---|---:|---:|
| Deleted test cases | 144 | 176 |
| Cases superseded by browser E2E | 91 | 123 |
| Cases superseded by 2 whole-document integration tests | 40 | 40 |
| Redundant deterministic cases subsumed by existing randomized ChangeSet oracle | 13 | 13 |
| New isolated test cases | 2 | 2 |
| Net isolated-case reduction | 142 | 174 |

Current registered Vitest execution: 2,413 → 2,271 cases, all 2,271 passing in `reduction-final-results.json`. No test was skipped or excluded to produce this reduction. Algorithm integration & randomized-oracle replacements are explicitly **not browser E2E**.

Three new browser workflows cover 17 fixture journeys: 13 complete Markdown documents, 3 protected-block authoring sessions & HTML authoring. Each crosses actual compiled app, real editor, shared history, saver & reload; only native IPC disk boundary is simulated. Persisted bytes & SHA are inspected. Markdown typing touches inline marks, list, quote & native code content. HTML preserves original head, neighbor, quote style & attributes through Cancel/Done, rename, undo/redo & reload.

E2E found & repaired two product defects: external Markdown replacement dropped BOM; a previous HTML editor's deferred close could dismiss newly opened editor. At this historical checkpoint, full-browser verification failed visible HTML Find after source return. Latest integrated receipt above passes this workflow.

Focused passing receipts: `corpus-focused.json` / `reduction-corpus-r2.log`, `protected-focused.json` / `reduction-protected-r3.log`, `html-focused.json` / `reduction-html-r16.log`. Full-suite evidence must be updated after latest assertions & final browser failure are resolved.

### Exact deleted-case inventory for this tranche

#### `src/documents/markdown/core/MarkdownTextBuffer.test.ts` — 22 deleted cases

- `handles empty source` → Markdown document integration.
- `preserves a leading BOM` → Markdown document integration.
- `round-trips LF` → Markdown document integration.
- `round-trips CRLF` → Markdown document integration.
- `round-trips bare CR` → Markdown document integration.
- `records mixed endings and materializes them exactly` → Markdown document integration.
- `preserves mixed endings with no final newline` → Markdown document integration.
- `preserves multiple trailing newlines` → Markdown document integration.
- `applies an insert` → Markdown document integration.
- `applies a delete` → Markdown document integration.
- `applies a replace` → Markdown document integration.
- `permits touching edits` → Markdown document integration.
- `permits two zero-width inserts at the same offset` → Markdown document integration.
- `rejects overlapping edits` → Markdown document integration.
- `rejects two zero-width inserts at the same offset via the duplicate-insertion check` → Markdown document integration.
- `rejects out-of-bounds offsets` → Markdown document integration.
- `rejects negative offsets` → Markdown document integration.
- `rejects backwards ranges` → Markdown document integration.
- `rejects edits that split a surrogate pair` → Markdown document integration.
- `produces an inverse that exactly restores the source` → Markdown document integration.
- `produces an inverse that restores line-ending tokens` → Markdown document integration.
- `does not split a surrogate pair on boundary inserts` → Markdown document integration.

#### `src/documents/markdown/core/MarkdownChangeMap.test.ts` — 13 deleted cases

- `maps a position before any change unchanged` → Existing randomized ChangeSet oracle.
- `maps a position after all changes with accumulated delta` → Existing randomized ChangeSet oracle.
- `maps a position inside a replaced range to the replacement start (assoc=-1)` → Existing randomized ChangeSet oracle.
- `maps a position inside a replaced range to the replacement end (assoc=+1)` → Existing randomized ChangeSet oracle.
- `maps a boundary to the start of the next change` → Existing randomized ChangeSet oracle.
- `handles a pure insertion at offset 0` → Existing randomized ChangeSet oracle.
- `handles a pure deletion` → Existing randomized ChangeSet oracle.
- `maps multiple changes in order` → Existing randomized ChangeSet oracle.
- `mapRange returns deleted for fully replaced ranges` → Existing randomized ChangeSet oracle.
- `touchesRange returns cover when fully covered` → Existing randomized ChangeSet oracle.
- `touchesRange returns true when partially covered` → Existing randomized ChangeSet oracle.
- `summary form serializes change ranges correctly` → Existing randomized ChangeSet oracle.
- `reports the mapped new length after replacement` → Existing randomized ChangeSet oracle.

#### `src/documents/markdown/core/MarkdownDocumentCore.test.ts` — 13 deleted cases

- `starts in 'ready' lifecycle` → Markdown document integration.
- `snapshot returns the initial logical source` → Markdown document integration.
- `snapshot rejects after dispose` → Markdown document integration.
- `subscribes reject after dispose` → Markdown document integration.
- `publishes exact raw source once after a local command` → Markdown document integration.
- `rejects a stale revision-checked command` → Markdown document integration.
- `applies a single insert and bumps revision` → Markdown document integration.
- `notifies subscribers synchronously` → Markdown document integration.
- `unsubscribe stops notifications` → Markdown document integration.
- `rejects apply after dispose` → Markdown document integration.
- `replaces the logical source from upstream` → Markdown document integration.
- `clears history so the replaced state is the new baseline` → Markdown document integration.
- `undo and redo publish one exact transition each` → Markdown document integration.

#### `src/documents/markdown/core/MarkdownSourceAdapter.test.ts` — 1 deleted cases

- `diff budget constant is positive` → Markdown browser corpus.

#### `src/documents/markdown/core/MarkdownHistory.test.ts` — 5 deleted cases

- `tracks canUndo / canRedo correctly` → Markdown document integration.
- `takeUndoGroup / takeRedoGroup return null when empty` → Markdown document integration.
- `pushUndoneGroup then takeRedoGroup round-trips` → Markdown document integration.
- `clear wipes both stacks` → Markdown document integration.
- `global group order is preserved across undo/redo` → Markdown document integration.

#### `src/documents/markdown/MarkdownSplitPane.test.tsx` — 10 deleted cases

- `bubbles table context from the hybrid editor into the top toolbar's contextual controls (VR-MD-3)` → Markdown browser corpus + existing table/search journeys.
- `refreshes the preview from a source-editor change without closing the drawer` → Markdown browser corpus + existing table/search journeys.
- `shares source fallback edits & undo with the live editor core` → Markdown browser corpus + existing table/search journeys.
- `refreshes the rendered Markdown when the live source store publishes` → Markdown browser corpus + existing table/search journeys.
- `shows the rendered ProseMirror editor when the drawer is closed` → Markdown browser corpus + existing table/search journeys.
- `opens full-window source while the live editor stays mounted and hands find to source` → Markdown browser corpus + existing table/search journeys.
- `uses full-window Markdown source with no split or fullscreen control` → Markdown browser corpus + existing table/search journeys.
- `keeps the live editor mounted across a source fallback toggle (no remount)` → Markdown browser corpus + existing table/search journeys.
- `turns a rendered paragraph into H1 instead of inserting a visible #` → Markdown browser corpus + existing table/search journeys.
- `keeps ordinary fenced code on the native surface when double-clicked` → Markdown browser corpus + existing table/search journeys.

#### `src/documents/markdown/MarkdownEditor.test.tsx` — 16 deleted cases

- `mounts a real ProseMirror editor and emits edited Markdown text` → Markdown browser corpus + existing table journeys.
- `renders protected tables as preview tables instead of raw pipe text` → Markdown browser corpus + existing table journeys.
- `gives real table commands isolated core history groups` → Markdown browser corpus + existing table journeys.
- `keeps a supported table as the only editing surface when double-clicking cell content` → Markdown browser corpus + existing table journeys.
- `keeps repeated table row/column/alignment edits valid across source return & undo` → Markdown browser corpus + existing table journeys.
- `keeps raw HTML visible as source-owned text` → Markdown browser corpus + existing table journeys.
- `renders protected lists as preview lists instead of raw numbered text` → Markdown browser corpus + existing table journeys.
- `keeps ordinary bullet and ordered list text editable` → Markdown browser corpus + existing table journeys.
- `keeps blockquote text editable` → Markdown browser corpus + existing table journeys.
- `renders protected fenced code through the preview code block` → Markdown browser corpus + existing table journeys.
- `keeps ordinary fenced code natively editable in place (CE-3)` → Markdown browser corpus + existing table journeys.
- `commits native code-fence typing through the core (CE-3)` → Markdown browser corpus + existing table journeys.
- `keeps strikethrough inline-formatting prose editable` → Markdown browser corpus + existing table journeys.
- `keeps inline Markdown prose editable while preserving marks` → Protected Markdown browser authoring + native code corpus.
- `does not offer a protected Source action for ordinary fenced code` → Protected Markdown browser authoring + native code corpus.
- `keeps indented code editable through protected fallback without losing indentation` → Protected Markdown browser authoring + native code corpus.

#### `src/documents/markdown/MarkdownView.test.tsx` — 1 deleted cases

- `centres the prose measure and contains horizontal overflow` → Existing reading geometry journey.

#### `src/documents/markdown/renderNodes.test.tsx` — 3 deleted cases

- `renders GFM task checkboxes` → Markdown browser corpus.
- `applies GFM table alignment` → Markdown browser corpus.
- `renders a Markdown image, including a self-contained base64 data URI (paste-to-embed path)` → Markdown browser corpus.

#### `src/documents/markdown/pmMarkdownCorpus.test.ts` — 1 deleted cases

- `does not silently fall back for ordinary project docs` → Markdown browser corpus.

#### `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` — 5 deleted cases

- `keeps a bounded toolbar in a fixed hero above document scrolling` → Existing table, source & inspector journeys.
- `shows table controls inside the same top toolbar when tableContext is set` → Existing table, source & inspector journeys.
- `never renders a separate 'Table controls' toolbar landmark, with or without table context` → Existing table, source & inspector journeys.
- `dispatches Row/Column/Align commands from the top toolbar through the shared editor view` → Existing table, source & inspector journeys.
- `reveals table source through the existing onJumpToRange path (same as outline/issues jumps)` → Existing table, source & inspector journeys.

#### `src/documents/txt/CodeMirrorSourceEditor.test.tsx` — 4 deleted cases

- `backs Markdown source with a CodeMirror surface and a source gutter` → Markdown browser corpus + settings + HTML Find.
- `routes Markdown source Mod-Z through document-core history without corrupting replacements` → Markdown browser corpus + settings + HTML Find.
- `reflects a disabled spellcheck setting on the plain-text source surface` → Markdown browser corpus + settings + HTML Find.
- `treats HTML source as a code surface with gutter affordances` → Markdown browser corpus + settings + HTML Find.

#### `src/settings/SettingsPanel.test.tsx` — 4 deleted cases

- `opens on About and groups app tools before preferences` → Existing settings & platform association journeys.
- `shows compact file associations as its own native app section` → Existing settings & platform association journeys.
- `shows the same dedicated section on Windows without macOS-only controls` → Existing settings & platform association journeys.
- `applies one theme to shell and documents, with finite accent colors` → Existing settings & platform association journeys.

#### `src/app/DocActionBar.test.tsx` — 2 deleted cases

- `keeps one Editor | Source switch in the same place in both modes` → Existing text save + Markdown source journeys.
- `shows Saved when clean and a Save button when edited` → Existing text save + Markdown source journeys.

#### `src/app/App.test.tsx` — 5 deleted cases

- `rounds the document region corner via a masked CSS overlay, not a border-radius clip or seal element` → Existing document routes, tab stress & close journeys.
- `creates a new untitled text document` → Existing document routes, tab stress & close journeys.
- `keep-alive: a warm tab is not remounted when you switch back to it` → Existing document routes, tab stress & close journeys.
- `Close all closes every open tab, not just one` → Existing document routes, tab stress & close journeys.
- `closing multiple sidebar tabs in sequence does not reuse a stale open-doc list` → Existing document routes, tab stress & close journeys.

#### `src/documents/markdown/blockEditing/ProtectedBlockHost.test.tsx` — 3 deleted cases

- `renders the table editor for kind=table` → Protected Markdown browser authoring.
- `renders the code editor for kind=code-raw-fallback` → Protected Markdown browser authoring.
- `renders the math editor for kind=math` → Protected Markdown browser authoring.

#### `src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.test.tsx` — 2 deleted cases

- `renders language + content fields` → Protected Markdown browser authoring.
- `updates the content` → Protected Markdown browser authoring.

#### `src/documents/markdown/blockEditing/math/MarkdownMathBlockEditor.test.tsx` — 2 deleted cases

- `renders the math editor` → Protected Markdown browser authoring.
- `updates the math value only on Done` → Protected Markdown browser authoring.

#### `src/documents/markdown/blockEditing/mermaid/MarkdownMermaidEditor.test.tsx` — 2 deleted cases

- `renders the mermaid editor` → Protected Markdown browser authoring.
- `updates the diagram content only on Done` → Protected Markdown browser authoring.

#### `src/documents/markdown/Math.test.tsx` — 1 deleted cases

- `renders TeX through KaTeX` → Markdown browser corpus.

#### `src/documents/markdown/MarkdownEditor.behavior.test.tsx` — 3 deleted cases

- `preserves trailing blank lines when editing plain prose` → Markdown browser corpus.
- `leaves Ctrl/Cmd+S to the shell instead of issuing a second editor save` → Markdown browser corpus.
- `undoes a Hybrid core edit with Ctrl+Z` → Markdown browser corpus.

#### `src/documents/markdown/tables/MarkdownTableControls.test.tsx` — 4 deleted cases

- `renders no separate 'Table controls' toolbar landmark — it is a fragment inside the top toolbar` → Existing table browser authoring.
- `dispatches insert-below and delete-row through the Row dropdown, using the shared editor view` → Existing table browser authoring.
- `dispatches insert-after and delete-column through the Column dropdown, using the shared editor view` → Existing table browser authoring.
- `dispatches alignment through the Align dropdown, using the shared editor view` → Existing table browser authoring.

#### `src/documents/html/HtmlSafeBlockEditor.test.tsx` — 9 deleted cases

- `keeps a handle cancel() at zero source callbacks` → HTML browser authoring.
- `handle done() performs one registry-owned callback` → HTML browser authoring.
- `carries a handle block-type rename to the draft snapshot` → HTML browser authoring.
- `edits authored target in-frame without same-tag descendants` → HTML browser authoring.
- `renames outer target while preserving flow, selection, and editor history` → HTML browser authoring.
- `done() commits once and closes like the Done button` → HTML browser authoring.
- `cancel() discards without committing and closes like Cancel` → HTML browser authoring.
- `changeBlockType() renames the draft like the top-toolbar block-type select` → HTML browser authoring.
- `updates visible heading scale during a draft-only rename` → HTML browser authoring.

#### `src/documents/html/HtmlDocument.test.tsx` — 7 deleted cases

- `opens a source-validated editor without parent geometry placement` → HTML browser authoring + existing HTML source/Find.
- `keeps editor placement independent from parent viewport geometry` → HTML browser authoring + existing HTML source/Find.
- `is closed by default and opens an editable source editor for the entry page` → HTML browser authoring + existing HTML source/Find.
- `editing the drawer routes to onChange for the entry page` → HTML browser authoring + existing HTML source/Find.
- `Reload re-reads from disk and remounts the interactive preview` → HTML browser authoring + existing HTML source/Find.
- `rebuilds the interactive preview after a structural edit — without any save` → HTML browser authoring + existing HTML source/Find.
- `leaves the inline editor closed after both undo and redo (symmetric selection state)` → HTML browser authoring + existing HTML source/Find.

#### `src/documents/html/HtmlBlockEditToolbar.test.tsx` — 3 deleted cases

- `renders block-shape controls for an ordinary block` → HTML browser authoring.
- `renames the block through the handle via the block-type select` → HTML browser authoring.
- `reflects the draft targetTag in the block-type select` → HTML browser authoring.

#### `src/documents/html/HtmlRichEditToolbar.test.tsx` — 2 deleted cases

- `renders a toolbar with mark and session controls` → HTML browser authoring.
- `routes Done and Cancel through the editor handle` → HTML browser authoring.

#### `src/documents/html/HtmlViewer.test.tsx` — 1 deleted cases

- `publishes user double-click edit requests without geometry intents` → HTML browser authoring.

## Additional E2E replacements — 10 cases

Current cumulative removal: **186 cases** (133 browser-E2E replacements, 40 integration replacements & 13 duplicate oracle cases); net isolated-case reduction: **184**. Expanded tranche now removes 154 cases across 29 files. Thousands-scale goal remains active.

16-document browser corpus passes in `reduction-corpus-r7.log`, including exact nested/multiple highlight DOM, definition lists & abbreviation tooltips, real typing, undo/redo, save & reload. These stronger checks exposed nested-highlight parser corruption that isolated round-trip tests missed; parser now pairs delimiters across inline nodes. Typecheck passes after repair. Full-suite HTML preview remains under investigation; attempted cold-pane display-lock change was disproved & reverted.

- `src/documents/markdown/markdownHighlight.test.ts` — `parses highlighted text into a mark node` → Markdown document corpus: highlight-nested-multiple.
- `src/documents/markdown/markdownHighlight.test.ts` — `round-trips highlighted text through the hybrid editor` → Markdown document corpus: highlight-nested-multiple.
- `src/documents/markdown/markdownHighlight.test.ts` — `preserves nested strong inside highlight` → Markdown document corpus: highlight-nested-multiple.
- `src/documents/markdown/markdownHighlight.test.ts` — `round-trips multiple highlights in one paragraph` → Markdown document corpus: highlight-nested-multiple.
- `src/documents/markdown/defListAbbr.test.ts` — `parses a Pandoc-style definition list` → Markdown document corpus: definition-lists & abbreviations.
- `src/documents/markdown/defListAbbr.test.ts` — `parses multiple definition items` → Markdown document corpus: definition-lists & abbreviations.
- `src/documents/markdown/defListAbbr.test.ts` — `round-trips a definition list through the hybrid editor` → Markdown document corpus: definition-lists & abbreviations.
- `src/documents/markdown/defListAbbr.test.ts` — `parses an abbreviation definition` → Markdown document corpus: definition-lists & abbreviations.
- `src/documents/markdown/defListAbbr.test.ts` — `expands abbreviations in following text` → Markdown document corpus: definition-lists & abbreviations.
- `src/documents/markdown/defListAbbr.test.ts` — `round-trips abbreviation definitions` → Markdown document corpus: definition-lists & abbreviations.

### HTML browser regression resolved

`reduction-browser-remount-full.log` passes full compiled hidden-browser suite with runtime issue receipt empty. Parent srcdoc bytes advanced while child stayed on boot HTML or returned unpainted content after stress/source transitions. Interactive iframe now receives a new browsing context for a changed applied document, keyed by memoized source checksum plus explicit reload nonce; tab switches keep existing key. Physical child layout is part of readiness. Display-lock & default-context hypotheses were tested without resolving full failure; experimental display-lock change was reverted. Source-position regression from highlight repair was corrected; focused positioned-text checks pass. Broader Vitest rerun is pending.

## Wiki-link & citation replacement — 9 cases

`reduction-corpus-r8.log` passes 18 document fixtures. Wiki-link hrefs (file, hash & anchor-only), citation atoms & exact untouched syntax survive real edits, shared history, save & reload. Cumulative deletions: **195**; browser-E2E replacements: **142**; expanded tranche: **163 across 31 files**.

- `src/documents/markdown/wikiLink.test.ts` — `parses a simple wiki-link` → Markdown document corpus: wiki-links.
- `src/documents/markdown/wikiLink.test.ts` — `parses a wiki-link with hash` → Markdown document corpus: wiki-links.
- `src/documents/markdown/wikiLink.test.ts` — `parses a wiki-link with display` → Markdown document corpus: wiki-links.
- `src/documents/markdown/wikiLink.test.ts` — `round-trips a wiki-link through the hybrid editor` → Markdown document corpus: wiki-links.
- `src/documents/markdown/wikiLink.test.ts` — `round-trips an anchor-only wiki-link` → Markdown document corpus: wiki-links.
- `src/documents/markdown/citations.test.ts` — `parses a simple citation` → Markdown document corpus: citations.
- `src/documents/markdown/citations.test.ts` — `parses a citation with a locator` → Markdown document corpus: citations.
- `src/documents/markdown/citations.test.ts` — `round-trips a citation through the hybrid editor` → Markdown document corpus: citations.
- `src/documents/markdown/citations.test.ts` — `round-trips a bibliography marker` → Markdown document corpus: citations.

### Current verified checkpoint

Cumulative deleted cases: **195**, comprising **142 replaced by browser E2E**, **40 replaced by 2 core integration tests** & **13 duplicate deterministic cases subsumed by randomized oracle**. Net isolated-case reduction: **193**. Expanded deletion journal contains 163 exact names across 31 files; all removed names are absent. `reduction-expanded-r3-results.json`: **276 files, 2,252 cases, all pass**. `reduction-browser-remount-final.log`: full hidden-browser suite passes with 18-document corpus & empty runtime issue receipt. Production build, typecheck, fonts, DOCX fidelity, format graph & Mac association checks pass; production dist contains no QA disk/readback/corpus hooks. This is a verified checkpoint within ongoing thousands-scale reduction.

## Native pointer commands — 4 further replacements

`reduction-commands-r1.log` passes nine real pointer command journeys with browser-selected text, exact changed/undo/redo disk bytes, rendered output & reload. Native code double-click/edit is covered by `reduction-corpus-r8.log`. Cumulative deletions: **199**; browser-E2E replacements: **146**; expanded tranche: **167 across 32 files**. Keyboard activation expansion remains unaccepted until selected-text persistence passes.

- `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` — `formats selection captured on toolbar press instead of stale render-time selection` → Markdown command persistence: native selection + nine pointer commands.
- `src/documents/markdown/MarkdownEditor.test.tsx` — `keeps ordinary fenced code on the native surface when double-clicked` → Markdown document corpus: native-code double-click/edit/history/save/reload.
- `src/documents/toolbarPrimitives.test.tsx` — `runs onRun once on pointer mousedown, without stealing the editor selection` → Markdown command persistence: real pointer press + exact once source/history/save/reload.
- `src/documents/toolbarPrimitives.test.tsx` — `does not double-fire when a real pointer press follows mousedown with a click` → Markdown command persistence: real pointer press + exact once source/history/save/reload.

## Native command selection & keyboard checkpoint

20 compiled-app command journeys pass (`reduction-commands-r11.log`): pointer formatting, actual Enter/Space activation, backward selection, six heading levels & block movement; each checks rendered output, exact source, undo/redo, save & reload. Inline commands also assert complete visible selection after formatting, undo & redo. These workflows exposed & fixed stale DOM/ProseMirror selection, delimiter offsets & history selection mapping.

Four additional overlapping declarations removed:

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/toolbarPrimitives.test.tsx` | runs onRun exactly once for Enter activation | Markdown command persistence: real Enter/Space activation & heading dropdown pointer command, exact source/undo/redo/save/reload |
| `src/documents/toolbarPrimitives.test.tsx` | runs onRun exactly once for Space activation | Markdown command persistence: real Enter/Space activation & heading dropdown pointer command, exact source/undo/redo/save/reload |
| `src/documents/toolbarPrimitives.test.tsx` | opens exactly once on pointer mousedown followed by the pointer click | Markdown command persistence: real Enter/Space activation & heading dropdown pointer command, exact source/undo/redo/save/reload |
| `src/documents/toolbarPrimitives.test.tsx` | runs onRun exactly once on pointer mousedown followed by the pointer click | Markdown command persistence: real Enter/Space activation & heading dropdown pointer command, exact source/undo/redo/save/reload |

Cumulative: **203 deleted**; **150 replaced by browser E2E**, **40 by two core integration tests**, **13 by existing randomized oracle**. Current tranche: 171 deletions across 32 files. Net isolated-case reduction: 201. Requested thousands-scale reduction remains active; upload decision remains **NO-GO**.

## Selection bridge replacement

Four weak nonzero-offset/hint assertions replaced by real selected-word command, undo/redo & persistence outcomes (`reduction-commands-r11.log`).

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/markdown/projection/pmSelectionBridge.test.ts` | maps a PM position inside the only block to its source range | Markdown command persistence: forward/backward DOM selection, exact selected-word formatting & undo/redo selection through source mapping |
| `src/documents/markdown/projection/pmSelectionBridge.test.ts` | maps to blockId from the v2 attrs | Markdown command persistence: forward/backward DOM selection, exact selected-word formatting & undo/redo selection through source mapping |
| `src/documents/markdown/projection/pmSelectionBridge.test.ts` | returns a position inside the matched block | Markdown command persistence: forward/backward DOM selection, exact selected-word formatting & undo/redo selection through source mapping |
| `src/documents/markdown/projection/pmSelectionBridge.test.ts` | posts a hint and consumes it on the core | Markdown command persistence: forward/backward DOM selection, exact selected-word formatting & undo/redo selection through source mapping |

Cumulative: **207 deleted / 154 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: 175 declarations across 33 files; two integration cases added.

## Native delimiter & keyboard replacement

Real native typing/history/save/reload verifies list markers, underscore emphasis, literal delimiter neighbors & unchanged syntax (`reduction-corpus-r9.log`, `reduction-corpus-trivia-r2.log`). Real Alt+Arrow movement passes both directions (`reduction-commands-r13.log`). Ten additional deletions:

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | keeps a `*` bullet marker after editing the item text | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | keeps a `+` bullet marker after editing the item text | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | keeps a `)` ordered delimiter after editing the item text | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | keeps `_em_` using underscores after editing the text | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | keeps `__strong__` using underscores after editing the text | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | regression: a bare underscore in ordinary text does not flip a sibling *italic* span | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | regression: a bare asterisk in ordinary text does not flip a sibling _em_ span | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | regression: snake_case identifiers around an *em* span keep the em span's own `*` | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/pmMarkdownSerialize.test.ts` | leaves an untouched block byte-identical (existing canPreservePmRaw behavior) | Markdown document corpus: native list/delimiter typing, exact source/undo/redo/save/reload; reduction-corpus-r9.log & reduction-corpus-trivia-r2.log |
| `src/documents/markdown/MarkdownEditor.behavior.test.tsx` | moves the caret's block down with Alt+ArrowDown and up with Alt+ArrowUp | Markdown command persistence: real Alt+ArrowDown/ArrowUp, exact source/undo/redo/save/reload; reduction-commands-r13.log |

Cumulative: **217 deleted / 164 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: 185 declarations across 34 files; two integration cases added.

## Table operations & document edges

15 table journeys pass (`reduction-tables-r2.log`): row/column edits, alignment, delete, Tab-created row, minimum dimensions & actual 200-row/50-column maximum tables. Changed workflows verify exact rendered cells, unchanged neighboring bytes, single undo/redo & save/reload; boundary workflows verify disabled reason, no mutation & reload. Enter/leave table context is exercised. First/last block edge workflows pass (`reduction-commands-edges-r1.log`); their no-change receipts omit undo/redo.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | shows the table dimensions and exposes stable accessible names for each dropdown/button | Markdown table app journeys: real cell selection, row/column/alignment/delete commands, single undo/redo, exact neighbor source/save/reload & min/max limits; reduction-tables-r2.log |
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | disables delete-row/delete-column at minimum dimensions, with a contextual title but a stable item label | Markdown table app journeys: real cell selection, row/column/alignment/delete commands, single undo/redo, exact neighbor source/save/reload & min/max limits; reduction-tables-r2.log |
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | disables insert-row/insert-column at maximum dimensions (via a synthetic context — no need to build a 200-row table) | Markdown table app journeys: real cell selection, row/column/alignment/delete commands, single undo/redo, exact neighbor source/save/reload & min/max limits; reduction-tables-r2.log |
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | keeps Delete table available under More, and dispatches it through the shared editor view | Markdown table app journeys: real cell selection, row/column/alignment/delete commands, single undo/redo, exact neighbor source/save/reload & min/max limits; reduction-tables-r2.log |
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | stamps structural commands with a table-structural intent (one action, one history entry) | Markdown table app journeys: real cell selection, row/column/alignment/delete commands, single undo/redo, exact neighbor source/save/reload & min/max limits; reduction-tables-r2.log |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | formatting controls do not steal the editor selection on mousedown | Markdown table/command app journeys: enter/leave cell context, real selected-cell commands & boundary controls; reduction-tables-r2.log, reduction-commands-r11.log, reduction-commands-edges-r1.log |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | moves the caret's block up/down via the toolbar buttons, disabling at the document edges | Markdown table/command app journeys: enter/leave cell context, real selected-cell commands & boundary controls; reduction-tables-r2.log, reduction-commands-r11.log, reduction-commands-edges-r1.log |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | has no table controls outside table context | Markdown table/command app journeys: enter/leave cell context, real selected-cell commands & boundary controls; reduction-tables-r2.log, reduction-commands-r11.log, reduction-commands-edges-r1.log |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | keeps Delete table available under More, dispatched through the shared editor view | Markdown table/command app journeys: enter/leave cell context, real selected-cell commands & boundary controls; reduction-tables-r2.log, reduction-commands-r11.log, reduction-commands-edges-r1.log |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | reflects row/column limit disabled states with stable labels and contextual titles | Markdown table/command app journeys: enter/leave cell context, real selected-cell commands & boundary controls; reduction-tables-r2.log, reduction-commands-r11.log, reduction-commands-edges-r1.log |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | moving outside the table (tableContext becomes null) removes the contextual controls | Markdown table/command app journeys: enter/leave cell context, real selected-cell commands & boundary controls; reduction-tables-r2.log, reduction-commands-r11.log, reduction-commands-edges-r1.log |
| `src/documents/markdown/properties/MarkdownWorkspacePanel.test.tsx` | does not steal the table cell's selection when opening the toolbar (mousedown preventDefault, same as every other TBtn) | Markdown table/command app journeys: enter/leave cell context, real selected-cell commands & boundary controls; reduction-tables-r2.log, reduction-commands-r11.log, reduction-commands-edges-r1.log |
| `src/documents/markdown/MarkdownEditor.behavior.test.tsx` | does not move the first block up or the last block down | Markdown command app edge journeys: disabled first/last block controls & real Alt+Arrow no-change/save/reload; reduction-commands-edges-r1.log |

Cumulative: **230 deleted / 177 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: 198 declarations across 34 files; two integration cases added.

## Native keyboard menu & source-range replacement

Actual Enter/Space Row-menu actions pass through single undo/redo/save/reload (`reduction-tables-keyboard-r6.log`). Exact native source selection passes (`reduction-tables-source-r1.log`). Native Space generates real detail-zero click used by shared activation handler, replacing equivalent simulated-click assertions.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | reveals the exact projected source range through onRevealSource | Markdown table app journeys: exact native source selection & real keyboard Row activation; reduction-tables-source-r1.log / reduction-tables-keyboard-r6.log |
| `src/documents/markdown/tables/MarkdownTableControls.test.tsx` | opens the Row dropdown through detail-0 keyboard/programmatic/native activation | Markdown table app journeys: exact native source selection & real keyboard Row activation; reduction-tables-source-r1.log / reduction-tables-keyboard-r6.log |
| `src/documents/toolbarPrimitives.test.tsx` | runs onRun exactly once for a synthetic/native click dispatched by assistive tech | Real Enter/Space command & table-menu activation, exact source/single undo/redo/save/reload; reduction-commands-r11.log / reduction-tables-keyboard-r6.log |
| `src/documents/toolbarPrimitives.test.tsx` | opens on a detail-0 keyboard/programmatic/native click | Real Enter/Space command & table-menu activation, exact source/single undo/redo/save/reload; reduction-commands-r11.log / reduction-tables-keyboard-r6.log |
| `src/documents/toolbarPrimitives.test.tsx` | runs onRun exactly once on a detail-0 keyboard/programmatic/native click | Real Enter/Space command & table-menu activation, exact source/single undo/redo/save/reload; reduction-commands-r11.log / reduction-tables-keyboard-r6.log |

E2E found live/saved GFM header mismatch when inserting above first row. Row commands now normalize first row to header cells & subsequent rows to ordinary cells in same transaction; table workflows assert both cell text & header structure before/after history/reload. Keyboard workflow explicitly starts in header & returns document focus before browser history commands. Focused table/core editor checks & typecheck pass (`reduction-table-header-tests.log`, `reduction-table-header-typecheck.log`).

Cumulative: **235 deleted / 182 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: 203 declarations across 34 files; two integration cases added.

## Source-map lifecycle replacement — 58 deleted cases

Compiled-app E2E drives native source selection, partial edits, paragraph splits/joins, lists, quotes, tables, protected HTML/code/math, YAML, setext, headings & definitions. Each fixture checks full source-map equivalence with fresh parsing, unique/unaffected IDs, undo/redo, exact saved bytes & reload. Paragraph split additionally checks every outside node ID; hidden list headings assert exact `alpha`, `beta-1`, `gamma` slugs.

Evidence: `.cache/qa-functional/source-map-structural-full-r5.log` (57 fixtures) & `source-map-hidden-heading.log` (one fixture), both pass without runtime errors. Source-map assertions exposed & repaired two real defects: heading typing approximated document-wide slugs; definition-bearing typing lost resolved footnote semantics. Unproven heading updates & definition-bearing documents now use full parsing. 125 focused algorithm/performance checks passed after fixes.

Native input notes: setup/edits cross 750 ms history coalescing window; trailing-newline payloads use temporary typed character plus Backspace; document-end leading newlines use real Enter events. Exact expected source is never weakened. QA observation is read-only, build-gated & absent from production output.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter mid-paragraph | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | soft break mid-paragraph | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter at paragraph end | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter at paragraph start | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | newline paste | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | join paragraph lines | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside a heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter after a heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | join heading and paragraph | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside a list item | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | new list item | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | split a list | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside an ordered list | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside a blockquote | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | break out of a blockquote | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside a table row | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | new table row | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside a fence | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | open an unclosed fence | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | break a closing fence | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside an HTML block | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | unclose an HTML comment | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | open an HTML comment | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | open a pre block | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside math | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | open math block | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter inside frontmatter | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | break frontmatter | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | setext underline | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | setext underline after text | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter in setext text | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | definition term split | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | new definition detail | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | detail merges backwards | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | duplicate heading slug | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | remove duplicate heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | indented code | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | lazy continuation | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter at document start | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter at document end | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | delete across blocks | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | keeps IDs for every block outside a paragraph split | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | split before a duplicate | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | new duplicate heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | remove a duplicate | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | list heading removed | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | new heading after a list heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | rename into a list heading's slug | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | split long heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | split spaced heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | join into heading | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | counts headings hidden inside list items when a new heading collides | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter near a reference uses an exact path | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | Enter in another paragraph uses an exact path | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | split a definition uses an exact path | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | new definition uses an exact path | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | new footnote definition uses an exact path | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |
| `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` | keeps the historical single-block path for typing | Source-map lifecycle: native edit → full-map/identity oracle → undo/redo → save → reload; full-r5 / hidden-heading receipts |

Cumulative: **293 deleted / 240 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **261 deleted cases across 35 files**, comprising 206 individually declared cases & 55 parameterized cases; two whole-document integration cases added. Net isolated-case reduction: **291** including initial tranche.

Remaining 40 seeded source-map property cases are unconverted algorithm coverage, not permanent retention: they exercise 1,600 random chained/single edits. Their oracle now compares every heading slug, resolved semantic key & nested node, removing old approximation exceptions. No new isolated cases were added.

Post-deletion verification: **2,154/2,154 cases passed** (`.cache/qa-functional/reduction-expanded-r6-results.json`); typecheck, production build, regression guards & changed-file static checks pass. Remaining 40 seeded source-map cases now pass strict full-map equality across 1,600 edits (`source-map-strict-oracle.log`). Full integrated browser verification passed (`reduction-browser-source-map-full.log`), including all 58 source-map fixtures plus PDF, HTML, corpus, commands, tables, tabs & settings; runtime issues are empty.

## HTML authored-byte corpus replacement — 2 deleted cases

Three compiled-app workflows pass: ordinary text edit/rename, uppercase authored-tag edit/rename & nested-inline rename without regenerating authored inner bytes. Each drives real iframe editing, Cancel/Done, native block-type selection, exact saved source, undo/redo & reload. Entire head, attributes, quote style, untouched neighbor & table remain byte-exact. Evidence: `.cache/qa-functional/html-authoring-corpus-r1.log` (all three pass without runtime errors).

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/htmlOperationPlanner.test.ts` | renames p to h2 preserving attributes, quote style and inner bytes | HTML authored-byte corpus: uppercase/nested-inline rename → exact source → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | renames an uppercase-authored tag using the actual source bytes | HTML authored-byte corpus: uppercase/nested-inline rename → exact source → undo/redo → save/reload |

Cumulative: **295 deleted / 242 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **263 deleted cases across 36 files** (208 individually declared cases & 55 parameterized cases); two integration cases added. Net isolated-case reduction: **293**. Planner suite passes **69/69** after deletions (`html-corpus-after-deletion.log`); prior full remaining-suite checkpoint passes 2,154/2,154 & full browser suite passes with empty runtime issues.

## HTML structural lifecycle replacement — 18 deleted cases

21 compiled-app HTML workflows pass, including 18 structural fixtures. Native commands verify complete rendered table/list topology, exact authored bytes, unaffected neighbors, single undo, redo, save, reload & restoration. Evidence: `.cache/qa-functional/html-structural-topology-full.log`.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/htmlOperationPlanner.test.ts` | wrap inserts two zero-width tags and leaves interior untouched | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | unwrap removes container tags preserving interior | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | deleteNode removes exactly the element | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | deleteNode succeeds when the element has whitespace siblings | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | moves a block up before its previous sibling | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | moves a block down after its next sibling | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | moves the first block up over whitespace, past the second | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | inserts an item after the anchor | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | deletes the anchor item only | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | insertRow after the anchor matches the column count | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | insertColumn adds one cell to every row (multi-patch) | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | deleteColumn removes one cell from every row | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | insertColumn leaves a nested table's rows untouched | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | deleteColumn leaves a nested table's rows untouched | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | deleteRow removes the anchor row only | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | inserts a column at the correct grid column when the first row has a colspan cell | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | deletes a column at the correct grid column when the first row has a colspan cell | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | carries rowspan occupancy so later rows' column mapping is not shifted | HTML structural lifecycle: rendered topology → exact bytes → undo/redo → save/reload |

Cumulative: **313 deleted / 260 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **281 deleted cases across 36 files** (226 individually declared & 55 parameterized cases); two integration cases added. Net isolated-case reduction: **311**. Remaining suite passes **2,134/2,134** (`reduction-expanded-r7-results.json`); focused planner suite passes **51/51** (`html-structural-after-deletion.log`).

## HTML contextual-control replacement — 7 deleted cases

Browser lifecycle asserts correct Row/Column/Item controls for actual selected elements, Properties availability & resulting document edits. List/table focused receipts pass (`html-contextual-list.log`, `html-contextual-table.log`); move-up/down lifecycle passes in `html-structural-topology-full.log`.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/HtmlBlockEditToolbar.test.tsx` | routes move up/down through the rich-op callback | Contextual native structural command → complete rendered topology → exact bytes/history/save/reload |
| `src/documents/html/HtmlBlockEditToolbar.test.tsx` | renders table structural actions plus Properties for table cells | Contextual native structural command → complete rendered topology → exact bytes/history/save/reload |
| `src/documents/html/HtmlBlockEditToolbar.test.tsx` | renders list structural actions plus Properties for list items | Contextual native structural command → complete rendered topology → exact bytes/history/save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | resolves the table + row that own a cell | Contextual native structural command → complete rendered topology → exact bytes/history/save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | resolves the list that owns an item | Contextual native structural command → complete rendered topology → exact bytes/history/save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | plans a column insertion from a cell anchor through the context | Contextual native structural command → complete rendered topology → exact bytes/history/save/reload |
| `src/documents/html/htmlOperationPlanner.test.ts` | plans an item insertion from a list surface | Contextual native structural command → complete rendered topology → exact bytes/history/save/reload |

Cumulative: **320 deleted / 267 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **288 deleted cases across 36 files** (233 individually declared & 55 parameterized cases). Two integration cases added; net isolated-case reduction **318**.

## HTML insertion & draft lifecycle replacement — 8 deleted cases

Seven sibling-insertion workflows pass for paragraph, heading, list, quote, code, divider & table (`html-sibling-insert-r1.log`). Draft-before-column workflows verify native typing, structural commit, both independent undo/redo steps, exact saved bytes, reload & restoration for plain, block-containing & header cells (`html-draft-table-r2.log`, `html-draft-cells-r3.log` first two fixtures, `html-draft-header-r4.log`). Header fixture follows existing selected-cell tag inheritance for inserted column; its initial expected TD assumption was corrected after inspecting this contract.

E2E found plain cell edits added an unwanted paragraph wrapper. Inline-authored TD/TH now use inline schema; block-containing cells retain block schema. No new isolated tests added. Focused editor/document/toolbar suite passed 97/97 before deletions; typecheck passed.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/HtmlBlockEditToolbar.test.tsx` | routes the + Insert menu's block types through the rich-op callback | Seven native HTML sibling insertions: exact source/render/history/save/reload; html-sibling-insert-r1.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | insertSibling adds an empty table (block inserter) | Native table/divider insertion: exact source/render/history/save/reload; html-sibling-insert-r1.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | insertSibling adds a divider as a self-closing hr, not a paired tag | Native table/divider insertion: exact source/render/history/save/reload; html-sibling-insert-r1.log |
| `src/documents/html/HtmlDocument.test.tsx` | commits a contextual table-column insertion as its own transaction | Native HTML structural lifecycle & edited-cell draft/history/save/reload; html-structural-topology-full.log / html-draft-table-r2.log |
| `src/documents/html/HtmlDocument.test.tsx` | deletes the selected block through the rich-op path (single atomic commit) | Native HTML structural lifecycle & edited-cell draft/history/save/reload; html-structural-topology-full.log / html-draft-table-r2.log |
| `src/documents/html/HtmlDocument.test.tsx` | keeps an edited cell's text when a structural op commits the draft first | Native HTML structural lifecycle & edited-cell draft/history/save/reload; html-structural-topology-full.log / html-draft-table-r2.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | commits a top-toolbar block rename as one atomic source transaction | Native HTML authoring Cancel/rename, exact source/history/save/reload; html-authoring-corpus-r1.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | closes the session from the top-toolbar Cancel with zero source writes | Native HTML authoring Cancel/rename, exact source/history/save/reload; html-authoring-corpus-r1.log |

Cumulative: **328 deleted / 275 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **296 deleted cases across 37 files** (241 individually declared & 55 parameterized cases). Two integration cases added; net isolated-case reduction **326**. Full remaining-suite & expanded HTML browser verification are running.

Post-deletion checkpoint: **2,119/2,119 pass** (`reduction-expanded-r8-results.json`); production build, typecheck, regression guards & changed-file static checks pass. Expanded 31-fixture HTML browser run remains in progress (`html-expanded-cell-full.log`).

## HTML native formatting & mutation replacement — 15 deleted cases

Native selected-text workflows cover Bold, Italic, code, strike, underline, four combined text styles, nested authored span & authored link. Seven fixtures passed `html-format-native-r1.log`; link fixture passed `html-format-link-r2.log`. ProseMirror live mark order differs from saved authored wrapper order, so assertions separately pin both representations without relaxing exact bytes. Comment/attribute/shell preservation through native typing, Cancel, rename, undo/redo & save/reload passes `html-comment-rename-r1.log`. Full expanded structural/draft checkpoint passes all 31 fixtures (`html-expanded-cell-full.log`).

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/HtmlRichEditToolbar.test.tsx` | routes font, size, text color, and highlight through the editor handle | Native HTML text style workflow: computed/live style, exact source/history/save/reload; html-format-native-r1.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | toggleMark() wraps the selected text like the top-toolbar Bold button | Native HTML formatting workflows: selected text, live marks/styles, exact source/history/save/reload; html-format-native-r1.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | toggleMark() exposes existing underline support through rich editing | Native HTML formatting workflows: selected text, live marks/styles, exact source/history/save/reload; html-format-native-r1.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | applies font, size, text color, and highlight to selected text | Native HTML formatting workflows: selected text, live marks/styles, exact source/history/save/reload; html-format-native-r1.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | commits a top-toolbar bold toggle as one atomic source transaction | Native HTML formatting workflows: whole/nested selections, live marks/styles, authored wrappers, exact source/history/save/reload; html-format-native-r1.log / html-format-link-r2.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | commits font, size, text color, and highlight as one atomic source transaction | Native HTML formatting workflows: whole/nested selections, live marks/styles, authored wrappers, exact source/history/save/reload; html-format-native-r1.log / html-format-link-r2.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | preserves authored inline wrapper bytes when top-toolbar Bold targets nested text | Native HTML formatting workflows: whole/nested selections, live marks/styles, authored wrappers, exact source/history/save/reload; html-format-native-r1.log / html-format-link-r2.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | keeps authored link bytes when real ProseMirror Bold targets its text | Native HTML formatting workflows: whole/nested selections, live marks/styles, authored wrappers, exact source/history/save/reload; html-format-native-r1.log / html-format-link-r2.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | keeps an authored span wrapper when visual output adds bold below it | Native nested span/link formatting: preserved wrappers & exact bytes/history/save/reload; html-format-native-r1.log / html-format-link-r2.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | keeps an authored link opening tag when visual output adds nested strong | Native nested span/link formatting: preserved wrappers & exact bytes/history/save/reload; html-format-native-r1.log / html-format-link-r2.log |
| `src/documents/html/htmlMutationEngine.test.ts` | renames a block with two disjoint patches preserving attributes (fidelity objective) | Native HTML authoring/comment/structural workflows: preserved shell/attributes/comments, multi-row insertion, exact history/save/reload; html-comment-rename-r1.log / html-expanded-cell-full.log |
| `src/documents/html/htmlMutationEngine.test.ts` | keeps neighbouring bytes identical across a multi-patch commit | Native HTML authoring/comment/structural workflows: preserved shell/attributes/comments, multi-row insertion, exact history/save/reload; html-comment-rename-r1.log / html-expanded-cell-full.log |
| `src/documents/html/htmlMutationEngine.test.ts` | applies disjoint insertions high-to-low so pre-edit offsets stay stable | Native HTML authoring/comment/structural workflows: preserved shell/attributes/comments, multi-row insertion, exact history/save/reload; html-comment-rename-r1.log / html-expanded-cell-full.log |
| `src/documents/html/htmlMutationEngine.test.ts` | undo restores the exact pre-transaction source; redo reproduces the commit | Native HTML authoring/comment/structural workflows: preserved shell/attributes/comments, multi-row insertion, exact history/save/reload; html-comment-rename-r1.log / html-expanded-cell-full.log |
| `src/documents/html/htmlMutationEngine.test.ts` | preserves the head and shell bytes exactly | Native HTML authoring/comment/structural workflows: preserved shell/attributes/comments, multi-row insertion, exact history/save/reload; html-comment-rename-r1.log / html-expanded-cell-full.log |

Cumulative: **343 deleted / 290 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **311 deleted cases across 38 files** (256 individually declared & 55 parameterized cases); two integration cases added. Net isolated-case reduction **341**. Full post-deletion verification follows.

Post-deletion verification: **2,104/2,104 pass** (`reduction-expanded-r9-results.json`); 114 focused HTML cases pass (`html-format-after-deletion-r2.log`), named guards & changed-file static checks pass. Integrated browser verification with 40 HTML fixtures is running (`reduction-browser-html-format-full.log`). Initial focused run found an empty describe left by deletion; removed empty wrapper before passing rerun.

Integrated browser checkpoint passes (`reduction-browser-html-format-full.log`, status `ok`), including all 40 HTML fixtures, 58 source-map fixtures, corpus, commands, tables, tabs, settings & existing PDF/format checks. Runtime issues are empty. Property workflows added afterward are undergoing focused verification & are not credited to this checkpoint.

## HTML property lifecycle replacement — 8 deleted cases

Five browser workflows pass (`html-property-native-r2.log`): edit existing value via Enter, add attribute, escape quote, remove value attribute & remove boolean attribute. They inspect all authored property fields, rendered values, exact source/history/save/reload. First workflow also rejects empty name without closing, preserves editing through Cancel & native Escape from input/Apply, and proves no disk writes.

Native Apply-button Escape exposed production in-frame overlay missing standalone-only keyboard handling. Both prompt/property overlays now dismiss on Escape before rich-edit session & restore editor focus. No isolated cases added.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/htmlOperationPlanner.test.ts` | inserts a missing attribute into the start tag | Native HTML property lifecycle: authored values/quote escaping/removal, exact bytes/render/history/save/reload; html-property-native-r2.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | escapes a value quote against the chosen attribute quote | Native HTML property lifecycle: authored values/quote escaping/removal, exact bytes/render/history/save/reload; html-property-native-r2.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | removes one authored attribute without changing sibling bytes | Native HTML property lifecycle: authored values/quote escaping/removal, exact bytes/render/history/save/reload; html-property-native-r2.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | requestProperties() opens separate attribute fields and routes setAttribute | Native HTML property lifecycle: real fields/authored values, empty-name rejection, Cancel & native Escape from input/action, exact bytes/history/save/reload; html-property-native-r2.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | shows authored attributes and routes removal through the planner operation seam | Native HTML property lifecycle: real fields/authored values, empty-name rejection, Cancel & native Escape from input/action, exact bytes/history/save/reload; html-property-native-r2.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | Properties rejects an empty name without closing its UI | Native HTML property lifecycle: real fields/authored values, empty-name rejection, Cancel & native Escape from input/action, exact bytes/history/save/reload; html-property-native-r2.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | Properties owns Escape before the rich-edit session | Native HTML property lifecycle: real fields/authored values, empty-name rejection, Cancel & native Escape from input/action, exact bytes/history/save/reload; html-property-native-r2.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | Escape from a Properties action button closes Properties before rich-edit session | Native HTML property lifecycle: real fields/authored values, empty-name rejection, Cancel & native Escape from input/action, exact bytes/history/save/reload; html-property-native-r2.log |

Cumulative: **351 deleted / 298 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **319 deleted cases across 38 files** (264 individually declared & 55 parameterized cases); two integration cases added. Net isolated-case reduction **349**.

## HTML native link/image prompt replacement — 14 deleted cases

Five native workflows pass (`html-prompt-native-r4.log`): selected-text Add link with draft/Done, existing link edit, link removal preserving Strong, rich-toolbar image insertion & block-menu image insertion. They verify prefills, prompt bounds, Cancel, native Escape from input/Apply, exact source/render/history/save/reload; images must actually decode to expected 1×1 pixels after operation, redo & reload.

Native link edit exposed Safe preview reporting navigation-blocking broker URL; target capture now reads original-href marker, then existing source resolution validates authored target. Attribute updates now escape ampersands before quotes, preserving literal character-reference text. Strengthened property `a"b&copy;` round trip passes (`html-property-entity-r3.log`), including exact serialized bytes & decoded attribute value. No new isolated cases added.

| File | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/HtmlRichEditToolbar.test.tsx` | routes mark toggles and link add through the editor handle | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlRichEditToolbar.test.tsx` | renders link controls when the selection landed on an anchor and routes remove/edit | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlRichEditToolbar.test.tsx` | routes image insertion through the editor prompt | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlBlockEditToolbar.test.tsx` | routes the + Insert menu's Image entry through the existing per-block image handle | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | Escape in a prompt closes only the prompt and keeps the edit session | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | requestAddLink() opens the add-link prompt for a selection and Apply wraps it | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | requestEditLink() opens the edit-link prompt prefilled and routes setLink | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | requestInsertImage() opens an empty image prompt and routes imageInsert | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlSafeBlockEditor.test.tsx` | Escape from a prompt action button closes its prompt before rich-edit session | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | anchors the add-link prompt inside the preview instead of behind app chrome | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` | inserts an image through the rich toolbar as one source transaction | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/HtmlDocument.test.tsx` | edits an existing link through the inline anchor the click reported | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | replaces an existing value preserving quote style | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |
| `src/documents/html/htmlOperationPlanner.test.ts` | removeLink unwraps the anchor preserving inner markup | Native HTML link/image prompt lifecycle: original href/prefill, Cancel/input/action Escape, selected link draft/Done, exact bytes/render/history/save/reload, decoded images; html-prompt-native-r4.log |

Cumulative: **365 deleted / 312 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Current tranche: **333 deleted cases across 38 files** (278 individually declared & 55 parameterized cases); two integration cases added. Net isolated-case reduction **363**. Remaining suite & full 50-fixture HTML verification are running.

Post-deletion suite passes **2,082/2,082** (`reduction-expanded-r10-results.json`); typecheck, production build & named guards pass (`html-prompt-final-*.log`). Deletion audit finds no surviving individually declared cases among current 333-case tranche. Full 50-fixture HTML run remains live (`html-properties-prompts-full.log`).

Combined HTML checkpoint passes all **50 fixtures** (`html-properties-prompts-full.log`), covering authoring, structural commands, spans/nested tables, draft sequencing, insertions, formatting, properties, link/image prompts & exact history/save/reload after current fixes. Five new image replacement/property fixtures added afterward are pending focused verification.

## Image authoring replacement — six cases

Five browser workflows passed exact source/render, authored-path prompt, alt/title/data-origin properties, undo/redo, save & reload; runtime gate passed (`html-image-native-r3.log`). Local-path fixture tests unavailable-image preview identity, not native asset loading.

- `src/documents/html/HtmlRichEditToolbar.test.tsx` — renders an image control when the selection landed on an image and routes replace
- `src/documents/html/HtmlSafeBlockEditor.test.tsx` — requestReplaceImage() opens the image prompt prefilled and routes imageReplace
- `src/documents/html/htmlRichEditToolbar.acceptance.test.tsx` — routes image Properties to resolved img bytes, never its containing block
- `src/documents/html/htmlOperationPlanner.test.ts` — targets a resolved image for alt, title, and arbitrary properties without touching its container
- `src/documents/html/htmlOperationPlanner.test.ts` — replaces the src value of an img
- `src/documents/html/htmlOperationPlanner.test.ts` — resolves a unique inline image by its reported src

Fixed authored image identity through preview rewriting & preserved resolved preview images during editing.

Post-deletion verification: full remaining Vitest suite **2,076/2,076 PASS** (`reduction-expanded-r11-results.json`); typecheck, production build, regression guards & deletion audit pass.

Full current HTML authoring corpus: **55/55 PASS**, runtime gate clear (`html-authoring-full-r11.log`). Covers structural edits, table drafts, inline formatting, attributes, links & images with exact source preservation, history & persistence.

## Image viewer outcome replacement

Deleted `src/documents/image/ImageViewerToolbar.test.tsx` — “offers a structured zoom percent selector”. Replacement `qa-image-viewer.mjs` passed (`image-viewer-native-r10.log`): decoded SVG, actual size, native keyboard 150% selection, painted dimensions, zoom out/in & fit without upscaling. Runtime gate passed. Workflow joins default browser QA; no callback mock remains.

## PDF text authoring outcome replacement

Deleted `src/documents/pdf/PdfToolbar.test.tsx` — “exposes pdf.js FreeText size & publishes changes”. Replacement `qa-pdf-authoring.mjs` passes (`pdf-authoring-native-r8.log`): clear/type 24 & 32 point sizes, scaled font & pointer bounds, original-byte-preserving incremental saves, second-save preservation, close/reopen into fresh canvas & new raster pixels at both text locations. Reopened screenshots inspected: `viewright-pdf-authoring-24.png` & `viewright-pdf-authoring-32.png`.

Fixed PDF size field replacing an empty draft with minimum size, which caused typed sizes to concatenate & clamp incorrectly. Fixed browser-QA PDF read boundary returning pristine bytes instead of its persisted mock disk; this is fixture correction, not native backend verification. Workflow joins default browser QA.

PDF checkpoint net root-suite reduction: 371 cases (373 original cases deleted; two integration cases added).

Latest broad source verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r14.log`): 274 test files / 2,074 cases, typecheck, lint (five existing warnings), regression guards, font gate, DOCX fidelity, production build, format graph & source Mac association checks. Installed native acceptance is separate. Final PDF native-input browser rerun passes after label extraction (`pdf-authoring-native-r9.log`); screenshots inspected.

## Native lifecycle & PDF statistics replacement — nine deletions

Receipts: `app-lifecycle-native-r10.log` & `pdf-authoring-native-r10.log`, both PASS. Native New/menu/keyboard, exact draft restoration & active tab, live titles/stats, Markdown save-as/fresh reopen & brokered opens replace eight mocks. Actual PDF rendering excludes text statistics, replacing one additional case.

- `src/app/App.test.tsx` — `opens a file via the brokered dialog and routes it by format`
- `src/app/App.test.tsx` — `creates new Markdown in the rendered editor from the New menu`
- `src/app/App.test.tsx` — `session restore: saved-active untitled buffer is restored as the active tab`
- `src/app/App.test.tsx` — `session restore: restores the typed content of a saved-active untitled buffer from its draft`
- `src/app/App.test.tsx` — `keeps an untitled tab's title live as you type (chrome subscribes, App does not re-render)`
- `src/app/Sidebar.test.tsx` — `offers the New menu with document formats and Open file`
- `src/app/DocActionBar.test.tsx` — `recomputes the word count from the live store value, not a prop`
- `src/app/DocActionBar.test.tsx` — `cycles words, characters and reading time on click`
- `src/app/DocActionBar.test.tsx` — `renders nothing for formats without text statistics`

Cumulative: **382 deletions across 46 original files**; **329 browser-E2E replacements**, **40 integration replacements**, **13 oracle duplicates**. Two integration cases added; **380 net root-suite reduction**. Expanded journal: 350 cases, including 55 parameterized rows.

Post-deletion broad source verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r15.log`): **274 files / 2,065 cases**, typecheck, lint, regression guards, fonts, DOCX fidelity, production build, format graph & source Mac associations. Deletion audit passes: 295 individual declarations + 55 parameterized rows = 350 expanded deletions, zero survivors; initial tranche adds 32. Production output excludes QA Markdown observer markers. Integrated browser run is pending.

Restart extension: native untitled Markdown restoration failed before repair (`markdown-session-probe-r16.log`), then complete lifecycle passed after preserving Markdown format metadata (`markdown-session-fix-r17.log`). Exact source, rendered heading, dirty state, save-as & fresh saved-file reopen pass. Focused runtime/launch tests pass 16 cases & typecheck passes. Integrated browser run `reduction-browser-integrated-r15.log` failed intermittently at block-containing HTML table-cell draft insertion: expected paragraph wrapper was absent in saved bytes. Single-case reproduction passes (`html-block-cell-repro-r16.log`); three-case draft sequence under investigation. Release signoff remains unissued.

Post-repair broad source verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r18.log`), still **2,065 cases**. Full browser rerun r18 exposed an overstrict new readiness assertion comparing later edits against initial fixture; corrected observer to compare currently persisted document topology. This is QA correction, with no weakened saved-byte expectation.

Corrected target-topology readiness passes all three draft-table workflows (`html-draft-topology-r19.log`), including block-containing cells, exact history/save/reload & fixture restoration. Full integrated rerun is active (`reduction-browser-integrated-r20.log`); no integrated acceptance claim yet.

## Save-as consolidation — two deletions

Complete lifecycle receipt `markdown-session-fix-r17.log` replaces both following mocks through live first-line filename, exact saved Markdown bytes, active saved path, close & fresh rendered reopen:

- `src/app/App.test.tsx` — `save-as routes through the save dialog and switches the active path`
- `src/app/App.test.tsx` — `seeds Save-As for an untitled doc with its sanitized live first-line title`

Current cumulative: **384 deletions / 331 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **382 net root-suite reduction**. Expanded journal 352 cases; 46 cumulative original files.

Latest post-deletion broad verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r21.log`), **274 files / 2,063 cases**. Focused App tests pass **53/53** (`save-as-post-deletion-r20.log`). Integrated browser r20 again fails exact paragraph-wrapper preservation in block-containing HTML table-cell draft insertion; target-topology readiness did not resolve this defect. Bounded 28-fixture sequence with read-only editor-state observations is running (`html-draft-isolation-r22.log`). No integrated or release signoff.

Block-cell repair: visual table schema accepts inline-only cells, so parsing authored block children through a table wrapper flattened paragraph structure. In-frame block-cell editor now parses its authored inner fragment directly; paste follows same boundary. Focused HTML checks pass 62 cases; typecheck passes. Native browser draft sequence passes all three workflows (`html-block-fragment-browser-r24.log`), with read-only DOM observations proving paragraph remains during typing & exact structural/history/save/reload outcomes. Full integrated r25 & broad r24 verification running. Bounded diagnostic r22 stopped before draft cases due initial numeric range; range now follows named final draft fixture.

Broad source verification after block-cell repair: `pnpm verify:js` **PASS** (`reduction-verify-js-r24.log`), **274 files / 2,063 cases**, with typecheck, lint, named guards, fonts, DOCX fidelity, production build, format graph & source Mac association checks. Current inventory remains **384 deletions**, including **331 browser-E2E replacements**, **40 integration replacements** & **13 oracle duplicates**. Full integrated browser r25 remains active.

## Table context & bounds consolidation — two deletions

Integrated r25 passed all 18 native Markdown table workflows, including disabled-command exact no-change bytes; source-map & remaining runner stages continue. Exact removed cases:

- `src/documents/markdown/MarkdownEditor.test.tsx` — `renders a bounded live table, reports table context to its owner, applies alignment & exposes exact source` — 18 native Markdown table workflows: live toolbar context, rendered cells/alignment, exact source selection, structural/history/save/reload & 200-row/50-column boundaries; reduction-browser-integrated-r25.log
- `src/documents/markdown/tables/markdownTable.test.ts` — `exposes legal table controls and enforces table bounds` — Native Markdown table minimum/maximum row/column controls, disabled reasons, every saved byte unchanged & reopened cells; reduction-browser-integrated-r25.log

Current cumulative: **386 deletions / 333 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **384 net root-suite reduction**, 47 original files. Expanded journal 354 cases.

Integrated browser checkpoint: `reduction-browser-integrated-r25.log` **PASS**, exit 0 / status `ok`, runtime gate clear. Includes full 55-fixture HTML corpus with repaired block-cell fidelity, image zoom, PDF authoring/persistence, untitled Markdown restart, 27 Markdown corpus fixtures, 24 command fixtures, 18 table fixtures with exact no-change bytes, 58 source-map fixtures, protected editing, tabs/settings & legacy UI/PDF checks. Mixed-alignment table extension added afterward is undergoing separate acceptance (`table-alignment-vector-r27.log`), with no deletion credited yet. Post-deletion focused Markdown/table suite passes **39/39** (`table-context-post-deletion-r26.log`).

## Mixed alignment consolidation — two deletions

`table-alignment-vector-r27.log` passes native column insertion/deletion, every rendered cell alignment, exact whole saved Markdown, undo/redo & fresh reopen. Exact superseded cases:

- `src/documents/markdown/tables/markdownTable.test.ts` — `changes alignment on selected table columns`
- `src/documents/markdown/tables/markdownTable.test.ts` — `keeps alignment vectors correct across column insertion, deletion & round-trip`

Current cumulative: **388 deletions / 335 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **386 net root-suite reduction**. Expanded journal 356 cases, including 55 parameterized rows; 47 cumulative original files. Table E2E now contains 20 workflows.

Post-consolidation verification: full table browser corpus **20/20 PASS**, runtime gate clear (`table-corpus-20-r28.log`); broad `pnpm verify:js` **PASS**, **274 files / 2,059 cases** (`reduction-verify-js-r28.log`). Deletion audit passes 301 individual declarations + 55 parameterized rows = 356 expanded deletions; initial 32 produces current 388 total. Four new native HTML inline-preservation workflows are being verified (`html-inline-preservation-r29.log`), with no deletion credited.

## HTML authored-byte preservation — 2026-10-07

Five native workflows verify neighbor formatting, nested links, custom CSS, style-only spans & entities/whitespace, including Cancel, exact source, undo/redo, save & reopen. Four passed in `html-inline-preservation-r35.log`; entity/whitespace passed in `html-entities-r37.log`. They exposed & verified fixes for outer marks lost around inline spans during parsing/serialization, plus decoded nonbreaking-space target matching.

| Deleted original case | Replacement receipt |
|---|---|
| `htmlOperationPlanner.test.ts` — updates a style-only authored span without rewriting its quote style | `preserve-style-only-format`, `html-inline-preservation-r35.log` |
| `htmlOperationPlanner.test.ts` — keeps an attr-bearing sibling when formatting splits a neighbouring text segment | `preserve-neighbor-span-format`, `html-inline-preservation-r35.log` |

Current cumulative: **390 deletions / 337 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **388 net root-suite reduction**. Expanded journal: 303 individual declarations + 55 parameterized cases = 358; 47 cumulative original files. Deletion audit PASS with no surviving deleted declarations.

Broad `pnpm verify:js` passed before these two deletions (`reduction-verify-js-r36.log`), covering parser/serializer/entity-matching fixes. Post-deletion focused check passed: two suites / 56 cases (`html-preservation-post-deletion-r38.log`). Full 60-workflow HTML regression PASS, runtime gate clear (`html-authoring-60-r38.log`), including five new preservation workflows.

## Native tab reorder consolidation — 2026-10-07

| Deleted `src/app/App.test.tsx` case | Browser replacement |
|---|---|
| reorders a rightward tab drag before the indicated target | Pointer drag; exact before-target order & unchanged active pane |
| reorders a rightward tab drag after the last target | Pointer drag; exact after-last order & unchanged active pane |
| a tab drag that lands back on its own slot still activates the tab | Native jitter gesture; unchanged order & actual document/pane activation |

Receipt: `tab-reorder-r41.log`, all three scenarios PASS, runtime gate clear, four buffers removed & baseline order restored. Removed superseded mock-only drag fixture helpers. Workflow joins default quality suite. Current cumulative: **393 deleted / 340 browser-E2E replacements / 40 integration replacements / 13 redundant oracle cases**, **391 net root-suite reduction**. Expanded journal: 306 individual declarations + 55 parameterized rows = 361; 47 cumulative original files.

## Native HTML text preservation consolidation — 2026-10-07

| Deleted `htmlOperationPlanner.test.ts` case | Replacement workflow |
|---|---|
| keeps an untouched span's exact bytes when only neighbouring text changed | `preserve-neighbor-text-edit` |
| preserves authored data attributes, entities, quote style, whitespace, and nested inline bytes | `preserve-entity-neighbor-text-edit` |
| patches only the changed child when the inline element's own text changes | `preserve-span-child-text-edit` |
| preserves an authored link's unknown attributes while its nested text changes | `preserve-link-child-text-edit` |

All four native selection/type workflows PASS (`html-text-preservation-r42.log`), including exact source/render, Cancel, undo/redo, save/reopen & restoration. Removed unused commit helper. Post-tab-deletion App suite PASS: 50 cases (`app-post-reorder-deletion-r42.log`). Current cumulative: **397 deletions / 344 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **395 net root-suite reduction**. Expanded journal: 310 individual declarations + 55 parameterized rows = 365; 47 cumulative original files. Default HTML corpus now contains 64 workflows.

Post-consolidation broad verification PASS: 274 files / 2,050 root cases (`reduction-verify-js-r43.log`), including typecheck, lint, named guards, DOCX fidelity, production build & source file-association checks. Integrated quality suite PASS with native reorder plus existing 21-tab/42-switch workflow, settings/themes & HTML find (`quality-reorder-integrated-r43.log`).

## Link mark consolidation — 2026-10-07

| Deleted original case | Replacement |
|---|---|
| `htmlAddLink.test.ts` — wraps the selected text in an anchor | `prompt-add-link`, `html-authoring-60-r38.log` |
| `htmlAddLink.test.ts` — serializes real bold-plus-link marks with link outermost | `format-authored-link`, full HTML receipt `html-authoring-60-r38.log` |
| `htmlAddLink.test.ts` — bolds only selected link text without splitting the authored anchor | `preserve-partial-link-bold`, `html-partial-link-r46.log` |
| `htmlAddLink.test.ts` — removes bold from selected link text without splitting the authored anchor | `preserve-partial-link-unbold`, `html-partial-link-r46.log` |
| `htmlOperationPlanner.test.ts` — resolves a unique inline link by its reported href | `prompt-edit-link`, `html-authoring-60-r38.log` |
| `htmlOperationPlanner.test.ts` — matches a decoded reported value against the raw authored slice | Entity-bearing URL prefill & exact saved href, `prompt-edit-link`, `html-authoring-60-r38.log` |

Partial unbold exposed loss of unknown authored link attributes when unchanged text moved outside its mark. Planner now allows only text/formatting insertion/deletion gaps with identical overall text; comments, links & structural gaps keep conservative fallback. Exact authored anchor preservation verified by native partial-link workflows. Focused pre-deletion checks PASS: three suites / 57 cases (`html-partial-link-focused-r46.log`).

Current cumulative: **403 deletions / 350 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **401 net root-suite reduction**. Expanded journal: 316 individual declarations + 55 parameterized rows = 371; 48 cumulative original files. Deletion audit PASS, no survivors. Default HTML corpus now 66 workflows; full latest regression PASS: 66/66, runtime gate clear (`html-authoring-66-r47.log`). Hostile-href escaping remains pending native adversarial conversion, not permanently retained.

Post-link-consolidation `pnpm verify:js` PASS: 274 files / 2,044 root cases (`reduction-verify-js-r48.log`). Latest full HTML corpus PASS: 66/66 (`html-authoring-66-r47.log`), runtime gate clear.

## Whole-document wrapped-prose preservation — 2026-10-07

| Deleted original case | Replacement |
|---|---|
| `pmMarkdownSerialize.test.ts` — preserves protected slices byte-for-byte | Exact raw HTML/Mermaid source bytes during sibling edit, history & save/reload |
| `pmMarkdownSerialize.test.ts` — leaves a `~~~js` fenced code block byte-identical when a sibling block is edited | Exact tilde JavaScript fence bytes during same whole-document workflow |
| `projection/pmProjectionSync.test.ts` — renders source-wrapped prose as one flowing paragraph without rewriting its source | Rendered flowing text without hard breaks & exact untouched wrapped source |

Receipt `markdown-wrapped-prose-r49.log`: `wrapped-prose-protected-neighbors` PASS, runtime gate clear, render/type/undo/redo/save/reload & untouched source exact. Removed unused synthetic protected fixture. Current cumulative: **406 deletions / 353 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **404 net root-suite reduction**. Expanded journal: 319 individual declarations + 55 parameterized rows = 374; 49 cumulative original files. Default Markdown document corpus now 28 workflows.

## Native Markdown structural editing — 2026-10-07

| Deleted `projection/pmProjectionSync.test.ts` case | Replacement outcome |
|---|---|
| commits a single-block edit | Repeated native typing updates exact canonical source & dirty state |
| uses full-source fallback for a structural top-level edit | Native Enter/type creates exact first/middle/last paragraphs & saved bytes |
| uses full-source fallback for a structural top-level delete | Native selection/Backspace removes middle paragraph only; exact bytes & fresh reopen |
| returns to the exact saved source after typing then deleting in one block | Native type/delete restores exact saved source & clears dirty without save |

Receipt `markdown-structural-r59.log`: PASS, including editing shifted later block, two-step undo/redo, exact persisted source, fresh reopen & baseline restoration. Browser selection waits for painted caret transitions. Workflow exposed stale rawSource/range attrs after own PM commits: ordinary block edits now diff actual pre-edit serialization against current source, shifted ranges use existing fallback, structural split/join validate against canonical serialization. Ordinary typing & direct code-fence steps keep local paths.

Current cumulative: **410 deletions / 357 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **408 net root-suite reduction**. Expanded journal: 323 individual declarations + 55 parameterized rows = 378; 49 cumulative original files. Deletion audit PASS, no survivors. Post-fix projection/source-patch/performance checks passed 51 cases before four deletions (`markdown-repeat-typing-focused-r58.log`); Post-deletion projection/source-patch/performance checks PASS: 47 cases (`markdown-structural-post-deletion-r60.log`). Broad `pnpm verify:js` PASS: 274 files / 2,037 cases, typecheck, lint, fidelity, build & source association checks (`reduction-verify-js-r60.log`). Integrated browser verification PASS (`reduction-browser-integrated-r60.log`): all default workflows & zero runtime issues, including HTML Find, 66 HTML workflows, 28 Markdown corpus workflows, 24 commands, 20 tables & 58 source-map workflows.

## DOCX native table workflow — 2026-10-07

| Deleted `ViewRightDocxToolbar.test.tsx` case | Replacement outcome |
|---|---|
| moves keyboard focus through table dimensions | Real Tab traversal reaches toolbar; native Arrow keys navigate 1×1 → 2×2 → 3×4 |
| selects keyboard-focused dimensions with Enter | Native Enter inserts visible 3-row/12-cell table; saved DOCX ZIP has matching dimensions; close/reopen paints saved table & reads identical saved hash |

Receipt `docx-authoring-r65.log`: PASS with zero runtime errors. Saved bytes: 3,488; SHA-256 `16e6dafbb0e1081bed8c686739e9a1687ac6c5edce4452eb640dfaf41fd8d147`. IPC-boundary DOCX byte persistence uses disposable browser profile only. QA observers & store absent from production JS (`docx-production-build-r61.log`, production marker check PASS). Browser suite now registers this workflow by default. Failed navigation attempts r61–r64 received no deletion credit; accepted workflow preserves editor selection while using native pointer/menu & keyboard grid navigation.

Current cumulative: **412 deletions / 359 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **410 net root-suite reduction** across **50 original files**. Expanded journal: 325 individually declared cases + 55 parameterized rows = 380. Broader thousands-case consolidation remains active.

Post-deletion evidence: `docx-post-deletion-focused-r67.log` PASS (4 files / 39 cases), typecheck PASS (`docx-post-deletion-typecheck-r66.log`), `pnpm verify:js` PASS (`reduction-verify-js-r66.log`: 273 files / 2,035 cases), formatting/diff & deletion audit PASS (380 expanded deletions, 0 survivors). Project generated policy sync/check PASS.

## Whole-document Markdown corpus — 2026-10-07

Receipt `whole-markdown-r69.log` PASS: original protected fixture, architecture doc, features doc & editor plan. Authored document stays intact; appended native-edit anchor keeps frontmatter at start. Each workflow renders headings/prose, types through native keyboard, verifies exact full saved source, undo/redo, fresh reopen & original document bytes unchanged. Four workflows replace eight parameterized `pmMarkdownCorpus.test.ts` cases:

- `round-trips protected fixture without source loss` → matching whole-document workflow.
- `round-trips architecture doc without source loss` → matching whole-document workflow.
- `round-trips features doc without source loss` → matching whole-document workflow.
- `round-trips plan doc without source loss` → matching whole-document workflow.
- `keeps protected source slices for protected fixture inside the original source` → matching whole-document workflow.
- `keeps protected source slices for architecture doc inside the original source` → matching whole-document workflow.
- `keeps protected source slices for features doc inside the original source` → matching whole-document workflow.
- `keeps protected source slices for plan doc inside the original source` → matching whole-document workflow.

Current cumulative: **420 deletions / 367 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **418 net root-suite reduction**, 50 original files. Expanded journal: 325 declarations + 63 parameterized rows = 388. Remaining unsupported-inline-HTML case remains conversion backlog.

Full 32-workflow corpus regression PASS (`corpus-32-r70.log`), runtime gate clear. Post-deletion parser PASS: 2 files / 6 cases (`whole-markdown-post-deletion-r70.log`). Deletion audit PASS: 388 expanded cases, 0 survivors.

## Markdown insertion replacement — 2026-10-07

13 native-input workflows cover every shipped insert-menu kind: heading, both lists, quote, divider, 4×3 table, tasks, image, code, Mermaid, block/inline math & footnote. Each asserts literal expected source, visible rendering, single undo, redo, exact saved bytes & fresh reopen. Table workflow asserts 3 header/9 body cells; image uses isolated local HTTP asset & checks decoded pixels. Ownership transitions cover new/closed tabs, source-view changes, Escape/focus & mid-line slash. Registered in default browser suite.

Passing receipts: `markdown-insertion-r75.log` (13 workflows + ownership), `markdown-insertion-image-r77.log` (modal/autofocus/Escape/focus return), `insertion-post-deletion-r78.log` (3 files / 16 remaining cases). Each browser run passed runtime-error gate.

Exact deletions:

| Original file | Deleted case | Replacement |
|---|---|---|
| `src/documents/markdown/insert/MarkdownInsertMenu.test.tsx` | renders a button per template | Native insertion workflow |
| `src/documents/markdown/insert/MarkdownInsertMenu.test.tsx` | moves picker dimensions with arrow keys | Native insertion workflow |
| `src/documents/markdown/insert/MarkdownInsertMenu.test.tsx` | inserts selected dimensions through the existing table command | Native insertion workflow |
| `src/documents/markdown/insert/markdownInsertTemplates.test.ts` | includes all required kinds | Native insertion workflow |
| `src/documents/markdown/MarkdownEditor.behavior.test.tsx` | does not trigger the insert menu for '/' typed mid-line | Native insertion workflow |
| `src/documents/markdown/commands/MarkdownImageDialog.test.tsx` | exposes dialog semantics, closes on Escape, & restores focus | Native insertion workflow |

E2E exposed two product defects: notifications intercepted lower slash-menu actions; isolated block parsing lost footnote definitions. Slash menu now portals into existing popover layer & closes when its editor loses ownership. Protected previews parse references with document definitions & render local footnote bodies.

Current cumulative: **426 deleted / 373 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **424 net root-suite reduction**, **53 original files**. Expanded journal: **331 declarations + 63 parameterized rows = 394**. Source-only menu fallbacks, template cursor metadata & mid-document caret positioning remain conversion backlog; this tranche claims no coverage for those branches.

Post-deletion broad source verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r79.log`), **272 files / 2,021 cases**. Typecheck, guards, DOCX fidelity, production build & source association checks pass. Visible-toast pointer regression PASS (`markdown-insertion-layer-r80.log`). Earlier r76 failed because deleted image test remained in its already-collected file list; clean r79 resolves that collection race.

## Interactive HTML whole-document replacement — 2026-10-07

One continuous native-input story opens authored HTML, runs inline handlers & loopback HTTP script, verifies visible parent-isolation result, blocks authored refresh, checks default viewport, changes two style blocks without resetting script counter, saves exact source & freshly reopens saved CSS with scripts rerun. Subsequent transitions preserve authored viewport without duplication & replace unsupported Vite source-shell spinner with actionable localhost guidance. Fixture assets stay inside isolated QA dist; no external requests. Registered in default browser suite.

Receipt: `html-interactive-r82.log` **PASS**, runtime gate clear; post-deletion `interactive-post-deletion-r83.log` **20/20 PASS**. Exact deletions:

| Original file | Deleted case | Replacement |
|---|---|---|
| `src/documents/html/htmlInteractive.test.ts` | keeps remote CDN scripts in place (browser-parity) instead of blocking them | Interactive whole-document story |
| `src/documents/html/htmlInteractive.test.ts` | replaces a Vite source-shell hang with an explicit development-server notice | Interactive whole-document story |
| `src/documents/html/htmlInteractive.test.ts` | injects a responsive viewport meta tag so constrained device frames use mobile layout | Interactive whole-document story |
| `src/documents/html/htmlInteractive.test.ts` | keeps an authored viewport meta tag instead of duplicating it | Interactive whole-document story |
| `src/documents/html/htmlInteractive.test.ts` | strips meta refresh redirects before the interactive document runs | Interactive whole-document story |
| `src/documents/html/htmlInteractive.test.ts` | concatenates the text of every inline <style> block (for live CSS hot-apply) | Interactive whole-document story |
| `src/documents/html/htmlInteractive.test.ts` | embeds the session-scoped apply-css listener in the interactive document | Interactive whole-document story |

Current cumulative: **433 deleted / 380 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **431 net root-suite reduction**, **54 original files**. Expanded journal: **338 declarations + 63 parameterized rows = 401**. Local script IPC grants, malicious bridge messages & other surviving branches remain conversion backlog; this browser story claims only observed runtime outcomes.

Final tranche verification: full integrated browser r78 **PASS**, runtime issues `[]`; separately verified interactive story r82 **PASS**. Current `pnpm verify:js` r86 **PASS**, **272 files / 2,014 cases**, including updated named guard requiring actual HTTP script story & default-suite registration. Cumulative table audit **54 files / 433 deleted cases** matches journal plus initial tranche; deleted-case absence audit **401 expanded / zero survivors**. Thousands-scale reduction remains active.
