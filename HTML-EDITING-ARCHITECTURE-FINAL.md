> Historical (2026-08-18). Current state: docs/FEATURES.md.

# HTML Editing Architecture — source-range transaction engine

**Status:** implementation authority for planned HTML rich-editing work  
**Date:** 2026-08-18  
**Owner:** `src/documents/html/`  
**Canonical principle:** **ViewRight owns a source-range transaction engine. ProseMirror is one editing UI that proposes mutations to it.**

This document supersedes earlier HTML visual-editing architecture notes where they conflict with it.

The editor model must never become the source of truth. The original HTML source remains canonical. Rendered DOM, ProseMirror state, toolbar commands and page-builder-style controls are all views or mutation proposers over that source.

---

## 1. Goal

Let a user richly edit arbitrary hand-written HTML — text, headings, links, lists, images, tables and structure — while preserving source they did not edit.

Among the mature open-source editors surveyed, none was found that combines all of these properties at once:

- arbitrary pre-existing HTML rather than a proprietary block format;
- rich visual editing;
- source-location identity back to the original source string;
- local mutation of only the source ranges affected by an edit;
- preservation of untouched source outside those ranges.

Existing projects remain useful prior art, but ViewRight's source-range transaction layer is the differentiator and must remain the architectural centre.

---

## 2. Source of truth and trust model

### 2.1 Canonical truth

The canonical state is always the HTML source string owned by the current page buffer.

Not canonical:

- the iframe DOM;
- runtime-mutated DOM;
- ProseMirror documents;
- sanitised visual projections;
- toolbar state;
- editor overlays;
- source-map cache entries.

Every commit is computed against the current canonical source.

### 2.2 Rendered DOM is a locator, never authority

A click or selection in the preview may identify *where the user appears to be editing*. It does not identify the source mutation by itself.

This is especially important in Interactive mode, where authored scripts can:

- create nodes that never existed in source;
- delete or reorder nodes;
- alter text;
- change attributes;
- forge or replay public messages.

Therefore every preview event is an untrusted locator that the parent resolves again against current canonical source.

Runtime-created or parser-implied nodes with no source location are not directly editable through the visual transaction engine. They may offer **Edit in Source** instead.

### 2.3 No proprietary document model

ViewRight does not convert arbitrary HTML into a Gutenberg-, Elementor-, GrapesJS- or editor-owned canonical tree.

There is no hidden block grammar that the HTML must conform to after editing.

The source remains HTML.

---

## 3. Transaction contract

Four rules govern every visual mutation.

### 3.1 Hard textual containment

Every transaction declares an **allowed mutation boundary** in the *pre-edit canonical source*.

No source outside that boundary may change.

A commit that cannot express the requested edit using patches wholly contained inside that boundary is rejected. The commit path never silently widens it.

Widening, when necessary, happens earlier during operation planning, is visible to the user when meaningful, and produces a new declared boundary before commit.

### 3.2 Structural containment

Textual containment is necessary but not sufficient.

HTML parsing has tree-correction rules. A source edit entirely inside one range can cause the parser to reinterpret untouched source outside that range — for example through optional end tags, table insertion modes, foster parenting, or a newly introduced closing tag.

Therefore every transaction also declares an **allowed structural-impact boundary**.

The parsed interpretation of authored source outside that impact boundary must remain unchanged.

Formally:

```text
patch ranges ⊆ mutationBoundary ⊆ impactBoundary ⊆ editable body
```

The mutation boundary answers:

> Which source characters may this operation rewrite?

The impact boundary answers:

> Which source-backed structure may this operation legitimately cause the HTML parser to reinterpret?

A transaction that changes parsed ownership or structure outside the impact boundary is rejected even when its source patches are textually contained.

This is the load-bearing distinction that prevents a syntactically local patch from having a non-local render effect.

### 3.3 Fidelity objective

Inside the mutation boundary, change the smallest source subranges that represent the requested operation.

The mutation boundary is the **maximum permitted textual blast radius**, not the intended one.

The impact boundary is the **maximum permitted structural blast radius**, not permission to regenerate it.

Example:

```html
<p class="hero" data-id="7" style="margin:0">Hello</p>
```

Changing that paragraph to H2 should preserve the attributes and body:

```diff
- <p class="hero" data-id="7" style="margin:0">Hello</p>
+ <h2 class="hero" data-id="7" style="margin:0">Hello</h2>
```

It should not become:

```html
<h2>Hello</h2>
```

even though both outputs are inside the same outer element boundary.

### 3.4 Source surgery outranks reserialisation

Prefer operation-specific source edits over serialising a model back to HTML.

Preference order:

```text
text-node replacement
attribute-value replacement
tag-name replacement
zero-width insertion / local deletion
small local patch set
smallest structural-owner regeneration
fragment regeneration                         ← last resort
```

Fragment reserialisation is allowed only when a structural operation cannot safely be expressed as narrower source surgery.

### 3.5 Fail closed

Ambiguity is rejection.

Reject and leave canonical source untouched when any of these are true:

- the target cannot be uniquely resolved;
- the target has no source location;
- the operation boundary cannot be resolved;
- a patch falls outside its mutation boundary;
- patch ranges overlap ambiguously;
- the canonical revision changed;
- an expected source slice no longer matches;
- structural validation cannot prove containment;
- the result introduces disallowed parse damage;
- the result changes authored structure outside the declared impact boundary.

A visible refusal is preferable to a plausible wrong edit.

---

## 4. Terminology

### 4.1 Source ranges

Internally, source ranges are **JavaScript source-string offsets** compatible with `String.prototype.slice`.

Do not call them file-byte offsets.

The engine guarantees:

> untouched source-string content is identical.

Byte-level persistence — encoding detection, BOM retention, newline conversion and disk-write encoding — is a separate persistence-layer contract.

### 4.2 Mutation boundary

The largest source range whose characters the transaction may modify.

### 4.3 Structural-impact boundary

The largest source-backed region whose parsed structure may legitimately change.

For many simple operations it equals the selected element. For structural operations it may be wider.

Examples:

| Operation | Selection | Mutation boundary | Structural-impact boundary |
|---|---|---|---|
| Replace text in paragraph | text | text/inner range | paragraph |
| Bold simple text | text | paragraph inner / selected source span | paragraph |
| Rename `<p>` → `<h2>` | paragraph | paragraph outer range | paragraph |
| Edit `href` | link | attribute / link range | link |
| Add list item | list item | list | list |
| Add table row | cell/row | table | table |
| Add table column | cell | table | table |
| Wrap sibling blocks | selection | lowest valid owning ancestor | same or wider valid owner |

The operation resolver may choose narrower mutation boundaries where it can prove correctness.

---

## 5. A transaction is a patch set, not one patch

A single-patch API is insufficient for the fidelity objective.

Examples:

- renaming `<p>` to `<h2>` requires changing the opening and closing tag names;
- wrapping content requires an insertion before and an insertion after;
- adding a table column may require one insertion in every row;
- changing paired syntax can require multiple disjoint edits.

Forcing those operations into one contiguous replacement would regenerate untouched source between the edit points.

The core type is therefore an **atomic patch set**:

```ts
interface SourceRange {
  start: number;
  end: number;
}

interface HtmlSourcePatch {
  range: SourceRange;
  expectedText: string; // exact pre-edit source slice
  text: string;
}

interface HtmlMutationPlan {
  operation: HtmlOperation;

  // Identity of the canonical source revision this plan was built from.
  expectedRevision: HtmlRevision;

  mutationBoundary: SourceRange;
  impactBoundary: SourceRange;

  // Non-overlapping patches in pre-edit coordinates.
  patches: readonly HtmlSourcePatch[];
}
```

Rules:

1. Every patch range is expressed in the same pre-edit coordinate space.
2. `0 <= start <= end <= source.length`.
3. Every patch is contained in `mutationBoundary`.
4. The mutation boundary is contained in `impactBoundary`.
5. The impact boundary is contained in the editable body.
6. Patch ranges do not overlap.
7. Same-position insertions must be deterministically coalesced or explicitly ordered before commit.
8. Each patch carries the exact source text it expects to replace.
9. The whole plan commits atomically or not at all.

Apply non-overlapping patches from highest source offset to lowest so earlier offsets do not drift while applying the set.

---

## 6. Revision identity

The existing code currently uses more than one revision notion:

- `htmlSourcePatch.ts` uses an incrementing number;
- the live block path uses `sourceChecksum()`, currently a small non-cryptographic hash.

Neither should become the final engine's sole correctness guard.

A 32-bit-style convenience checksum is suitable for cache keys and fast stale hints, but the hard invariant should not depend on collision luck.

The final engine should use a revision token owned by the canonical page-buffer owner:

```ts
type HtmlRevision = string | number; // concrete representation is an implementation choice
```

Requirements:

- every canonical source replacement that changes content advances the revision;
- source-drawer writes advance it;
- visual commits advance it;
- disk reload/external-change replacement advances it;
- sub-page edits advance the relevant page revision;
- a no-op does not need to advance it.

`expectedRevision` is the coarse stale guard.

Each patch's `expectedText` is the exact local guard.

The combination means a mutation cannot apply to a different source revision or to a source slice that no longer matches what the planner inspected.

The existing `sourceChecksum()` may remain for caches and diagnostics unless there is another reason to replace it.

---

## 7. Transaction pipeline

```text
preview selection / command
        ↓
untrusted locator
        ↓
resolve current canonical source target
        ↓
resolveMutationPlan(selection, operation)
        ├─ mutationBoundary
        ├─ impactBoundary
        └─ operation-specific edit context
        ↓
contained editing UI / structural command / raw edit
        ↓
generate narrowest atomic patch set
        ↓
commitHtmlMutation(plan)
        ├─ validate revision
        ├─ validate ranges and expectedText
        ├─ validate patch-set non-overlap
        ├─ assert every patch ⊆ mutationBoundary
        ├─ assert mutationBoundary ⊆ impactBoundary
        ├─ assert impactBoundary ⊆ editable body
        ├─ apply patches to a candidate source
        ├─ verify source containment directly
        ├─ validate parse diagnostics
        ├─ validate structural containment
        ├─ validate shell / locked-source invariants
        ├─ compute inverse patch set
        └─ commit canonical source + one history entry
        ↓
reparse → rerender → rebuild source map
```

No visual operation is allowed to splice canonical source through a private path once this engine exists.

ProseMirror may propose semantic changes. It does not own commit semantics.

---

## 8. Direct source-containment check

Because every patch is inside one mutation boundary, the engine can prove the textual invariant directly.

Let:

```text
oldBoundary = [B.start, B.end)
delta = Σ(replacementLength - removedLength)
newBoundaryEnd = B.end + delta
```

After applying the patch set to a candidate source:

```text
candidate[0:B.start] == original[0:B.start]

candidate[newBoundaryEnd:] == original[B.end:]
```

Both must hold exactly.

This check is independent of ProseMirror, parse5 and the patch planner.

It proves that source text outside the mutation boundary did not change.

---

## 9. Structural-containment validation

### 9.1 Why it exists

This is valid source containment:

```text
all characters changed are inside the allowed range
```

but it is not sufficient if the edited HTML causes untouched authored source outside that range to be reparsed into a different structure.

The engine must therefore compare the full-document parse before and after the candidate edit.

### 9.2 Source-backed authored-node projection

Build a structural projection from parse5 for authored nodes with source locations.

For authored nodes wholly outside the old impact boundary, record enough identity to compare them after the patch set:

- tag name / node kind;
- original source-backed range;
- raw authored slice or a stable hash plus exact-slice fallback;
- nearest source-backed ancestor chain;
- relevant implied-ancestor/insertion-mode context when needed;
- source-backed sibling order.

After the patch set, translate coordinates after the mutation by the transaction delta and resolve the corresponding authored nodes in the candidate parse.

Authored nodes outside the structural-impact boundary must retain equivalent parsed ownership and ordering.

If an untouched source-backed node moves to another parent, becomes foster-parented, disappears into another parsing context, or otherwise changes structural interpretation outside the declared impact boundary, reject.

### 9.3 Boundary-adjacent parser effects

Validation must specifically cover HTML constructs where tree correction is non-local:

- tables and foster parenting;
- optional closing tags;
- list-item auto-closing;
- paragraph auto-closing;
- misnested formatting elements;
- template parsing contexts;
- foreign content boundaries;
- explicit closing tags inserted into a smaller mutation scope.

The implementation does not need a hand-written HTML parser. parse5 remains the parser. The transaction engine needs a before/after structural comparison around authored source outside the allowed impact region.

### 9.4 Parser-implied nodes

Parser-implied nodes may participate in structural signatures but cannot independently own a visual source mutation because they have no authored source range.

If a desired edit requires direct ownership of an implied node, fail closed or widen to an authored owner that can legitimately contain the operation.

---

## 10. Parse-error validation

The existing check in `htmlSourcePatch.ts` effectively proves only that `parse5.parse()` returned a document. HTML5 parsing intentionally repairs malformed markup, so that is not meaningful corruption validation.

Use `onParseError` and compare before/after diagnostics.

Policy:

- pre-existing parse errors elsewhere do not make the file uneditable;
- a structured visual operation must not introduce new parse damage outside its structural-impact boundary;
- normally it should introduce no new parse errors inside the impact boundary either;
- an explicit raw-source edit may use a deliberately different policy, because raw editing is allowed to author malformed HTML if the product chooses to permit that.

Diagnostics must be compared with coordinate translation rather than by naïve absolute offsets, because patch length changes move later source positions.

The validation goal is not “the whole document has zero parse errors.”

It is:

> this transaction did not introduce new parser damage outside the scope it owns.

---

## 11. Shell and body invariants

Visual transactions operate inside the editable body.

The engine must not permit visual patches to own:

- doctype;
- `<html>` open/close;
- `<head>` or its children;
- `<body>` open/close.

The source shell remains source-only.

Because parser effects can cross textual boundaries, structural validation must also ensure a body edit did not cause source that was previously interpreted inside the body to escape into a different document structure.

---

## 12. Locked content and raw islands

### 12.1 What already exists

Current code already has:

- `raw_html_island` in `htmlVisualSchema`;
- projection of locked content into inert placeholders;
- raw HTML stored on the island;
- raw-island serialization that emits `node.attrs.raw` verbatim;
- a separate raw-island textarea overlay;
- source-range metadata on raw islands.

So the raw-island mechanism is not hypothetical.

### 12.2 What is actually missing

The missing work is policy, coordinate ownership and UX wiring.

Current behaviour has two relevant forms:

1. `div` / `section` / `article` targets with locked descendants are conservatively rejected by `resolveSafeBlockTarget`.
2. Inline containers containing locked descendants may be projected as one raw island rather than as editable inline content surrounding a smaller island.

Therefore do not describe raw islands as simply “unreachable.”

The accurate statement is:

> Raw islands already participate in visual projection, but current target policy prevents some mixed block-level containers from entering the editor, and inline mixed-content fidelity is intentionally coarse.

### 12.3 Coordinate mapping

`projectHtmlForVisual()` reports offsets relative to the string it receives.

The current block editor sometimes parses a synthesised wrapper such as:

```text
<tag> + blockInnerHtml + </tag>
```

Those coordinates are not document-global.

A simple “add base offset” is not always enough when synthetic prefixes/suffixes are present.

The parser boundary must therefore carry an explicit coordinate transform:

```ts
interface FragmentSourceMap {
  fragmentToCanonical(offset: number): number | null;
  canonicalToFragment(offset: number): number | null;
}
```

For an unsynthesised canonical slice this may be a constant base offset.

For a synthesised wrapper it must account for wrapper-only characters, or — preferably — provenance-bearing parsing should avoid synthetic source where practical.

Never persist synthetic-wrapper offsets as if they were canonical source offsets.

### 12.4 Inline raw islands

The current `raw_html_island` is a block node.

If the product later needs:

```html
<p>Hello <custom-widget></custom-widget> world</p>
```

to keep `Hello` and `world` visually editable while the custom element is an atomic island, that requires an inline raw-island representation or another explicit mixed-inline strategy.

It is not required to ship the first richer block editor.

### 12.5 Raw editing

A raw island does not need an editable NodeView to preserve it.

A NodeView or scoped source overlay is only needed if the product wants to edit that island directly without opening the broader source drawer.

---

## 13. Current implementation inventory

### `sourceMap.ts`

Already provides:

- full-document parse5 source mapping;
- a source-map cache bounded to 8 entries;
- shell/body separation;
- direct body-child locations;
- text-node locations;
- attribute-value ranges;
- `resolveSafeBlockTarget`;
- rendered-element child paths;
- source checksums used as convenience identities.

Important caveats:

- parser-implied nodes have no source location;
- child-path matching is a locator convention, not canonical identity;
- interactive runtime DOM may not correspond to source;
- duplicate/shifted structures must still fail closed where uniqueness cannot be proven.

### `HtmlDocument.tsx`

This is the **live production block-commit path** today.

It:

- resolves the clicked block against current source;
- starts a block draft;
- checks source revision/slice identity on Done;
- directly splices the edited inner HTML into `innerRange`;
- records inverse history;
- updates the preview revision.

This is correct for the current narrow inner-block edit but is a private transaction path. It must converge into the common transaction engine rather than be copied for every new operation.

### `htmlSourcePatch.ts`

This is reusable historical machinery from the earlier richer Visual architecture.

It should be treated as a source of algorithms, not as the current transaction authority.

Known issues to fix before adapting it:

1. parse validation is effectively non-operative;
2. structural patch generation trusts positional correspondence too much;
3. attribute patching is image-specific and occurrence-index fragile;
4. it uses a revision notion incompatible with the live path;
5. `applyHtmlPatch` lacks hard range validation;
6. it assumes a single contiguous patch, which is insufficient for the source-surgery architecture;
7. its whole-body fallback is incompatible with bounded visual transactions.

### `htmlPmParse.ts`

Already contains a useful fragment schema for:

- paragraphs/headings;
- blockquotes;
- div/section/article;
- lists;
- code;
- tables;
- images;
- links/marks;
- `raw_html_island`.

The schema is an editing projection, not a lossless source model.

Do not make boundary resolution depend on its provenance attributes until canonical provenance is actually populated and verified for the relevant node types.

### `htmlPmSerialize.ts`

Useful as a fallback fragment serializer.

It is intentionally canonicalising and does not retain arbitrary source attributes for every node.

Therefore it must remain below source surgery in the preference order.

### `htmlVisualSanitize.ts`

Owns the safety projection into live editor DOM.

That security boundary remains separate from source fidelity:

- sanitisation decides what can become active editor DOM;
- the transaction engine decides what canonical source may change.

Do not conflate them.

### `HtmlSafeBlockEditor.tsx`

Current transient overlay:

- one boundary at a time;
- Bold / Italic;
- local ProseMirror history;
- Cancel / Done;
- no canonical source write while typing.

This is a good host for richer operations before considering a persistent whole-body editor.

---

## 14. Operation planning

Introduce an operation-aware resolver:

```ts
resolveMutationPlan(selection, operation, source)
  -> {
       target,
       mutationBoundary,
       impactBoundary,
       editContext
     }
  | rejection
```

It replaces the assumption that “clicked element == write range”.

Initial operation classes:

```text
replaceText
toggleMark
setLink
removeLink
setAttribute
renameBlock
insertSibling
deleteNode
wrap
unwrap
listInsertItem
listDeleteItem
tableInsertRow
tableDeleteRow
tableInsertColumn
tableDeleteColumn
imageInsert
imageReplace
rawReplace
```

Each operation owns:

- target eligibility;
- smallest safe mutation boundary;
- structural-impact boundary;
- patch-generation strategy;
- whether widening must be surfaced/confirmed;
- validation expectations.

---

## 15. Boundary visibility

The user must not be surprised by a broad operation scope.

Rules:

- ordinary text/mark edits inside the visible block need no modal confirmation;
- a command whose impact boundary is an obvious semantic owner of the command may proceed directly — e.g. “Add column” naturally owns the table;
- surprising widening must be surfaced before commit;
- no commit-time silent widening is permitted.

The UI should show the semantic owner when useful:

```text
Editing: Table
Operation: Add column
Scope: entire table structure
```

This is more meaningful than exposing raw numeric source ranges.

---

## 16. Common mutation authority

Create one transaction authority, conceptually:

```ts
commitHtmlMutation(source, plan): HtmlMutationResult
```

It owns:

- canonical revision verification;
- exact expected-slice checks;
- patch-set range validation;
- mutation/impact containment;
- patch application;
- textual containment proof;
- parser diagnostics;
- structural containment proof;
- shell/locked-region invariants;
- inverse generation;
- one canonical write;
- one history record;
- commit metadata for preview refresh.

No toolbar command, ProseMirror plugin, raw-island editor or structural control gets a private canonical splice after this exists.

---

## 17. Undo and redo

`commitHtmlMutation` should own **inverse generation**, because only the transaction authority knows the exact atomic patch set that was committed.

The per-page/document history layer should own **stack storage and navigation**.

So responsibility is:

```text
commitHtmlMutation
    → returns committed forward plan + exact inverse plan + revision metadata

page history
    → pushes record
    → undo asks transaction engine to apply inverse against expected revision
    → redo reapplies forward plan against expected revision
```

This keeps patch semantics centralized without making the transaction engine own UI history policy.

Undo/redo must use the same containment, staleness and validation machinery as forward edits.

A stale inverse fails closed.

---

## 18. Source drawer and visual editor reconciliation

There is one canonical page source and one revision stream.

Rules:

- visual draft typing does not change canonical source;
- source-drawer typing does;
- any canonical source change while a visual draft is open marks that draft stale;
- a stale visual draft cannot Done over newer source;
- opening the source drawer while a modified visual draft is active must resolve the draft according to the existing Done / Discard / Stay contract;
- a clean visual draft may close without a canonical write;
- no attempt is made to live-merge two simultaneous editors over the same range in the first implementation.

This is intentionally conservative.

Multi-surface collaborative reconciliation is not required for rich HTML editing.

---

## 19. Performance and resource posture

The transaction architecture does not require a long-lived whole-body rich editor.

For the preferred path:

- source map parsing is already cached and bounded;
- the rich editor exists only for the active edit boundary;
- draft typing does not rebuild the full canonical source;
- canonical source changes once on Done;
- the preview rebuilds once for the committed revision;
- Cancel does not write source;
- inactive pages do not need a live ProseMirror instance merely because they are editable.

A persistent **selection surface** may remain mounted while still creating the rich editor only for an active boundary.

A persistent **whole-body ProseMirror document** is a separate option with higher steady-state editor/resource cost and should exist only if a demonstrated UX requirement cannot be met by boundary editing.

---

## 20. Security posture

The rich editor must never execute authored script content.

Locked/script-bearing content is represented inertly inside the editing projection.

Interactive preview messages remain untrusted.

The transaction engine receives:

```text
current canonical source
+ validated source-backed target
+ explicit operation
```

not “whatever the iframe DOM currently looks like”.

This preserves the existing Safe/Interactive trust split.

---

## 21. Implementation sequence

Each stage should ship independently.

### Stage 0 — codify the contract

Add shared types and tests for:

- source-string ranges;
- mutation boundary;
- structural-impact boundary;
- atomic patch sets;
- exact expected-slice guards;
- fail-closed behavior.

Do not change UX yet.

### Stage 1 — build `commitHtmlMutation`

Centralize canonical mutation before expanding features.

Implement:

- range/bounds validation;
- non-overlap validation;
- deterministic multi-patch application;
- canonical revision token;
- exact `expectedText` checks;
- direct source-containment proof;
- parse diagnostics;
- structural-containment validation;
- shell/body constraints;
- inverse-plan generation.

Adapt useful code from `htmlSourcePatch.ts`; do not adopt its whole-body fallback or single-patch assumption.

Route the current Bold/Italic Done path through this engine first.

This proves the authority layer before broader operations depend on it.

### Stage 2 — operation-aware target/boundary resolution

Add `resolveMutationPlan(selection, operation)`.

Keep rendered events as hints.

Add mutation and structural-impact boundaries.

Surface meaningful structural scope in the UI.

### Stage 3 — finish mixed-content/raw-island integration

- preserve existing raw-island projection/serialization;
- stop rejecting eligible block containers merely because a protected descendant can be represented safely as an island;
- add explicit canonical coordinate transforms for fragment parsing;
- test raw-island exact preservation during sibling edits;
- keep inline mixed-content limitations explicit;
- add a NodeView/scoped raw editor only if direct island editing is required.

### Stage 4 — add narrow rich operations

Start with operations that fit local surgery well:

- link create/edit/remove;
- inline code;
- strikethrough;
- simple attribute changes;
- block tag rename.

For each, write the source-surgery planner before exposing the toolbar control.

### Stage 5 — structural operations

Add:

- list item insertion/removal;
- wrap/unwrap;
- image insert/replace;
- table row operations;
- table column operations.

Use multi-patch plans where that preserves more source than structural regeneration.

Regenerate the smallest structural owner only when narrower surgery is not safe.

### Stage 6 — persistent selection surface, if useful

Keep the rendered page mounted and make rich editing feel page-builder-like:

- select element;
- contextual toolbar;
- drag/move/duplicate where supported;
- properties/attributes;
- one transaction owner at a time.

The canonical model remains source ranges, not a component tree.

### Stage 7 — whole-body editor only if proven necessary

A whole-body ProseMirror surface is not the target architecture.

It is an optional UI that may be added only if stages 0–6 cannot provide a required experience.

If introduced, it still proposes bounded mutation plans to the same transaction engine. It never receives permission to serialize the whole body back to canonical source as a generic fallback.

---

## 22. Acceptance contract

The implementation is not complete until these cases are covered.

### Containment

- text edit changes only its exact source slice;
- attribute edit preserves surrounding quote style and unrelated attributes where possible;
- block rename changes only the required tag-name ranges;
- wrap uses insertion patches rather than rewriting untouched interior source when safe;
- multi-patch transaction changes nothing outside its mutation boundary;
- parser-induced structural change outside the impact boundary is rejected.

### Target identity

- runtime-created DOM target rejects;
- parser-implied target rejects;
- cross-page locator rejects;
- stale locator rejects;
- ambiguous duplicate structure rejects rather than guessing.

### Raw islands

- locked subtree raw source survives sibling edits exactly;
- container with representable locked child can remain editable around that child;
- synthetic-fragment offsets are never treated as canonical offsets;
- inline mixed-content limitations are tested explicitly.

### Malformed HTML

- pre-existing parse errors elsewhere do not block an unrelated safe edit;
- new parse damage outside the impact boundary rejects;
- table/optional-tag/foster-parenting fixtures prove structural containment.

### Draft lifecycle

- draft typing: zero canonical writes;
- local undo while draft open: zero canonical writes;
- Cancel/Escape: zero canonical writes and zero document-history entries;
- Done: one atomic canonical transaction and one history entry;
- source change while draft open: draft becomes stale and Done rejects.

### History

- undo restores exact pre-transaction source;
- redo restores exact committed source;
- stale undo/redo rejects rather than guessing.

### Preview lifecycle

- one successful Done advances rendered revision once;
- preview refreshes at most once for that revision;
- saving an already-rendered revision does not reload it;
- a rejected transaction does not refresh preview.

### Resource behavior

- opening/closing a boundary editor releases its ProseMirror instance and observers;
- no new long-lived editor per inactive tab is introduced by stages 0–6;
- caches remain bounded.

---

## 23. Prior art — reference, not dependency

| Project | Mine | Do not copy |
|---|---|---|
| ContentTools / ContentEdit (MIT) | Editable regions in a rendered page; changed-region save model; element interaction patterns | Old stack; region regeneration as persistence model |
| Gutenberg (GPL) | Explicit transaction/block ownership; nested structural ownership | WordPress block-comment grammar and canonical block model |
| ProseMirror / TipTap (MIT) | Rich fragment editing, commands, selection/history behavior | Whole-document canonical ownership |
| CKEditor 5 + GHS (GPL-2.0-or-later / commercial) | Fidelity and feature-surface ideas | Dependency under current proprietary embedding constraints unless licensing terms are deliberately accepted |
| Silex (copyleft) | Page-builder behavior ideas | Dependency under current proprietary embedding constraints unless licensing obligations are deliberately accepted |
| GrapesJS (BSD-3) | Structural UX: selection, move, duplicate, resize, layers/assets | Component tree as canonical source of truth |
| Squire (MIT) | Direct HTML editing principles | DOM-level fidelity as a substitute for original-source fidelity |

The architectural lesson from all of them is not “pick an editor”.

It is:

> borrow the interaction and editing machinery; keep ViewRight's source transaction layer in charge.

---

## 24. Non-goals

- Converting arbitrary HTML into a proprietary block format.
- Round-tripping the whole document through an editor model.
- Treating runtime DOM as canonical.
- Allowing a visual operation to widen its mutation boundary during commit.
- Byte-preserving the fragment the user explicitly edits when narrower preservation is impossible.
- Editing doctype / `<html>` / `<head>` through the visual surface.
- Building live collaborative conflict resolution between source drawer and visual editor.
- Introducing a whole-body rich editor merely to obtain a richer toolbar.

---

## 25. Design decisions that are no longer open

These should not be re-litigated during implementation unless new evidence invalidates them.

1. **Canonical source stays the HTML string.**
2. **ProseMirror is a proposer, not the persistence model.**
3. **Transactions are atomic patch sets, not single replacements.**
4. **Every transaction has both a mutation boundary and a structural-impact boundary.**
5. **Textual containment and structural containment are both required.**
6. **Source surgery is preferred over fragment reserialisation.**
7. **All visual canonical writes converge through one mutation authority.**
8. **Runtime DOM events are untrusted locators.**
9. **Ambiguity fails closed.**
10. **Whole-body ProseMirror is optional and last, not the target architecture.**

---

## 26. Remaining product questions

Only product-policy questions remain:

1. When should broad structural scope require an explicit confirmation versus merely a visible scope indicator?
2. Which structural operations belong in the first rich-toolbar release?
3. Should raw islands get a direct scoped-source editor, or should they continue to route to the source drawer?
4. Does the persistent selection surface need drag/reorder in the first version, or only contextual editing/properties?

None of these changes the transaction architecture.

---

## Final architecture

```text
                    ORIGINAL HTML SOURCE
                    canonical, always
                           │
                           ▼
                 parse5 source identity
                           │
                           ▼
                  rendered preview DOM
                    untrusted locator
                           │
                           ▼
               selection + explicit operation
                           │
                           ▼
                 resolveMutationPlan()
                 ┌─────────┴─────────┐
                 │                   │
        mutation boundary     impact boundary
          text may change     parse may change
                 │                   │
                 └─────────┬─────────┘
                           ▼
                   contained editor
                    / structural op
                           │
                           ▼
             operation-specific patch planner
                           │
                           ▼
                ATOMIC SOURCE PATCH SET
                 patch 1, patch 2, ...
                           │
                           ▼
                 commitHtmlMutation()
                  revision / exact slices
                  range + overlap checks
                  textual containment
                  parser diagnostics
                  structural containment
                  shell / lock invariants
                  inverse generation
                           │
                           ▼
                    ONE SOURCE COMMIT
                           │
                           ▼
                  reparse / rerender / remap
```

**If an operation cannot prove that both its source changes and its parser effects stay within the scopes the user agreed to, ViewRight does not guess. It refuses the visual edit and leaves the source untouched.**
