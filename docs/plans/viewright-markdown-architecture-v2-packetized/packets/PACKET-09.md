# Packet 09 — Protected-block framework and direct inline atoms

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-08.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 10.

**Original combined-dispatch section:** 19

---

**Total elapsed-clock budget:** 480 minutes  
**File ceiling:** 28 changed + created files  
**Changed-line ceiling:** 3,850 insertions + deletions  
**Inputs:** Core/projection/source map; `MarkdownProtectedBlock.tsx`, schema/parser/serializer, `renderNodes.tsx`, `Math.tsx`, asset helpers, footnotes, toolbar primitives  
**Expected code volume:** 2,950 lines at 7 lines/minute = 422 typing minutes; inspect 18, baseline 8, tests 24, verification/report 8.

## 19.1 Fixed plan

```text
0–18: inspect NodeView lifecycle, source-map inline nodes, serializer, and current task toggle
18–26: run projection/protected-block baseline tests
26–448: implement draft protocol, generic editor, inline schema/nodes/editors, and source commands
448–472: run focused tests
472–480: run typecheck/build/browser QA and report
```

## 19.2 Create framework files

```text
src/documents/markdown/blockEditing/types.ts
src/documents/markdown/blockEditing/blockDraft.ts
src/documents/markdown/blockEditing/blockDraft.test.ts
src/documents/markdown/blockEditing/protectedBlockKind.ts
src/documents/markdown/blockEditing/protectedBlockKind.test.ts
src/documents/markdown/blockEditing/MarkdownBlockEditorShell.tsx
src/documents/markdown/blockEditing/MarkdownBlockEditorShell.test.tsx
src/documents/markdown/blockEditing/MarkdownMiniSourceEditor.tsx
src/documents/markdown/blockEditing/MarkdownProtectedBlockHost.tsx
```

Create inline files:

```text
src/documents/markdown/inlineEditing/inlineMarkdownSerialize.ts
src/documents/markdown/inlineEditing/inlineMarkdownSerialize.test.ts
src/documents/markdown/inlineEditing/MarkdownImageNodeView.tsx
src/documents/markdown/inlineEditing/MarkdownImageNodeView.test.tsx
src/documents/markdown/inlineEditing/MarkdownMathNodeView.tsx
src/documents/markdown/inlineEditing/MarkdownMathNodeView.test.tsx
src/documents/markdown/inlineEditing/MarkdownFootnoteReferenceNodeView.tsx
src/documents/markdown/inlineEditing/MarkdownFootnoteReferenceNodeView.test.tsx
```

## 19.3 Block kinds

```ts
export type MarkdownProtectedBlockKind =
  | "table"
  | "code"
  | "mermaid"
  | "math"
  | "task-list"
  | "callout"
  | "footnote-definition"
  | "semantic"
  | "html"
  | "unknown";
```

Classify through `parseToTree` and existing detectors, not UI-label regexes.

## 19.4 Draft identity

```ts
export interface MarkdownBlockDraftIdentity {
  nodeId: MarkdownNodeId;
  baseRevision: number;
  baseRawHash: string;
}

export interface MarkdownBlockDraft {
  identity: MarkdownBlockDraftIdentity;
  kind: MarkdownProtectedBlockKind;
  originalSource: string;
  draftSource: string;
  dirty: boolean;
}
```

Apply resolution:

```ts
export type MarkdownDraftResolution =
  | {
      status: "ready";
      currentRevision: number;
      currentNode: MarkdownSourceNode;
    }
  | {
      status: "deleted";
    }
  | {
      status: "conflict";
      currentRevision: number;
      currentNode: MarkdownSourceNode;
    };
```

Rules:

- node absent → deleted;
- node exists and rawHash equals baseRawHash → ready even when revision advanced elsewhere;
- node rawHash differs → conflict;
- conflict requires `Reload` or `Keep editing`;
- Reload adopts current source/hash/revision;
- Keep editing adopts current hash/revision as baseline while retaining draft;
- Apply after Keep editing explicitly overwrites current node source.

## 19.5 Core block replacement

One owner:

```ts
export function replaceProtectedBlockCommand(args: {
  snapshot: MarkdownDocumentSnapshot;
  identity: MarkdownBlockDraftIdentity;
  nextSource: string;
  label: string;
}): MarkdownCommand | null;
```

It:

1. resolves node by ID;
2. checks conflict;
3. replaces exact `[range.from, range.to)`;
4. uses `inherit`;
5. preserves node ID;
6. isolates history;
7. origin `block-editor`.

No block editor dispatches `setNodeMarkup`.

## 19.6 Generic editor

Every protected block gets:

- visible edit affordance;
- live rendered preview;
- Raw source tab;
- Apply/Cancel/Source;
- parser error;
- revision conflict UI;
- `Mod+Enter` Apply;
- Escape Cancel;
- one core history event.

Mini source editor may have local CodeMirror history because its draft is not committed. It must not register the global search provider or publish source.

## 19.7 NodeView

`RenderedRawBlockView`:

- identity from `blockId`;
- renders `MarkdownProtectedBlockHost`;
- receives `core`;
- receives latest snapshot through a mutable render context;
- `update` refreshes attrs;
- `stopEvent` returns true only inside `[data-vr-block-editor]`;
- `ignoreMutation` remains true;
- double-click source jump remains;
- task click temporarily uses a core exact-source command;
- destroys root/listeners.

No source write occurs on blur.

## 19.8 Inline schema

Add inline atom nodes with:

```ts
nodeId
rawSource
rawHash
sourceFrom
sourceTo
```

Nodes:

- `image`
- `inline_math`
- `footnote_reference`

Paragraphs containing these remain direct editable paragraphs.

## 19.9 Inline parse/serialize

Parse from mdast with exact source slices and source-map node IDs.

Serializer rule:

- unchanged editable attributes → exact `rawSource`;
- changed image → minimally escaped `![alt](url "title")`;
- changed inline math → `$value$`, or `\(value\)` when dollar syntax unsafe;
- changed footnote ref → `[^identifier]`.

Do not normalize reference-style image syntax until edited.

## 19.10 Inline editors use core directly

Inline draft identity is the inline node ID/hash/revision.

Apply exact inline source range through core, preserving inline and parent block IDs where reconciliation permits.

Image editor:

- alt;
- path;
- title;
- replace using transactional asset helper;
- convert data URI;
- copy path;
- local brokered preview.

Math editor:

- TeX;
- live KaTeX;
- validation;
- trust false.

Footnote-reference editor:

- identifier;
- dropdown of definitions;
- create missing definition as one multi-edit core command;
- duplicate-safe identifier.

## 19.11 PM NodeViews

Register inline NodeViews. Controls are not exported.

Keyboard:

- select atom;
- Enter opens;
- Backspace/Delete removes through normal PM transaction/core bridge;
- Escape restores selection;
- Tab only enters controls when open.

## 19.12 Full-document render context

Protected blocks use full document:

- footnote definitions;
- heading IDs;
- link context;
- safe HTML setting later;
- current theme.

A footnote reference inside a task/callout resolves to a definition elsewhere.

## 19.13 Tests

- draft rebase over unrelated edit;
- conflict on target edit;
- deleted target;
- Keep editing;
- one Apply one history group;
- no PM direct source mutation;
- inline paragraph remains direct;
- exact unchanged serialization;
- image/math/footnote edit;
- asset rollback on stale inline replace;
- keyboard selection/delete;
- NodeView update/destroy;
- full-document footnote context;
- generic semantic block live preview.

## 19.14 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/blockEditing/blockDraft.test.ts \
  src/documents/markdown/blockEditing/protectedBlockKind.test.ts \
  src/documents/markdown/blockEditing/MarkdownBlockEditorShell.test.tsx \
  src/documents/markdown/inlineEditing/inlineMarkdownSerialize.test.ts \
  src/documents/markdown/inlineEditing/MarkdownImageNodeView.test.tsx \
  src/documents/markdown/inlineEditing/MarkdownMathNodeView.test.tsx \
  src/documents/markdown/inlineEditing/MarkdownFootnoteReferenceNodeView.test.tsx \
  src/documents/markdown/MarkdownEditor.behavior.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm qa:browser
pnpm qa:browser:stop
```

## 19.15 Acceptance criteria

- Every protected block is editable without opening full source.
- Generic editing is source-preserving and live-previewed.
- Draft conflict semantics are uniform.
- Inline image/math/footnote atoms no longer protect paragraphs.
- All committed edits use the shared core/history.

---

