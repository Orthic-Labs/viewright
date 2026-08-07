# Packet 04 — ProseMirror projection and changed-block source patching

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-03.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 05.

**Original combined-dispatch section:** 14

---

**Total elapsed-clock budget:** 480 minutes  
**File ceiling:** 24 changed + created files  
**Changed-line ceiling:** 3,750 insertions + deletions  
**Inputs:** Packets 01–03; `MarkdownEditor.tsx`, `markdownHybridSchema.ts`, `markdownHybridMarkdown.ts`, `pmMarkdownSerialize.ts`, `markdownHybridDom.ts`, `MarkdownProtectedBlock.tsx`, ProseMirror transaction/selection APIs  
**Expected code volume:** 2,850 lines at 7 lines/minute = 408 typing minutes; inspect 20, baseline 8, tests 34, verification 6, report 4.

## 14.1 Fixed plan

```text
0–20: inspect PM schema, parse/serialize, composition, NodeViews, and current history
20–28: run PM/core baseline tests
28–436: implement canonical projection, block patching, selection bridge, and sync
436–470: implement and run PM/core integration tests
470–476: run typecheck and build
476–480: report and update ledger
```

## 14.2 Create files

```text
src/documents/markdown/projection/MarkdownProjection.ts
src/documents/markdown/projection/MarkdownProjection.test.ts
src/documents/markdown/projection/pmSourcePatch.ts
src/documents/markdown/projection/pmSourcePatch.test.ts
src/documents/markdown/projection/pmProjectionSync.ts
src/documents/markdown/projection/pmProjectionSync.test.ts
src/documents/markdown/projection/pmSelectionBridge.ts
src/documents/markdown/projection/pmSelectionBridge.test.ts
```

Modify:

```text
src/documents/markdown/markdownHybridSchema.ts
src/documents/markdown/markdownHybridMarkdown.ts
src/documents/markdown/MarkdownEditor.tsx
src/documents/markdown/MarkdownSplitPane.tsx
src/documents/markdown/MarkdownProtectedBlock.tsx
src/documents/markdown/pmMarkdownSerialize.ts
```

## 14.3 Top-level projection attributes

Every top-level direct block and `raw_block` must have:

```ts
blockId: { default: "" },
sourceFrom: { default: -1 },
sourceTo: { default: -1 },
prefixFrom: { default: -1 },
prefixTo: { default: -1 },
rawSignature: { default: "" },
```

Heading also retains `level`. Lists retain `start`.

Do not attach source ranges to text nodes.

DOM attributes:

```ts
function sourceDomAttrs(node: ProseMirrorNode): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (node.attrs.blockId) attrs["data-md-block-id"] = node.attrs.blockId;
  if (node.attrs.sourceFrom >= 0)
    attrs["data-source-from"] = String(node.attrs.sourceFrom);
  if (node.attrs.sourceTo >= 0)
    attrs["data-source-to"] = String(node.attrs.sourceTo);
  return attrs;
}
```

`blockId` is internal; it may appear in DOM for lookup but not in exported output.

## 14.4 Canonical projection builder

Refactor:

```ts
export function markdownToPmDoc(
  logicalSource: string,
  sourceMap?: MarkdownSourceMap,
): ProseMirrorNode;
```

When `sourceMap` is supplied:

1. map each top-level mdast node by exact `[start,end)` and kind;
2. attach the matched top-level ID and ranges;
3. attach prefix range;
4. calculate `rawSignature`;
5. fall back to an empty ID only when no match exists;
6. assert in development/tests that every parsed top-level node matched.

`MarkdownProjection.ts` exports:

```ts
export function buildMarkdownProjection(
  snapshot: MarkdownDocumentSnapshot,
): ProseMirrorNode {
  return markdownToPmDoc(snapshot.logicalSource, snapshot.sourceMap);
}
```

## 14.5 Editable signature

Replace `textContent === rawText` as the sole unchanged check.

```ts
export function pmEditableSignature(node: ProseMirrorNode): string {
  switch (node.type.name) {
    case "paragraph":
      return `paragraph\0${pmInlineToMarkdown(node)}`;
    case "heading":
      return `heading:${node.attrs.level}\0${pmInlineToMarkdown(node)}`;
    case "blockquote":
      return `blockquote\0${childBlocksToMarkdown(node)}`;
    case "bullet_list":
      return `bullet\0${pmListToMarkdown(node)}`;
    case "ordered_list":
      return `ordered:${node.attrs.start}\0${pmListToMarkdown(node)}`;
    case "raw_block":
      return `raw\0${String(node.attrs.rawSource ?? "")}`;
    default:
      return `${node.type.name}\0${node.textContent}`;
  }
}
```

When parsing, set `rawSignature=pmEditableSignature(createdNode)` after node creation. Because ProseMirror nodes are immutable, create the node once, compute the signature, then recreate it with the signature or use a helper that computes from the source mdast before creation.

`pmBlockToMarkdown`:

```ts
export function pmBlockToMarkdown(node: ProseMirrorNode): string {
  if (
    node.attrs.rawSource != null &&
    node.attrs.rawSignature &&
    pmEditableSignature(node) === node.attrs.rawSignature
  ) {
    return String(node.attrs.rawSource);
  }
  // serialize changed node
}
```

A heading-level change must therefore serialize even when text is unchanged.

## 14.6 Projection selection bridge

Required shape:

```ts
export interface PmProjectionPoint {
  blockId: MarkdownNodeId | null;
  textOffset: number;
  assoc: -1 | 1;
}

export interface PmProjectionSelection {
  anchor: PmProjectionPoint;
  head: PmProjectionPoint;
}
```

Functions:

```ts
export function pmSelectionToProjection(
  doc: ProseMirrorNode,
  selection: Selection,
): PmProjectionSelection;

export function projectionSelectionToPm(
  doc: ProseMirrorNode,
  selection: PmProjectionSelection,
): Selection;
```

Algorithm:

- find the containing top-level block for each PM position;
- calculate text offset by traversing text descendants up to the position;
- count leaf atoms as one replacement character;
- preserve association;
- restore by locating same `blockId`;
- if missing, use nearest surviving source-order block;
- clamp text offset;
- return `TextSelection.near` for invalid exact positions;
- handle empty doc and all-raw doc.

Do not infer logical source offsets from PM positions.

## 14.7 Ordinary changed-block patch

`pmSourcePatch.ts`:

```ts
export interface PmSourcePatchInput {
  snapshot: MarkdownDocumentSnapshot;
  oldDoc: ProseMirrorNode;
  newDoc: ProseMirrorNode;
  transaction: Transaction;
  surfaceId: string;
  commandSequence: number;
}

export function pmTransactionToMarkdownCommand(
  input: PmSourcePatchInput,
): MarkdownCommand | null;
```

Fast path prerequisites:

- same top-level child count;
- same nonempty `blockId` at every index;
- no top-level reorder;
- every changed node has a source-map node;
- changed source ranges do not overlap.

Changed node test:

```ts
const contentChanged =
  !oldNode.content.eq(newNode.content) ||
  pmEditableSignature(oldNode) !== pmEditableSignature(newNode);
```

For each changed index:

```ts
{
  from: sourceNode.range.from,
  to: sourceNode.range.to,
  insert: pmBlockToMarkdown(newNode),
  lineEndingPolicy: "inherit",
}
```

Preserve changed block IDs.

Label/coalescing:

- one changed block, no top-level structure change:
  - deletion transaction → `Delete`, `hybrid:<blockId>:delete`;
  - otherwise → `Typing`, `hybrid:<blockId>:typing`;
- more than one changed block → `Hybrid edit`, isolated.

## 14.8 Structural fallback

When fast path fails:

1. serialize `newDoc` through `pmDocToMarkdown`;
2. compare to `snapshot.logicalSource`;
3. use `diffLogicalMarkdown`;
4. label from transaction (`Paste`, `Split block`, `Join blocks`, `Hybrid structure edit`);
5. isolate history;
6. preserve IDs of old top-level blocks still present in new PM attrs.

The fallback may replace a broad source span, but inserted text must include every untouched block exactly as stored by `pmDocToMarkdown`.

## 14.9 Transaction flow

Remove:

```ts
import { history, redo, undo } from "prosemirror-history";
history()
"Mod-z": undo
```

Add core history bindings:

```ts
keymap({
  "Mod-z": () => core.undo(surfaceId).status === "applied",
  "Mod-y": () => core.redo(surfaceId).status === "applied",
  "Mod-Shift-z": () => core.redo(surfaceId).status === "applied",
})
```

Normal dispatch:

1. if transaction has `MARKDOWN_CORE_SYNC_META`, apply/update PM state only;
2. otherwise apply to obtain `nextState`;
3. build core command from old/new docs;
4. if no document change:
   - update PM state;
5. if command exists:
   - call `core.apply(command)` synchronously;
6. if applied:
   - update PM state;
   - set applied revision;
   - queue metadata reconciliation;
7. if stale/invalid:
   - do not retain next source authority;
   - replace projection from current core snapshot;
   - toast only invalid errors.

## 14.10 Composition

Do not publish partial IME composition as independent core commands.

On `compositionstart`:

```ts
compositionRef.current = {
  revision: core.getSnapshot().revision,
  startDoc: view.state.doc,
  selectionBefore: pmSelectionToProjection(...),
};
```

While composing:

- apply PM transactions locally;
- do not call core.

On `compositionend`:

1. read stored baseline;
2. build one command from baseline doc to current PM doc;
3. expectedRevision is baseline revision;
4. label `Typing`;
5. coalesceKey includes target block;
6. if stale:
   - replace from core;
   - show `Document changed while text composition was active`;
7. clear composition state.

External core commit while composing is not projected until composition ends. Record a pending snapshot; stale handling then resolves it.

## 14.11 Core-to-PM synchronization

`pmProjectionSync.ts` exports:

```ts
export const MARKDOWN_CORE_SYNC_META =
  "viewright:markdown-core-sync";

export function syncPmProjection(args: {
  view: EditorView;
  snapshot: MarkdownDocumentSnapshot;
  appliedRevision: number;
  localSurfaceId: string;
}): number;
```

### Same-surface commit

When:

- `lastCommit.surfaceId === localSurfaceId`;
- `lastCommit.revisionBefore === appliedRevision`;
- PM source serialization equals snapshot logical source;

perform metadata reconciliation only:

- build canonical projection;
- for each top-level index with same block ID:
  - update attrs through `setNodeMarkup` when attrs differ;
- mark transaction with sync meta;
- do not add history;
- preserve selection.

If structure differs, use affected-block replacement.

### Other-surface commit

Build canonical projection.

Attempt minimal affected-span replacement:

1. old affected IDs = `lastCommit.affectedOldNodeIds`;
2. locate their top-level indices in current PM doc;
3. new affected IDs = `lastCommit.affectedNewNodeIds`;
4. locate their indices in canonical doc;
5. each index set must be empty or contiguous;
6. unaffected prefix and suffix block-ID sequences must match;
7. replace the minimal old PM top-level range with canonical content;
8. restore selection through `PmProjectionSelection`.

If any condition fails, replace the full PM document content.

Full replacement is tagged sync and does not affect core history.

## 14.12 Source-typing batching

CodeMirror may commit once per keystroke. Do not synchronously rebuild PM for every source keystroke.

In `MarkdownEditor`, core subscription/projection effect:

- same-surface hybrid commits sync immediately;
- source-origin commits schedule one animation-frame sync;
- merge affected ID sets until the scheduled sync;
- use the latest snapshot;
- if more than 32 revisions accumulate, full replace;
- cancel on unmount;
- never delay source publication or diagnostics, only PM projection repaint.

## 14.13 Protected NodeView compatibility

Do not implement block forms yet.

Update `RenderedRawBlockView` so:

- `update()` accepts metadata attr changes;
- node identity is `blockId`;
- existing task toggle still creates a PM transaction, which Packet 04 routes through the core;
- double-click source jump remains;
- no direct source mutation bypasses PM/core.

Packet 09 will replace direct NodeView source editing with explicit core commands.

## 14.14 MarkdownSplitPane props

Pass:

```tsx
<MarkdownEditor
  core={core}
  snapshot={snapshot}
  ...
/>
```

Remove legacy MarkdownEditor `text` / `onChange` authority. It may retain `text` temporarily only as a derived alias during migration, but the final Packet 04 API must be core/snapshot-based.

## 14.15 Cross-surface history tests

Required sequence:

1. type `A` in hybrid;
2. type `B` in source;
3. execute programmatic core command `C`;
4. undo:
   - removes C;
5. undo:
   - removes B;
6. undo:
   - removes A;
7. redo three times restores exact raw source and line-ending vector.

Also test reverse surface order.

## 14.16 Additional tests

- no ProseMirror history import/plugin;
- direct paragraph patch changes only its exact source range;
- heading level changes serialize;
- multiple changed blocks;
- split/join fallback;
- raw source of unrelated blocks exact;
- PM-origin commit publishes once;
- source-origin commit patches affected block;
- metadata-only sync does not emit core command;
- selection preservation;
- IME one command;
- stale composition conflict;
- NodeView task toggle uses core;
- 100 source keystrokes batch projection paint;
- PM editor not remounted by source drawer toggle;
- undo after Save As.

## 14.17 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/projection/MarkdownProjection.test.ts \
  src/documents/markdown/projection/pmSourcePatch.test.ts \
  src/documents/markdown/projection/pmProjectionSync.test.ts \
  src/documents/markdown/projection/pmSelectionBridge.test.ts \
  src/documents/markdown/MarkdownEditor.test.tsx \
  src/documents/markdown/MarkdownEditor.behavior.test.tsx \
  src/documents/markdown/MarkdownSplitPane.test.tsx \
  src/documents/markdown/pmMarkdownCorpus.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
```

## 14.18 Acceptance criteria

- ProseMirror is a projection, not a document authority.
- Built-in PM history is removed.
- Ordinary edits patch changed block ranges.
- Structural edits use a lossless fallback.
- Source and hybrid share global undo/redo.
- Source positions and IDs are refreshed after every commit.
- IME composition is one revision-checked command.
- Untouched blocks retain exact source.


---

