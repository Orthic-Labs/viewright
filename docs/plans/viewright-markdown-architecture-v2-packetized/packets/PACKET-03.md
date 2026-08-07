# Packet 03 — Revisioned core lifecycle and CodeMirror source projection

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-02.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 04.

**Original combined-dispatch section:** 13

---

**Total elapsed-clock budget:** 390 minutes  
**File ceiling:** 20 changed + created files  
**Changed-line ceiling:** 3,050 insertions + deletions  
**Inputs:** Packets 01–02; `MarkdownSplitPane.tsx`, `TxtEditor.tsx`, `useCodeMirrorSourceEditor.ts`, `sourceExtensions.ts`, `DocumentRouter.tsx`, `DocumentRouterTable.tsx`, `useDocumentTabs.ts`, `useEditText.ts`  
**Expected code volume:** 2,300 lines at 7 lines/minute = 329 typing minutes; inspect 18, baseline 8, tests 25, verification 6, report 4.

## 13.1 Fixed plan

```text
0–18: inspect tab keep-alive, editsRef publication, source editor, and keymaps
18–26: run core and source-editor baseline tests
26–355: implement document core, React binding, source adapter, and lifecycle integration
355–380: implement and run core/source integration tests
380–386: run typecheck and build
386–390: report and update ledger
```

## 13.2 Create files

```text
src/documents/markdown/core/MarkdownDocumentCore.ts
src/documents/markdown/core/MarkdownDocumentCore.test.ts
src/documents/markdown/core/markdownLogicalDiff.ts
src/documents/markdown/core/markdownLogicalDiff.test.ts
src/documents/markdown/core/useMarkdownDocumentCore.ts
src/documents/markdown/core/MarkdownDocumentContext.tsx
src/documents/markdown/core/MarkdownSourceAdapter.ts
src/documents/markdown/core/MarkdownSourceAdapter.test.ts
```

Modify:

```text
src/documents/markdown/MarkdownSplitPane.tsx
src/documents/txt/TxtEditor.tsx
src/documents/txt/sourceEditorTypes.ts
src/documents/txt/useCodeMirrorSourceEditor.ts
src/documents/txt/sourceExtensions.ts
src/documents/DocumentRouter.tsx
```

Do not modify ProseMirror behavior in this packet except for prop plumbing that remains unused until Packet 04.

## 13.3 Extend command identity

Add to `MarkdownCommand`:

```ts
surfaceId?: string;
```

Add to `MarkdownCommitSummary`:

```ts
surfaceId: string | null;
selectionBefore?: MarkdownSelectionHint;
selectionAfter?: MarkdownSelectionHint;
affectedOldNodeIds: readonly MarkdownNodeId[];
affectedNewNodeIds: readonly MarkdownNodeId[];
```

## 13.4 Logical diff helper

`markdownLogicalDiff.ts`:

```ts
export function diffLogicalMarkdown(
  before: string,
  after: string,
): readonly MarkdownTextEdit[] {
  if (before === after) return [];

  let prefix = 0;
  const prefixLimit = Math.min(before.length, after.length);
  while (
    prefix < prefixLimit &&
    before.charCodeAt(prefix) === after.charCodeAt(prefix)
  ) {
    prefix++;
  }

  while (!isUtf16Boundary(before, prefix) || !isUtf16Boundary(after, prefix)) {
    prefix--;
  }

  let beforeSuffix = before.length;
  let afterSuffix = after.length;
  while (
    beforeSuffix > prefix &&
    afterSuffix > prefix &&
    before.charCodeAt(beforeSuffix - 1) ===
      after.charCodeAt(afterSuffix - 1)
  ) {
    beforeSuffix--;
    afterSuffix--;
  }

  while (
    !isUtf16Boundary(before, beforeSuffix) ||
    !isUtf16Boundary(after, afterSuffix)
  ) {
    beforeSuffix++;
    afterSuffix++;
  }

  return [
    {
      from: prefix,
      to: beforeSuffix,
      insert: after.slice(prefix, afterSuffix),
      lineEndingPolicy: "inherit",
    },
  ];
}
```

Clamp the suffix-boundary adjustment to valid lengths and test surrogate pairs.

This is the structural fallback, not the ordinary typing path.

## 13.5 Core class

Required public API:

```ts
export class MarkdownDocumentCore {
  constructor(options: MarkdownDocumentCoreOptions);

  subscribe(listener: () => void): () => void;
  getSnapshot(): MarkdownDocumentSnapshot;

  setPublisher(publishRawSource: (rawSource: string) => void): void;
  setDocumentPath(documentPath: string | undefined): void;

  apply(command: MarkdownCommand): MarkdownApplyResult;
  undo(surfaceId?: string): MarkdownApplyResult;
  redo(surfaceId?: string): MarkdownApplyResult;

  replaceExternalRawSource(
    rawSource: string,
    reason: "app-mirror" | "disk-reload" | "recovery" | "conflict-resolution",
  ): void;

  clearHistory(): void;
  destroy(): void;
}
```

## 13.6 Core initialization

Constructor steps:

1. create `MarkdownTextBuffer.fromRaw(initialRawSource)`;
2. create `MarkdownNodeIdFactory(documentId)`;
3. create initial source map at revision 0;
4. create empty `MarkdownHistory`;
5. create snapshot object once;
6. store publisher;
7. initialize listeners;
8. initialize destroyed=false.

Snapshot object identity changes only after a source, path, history, or commit state change.

## 13.7 Applying one command

Implement in this order:

```ts
apply(command: MarkdownCommand): MarkdownApplyResult {
  if (this.destroyed) {
    return { status: "invalid", message: "Markdown document core is destroyed" };
  }
  if (command.expectedRevision !== this.revision) {
    return {
      status: "stale",
      expectedRevision: command.expectedRevision,
      actualRevision: this.revision,
    };
  }

  let applied;
  try {
    applied = this.buffer.apply(command.edits);
  } catch (error) {
    return {
      status: "invalid",
      message: error instanceof Error ? error.message : String(error),
    };
  }

  if (applied.forward.length === 0) {
    return {
      status: "applied",
      revision: this.revision,
      commitId: command.id,
    };
  }

  const oldMap = this.sourceMap;
  const nextRevision = this.revision + 1;
  const newMap = reconcileMarkdownSourceMap({
    oldMap,
    newLogicalSource: applied.buffer.logicalSource,
    newRevision: nextRevision,
    changeMap: applied.changeMap,
    preserveNodeIds: command.preserveNodeIds,
    ids: this.ids,
  });

  const affectedOldNodeIds = affectedTopLevelIds(
    oldMap,
    command.edits.map(({ from, to }) => ({ from, to })),
  );
  const affectedNewNodeIds = affectedTopLevelIds(
    newMap,
    command.edits.map((edit) =>
      applied.changeMap.mapRange(edit.from, edit.to),
    ),
  );

  const committedAt = this.now();
  const appliedCommand: MarkdownAppliedCommand = {
    command,
    forward: applied.forward,
    inverse: applied.inverse,
    revisionBefore: this.revision,
    revisionAfter: nextRevision,
    committedAt,
  };

  this.history.push(appliedCommand);
  this.buffer = applied.buffer;
  this.sourceMap = newMap;
  this.revision = nextRevision;
  this.lastCommit = buildCommitSummary(...);
  this.rebuildSnapshot();
  this.emit();
  this.publishRawSource(this.buffer.toRaw());

  return {
    status: "applied",
    revision: this.revision,
    commitId: this.lastCommit.id,
  };
}
```

`affectedTopLevelIds`:

- maps nested hits to their `topLevelId`;
- preserves source order;
- includes a zero-width insertion’s nearest top-level node;
- returns empty for an empty document.

Publisher exceptions:

- catch;
- log through an injected callback only if one is added;
- do not roll back the core because App publication is synchronous local state, not an external transaction;
- return `invalid` only before source is mutated, never after.

In production, the publisher is the existing `onChange`.

## 13.8 Undo and redo

Undo:

1. take one undo group;
2. record old logical source and old map;
3. for each command in reverse:
   - apply its exact inverse through `buffer.applyResolved`;
   - build a change map for that inverse;
   - reconcile source map immediately with requested preserved IDs from that command;
4. increment revision once after the whole group;
5. set `lastCommit`:
   - label `Undo: <group.label>`;
   - origin `undo`;
   - surfaceId from caller;
   - selectionAfter = first command’s `selectionBefore`;
   - affected IDs = union in source order;
   - use `diffLogicalMarkdown(old, final)` for the projection-facing summary change map;
6. move group to redo stack;
7. emit once;
8. publish raw once.

Redo mirrors this with forward edits in original command order and selectionAfter from the last command.

Do not push undo/redo as ordinary history groups.

## 13.9 External replacement

`replaceExternalRawSource`:

- no-op when raw source equals current `buffer.toRaw()`;
- split exact raw source;
- compute logical diff from old to new;
- use that diff to reconcile IDs when possible;
- increment revision once;
- clear undo/redo;
- set lastCommit origin external and isolate;
- emit;
- do not call publisher.

`app-mirror` echo after a local publish is therefore a no-op.

## 13.10 React hook

`useMarkdownDocumentCore.ts`:

```ts
export function useMarkdownDocumentCore(args: {
  documentId: string;
  documentPath?: string;
  rawSource: string;
  publishRawSource(rawSource: string): void;
}): {
  core: MarkdownDocumentCore;
  snapshot: MarkdownDocumentSnapshot;
} {
  const [core] = useState(
    () =>
      new MarkdownDocumentCore({
        documentId: args.documentId,
        documentPath: args.documentPath,
        initialRawSource: args.rawSource,
        publishRawSource: args.publishRawSource,
      }),
  );

  useLayoutEffect(() => {
    core.setPublisher(args.publishRawSource);
  }, [core, args.publishRawSource]);

  useEffect(() => {
    core.setDocumentPath(args.documentPath);
  }, [core, args.documentPath]);

  useEffect(() => {
    core.replaceExternalRawSource(args.rawSource, "app-mirror");
  }, [core, args.rawSource]);

  useEffect(() => () => core.destroy(), [core]);

  const snapshot = useSyncExternalStore(
    core.subscribe.bind(core),
    core.getSnapshot.bind(core),
    core.getSnapshot.bind(core),
  );

  return { core, snapshot };
}
```

Do not use `.bind()` inline because it creates unstable functions. Add stable arrow fields to the class:

```ts
readonly subscribe = (listener: () => void) => { ... };
readonly getSnapshot = () => this.snapshot;
```

Then pass `core.subscribe` and `core.getSnapshot`.

## 13.11 MarkdownSplitPane integration

Replace `localText` as editing authority.

Initialization:

```ts
const liveText = useEditText(...);
const rawSource = liveText ?? text;
const documentIdRef = useRef(
  `tab-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`,
);

const { core, snapshot } = useMarkdownDocumentCore({
  documentId: documentIdRef.current,
  documentPath,
  rawSource,
  publishRawSource: onChange,
});
```

Do not use `Math.random()` in tests; inject or mock `crypto.randomUUID`. Production fallback is permitted only for opaque IDs.

`renderedText` becomes:

```ts
const renderedText = snapshot.logicalSource;
```

The source drawer receives `core` and `snapshot`. `onChange` is no longer passed for Markdown core mode.

Add active global history routing in `MarkdownSplitPane`:

```ts
useEffect(() => {
  if (!active) return;
  const onUndo = () => core.undo("markdown-global");
  const onRedo = () => core.redo("markdown-global");
  window.addEventListener("viewright:undo", onUndo);
  window.addEventListener("viewright:redo", onRedo);
  return () => {
    window.removeEventListener("viewright:undo", onUndo);
    window.removeEventListener("viewright:redo", onRedo);
  };
}, [active, core]);
```

## 13.12 Preserve core across Save As

In `DocumentRouter.tsx`, Markdown currently uses a path key. Change only the Markdown branch:

```tsx
<MarkdownSplitPane
  key={doc.tabKey ?? doc.path}
  ...
/>
```

If the parent already keys the router by `tabKey`, remove the nested Markdown key instead. The requirement is that a path change does not remount the Markdown core.

Add a regression test simulating path change with stable `tabKey` and asserting undo depth remains.

## 13.13 Source adapter annotation

`MarkdownSourceAdapter.ts`:

```ts
import { Annotation, Transaction } from "@codemirror/state";

export const markdownCoreSyncAnnotation =
  Annotation.define<{ revision: number; commitId: string }>();

export function codeMirrorChangesToMarkdownEdits(
  update: ViewUpdate,
): MarkdownTextEdit[] {
  const edits: MarkdownTextEdit[] = [];
  update.changes.iterChanges(
    (fromA, toA, _fromB, _toB, inserted) => {
      edits.push({
        from: fromA,
        to: toA,
        insert: inserted.toString(),
        lineEndingPolicy: "document",
      });
    },
    true,
  );
  return edits;
}
```

Source metadata:

```ts
export function codeMirrorCommandMetadata(
  update: ViewUpdate,
): {
  label: string;
  coalesceKey?: string;
  isolateHistory: boolean;
} {
  const transactions = update.transactions;
  const paste = transactions.some((tr) => tr.isUserEvent("input.paste"));
  const drop = transactions.some((tr) => tr.isUserEvent("input.drop"));
  const completion = transactions.some((tr) => tr.isUserEvent("input.complete"));
  const deletion = transactions.some((tr) => tr.isUserEvent("delete"));
  const input = transactions.some((tr) => tr.isUserEvent("input"));

  if (paste) return { label: "Paste", isolateHistory: true };
  if (drop) return { label: "Drop", isolateHistory: true };
  if (completion) return { label: "Completion", isolateHistory: true };
  if (deletion) {
    return {
      label: "Delete",
      coalesceKey: "source:delete",
      isolateHistory: false,
    };
  }
  if (input) {
    return {
      label: "Typing",
      coalesceKey: "source:typing",
      isolateHistory: false,
    };
  }
  return { label: "Source edit", isolateHistory: true };
}
```

## 13.14 TextEditor core mode

Add to `TextEditor` props:

```ts
markdownCore?: MarkdownDocumentCore;
markdownSnapshot?: MarkdownDocumentSnapshot;
```

Rules:

- both or neither must be supplied;
- only valid for `language === "markdown"`;
- core mode does not invoke `onChange`;
- core mode source text is `markdownSnapshot.logicalSource`;
- all non-Markdown callers remain unchanged.

Pass both to `useCodeMirrorSourceEditor`.

## 13.15 CodeMirror construction changes

When core mode:

- omit `history()`;
- omit `historyKeymap`;
- add `EditorState.lineSeparator.of("\n")`;
- install core undo/redo keymap before default keymap;
- do not install window `viewright:undo/redo` listeners;
- initialize doc from snapshot logical source;
- initialize `appliedRevisionRef` to snapshot revision.

Core keymap:

```ts
export function markdownCoreHistoryKeymap(
  core: MarkdownDocumentCore,
): readonly KeyBinding[] {
  return [
    {
      key: "Mod-z",
      preventDefault: true,
      run: () => core.undo("markdown-source").status === "applied",
    },
    {
      key: "Mod-y",
      preventDefault: true,
      run: () => core.redo("markdown-source").status === "applied",
    },
    {
      key: "Mod-Shift-z",
      preventDefault: true,
      run: () => core.redo("markdown-source").status === "applied",
    },
  ];
}
```

## 13.16 Source local update

In the update listener:

1. ignore updates with no document change;
2. ignore transactions carrying `markdownCoreSyncAnnotation`;
3. build edits;
4. build selectionBefore from `update.startState.selection.main`;
5. build selectionAfter from `update.state.selection.main`;
6. call core synchronously with `expectedRevision=appliedRevisionRef.current`;
7. on applied:
   - set applied revision;
   - do not call `onChange`;
8. on stale/invalid:
   - schedule `replaceCodeMirrorFromSnapshot`;
   - show one error toast only for invalid;
   - never publish the stale local document.

Command ID:

```ts
const commandId = `${surfaceId}:${++commandSequenceRef.current}`;
```

Surface ID is stable for the mounted editor instance.

## 13.17 Core-to-source synchronization

Subscribe through React props/effect. Required behavior:

```ts
export function syncCodeMirrorFromCore(args: {
  view: EditorView;
  snapshot: MarkdownDocumentSnapshot;
  appliedRevision: number;
}): number;
```

Algorithm:

1. if current CM doc equals snapshot logical source:
   - return snapshot revision without dispatch;
2. if:
   - lastCommit exists;
   - lastCommit.revisionBefore === appliedRevision;
   - applying lastCommit edits to current CM doc equals snapshot logical source;
   then dispatch exact edits with `markdownCoreSyncAnnotation`;
3. otherwise dispatch `diffLogicalMarkdown(current, snapshot.logicalSource)`;
4. include `Transaction.addToHistory.of(false)`;
5. preserve/mapping selection through CodeMirror’s transaction;
6. return snapshot revision.

Do not call `setState()` for ordinary synchronization.

## 13.18 Source search/replace

Existing CodeMirror search replacements dispatch normal CodeMirror changes. They therefore flow through the update listener into the core. Do not add a second replace path.

Formatting, toolbar insertion, smart paste, and later completions also dispatch CodeMirror changes and must flow through the same adapter.

## 13.19 Tests

Required:

- one core per mounted tab;
- App-mirror echo is no-op;
- publisher receives exact mixed-ending raw source;
- source edit publishes once;
- source edit does not call legacy `onChange` twice;
- external replacement clears history;
- source typing coalesces;
- paste isolates;
- core command from a non-source surface syncs into CM without adding local history;
- stale local change is rejected/resynced;
- Ctrl/Cmd+Z uses core;
- global undo uses core only once;
- source selection maps through external core edit;
- path change with stable tab key preserves history;
- destroy unsubscribes and rejects further commands.

## 13.20 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/core/MarkdownDocumentCore.test.ts \
  src/documents/markdown/core/MarkdownSourceAdapter.test.ts \
  src/documents/markdown/MarkdownSplitPane.test.tsx \
  src/documents/txt/TxtEditor.test.tsx \
  src/documents/txt/sourceSearch.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
```

## 13.21 Acceptance criteria

- The core is the only source-edit authority inside MarkdownSplitPane.
- App editsRef receives exact raw source once per commit.
- CodeMirror Markdown history is disabled only in core mode.
- Source and programmatic commands share undo order.
- Mixed endings survive source editing.
- Save As does not remount the core.
- ProseMirror behavior remains baseline until Packet 04.

---

