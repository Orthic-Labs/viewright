# Packet 01 — Logical/raw text buffer, patch algebra, and shared history

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-00.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 02.

**Original combined-dispatch section:** 11

---

**Total elapsed-clock budget:** 285 minutes  
**File ceiling:** 13 changed + created files  
**Changed-line ceiling:** 2,050 insertions + deletions  
**Inputs:** Packet 00 outputs; `@codemirror/state` already installed; JavaScript UTF-16 offset semantics; existing source strings  
**Expected code volume:** 1,520 lines at 7 lines/minute = 218 typing minutes; inspect 12, baseline 8, tests 35, verification 8, report 4.

## 11.1 Fixed plan

```text
0–12: inspect fixtures and current line-ending behavior
12–20: run Packet 00 focused tests
20–238: implement buffer, edit mapping, inverse edits, and grouped history
238–273: implement and run pure tests
273–281: run typecheck and build
281–285: report and update ledger
```

## 11.2 Create files

```text
src/documents/markdown/core/types.ts
src/documents/markdown/core/MarkdownTextBuffer.ts
src/documents/markdown/core/MarkdownChangeMap.ts
src/documents/markdown/core/markdownTextEdits.ts
src/documents/markdown/core/MarkdownHistory.ts
src/documents/markdown/core/MarkdownTextBuffer.test.ts
src/documents/markdown/core/MarkdownChangeMap.test.ts
src/documents/markdown/core/MarkdownHistory.test.ts
```

Do not modify React, ProseMirror, CodeMirror, Rust, or UI in this packet.

## 11.3 Raw/logical decomposition

Implement:

```ts
export interface MarkdownTextParts {
  logicalSource: string;
  lineEndings: readonly MarkdownLineEnding[];
  preferredLineEnding: MarkdownLineEnding;
  hasBom: boolean;
}

export function splitRawMarkdownSource(rawSource: string): MarkdownTextParts;
export function materializeMarkdownSource(
  logicalSource: string,
  lineEndings: readonly MarkdownLineEnding[],
): string;
```

Exact scanner:

```ts
export function splitRawMarkdownSource(rawSource: string): MarkdownTextParts {
  const hasBom = rawSource.startsWith("\uFEFF");
  const body = hasBom ? rawSource.slice(1) : rawSource;
  let logicalSource = hasBom ? "\uFEFF" : "";
  const lineEndings: MarkdownLineEnding[] = [];
  const counts = new Map<MarkdownLineEnding, number>([
    ["\n", 0],
    ["\r\n", 0],
    ["\r", 0],
  ]);
  let first: MarkdownLineEnding | null = null;

  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (char === "\r" && body[i + 1] === "\n") {
      logicalSource += "\n";
      lineEndings.push("\r\n");
      counts.set("\r\n", (counts.get("\r\n") ?? 0) + 1);
      first ??= "\r\n";
      i++;
      continue;
    }
    if (char === "\r") {
      logicalSource += "\n";
      lineEndings.push("\r");
      counts.set("\r", (counts.get("\r") ?? 0) + 1);
      first ??= "\r";
      continue;
    }
    if (char === "\n") {
      logicalSource += "\n";
      lineEndings.push("\n");
      counts.set("\n", (counts.get("\n") ?? 0) + 1);
      first ??= "\n";
      continue;
    }
    logicalSource += char;
  }

  const preferredLineEnding = choosePreferredLineEnding(counts, first);
  return { logicalSource, lineEndings, preferredLineEnding, hasBom };
}
```

Tie-breaking:

1. highest count;
2. first encountered among tied values;
3. `\n` when there is no newline.

`materializeMarkdownSource` must assert:

```ts
countLogicalNewlines(logicalSource) === lineEndings.length
```

It replaces each logical `\n` with the corresponding vector entry. It does not special-case BOM because BOM is retained in logical source at offset 0.

## 11.4 Text buffer

Required class:

```ts
export class MarkdownTextBuffer {
  readonly logicalSource: string;
  readonly lineEndings: readonly MarkdownLineEnding[];
  readonly preferredLineEnding: MarkdownLineEnding;

  static fromRaw(rawSource: string): MarkdownTextBuffer;

  toRaw(): string;

  apply(
    edits: readonly MarkdownTextEdit[],
  ): {
    buffer: MarkdownTextBuffer;
    forward: readonly MarkdownResolvedTextEdit[];
    inverse: readonly MarkdownResolvedTextEdit[];
    changeMap: MarkdownChangeMap;
  };

  applyResolved(
    edits: readonly MarkdownResolvedTextEdit[],
  ): MarkdownTextBuffer;
}
```

The constructor is private and validates the newline vector.

## 11.5 Edit validation

`markdownTextEdits.ts` must:

- sort ascending by `from`, then `to`;
- reject negative offsets;
- reject `to < from`;
- reject `to > logicalSource.length`;
- reject overlaps;
- permit touching edits;
- reject two zero-width insertions at the same offset unless their original order is explicitly represented by one combined insertion;
- use JS UTF-16 offsets;
- never split a surrogate pair.

Surrogate boundary:

```ts
export function isUtf16Boundary(text: string, offset: number): boolean {
  if (offset <= 0 || offset >= text.length) return true;
  const prev = text.charCodeAt(offset - 1);
  const next = text.charCodeAt(offset);
  return !(
    prev >= 0xd800 &&
    prev <= 0xdbff &&
    next >= 0xdc00 &&
    next <= 0xdfff
  );
}
```

Invalid commands return a deterministic error; they do not clamp silently.

## 11.6 Newline-vector edit algorithm

Build the result in ascending source order. Do not repeatedly splice the full string.

Precompute logical newline offsets:

```ts
export function logicalNewlineOffsets(text: string): number[] {
  const offsets: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) offsets.push(i);
  }
  return offsets;
}
```

Use binary search to obtain the line-ending-vector interval for `[from, to)`.

For each edit:

1. normalize `insert` with `splitRawMarkdownSource`;
2. remove a BOM from inserted text unless `from === 0 && to === 0 && source has no BOM`;
3. resolve insertion line endings:
   - `preserve`: use endings parsed from `insert`;
   - `document`: use `preferredLineEnding` for every inserted logical newline;
   - `inherit`: reuse removed ending tokens in order, then preferred tokens;
4. append unchanged source and unchanged ending tokens;
5. append normalized inserted source and resolved ending tokens;
6. record resolved forward edit;
7. record inverse edit in post-command coordinates with:
   - removed logical source;
   - exact removed line-ending tokens.

Inverse coordinate formula:

```ts
let delta = 0;
const newFrom = edit.from + delta;
const newTo = newFrom + normalizedInsert.length;
delta += normalizedInsert.length - (edit.to - edit.from);
```

The inverse list is expressed against the fully resulting document, must be nonoverlapping, and is applied as one resolved set.

## 11.7 Change map

`MarkdownChangeMap` is a small immutable class:

```ts
export class MarkdownChangeMap {
  constructor(
    readonly oldLength: number,
    readonly newLength: number,
    readonly changes: readonly {
      fromA: number;
      toA: number;
      fromB: number;
      toB: number;
    }[],
  ) {}

  mapPos(pos: number, assoc: -1 | 1 = -1): number;
  mapRange(
    from: number,
    to: number,
  ): { from: number; to: number; deleted: boolean };
  touchesRange(from: number, to: number): boolean | "cover";
}
```

Mapping semantics:

- before a change → prior accumulated delta;
- after a change → later accumulated delta;
- inside a replaced range:
  - negative association maps to replacement start;
  - positive association maps to replacement end;
- a range is `deleted` when every original character is covered and no unchanged boundary survives;
- insertions at a boundary honor association.

Test behavior against equivalent `@codemirror/state` `ChangeSet.mapPos` for LF-only randomized cases, but do not use CodeMirror as the production implementation because the core also carries an exact line-ending vector.

## 11.8 History model

`MarkdownHistory.ts` required class:

```ts
export interface MarkdownHistoryLimits {
  maxGroups: number;
  maxChangedCodeUnits: number;
  coalesceWindowMs: number;
}

export const DEFAULT_MARKDOWN_HISTORY_LIMITS: MarkdownHistoryLimits = {
  maxGroups: 1_000,
  maxChangedCodeUnits: 16 * 1024 * 1024,
  coalesceWindowMs: 750,
};

export class MarkdownHistory {
  constructor(
    private readonly limits = DEFAULT_MARKDOWN_HISTORY_LIMITS,
  ) {}

  get canUndo(): boolean;
  get canRedo(): boolean;

  push(command: MarkdownAppliedCommand): void;
  takeUndoGroup(): MarkdownHistoryGroup | null;
  takeRedoGroup(): MarkdownHistoryGroup | null;
  pushUndoneGroup(group: MarkdownHistoryGroup): void;
  pushRedoneGroup(group: MarkdownHistoryGroup): void;
  clear(): void;
}
```

Coalesce only when all are true:

- prior group exists;
- `isolateHistory !== true`;
- current and prior `coalesceKey` are equal and nonempty;
- origin is equal;
- elapsed time <= 750 ms;
- origin is `source` or `hybrid`;
- labels are both `Typing` or both `Delete`;
- neither command contains more than one edit spanning more than 4 KiB;
- no undo/redo/external command occurred between them.

Store each command separately in the group. Do not compose patches.

Undo algorithm later applies:

```ts
for (const command of [...group.commands].reverse()) {
  buffer = buffer.applyResolved(command.inverse);
}
```

Redo applies `forward` in original order.

A new ordinary command clears the redo stack.

Eviction:

- evict oldest complete groups;
- never split a group;
- track changed code units as sum of removed plus inserted logical lengths.

## 11.9 Tests

Required deterministic tests:

- empty source;
- BOM;
- LF;
- CRLF;
- CR;
- mixed endings;
- no final newline;
- multiple trailing newlines;
- insert/delete/replace;
- multiple nonoverlapping edits;
- touching edits;
- overlapping rejection;
- surrogate rejection;
- `document`, `preserve`, and `inherit`;
- inverse exactness;
- randomized forward then inverse exact raw equality;
- position mapping at every boundary;
- history coalescing;
- history isolation;
- global group order;
- redo clearing;
- limits and eviction.

Property-style test without a new dependency:

```ts
for (let seed = 1; seed <= 250; seed++) {
  const random = mulberry32(seed);
  // build deterministic source and non-overlapping edits
  // assert inverse restores logical source and line-ending vector
}
```

## 11.10 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/core/MarkdownTextBuffer.test.ts \
  src/documents/markdown/core/MarkdownChangeMap.test.ts \
  src/documents/markdown/core/MarkdownHistory.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
```

## 11.11 Acceptance criteria

- Mixed endings materialize exactly.
- Every edit has an exact inverse including newline tokens.
- UTF-16 boundaries are enforced.
- History groups support cross-surface ordering without patch composition.
- No production UI changes.
- No dependency changes.

---

