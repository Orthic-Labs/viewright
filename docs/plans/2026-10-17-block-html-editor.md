# Block HTML Editor (Gutenberg-style) — Design

Status: proposal, 2026-10-17. Tracks bogusyogi/viewright#349.
Owner: HTML editing surface (`src/documents/html/`).
Authority: Sage design; not a contract. Implementation, QA evidence, and the Gutenberg UX review
belong to the phases below.

## 0. Decision

**Build the Gutenberg experience as a block *projection* over the existing source-range
transaction engine. Blocks are views of authored source ranges; every block operation is an
`HtmlMutationRequest` committed through `resolveMutationPlan` → `commitHtmlMutation`. No block
model is ever serialized back to the file.**

This keeps the one invariant the HTML surface already enforces — no source outside a mutation
boundary changes (`docs/HTML-EDITING-ARCHITECTURE.md` §2.1) — and rejects the Gutenberg internals
that conflict with it: the `<!-- wp:* -->` comment grammar and whole-document reserialisation
(same doc §12, §13). Issue #349 asks for "round-trips to clean HTML"; here that means *untouched
source is byte-identical and touched source is the narrowest valid patch*, not a normalized
re-emit of the page.

`rightkit owns block-editor` → no owner. `rightkit owns document-rendering` → `@rightkit/doc-render@0.1.6`,
a read-only renderer; it does not own editing, so this stays ViewRight-local. If a second
Right Suite app later needs block editing over source, extract the projection + planner then
(see §10, R8), not now.

## 1. What already exists (grounded)

| Piece | Where | Relevance |
|---|---|---|
| Transaction commit | `src/documents/html/htmlMutationEngine.ts:502` `commitHtmlMutation`; plan shape `:49-60` (`expectedRevision`, `mutationBoundary`, `impactBoundary`, `patches` with `expectedText`); returns `inversePlan` `:84-93` | Single authority for every block op |
| Validation | `htmlMutationEngine.ts:131` `validateHtmlMutationPlan`, `:222` `verifyDirectContainment`, `:441` `verifyShellInvariants` | Fail-closed checks reused unchanged |
| Request → plan | `htmlMutationResolver.ts:42-67` `HtmlMutationRequest` (`replaceText`, `blockOp`, `structural`, `rawReplace`); `:281` `resolveMutationPlan`; scope with `widened`/`confirmBeforeCommit` `:71-80` | Block toolbar maps to these requests |
| Operations | `htmlOperationPlanner.ts:36-57` op names incl. `renameBlock`, `insertSibling`, `deleteNode`, `moveSiblingUp/Down`, `wrap/unwrap`, list/table/image ops; `RichBlockOp` `:64-76`; `RENAMEABLE_TAGS` `:78-96`; `moveSiblingPlan` `:480`, `insertSiblingPlan` `:528`, `deleteNodePlan` `:420`, `rawReplacePlan` `:599` | ~80% of Gutenberg's verbs already exist as surgical plans |
| Table ops | `htmlTablePlans.ts:147-271` | Table block row/column controls |
| Target resolution | `sourceMap.ts:415` `resolveSafeBlockTarget`; fingerprint `:110`; child path `:115`; `SAFE_BLOCK_TAGS` `:67-87`; `SOURCE_ONLY_TAGS` `:88+` | Block identity and locked classification |
| Revision tokens | `useHtmlPageBuffer.ts:60-74` counter-issued revision, byte→token ledger for entry page | Staleness guard per block op |
| Undo | `useHtmlBlockUndoRedo.ts:39-60` page-scoped inverse-plan history through the same engine; `useHtmlBlockOps.ts:45` `useRecordBlockCommit` | Block undo already exact-inverse |
| Per-block rich text | `HtmlSafeBlockEditor.tsx` (ProseMirror per block, Done/Cancel `:87-89`) | Becomes the text-editing surface *inside* a selected block |
| Raw islands | schema `htmlPmParse.ts:299`, create `:464`; projection `htmlVisualSanitize.ts` | Locked blocks reuse this representation |
| Shipped behavior | `docs/FEATURES.md:106-122` — view-first; Safe double-click entry; Done patches exactly one range, one history entry | Constraints the block editor must not regress |

Note: `docs/HTML-EDITING-ARCHITECTURE.md` is marked historical (line 1); its §5/§9 gap list is
superseded by the engine above. Its contract (§2) and non-goals (§13) still govern.

## 2. Block model

### 2.1 Block = projection of an authored element range

```ts
interface HtmlBlock {
  id: string;                 // stable within a revision: `${childPath}:${fingerprint}`
  kind: BlockKind;            // see §3
  range: HtmlSourceRange;     // outer range (startTag.start .. endTag.end)
  innerRange?: HtmlSourceRange;
  childPath: number[];        // element-only path from <body>, same contract as sourceMap.ts:115
  fingerprint: string;        // htmlBlockFingerprint (sourceMap.ts:110)
  locked: false | LockReason; // "source-only-tag" | "custom-element" | "unmapped" | "ambiguous" | "mixed-inline"
  children?: HtmlBlock[];     // only for container kinds (columns, group, list, quote)
  gapBefore: HtmlSourceRange; // whitespace/comments preceding, owned for moves (see moveSiblingPlan gapStart)
}
```

- **Built from the cached parse5 tree** (`getCachedParseEntry`, `sourceMap.ts:190`), never from
  the live DOM. The DOM is only a hit-test surface; selection resolves back to source by
  `childPath` + fingerprint, exactly as `resolveSafeBlockTarget` does today.
- **Rebuilt after every commit** from the new source (engine already reparses). Block ids are
  recomputed; selection is carried across by mapping the committed patch delta onto the
  previously selected range, then re-resolving. No long-lived block tree that can drift.
- **Body-level only by default.** Top-level blocks are element children of `<body>` plus one
  descent through "transparent wrappers" (a `div`/`main`/`section`/`article` whose only role is
  layout and which contains other blocks). Text nodes and comments between elements are not
  blocks; they belong to `gapBefore` and move with the following block.
- **Stray inline content at block level** (bare text or `<span>` directly in `<body>`/a wrapper)
  becomes a locked `mixed-inline` block. Wrapping it into a `<p>` is an explicit user action
  (`wrapPlan`), never automatic.

### 2.2 Mapping operations to the engine

| Gutenberg gesture | Request | Planner | Boundary |
|---|---|---|---|
| Type in block | `replaceText` | inline text plan / inner regenerate | block inner range |
| Transform (P→H2, P→Quote) | `blockOp renameBlock` / `wrap` | tag-name surgery `htmlOperationPlanner.ts` rename | block outer range |
| Insert block (inserter, `/`, Enter at end) | `blockOp insertSibling {tag, position}` | `insertSiblingPlan :528` | insertion point in parent |
| Delete block | `blockOp deleteNode` | `deleteNodePlan :420` | block + its gap |
| Move up/down, drag | `blockOp moveUp/moveDown` (drag = N adjacent swaps folded into one plan, see §5) | `moveSiblingPlan :480` | parent range spanning both units |
| Duplicate | **new** `duplicateNode` | copies `source.slice(range)` verbatim after the block | insertion point |
| Group / ungroup | `wrap` / `unwrap` | `:372`, `:397` | block(s) |
| List items, table rows/cols | `structural` | `htmlTablePlans.ts`, list plans `:621-645` | list / table |
| Image src/alt | `imageReplace` / `setAttribute` | `:310`, `:155` | attribute value |
| Edit locked block | `rawReplace` | `rawReplacePlan :599` | exactly the island range |

New planner work is limited to: `duplicateNode`, `moveToIndex` (multi-step move as one plan),
`insertBlockTemplate` (insert a multi-element template such as columns or a table skeleton), and
multi-block selection ops (delete/move/group a contiguous sibling run). Each must produce patches
inside a declared boundary and pass the existing validators; none bypasses `commitHtmlMutation`.

## 3. Block types

| Kind | Source shapes recognised | Editable | Inserter template |
|---|---|---|---|
| Paragraph | `p` | rich text (existing PM editor) | `<p></p>` |
| Heading | `h1`–`h6` | rich text; level via rename | `<h2></h2>` |
| List | `ul`, `ol` (items `li`) | items via PM; add/remove item via list plans | `<ul><li></li></ul>` |
| Quote | `blockquote` (+ optional `cite`/`footer`) | inner blocks | `<blockquote><p></p></blockquote>` |
| Code | `pre`, `pre > code` | plain text only (no marks); whitespace preserved | `<pre><code></code></pre>` |
| Image | `img`, `figure > img (+ figcaption)` | src/alt/caption | `<figure><img src="" alt=""><figcaption></figcaption></figure>` |
| Table | `table` | cells via PM; rows/cols via `htmlTablePlans.ts` | 2×2 skeleton with `thead` |
| Group | `div`, `section`, `article` containing ≥1 block | container: children are blocks | `<div></div>` |
| Columns | container whose children are ≥2 sibling block containers *and* whose CSS layout is flex/grid (computed in preview) | container; column add/remove = insert/delete child | `<div class="vr-columns" style="display:flex;gap:1rem"><div></div><div></div></div>` |
| Separator | `hr` | none | `<hr>` |
| Embed | `iframe`, `video`, `audio`, `object`, `embed` | **locked**; URL/attrs via properties panel only (`setAttribute`) | `<iframe src="" title=""></iframe>` behind a confirm (sandbox note) |
| Locked raw | `script`, `style`, `svg`, `form` + controls, `template`, `canvas`, custom elements (`-` in tag), unmapped/ambiguous nodes | **locked**; "Edit HTML" → `rawReplace` in a CodeMirror popover | n/a (insert "Custom HTML" creates one) |

Rules:

- **Classification is conservative.** A shape that matches nothing above is `Locked raw`, never
  coerced into the nearest type. This is the Gutenberg "Classic/HTML block" equivalent and the
  answer to non-representable HTML.
- **Columns detection never rewrites authored CSS.** Inserted columns use a self-contained inline
  style; existing layouts are recognised read-only and only add/remove children.
- **Embeds stay locked even though they have an inserter**, because they are `SOURCE_ONLY_TAGS`
  (`sourceMap.ts:88+`) and the Safe preview never executes them. Interactive preview shows them live.
- **Transforms are limited to `RENAMEABLE_TAGS`** (`htmlOperationPlanner.ts:78-96`) plus
  wrap/unwrap. Lossy transforms (table→paragraph, list→paragraph) are offered only when the planner
  can express them as a bounded inner regenerate and the scope is surfaced (`confirmBeforeCommit`).

## 4. UI

Scope: the block editor is a **mode of Safe preview**, not a new tab type or a new default.
View-first stays: opening HTML still shows the preview (`docs/FEATURES.md:106`). An "Edit blocks"
toggle in the HTML toolbar (`HtmlDocumentToolbars.tsx`) enters block mode; Escape with no active
text edit leaves it.

- **Block outline + selection.** Hover shows a 1px outline; click selects (outline + toolbar).
  Overlay is drawn by the parent over the iframe from bridge-reported geometry (same channel as
  today's Safe target capture), never by injecting editor chrome into the page DOM.
- **Block toolbar** (floating above the selected block, pinned to top on scroll like Gutenberg):
  block-type switcher (transform), drag handle, move ↑/↓, kind-specific controls (heading level,
  list ordered/unordered, image replace, table row/col), and a "⋯" menu: Duplicate, Insert before,
  Insert after, Group, Ungroup, Edit as HTML, Delete. Inline formatting stays in the existing
  `HtmlRichEditToolbar.tsx` while a text edit is active.
- **Inserter.** (a) "+" between blocks on hover and at the end of the body/group; (b) `/` at the
  start of an empty paragraph opens a filtered menu; (c) Enter at the end of a text block inserts
  a Paragraph after it (one `insertSibling` + focus). The menu lists §3 kinds with search.
- **Text editing.** Clicking into a selected text block mounts `HtmlSafeBlockEditor` on that block
  only (unchanged component). Leaving the block — click elsewhere, arrow past the edge, Escape —
  is "Done" (commit). Explicit Cancel remains in the toolbar. This removes the modal
  double-click/Done friction without changing the one-range-per-commit rule.
- **Drag-reorder.** Drag handle → drop indicator between sibling blocks of the *same parent* in
  phase 3; cross-parent drops (into/out of groups and columns) in phase 5. Drop = one `moveToIndex`
  plan.
- **List view** (phase 5): a left-side outline of the block tree, which doubles as the accessible
  reorder surface and as the navigation for long pages.
- **Locked blocks** render with a hatched badge "HTML — locked (script)" with the lock reason
  from `LockReason`; actions: Edit as HTML, Move, Duplicate, Delete. No inner selection.

## 5. Undo / redo

- **One block op = one engine commit = one history entry**, recorded by `useRecordBlockCommit`
  (`useHtmlBlockOps.ts:45`) with the engine's `inversePlan`, undone by `useHtmlBlockUndoRedo`
  (`useHtmlBlockUndoRedo.ts:39-60`). No second history.
- **Drag across N positions** is one `moveToIndex` plan (single inverse), not N swaps.
- **Composite gestures** (Enter-split creates a block *and* edits the old one; `/` replaces an
  empty paragraph with a template) are planned as one multi-patch `HtmlMutationPlan`. Plans already
  carry `patches[]` (`htmlMutationEngine.ts:59`) and `applyHtmlPatchSet` (`:198`) applies a set
  atomically. If a composite cannot be one plan, it is not offered.
- **Text typing inside a block** keeps ProseMirror's local undo while the block is active; on
  leaving the block the whole session collapses into one `replaceText` entry (today's Done
  behavior). Cmd+Z after leaving undoes the block session as a unit — matches Gutenberg's
  per-block coalescing closely enough and keeps the engine history coarse.
- **Source drawer interplay.** A source-drawer edit advances the revision; outstanding block
  inverse plans then fail their `expectedRevision`/`expectedText` checks and are refused visibly
  (fail closed) rather than applied. The drawer's own CodeMirror history stays separate, as today.
- **Selection restore**: each history entry stores the selected block's range post-commit; undo
  re-selects the block at the inverse plan's range.

## 6. Non-representable HTML

1. Anything whose tag is in `SOURCE_ONLY_TAGS` or contains `-` → Locked raw.
2. Any node without parse5 `sourceCodeLocation`, or whose range overlaps a sibling's (parser
   repair artefacts, implied `</p>`, foster-parented table content) → Locked raw, reason `unmapped`.
3. A container whose children cannot all be classified → the container itself is a Group whose
   unclassifiable children are Locked raw blocks (closes the old §9.1 gap at block level), unless
   the container has a locked *ancestor*, in which case the whole ancestor is one Locked raw block.
4. Locked blocks are byte-preserved: no op except `rawReplace` on that block may produce a patch
   intersecting its range. Enforced in the planner (reject) *and* by a new engine assertion
   "locked ranges outside the mutation boundary unchanged" (extension of `verifyDirectContainment`
   `:222`), so a planner bug cannot silently damage them.
5. Moves and duplicates copy locked blocks verbatim as opaque bytes (slice, not reserialize).
6. The shell (`doctype`, `<html>`, `<head>`) is never a block (`verifyShellInvariants` `:441`).

## 7. Accessibility

- Block canvas is a `role="application"`-free structure: the overlay exposes the selected block as
  a focusable `role="group"` with `aria-label="{Kind} block, {n} of {total}"` and
  `aria-roledescription="block"`.
- Keyboard model (mirrors Gutenberg): Up/Down at text edges moves to the previous/next block;
  Tab from a block goes to its toolbar (`role="toolbar"`, roving tabindex); Escape from text →
  block selection → leave block mode; Cmd/Ctrl+Opt+T / +Y insert before/after; Cmd/Ctrl+Shift+D
  duplicate; Shift+Opt+Z delete; Cmd/Ctrl+Shift+Opt+↑/↓ move. Check every binding against
  `useGlobalShortcuts.ts` before shipping (memory: ⌘K is taken by add-link).
- Drag is never the only reorder path: move buttons + shortcuts + List view.
- Live region (`aria-live="polite"`) announces commits ("Moved Paragraph to position 4", "Block
  deleted, Undo available") and refusals ("Cannot edit: locked script block").
- Inserter is a combobox with listbox semantics; `/` menu identical.
- Locked badge text is real text, not colour/hatch alone; focus outlines meet 3:1 contrast in both
  themes (reuse brand tokens; no new colours without PRODUCT.md token tests).

## 8. Performance on large pages

Targets (measured in hidden browser QA on a 5,000-block / ~2 MB fixture):

- **Block index build** ≤ 50 ms from a cached parse; parse itself already cached by checksum
  (LRU of 8, `sourceMap.ts:175-205`). Index is a flat array + `childPath` map, built lazily per
  container on expansion beyond depth 1.
- **Commit cost** is unchanged in kind: one plan, one splice, one validation, one reparse. The
  known O(n) costs per commit are reparse and parse-diagnostic comparison; acceptance tracks commit
  p95 ≤ 150 ms on the fixture, and if exceeded the first lever is diagnostic comparison windowed to
  the impact boundary (already parameterised `htmlMutationEngine.ts:291-296`).
- **Preview update**: keep the shipped promise of ≤1 iframe load per commit
  (`docs/FEATURES.md:116`). Phase 4 adds an optional in-place DOM patch of the affected block via
  the bridge for structure-only ops (move/delete/insert) with a full reload fallback on any
  mismatch.
- **Overlay**: only the selected and hovered blocks have DOM chrome; the "+" inserters are
  computed from hover position, not rendered per gap. List view virtualises rows.
- **No live ProseMirror per block**: at most one PM instance (the active text block), as today.

## 9. Phased rollout

Each phase ships behind the existing HTML Safe mode, is independently useful, and ends with a
journey in `scripts/qa-e2e-journeys.json` plus `pnpm typecheck && pnpm test && pnpm qa:browser`.
Per ViewRight rules, new coverage is outcome E2E journeys; superseded microtests are deleted and
recorded in `docs/TESTING.md`.

**Phase 1 — Block index and locked classification (no new mutations).**
Build `buildHtmlBlockIndex(source)` (new `htmlBlockIndex.ts`) + locked-range engine assertion.
Accept: on the fixture corpus (`shared/document_format_cases.tsv` HTML rows + a new mixed fixture
with script/svg/custom element/foster-parented table), every body element is either a typed block
or a Locked raw block with a reason; no ranges overlap; unit property test: for random sibling
`moveSiblingPlan`/`deleteNodePlan` commits, every locked range's bytes are identical
before/after. Engine refuses a deliberately bad plan touching a locked range.

**Phase 2 — Block mode: select, toolbar, transform, delete, duplicate, text editing.**
"Edit blocks" toggle, overlay selection, block toolbar, type switcher over `RENAMEABLE_TAGS`,
`duplicateNode`, delete, click-into-text with leave = Done.
Accept: journey edits a paragraph, transforms P→H2→P (attributes preserved byte-for-byte), deletes
and duplicates a block, undoes each (source returns to the exact prior bytes), and verifies a
Locked raw script block is byte-identical throughout. View-first unchanged: opening HTML still
lands in preview with no block chrome.

**Phase 3 — Inserter and reorder.**
"+" inserter, `/` menu, Enter-split composite plan, move buttons, same-parent drag with
`moveToIndex`, keyboard shortcuts, live-region announcements.
Accept: journey inserts each of Paragraph, Heading, List, Quote, Code, Image, Table, Separator,
Group, Custom HTML; reorders by drag and by keyboard; one Cmd+Z per gesture restores exact prior
bytes; drag across 5 positions = 1 history entry. Axe-clean on block mode; keyboard-only run
completes the same journey.

**Phase 4 — Containers and large pages.**
Group/ungroup, Columns insert + add/remove column, cross-parent move into/out of groups, in-place
bridge DOM patch for structural ops, perf fixture.
Accept: journey builds a 2-column layout, moves a block between columns, ungroups, undoes all;
5,000-block fixture meets §8 targets; preview iframe loads ≤1 per commit (counted).

**Phase 5 — List view, embeds, Gutenberg UX review.**
Outline panel with virtualised rows and keyboard reorder; Embed inserter (locked, properties
panel); multi-block selection (Shift+click) for delete/move/group.
Accept: #349 acceptance — one journey covers every block type in §3 plus undo/redo; a written UX
comparison against the WordPress block editor (inserter, toolbar, drag, list view, keyboard)
with screenshots from `/legion:audit-visual` light/dark × Mac/Windows widths, reviewed by Oracle;
Mac and Windows installed-build smoke.

## 10. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Block projection drifts from source after an edit (stale ids, wrong selection). | Index rebuilt from source per commit; selection carried by patch delta then re-resolved; mismatch → deselect, never guess. |
| R2 | Parser-repaired markup (implied tags, foster parenting) maps to ranges that overlap or don't exist. | `unmapped` lock reason; overlap check in phase 1 acceptance. |
| R3 | Users expect "clean HTML" output (Gutenberg normalises); ViewRight preserves their mess. | Product position: preservation is the feature. Offer explicit "Clean up block" (bounded inner regenerate, scope surfaced) rather than silent normalisation. |
| R4 | Block mode erodes view-first and the iframe/PM lifecycle risk that killed the full Visual mode (`HTML-EDITING-ARCHITECTURE.md` §8). | Opt-in toggle; one PM instance max; overlay in parent; keep `HtmlDocument.test.tsx` absence guard for whole-document Visual mode. |
| R5 | Columns detection is CSS-dependent and fragile. | Read-only recognition; only ViewRight-inserted columns get structural controls in phase 4; others are Groups. |
| R6 | Composite gestures not expressible as one plan → multi-entry undo. | Rule: not offered unless single plan. |
| R7 | Shortcut collisions with shell/global shortcuts and the PDF/Markdown editors. | Audit `useGlobalShortcuts.ts` per binding in phase 3; scope bindings to block-mode focus. |
| R8 | Pressure to make this a RightKit package prematurely. | `rightkit owns block-editor` returned no owner today; extract only when a second app consumes it. Record that decision when it arises. |
| R9 | Large-page commit latency from full reparse + diagnostics. | §8 targets; impact-windowed diagnostics first; incremental reparse only if still over. |
| R10 | Embed insertion introduces script-capable content into a file the user thought was static. | Embeds always Locked; insert behind confirm naming sandbox behaviour; Safe preview never executes them. |

## 11. Open questions (for Adrian only if Astra cannot settle)

- Should block mode be the default when a file was last edited in block mode (per-file memory),
  or always opt-in? Default here: always opt-in (view-first).
- Is "Clean up block" (R3) wanted in v1, or deferred?
