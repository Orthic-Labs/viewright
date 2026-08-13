# Markdown Interaction Repair + HTML Visual Editing

Status: approved implementation specification
Updated: 2026-08-13

## Delivery annotation (2026-08-13)

- Current source implements Markdown inset/select-all, URL-first links with local references,
  transactional images, structural tables, M5 performance paths, and staged HTML Visual editing with
  raw islands, sanitization, and source-range fidelity.
- Verification: 178 files / 1,250 frontend tests passed; typecheck, lint, production build,
  regression guards, 127 Rust tests/check/clippy, and production dependency audit passed.
- Pending acceptance: packaged Windows native clipboard/drop behavior & packaged WebView2 Visual-editor
  proof. Source-level native drop coordination, HiDPI conversion, Visual entry, and raw-island QA pass.

## Decision

Keep ViewRight's existing editor stack.

- Markdown source remains canonical.
- `MarkdownDocumentCore` remains shared state + history authority.
- ProseMirror remains rendered Markdown editor.
- CodeMirror remains source editor.
- HTML source remains canonical.
- HTML gains staged ProseMirror Visual mode.
- Interactive + Safe HTML runtimes remain unchanged.
- Do not embed MarkText, Muya, Froala, CKEditor, TinyMCE, Jodit, Tiptap, Lexical, or GrapesJS.

Borrow proven ideas without importing another editor stack:

- MarkText: visual editing UX.
- Marco: link/image flows, adaptive work, stale-render cancellation.
- Marko: narrow transactions + native history discipline.
- ghostwriter: image paste/drop behavior.
- CKEditor General HTML Support: supported/locked HTML policy.
- Lexical: targeted DOM update discipline.

## Outcomes

### Markdown

- Keep right toolbar fixed.
- Move rendered content below toolbar by toolbar height + 12 px.
- Make toolbar commands selection-aware; never silently do nothing.
- Link selected text through compact URL-first popover.
- Insert local, pasted, dropped, or remote images through real workflow.
- Insert structural tables at legal block boundaries.
- Make Ctrl/Cmd+A select entire rendered document.
- Make typing, undo, paste, save, source/render switching, + toolbar actions responsive.
- Preserve unrelated Markdown source.

### HTML

- Add true Visual mode inside rendered canvas.
- Let double-click enter visual editing at clicked content.
- Keep complex or unsafe source protected.
- Preserve untouched HTML bytes.
- Keep Source available for every file.
- Keep Interactive + Safe iframe security invariants unchanged.

## Non-goals

- No editor-engine replacement.
- No page-builder project format.
- No script execution inside Visual mode.
- No live mutation of Interactive iframe DOM.
- No promise that edited HTML ranges remain byte-identical; only untouched ranges must remain byte-identical.
- No arbitrary HTML Visual support in first HTML packet.
- No pricing, brand, release, or unrelated format changes.

## Shared invariants

1. Source text is authority; visual editors are projections.
2. One user action produces one undo step.
3. Toolbar click preserves selection + focus context.
4. Commands never silently no-op. They execute, disable with visible reason, or show actionable error.
5. Normal Visual or Source typing never performs whole-document LCS or mandatory whole-document serialization.
6. Async asset work never overwrites newer edits.
7. Failed or cancelled asset work rolls back created files.
8. Source/render or mode switching preserves dirty state, selection, scroll, + history.
9. Untouched source outside edited range remains byte-identical.
10. Existing HTML sandbox, CSP, broker, + trust boundaries remain unchanged. Session-scoped protocol may gain one typed edit-target message without broadening iframe authority.
11. Selection offsets always use canonical source coordinates; serialized-text length is never used as substitute.
12. Visual source mappings are revision-bound + discarded after every source mutation.

## Shared command contract

Create one editor-command layer used by Markdown Visual first, then HTML Visual.

Every command receives:

- Active surface.
- Current document revision + path.
- Current anchor/head selection in canonical source coordinates.
- Native editor bookmark/selection for transaction mapping + focus restoration.
- Current block/node identity.
- Dispatch function.
- Focus restoration function.
- Undo label + isolation policy.

Required behavior:

- Save last valid visual selection whenever selection changes, including full anchor + head direction.
- Toolbar `pointerdown` must not destroy editor selection.
- Toolbar action restores editor focus before dispatch.
- If editor has never received focus, use canonical core source length/document trailing range as insertion point; never serialize whole document to discover it.
- If selection is inside unsupported/protected content, place block insertion after nearest legal block or show reason.
- Inline commands reject multi-block selections with concise message.
- Existing link/image/table selection opens Edit controls instead of inserting duplicate markup.
- Escape closes popover + restores selection without mutation.
- Apply commits once; Cancel commits nothing.
- Source drawer keeps native CodeMirror selection semantics + emits its native change set directly to core.

## Markdown implementation

### M1. Foundation: layout + selection

- Toolbar stays at current top-right position.
- Rendered Markdown canvas receives top inset equal to measured toolbar height + 12 px.
- Measure toolbar with `ResizeObserver`; do not hardcode current button height.
- Apply inset only while toolbar is visible over rendered content.
- Inspector stays below toolbar.
- Avoid horizontal reflow or reduced document width.
- Use one ProseMirror `AllSelection` binding for Ctrl/Cmd+A; do not duplicate `baseKeymap` behavior.
- Ctrl/Cmd+A inside popover input selects input text, not document.
- Preserve anchor, head, direction, + nearest node identity across toolbar, popover, inspector, undo, + redo.
- Replace existing partial selection-range work in `MarkdownEditor.tsx`; it has no consumer + mixes coordinate spaces.
- Replace flat `pmSelectionBridge` assumptions with nested-node traversal using source-map ranges + text-leaf mappings.
- Remove `pmDocToMarkdown(state.doc).length` from selection mapping.
- Eliminate dangling `onSelectionRangeChange` plumbing or wire it through shared command context; leave no duplicate bridge.
- Treat atom inlines + raw blocks as atomic selections; define multi-block selection by resolved ProseMirror block boundaries.

Acceptance:

- First heading/frontmatter never sits behind toolbar at any supported window width.
- Ctrl/Cmd+A selects complete rendered document.
- Link/image/table command uses selection visible before toolbar click.
- Nested list, blockquote, marked text, atom inline, end-of-document, + reversed selections map to exact source ranges.
- Undo/redo restores expected range instead of collapsing to selection head.
- Hidden toolbar adds no empty top space.

### M2. Links

Replace folder-only Links panel with URL-first link popover.

Fields + actions:

- Text: selected text, prefilled.
- Address: primary required field.
- Title: optional.
- Choose local file: secondary action.
- Choose heading: secondary action.
- Apply.
- Remove link when editing existing link.

Behavior:

- Ctrl/Cmd+K opens same popover.
- Selected inline text becomes link label.
- With collapsed selection, Text defaults to Address when Text is blank.
- Caret inside link opens Edit/Remove.
- Local file picker produces relative path when target shares permitted document/site root.
- Heading picker produces `#fragment` using renderer's actual heading-slug rules.
- Documents without parent directory can still create URL links; local-file action explains why it is unavailable.
- Allow `http:`, `https:`, `mailto:`, `tel:`, relative paths, + fragments.
- Reject active schemes such as `javascript:` + unsafe `data:` targets.
- Serializer escapes labels, titles, parentheses, spaces, + backslashes correctly.
- Apply, edit, remove, undo, + redo each preserve selection predictably.
- Supported paragraphs use ProseMirror link marks. Links inside protected/raw blocks open scoped source editing or show why visual link editing is unavailable; never pretend caret is inside editable link.
- Tests cover marks nested inside links, links nested inside marks, escaped destinations, titles, soft wraps, + atom inlines next to links.

Local file references remain supported because Markdown documentation folders use them; they are secondary, not primary flow.

### M3. Images

Schema prerequisite:

- Add first-class ProseMirror image node to `markdownHybridSchema`.
- Add mdast -> ProseMirror parsing, ProseMirror -> GFM serialization, source-range attrs, source patching, selection, + contextual editing.
- Keep unsupported image-containing constructs as protected raw blocks with explicit source fallback.

Image command offers:

- Choose image.
- Paste image.
- Drop image onto rendered canvas.
- Enter image URL.
- Alt text field.
- Optional title field.

Local asset behavior:

- Saved document stores image in `<document-stem>.assets/` beside document.
- Insert forward-slash relative Markdown path.
- Reuse existing transactional save/commit/rollback service.
- Keep current 20 MiB limit + supported PNG/JPEG/WebP/GIF/sanitized-SVG policy unless separate product decision changes it.
- Use content-aware collision handling already implemented by asset service.
- If document is unsaved, run Save As first, then resume insertion.
- Cancelled Save As inserts nothing + creates no asset.
- Asset save completes before source reference commits.
- Revision mismatch, insertion failure, undo-before-commit, or cancellation rolls asset back.
- Model insertion as explicit async state machine: capture bookmark/revision -> Save As if needed -> save asset -> map bookmark through intervening transactions -> insert source/node -> commit token. Any failed transition rolls back.
- Never silently fall back to base64 for local image insertion.
- URL insertion stores URL directly; it does not download remote content.
- URL field allows `http:` + `https:` only.
- Frontend size validation measures decoded bytes exactly as Rust does; native validation remains authority.

Clipboard + drop behavior:

- Preserve existing rendered smart-paste for HTML/data-URL images.
- Add raw bitmap clipboard support.
- Add copied-file clipboard support.
- Coordinate OS file drop across Tauri `WindowEvent`/`WebviewEvent` + React canvas so editable-canvas image drops are consumed once, never raced with global `open-file` handling.
- Insert at drop location; use stored selection for toolbar/paste flows.
- Multiple dropped images insert in order as separate blocks.
- Non-image drops retain existing app behavior.

Alt text:

- Prefill from cleaned filename.
- Let user edit or deliberately leave empty for decorative image.
- Explain briefly: description for screen readers + failed loading.

Generated Markdown:

```md
![Checkout flow](document.assets/checkout-flow.png "Optional title")
```

### M4. Tables

- There is no existing Markdown ProseMirror table schema. Add table, row, header-cell, + body-cell nodes to `markdownHybridSchema` + integrate existing `prosemirror-tables` dependency.
- Add mdast -> ProseMirror parsing, ProseMirror -> GFM serialization, source-range attrs, transaction mapping, + local source patches for ordinary GFM tables.
- Replace text template insertion with structural ProseMirror table command.
- Preserve existing `MarkdownTableEditor` only as source-grid fallback for rich/unsupported/protected tables; ordinary GFM tables use one rendered ProseMirror table UX.
- Reuse proven row/column model logic + existing 200 x 50 safety caps where compatible; do not maintain two competing ordinary-table editors.
- Grid picker selects total rows x columns; first row is header.
- Minimum is 2 rows x 1 column.
- Empty current paragraph is replaced by table.
- Non-empty paragraph or heading keeps its content; table inserts after current block.
- Selection inside list, quote, code, frontmatter, or protected block resolves to nearest valid block boundary.
- Focus first header cell after insertion.
- Expose add/delete row, add/delete column, alignment, + delete table controls.
- Tab/Shift+Tab moves across cells; Tab in final cell adds row.
- Escape returns focus to document without deleting table.
- Escape pipe characters in cells.
- Serialize cell line breaks using supported GFM-safe form.
- Preserve alignment markers through render/source round-trip.
- Preserve inline marks, escaped pipes, + supported cell content without falling back to `textContent`.
- One table insertion or structural action equals one undo step.
- Do not transform arbitrary selected text into table in v1.

### Cross-cutting history + typing performance contract

Implemented in Packet M1, then enforced under Packet M5 dogfood.

Current undo already replays stored inverse edits. Delay comes from subsequent whole-document LCS used to rebuild transition metadata.

Required repair:

- Keep direct inverse/forward replay.
- Add resolved-edit replay API returning next buffer plus applied change set; accumulate/compose one `MarkdownChangeMap` while replaying undo/redo instead of replaying then re-diffing.
- Remove `diffLogicalMarkdown` from normal undo/redo transitions.
- Feed CodeMirror `update.changes` directly into core for Source typing; remove whole-string `MarkdownDocumentCore.diff` from `MarkdownSplitPane`/shared source editor hot path.
- Convert ProseMirror transactions to source edits for text insertion, Enter, split/join, list creation, blockquote edits, + structural steps. Top-level block-count change must not automatically trigger whole-document diff.
- Keep bounded diff only for external reconciliation or explicit guarded fallback. Never allocate LCS table when either side exceeds `MAX_LOGICAL_DIFF_CHARS`; normal typing/undo/redo must never enter LCS at any size.
- Preserve node identities through composed change map.
- Replace mark-blind `serializeBlockToMarkdown(textContent)` behavior with mark-aware serializer covering links, strong/emphasis, code, delete/mark, lists, blockquotes, images, + tables.
- Prefer exact text-leaf patches. For structure, serialize smallest supported enclosing node while preserving source outside that node.
- Validate only touched source slice against mark-aware serialization. Full-document validation/serialization occurs only after cheap local guard fails.
- Do not calculate `pmDocToMarkdown` for every ordinary keystroke.
- Full-document serialization is guarded fallback or idle-save work.
- Count + log fallbacks without document content or sensitive paths.
- Preserve IME composition as one coherent history group.
- Prove IME composition commits once; dispatch + composition-end paths must never double-apply.
- Async paste/image completion uses revision-safe bookmark mapping; stale completion aborts + rolls back.
- Verify CRLF external replacement does not spuriously clear history, identical protected blocks map by node/range identity rather than `indexOf`, + core snapshots cannot be mutated through returned source-map references.
- Verify unused `MarkdownSourceAdapter` + obsolete serializer paths before removing or wiring them; leave one authoritative path per responsibility.

Performance fixtures:

- 10k characters.
- 50k characters.
- 250k characters.
- Tables, lists, images, links, frontmatter, code fences, + protected blocks included.

Budgets measured as p95 against warm editor:

- Single-character insertion: `<= min(32 ms, 2x Source baseline)`.
- Undo/redo: `<= 50 ms`.
- 500-word paste: `<= 100 ms`.
- Source/render mode switch: `<= 150 ms`.
- No unbounded memory growth across 50 edit/undo cycles.
- No whole-document LCS invocation during normal typing, undo, or redo.
- No mandatory whole-document serialization during selection changes, Source typing, Visual typing, Enter/split/join, or IME.
- LCS allocation stays below explicit memory ceiling even during external reconciliation.

## HTML implementation

### Preview/editor modes + Source drawer

- Interactive: existing opaque-origin script-capable preview; never edited directly.
- Safe: existing sanitized scriptless preview.
- Visual: new ProseMirror editor for supported document content.
- Source is existing orthogonal CodeMirror drawer, not fourth preview mode; it remains available beside Interactive, Safe, + Visual.

Mode behavior:

- Double-click supported content in Safe mode enters Visual mode focused at clicked source location.
- Interactive bridge may offer `Edit visually` for mapped target through one typed, session-scoped protocol extension; action switches to Visual. Interactive DOM itself remains untouched.
- Visual mode permits direct click/type editing; double-click link/image/table opens contextual controls.
- Safe/Interactive double-click routing distinguishes inspect behavior from Visual-entry behavior; one gesture must never trigger both.
- Switching modes commits active visual transaction first, preserves dirty state, + restores closest scroll/selection position.
- Source edits trigger reparse + eligibility check before Visual can resume.
- Invalid or unsupported source keeps Source available + displays exact Visual-blocking reason.

### H1. Visual v1: fully eligible documents

Ship conservative fully eligible-body editing first. Document shell stays locked + source-preserved.

Allowed initial elements:

- `html`, `head`, `body`, `title`, `meta`, `link`, + head `style`/`script` as preserved, non-executing document shell outside ProseMirror.
- `article`, `section`, simple `div`. Simple means supported flow descendants, no custom/embedded/form/template descendants, no nested locked range, + source boundaries that can be patched independently; CSS class names alone never decide eligibility.
- `h1`-`h6`, `p`, `span`, `br`, `hr`.
- `strong`, `em`, `b`, `i`, `s`, `u`, `code`, `pre`.
- `a`, `img`.
- `ul`, `ol`, `li`, `blockquote`.
- `table`, `thead`, `tbody`, `tfoot`, `tr`, `th`, `td`, `caption`.

Source-only in H1:

- Body `script`, `style`, `iframe`, `svg`, `canvas`.
- Forms + controls.
- `template`.
- Custom elements.
- Embedded widgets/media.
- Unknown elements.
- Complex layout containers that cannot round-trip safely.
- Malformed structure parser cannot map confidently.

Requirements:

- Rewrite `sourceMap.ts` around direct `parse5` source locations. Existing regex/scoring mapper is inspect-only groundwork, not fidelity infrastructure.
- Promote `parse5` to direct pinned dependency even though transitive copies exist.
- Treat locked document shell separately from editable body; preserve shell bytes without projecting shell scripts/styles into editor DOM.
- No-op parse/project/serialize produces zero source mutation.
- Plain-text edits patch exact text-node range.
- Attribute edits patch exact attribute/value range when possible.
- Structural edits serialize smallest supported enclosing node.
- Reparse canonical source after each committed transaction.
- Reject stale source revision; never overwrite newer Source edits.
- Preserve doctype, head, comments, whitespace, attribute order, quote style, scripts, styles, + unrelated body source outside changed range.
- Apply produces one source patch + one undo step.
- Share link, image, + table UX with Markdown while using HTML serializers.
- Sanitize every Visual parse + paste through DOMPurify plus explicit element/attribute/protocol policy before creating editor DOM.
- Strip/ignore `on*` handlers, active URL schemes, unsafe `data:` URLs, dangerous style payloads, `srcdoc`, + executable/embedded attributes from projection. Preserve original source bytes unless user explicitly edits that range; never apply user CSS or remote styles to main app webview.
- Visual parsing never fetches remote images, stylesheets, fonts, frames, or media.
- Image insertion uses generalized transactional document-asset service; do not duplicate unsafe file-write code.

H1 kill criteria:

- Visual mode weakens Interactive/Safe security.
- No-op changes source.
- Editing simple content mutates unrelated source.
- Eligibility excludes common document-like HTML enough to make mode misleading.

### H2. Mixed editable + locked islands

After H1 fidelity + performance gates pass, support mixed documents.

Editable islands:

- Supported semantic content with reliable source ranges.
- Nested supported content whose boundaries do not overlap locked ranges.

Locked islands:

- Scripts, styles, SVG, canvas, forms, templates, widgets, custom elements, media, unknown structures, + complex layouts.
- Render as inert sanitized preview or labelled atomic placeholder.
- Never execute locked content in Visual mode.
- Preserve locked source byte-for-byte unless user explicitly opens its source editor.

Inline raw-island editor:

- Double-click locked placeholder opens scoped source overlay over rendered location.
- Overlay edits only exact island range.
- Apply reparses + validates full document before commit.
- Parse failure leaves source unchanged + keeps overlay content available for correction.
- Cancel leaves source unchanged.
- Apply is one undo step.
- Scripts still do not execute until user returns to Interactive mode.

Source-patch rules:

- Source revision + node identity must match before patch.
- Nested/overlapping edits are serialized, never applied concurrently.
- Reparse after every patch; discard stale mappings.
- Outside patched range remains byte-identical.
- Inside structurally changed range may normalize to canonical valid HTML.
- External file change invokes existing conflict flow before any visual patch.

### H3. HTML security requirements

- Keep Interactive iframe `sandbox="allow-scripts"`; never add `allow-same-origin`.
- Keep Safe iframe `sandbox="allow-same-origin"`; never add scripts.
- Keep current CSP exceptions required by packaged Interactive HTML.
- Keep session-scoped postMessage checks.
- Visual mode runs outside Interactive iframe using sanitized editor schema.
- Reject active link schemes from Visual link UI, paste, + Visual attribute editing. Initial parse or raw-island Apply may preserve arbitrary source, but active content stays inert/locked + never becomes live Visual DOM.
- Never fetch remote content merely because Visual document was parsed.
- Broker local asset access through existing authorized roots.
- Preserve current native context-menu behavior.
- Visual never reuses live-CSS hot-apply or sends edited HTML/CSS into running Interactive iframe. Interactive refresh occurs only on explicit mode return/apply policy.
- Run existing CSP, sandbox, bridge, + packaged WebView2 regression checks whenever mode routing touches those surfaces.

### HTML selection behavior

- Ctrl/Cmd+A in Visual selects complete Visual document, including locked islands as atomic nodes.
- Ctrl/Cmd+A in scoped raw-island overlay selects only overlay source.
- Safe + Interactive retain current preview-selection behavior.
- Toolbar commands operate only on editable Visual selection; locked selection exposes source action instead.

### HTML performance budgets

Measure warm p95 with representative 100 KiB + 1 MiB fixtures:

- Visual character insertion + undo: `<= 32 ms` for 100 KiB eligible body.
- Local source patch + 100 KiB reparse/remap: `<= 50 ms`.
- Safe/Visual switch for 100 KiB: `<= 150 ms`.
- 1 MiB parse/remap or mode switch: `<= 500 ms`, cancellable, with stale result discarded.
- No iframe rebuild, script restart, remote fetch, or full-document serialization per Visual keystroke.
- No unbounded memory growth across 50 Visual edit/undo + mode-switch cycles.

## Failure behavior

- No command may lose selected text.
- No failed command may leave partial Markdown/HTML source.
- No failed asset command may leave newly created file.
- No stale async command may overwrite newer revision.
- No parser failure may replace source with normalized fallback.
- Unsupported content always remains editable through Source.
- Error messages name blocked action + recovery: Save first, choose supported image, switch to Source, or resolve external change.

## Expected implementation surfaces

Required reading before M1:

- `state.md`
- `docs/README.md`
- `docs/ARCHITECTURE.md`
- `docs/FEATURES.md`
- `docs/HTML_SECURITY_INVARIANTS.md`
- `docs/plans/markdown-architecture-v2-status.md`
- `docs/plans/2026-06-26-prosemirror-three-phase-editor.md`

Canonical docs update with delivered capability, never ahead of it. Update `docs/FEATURES.md` when Markdown/HTML behavior ships + `state.md` when verified delivery state changes.

Markdown foundation:

- `src/documents/markdown/MarkdownEditor.tsx`
- `src/documents/markdown/MarkdownSplitPane.tsx`
- `src/documents/txt/useCodeMirrorSourceEditor.ts`
- `src/documents/markdown/properties/MarkdownWorkspacePanel.tsx`
- `src/documents/markdown/core/MarkdownDocumentCore.ts`
- `src/documents/markdown/core/MarkdownChangeMap.ts`
- `src/documents/markdown/projection/pmProjectionSync.ts`
- `src/documents/markdown/projection/pmSelectionBridge.ts`
- `src/documents/markdown/projection/pmSourcePatch.ts`
- `src/documents/markdown/markdownHybridSchema.ts`
- `src/documents/markdown/markdownHybridMarkdown.ts`
- `src/documents/markdown/blockEditing/table/MarkdownTableEditor.tsx`
- `src/documents/markdown/core/MarkdownSourceAdapter.ts`
- `src/documents/markdown/perf/`

Markdown commands:

- Replace primitive behavior in `insert/MarkdownInsertMenu.tsx` + `references/MarkdownLinkPanel.tsx`.
- Reuse `assets/markdownAsset.ts`, `assets/smartPaste.ts`, + native `markdown_resources.rs` transaction service.
- Add first-class image + table schema support; `prosemirror-tables` is installed but unused by ViewRight Markdown.
- Keep existing source-grid table editor only for unsupported/protected table fallback.
- Coordinate native drop routing in `src-tauri/src/lib.rs` with `src/app/App.tsx` + active Markdown surface.
- Keep frontend/native decoded-byte asset validation consistent in `assets/markdownAsset.ts` + `src-tauri/src/commands/markdown_resources.rs`.
- Add focused command/popover modules under `insert/` or `commands/`; do not grow `MarkdownEditor.tsx` into command UI.

HTML Visual:

- `src/documents/html/HtmlVisualEditor.tsx`
- `src/documents/html/htmlVisualEligibility.ts`
- `src/documents/html/htmlPmParse.ts`
- `src/documents/html/htmlPmSerialize.ts`
- `src/documents/html/htmlSourcePatch.ts`
- `src/documents/html/HtmlVisualRawIsland.tsx`
- `src/documents/html/HtmlDocument.tsx`
- `src/documents/html/HtmlDocumentView.tsx`
- `src/documents/html/sourceMap.ts` (rewrite regex mapper; do not extend it as fidelity layer)
- `src/documents/html/htmlInteractiveProtocol.ts`
- `src/documents/html/HtmlDocumentBridge.tsx`
- `src/documents/html/htmlInline.ts`
- `src/app/DocActionBar.tsx`
- `src/documents/types.ts`
- `package.json` + lockfile for `parse5` source-location dependency.

Tests live beside each changed module. Keep HTML security tests authoritative; do not duplicate sandbox/CSP assertions in unrelated suites.

## Execution preflight

- Use current primary checkout + preserve unrelated user changes.
- Record existing `MarkdownEditor.tsx` selection diff as untrusted M1 input; replace or complete it under tests rather than treating it as baseline.
- Separate generated `AGENTS.md`, stray `-`, Postman scaffolding, release/state drift, + unrelated untracked files from product packets. Do not delete, commit, or inspect unknown files without direct scope.
- Start each packet from known tested HEAD; packet diff must contain only owned surfaces.
- Freeze packet scope + acceptance tests before edits. Execute one packet at time.
- Run focused tests first, then packet gates; do not mix PDF, format-taxonomy, CSP redesign, image-IPC optimization, or unrelated audit work into this plan.
- Treat pre-existing flaky tests as named baseline evidence, not reason to weaken new assertions.

## Work packets

### Packet M1 — foundation

Scope:

- ResizeObserver toolbar content inset.
- Replace selection bridge + wire command context.
- One Ctrl/Cmd+A path + full anchor/head restoration.
- Undo/redo applied-change-set composition.
- Feed CodeMirror changes directly to core.
- Add local, mark-aware ProseMirror patches for ordinary + structural typing.
- Remove normal typing/selection/undo LCS + whole-document serialization.
- Performance instrumentation + fixtures.

Exit:

- Selection/layout tests pass.
- Undo source remains exact.
- Performance budgets pass on 10k + 50k fixtures.
- Existing partial `MarkdownEditor.tsx` diff is cleanly replaced or fully wired with one coordinate space.
- Strong/emphasis/link/code/list/blockquote/CRLF/IME/duplicate-protected-block regression matrix passes.

### Packet M2 — links

Scope:

- URL-first popover.
- Selection wrapping/edit/remove.
- URL validation.
- Local-file + heading secondary actions.
- Ctrl/Cmd+K.

Exit:

- Link matrix passes in Visual + Source round-trip.
- Folderless document still supports URLs.

### Packet M3 — images

Scope:

- Image node schema, mdast/PM parse + serialize, source patch, + contextual editing.
- Picker, raw clipboard, copied-file clipboard, native-coordinated drop, URL.
- Transactional asset integration.
- Unsaved-document Save As resume + revision-mapped async state machine.
- Alt/title UI.

Exit:

- Every image path reopens correctly after save + app restart.
- Cancel/failure/stale revision leaves no orphan.
- Image-containing supported paragraphs remain visually editable; unsupported constructs fall back explicitly.

### Packet M4 — tables

Scope:

- Table schema + `prosemirror-tables` integration.
- mdast/PM GFM parse, serialize, source patch, + structural insertion.
- Grid picker.
- Cell navigation + row/column/alignment controls.
- Source-grid fallback policy for unsupported/rich tables.

Exit:

- Heading/paragraph/list/empty/protected-block insertion matrix passes.
- Undo + round-trip remain exact outside table block.
- Ordinary GFM tables use one rendered editor; unsupported tables retain explicit protected fallback.

### Packet M5 — Markdown dogfood

Scope:

- Large-document performance.
- Keyboard/accessibility.
- Save/reopen/session restore.
- Remove verified-dead adapters/serializers + fallback instrumentation debt; retain one authoritative path.
- Packaged Windows interaction pass.

Exit:

- All Markdown acceptance checks pass.
- No toolbar command is placeholder or silent no-op.

### Packet H1 — eligible HTML Visual

Scope:

- Full `sourceMap.ts` rewrite using direct `parse5` source locations.
- Eligibility gate.
- Locked document-shell + fully eligible-body separation.
- DOMPurify/schema/attribute/protocol sanitization.
- ProseMirror HTML schema/parser/serializer.
- Visual mode routing.
- Non-conflicting inspect/Edit visually entry + typed Interactive protocol extension.
- Unified source patches + history.
- HTML performance instrumentation.

Exit:

- Simple document-like HTML edits visually.
- No-op source stays exact.
- Unsupported documents stay Source-only with reason.
- Security regression suite passes.
- HTML p95 budgets pass + Visual causes no Interactive iframe mutation/reload while typing.

### Packet H2 — editable islands

Scope:

- Mixed editable/locked projection.
- Atomic locked nodes.
- Scoped raw-island editor.
- Overlap/stale-map protection.

Exit:

- Mixed-content fixtures preserve every locked byte.
- Supported islands edit without unrelated mutations.

### Packet H3 — HTML dogfood

Scope:

- Links/images/tables.
- Mode switching.
- External changes.
- Large files.
- Packaged Windows WebView2 pass.

Exit:

- HTML acceptance matrix + security invariants pass.
- Double-click workflow works from real rendered document.

## Acceptance matrix

### Markdown

- Select text -> Ctrl/Cmd+K -> URL -> Apply -> Edit -> Remove -> Undo -> Redo.
- Link escaping round-trips parentheses, spaces, backslashes, titles, nested marks, + adjacent atoms.
- Protected/raw-block links expose scoped source fallback instead of silent no-op.
- Create URL link when document has no parent directory.
- Create local-file + heading links from saved document.
- Cancel every link flow without mutation.
- Choose, paste, copied-file paste, drop single, drop multiple, + URL image.
- Native drop is consumed exactly once: editable-canvas image inserts; non-editor drop keeps open-file behavior.
- Reject oversize or unsafe SVG without source/file residue.
- Save As cancelled during image insertion leaves nothing.
- Insert table from heading, paragraph, empty line, list, quote, code, + protected block.
- Navigate + modify table entirely by keyboard.
- Ordinary GFM table renders as first-class ProseMirror table; rich/unsupported table opens protected fallback.
- Ctrl/Cmd+A selects complete rendered document.
- Toolbar never covers first content.
- Undo/redo stays within budgets at 10k, 50k, + 250k characters.
- Source typing, rendered typing, Enter/split/join, selection-at-document-end, IME, undo, + redo avoid full LCS/serialization hot paths.
- Editing strong/emphasis/link/code/list/blockquote preserves every untouched marker + byte outside changed range.
- Source/render round-trip changes only edited block/range.
- Save, reopen, tab switch, session restore, + external-change flow preserve result.

### HTML

- Eligible full document enters Visual.
- Locked head shell containing style/script is preserved but never executed/projected into main editor DOM.
- Double-click Safe content enters Visual at clicked node.
- Interactive `Edit visually` switches mode without mutating running iframe.
- Unsupported file explains why Visual is unavailable.
- No-op Visual session changes zero bytes.
- Text edit changes exact source text range.
- Structural edit changes smallest supported enclosing range.
- Link/image/table editing produces valid HTML.
- Source edit invalidates stale Visual mapping safely.
- Parse/paste/attribute/raw-island paths never expose event handlers, active URL schemes, unsafe data/srcdoc, executable embeds, or dangerous styles as live Visual DOM; arbitrary locked source remains source-editable.
- Mixed document locks script/style/svg/form/custom/widget ranges.
- Raw-island Apply validates before mutation.
- Interactive + Safe sandbox/CSP tests remain unchanged.
- Scripts never run in Visual mode.
- Visual typing never posts CSS/HTML into running Interactive iframe or causes per-keystroke iframe rebuild.
- 100 KiB + 1 MiB HTML fixtures meet declared p95 + memory budgets.
- Save/reopen + mode switching preserve output, dirty state, selection, + history.

## Verification commands

Run focused tests after each packet, then for frontend delivery:

```text
pnpm typecheck
pnpm test
pnpm build
pnpm qa:browser
pnpm qa:browser:stop
```

Run `pnpm verify` after completed Markdown series + again after completed HTML series.

Required manual packaged checks:

- Windows toolbar spacing at narrow + wide widths.
- Real Ctrl/Cmd+K, Ctrl/Cmd+A, Ctrl/Cmd+Z.
- Explorer image drop + clipboard screenshot paste.
- Image drop proves no duplicate open-file event from native/web routing.
- Table insertion from heading shown in reported failure.
- HTML double-click editing.
- Interactive CDN/script page still runs after returning from Visual.
- Safe mode remains scriptless + networkless.

## Delivery order + estimate

1. M1 foundation: 3-5 days.
2. M2 links: 2-3 days.
3. M3 images: 3-5 days.
4. M4 tables: 5-8 days.
5. M5 dogfood: 2-4 days.
6. H1 eligible HTML Visual: 1-2 weeks.
7. H2 editable islands: 1-2 weeks.
8. H3 HTML dogfood: 3-5 days.

Markdown total: roughly 3-5 focused weeks; prior 2-week estimate assumed image/table schema already existed.

HTML total: roughly 3-5 focused weeks.

Combined sequence: roughly 6-10 focused weeks, executed + accepted packet by packet.

## Definition of done

- Toolbar no longer overlaps content.
- Links work on selected text + remain editable.
- Images work through picker, paste, drop, + URL with durable relative assets.
- Tables are structural, valid, editable, + undoable.
- Select-all works in rendered Markdown.
- Typing + undo meet measured budgets.
- HTML supports direct rendered-area editing for eligible content.
- Mixed HTML protects unsafe/unsupported regions while supported islands remain editable.
- Source fidelity, security invariants, save/reopen, + packaged Windows dogfood all pass.
