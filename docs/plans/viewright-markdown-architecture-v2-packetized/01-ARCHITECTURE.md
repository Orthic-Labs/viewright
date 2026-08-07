# ViewRight Markdown Architecture v2 — Architecture and Scope

This file defines the target product, repository integration, core contracts, and packet dependency graph. Read it with `00-CORE-RULES.md` before implementing any packet.

---

# 1. Final product shape

ViewRight Markdown must be a source-faithful native document editor, not a second code editor and not a vault product.

The completed required program provides:

1. A single revisioned Markdown document core per open Markdown tab.
2. One canonical source buffer with exact mixed-line-ending preservation.
3. One command bus and one undo/redo history for hybrid editing, source editing, properties, outline operations, quick fixes, asset insertion, and block editors.
4. Stable source node identities reconciled across edits.
5. ProseMirror and CodeMirror as projections of the core, never independent document authorities.
6. Direct editing of ordinary prose and inline constructs.
7. Contextual editors for essential complex Markdown: tables, code, Mermaid, block math, tasks, callouts, footnotes, and images.
8. A full source drawer as the lossless escape hatch.
9. Local assets, link diagnostics, completion, and references under explicit PathBroker authority.
10. Properties and structural outline panels.
11. Optional restricted raw-HTML rendering with no script execution.
12. Rendered HTML, clipboard, and print output produced by the canonical renderer.

The normal interface remains restrained:

- the document is primary;
- block controls appear on hover, focus, or keyboard selection;
- source is a drawer/fullscreen mode;
- Outline, Properties, Issues, References, and Footnotes are optional panels;
- folder indexing is explicit;
- dialect compatibility is separately gated.

---

---

# 2. Why this revision exists

The baseline currently has these edit paths:

```text
App editsRef
  └─ MarkdownSplitPane localText
      ├─ MarkdownEditor / ProseMirror history
      │   └─ pmDocToMarkdown(full PM document)
      └─ TextEditor / CodeMirror history
          └─ onChange(full source string)
```

The baseline also:

- stores exact raw source on directly editable ProseMirror blocks;
- converts unsupported structures to `raw_block`;
- rebuilds ProseMirror state from a changed `text` prop;
- gives CodeMirror its own history;
- gives ProseMirror its own history;
- mirrors text into `useDocumentTabs.editsRef` for save, dirty state, recovery, and tab chrome;
- keeps activated tabs mounted.

That is a useful foundation, but adding structural outline operations, properties, block forms, and quick fixes directly on top would create multiple authorities. The required architecture is therefore:

```text
App editsRef                         persistence/save/recovery mirror
        ▲
        │ raw materialized source
        │
MarkdownDocumentCore                sole mounted editing authority
├─ logical LF source
├─ exact line-ending vector
├─ revision
├─ stable source map
├─ parser snapshot
├─ command bus
├─ shared undo/redo groups
└─ subscribers
        │
        ├─ ProseMirror hybrid projection
        ├─ CodeMirror source projection
        ├─ Outline
        ├─ Properties
        ├─ Issues / quick fixes
        ├─ Block and inline editors
        └─ Export renderer
```

`editsRef` remains the persistence boundary that existing save, close, draft, autosave, and recovery code reads. `MarkdownDocumentCore` becomes the authority for all editing while the Markdown tab is mounted. Each successful core commit synchronously publishes the exact raw source to the existing `onChange` callback.

---

---

# 4. Required scope and explicit exclusions

## 4.1 Required core

Required packets close the practical Markdown gaps:

- exact source buffer and shared history;
- stable source map;
- hybrid/source projection integration;
- diagnostics;
- local resource inspection;
- images/assets;
- smart paste;
- links, heading completion, and references;
- properties;
- structural outline;
- inline image/math/footnote atoms;
- generic protected-block editing;
- table, code, Mermaid, block-math, task, callout, and footnote editors;
- safe HTML;
- canonical rendered export, copy, and print;
- security, performance, accessibility, and documentation.

## 4.2 Not required for Markdown-core completion

These are not defects in core Markdown and must not block required completion:

- Obsidian graph/vault/sync/plugin marketplace;
- Git, terminal, language servers, build systems;
- real-time collaboration;
- cloud publishing;
- mail merge;
- executable notebook cells;
- remote includes;
- file transclusion;
- block references;
- citations/bibliography;
- wiki-link syntax;
- definition lists;
- abbreviations;
- highlight syntax;
- CriticMarkup;
- dedicated form editors for ViewRight’s heuristic FAQ, stepper, comparison, and rich-table detectors.

Existing semantic renderers remain supported. Required Packet 09 gives every such block a source-preserving editor with live preview. Dedicated heuristic form editors are Optional Packet 14A because they are ViewRight-specific authoring conveniences, not Markdown-core requirements.

---

---

# 5. Repository contracts to preserve

The baseline facts below are authoritative for this dispatch:

- `src/app/useDocumentTabs.ts` keeps unsaved text in `editsRef`, publishes per-path changes without rerendering App on every keystroke, and exposes `subscribeEdits` / `getEditSnapshot`.
- `src/app/DocumentRouterTable.tsx` keeps activated document panes mounted and passes `onTxtChange(doc.path, doc.content, text)`.
- `src/documents/DocumentRouter.tsx` routes `.md` to `MarkdownSplitPane`.
- `MarkdownSplitPane.tsx` currently holds `localText`, subscribes to live edits, and keeps the hybrid surface mounted while source is open.
- `MarkdownEditor.tsx` currently owns ProseMirror history and emits `pmDocToMarkdown(nextState.doc)`.
- `useCodeMirrorSourceEditor.ts` currently owns CodeMirror history and emits the full source string.
- `markdownHybridMarkdown.ts` stores `rawSource`, `rawText`, and source prefixes so untouched blocks can round-trip.
- `MarkdownProtectedBlock.tsx` owns the protected NodeView.
- `parseMarkdown.ts` owns the unified parser.
- `renderNodes.tsx` owns ordinary mdast rendering.
- `detectors/` owns semantic detection.
- `PathBroker` owns local path authority.
- `pnpm verify` is the broad repository gate.

Do not replace `useDocumentTabs`, the keep-alive layout, the save subsystem, PathBroker, ProseMirror, CodeMirror, unified/remark, or the semantic detector framework.

---

---

# 8. Core TypeScript contracts

Create these contracts in the packet that owns each path. Later packets must use them rather than inventing adjacent shapes.

## 8.1 Line endings and edits

Path:

```text
src/documents/markdown/core/types.ts
```

```ts
export type MarkdownLineEnding = "\n" | "\r\n" | "\r";

export type MarkdownEditOrigin =
  | "source"
  | "hybrid"
  | "outline"
  | "properties"
  | "quick-fix"
  | "asset"
  | "link"
  | "block-editor"
  | "inline-editor"
  | "undo"
  | "redo"
  | "external";

export type MarkdownLineEndingPolicy =
  | "document"
  | "preserve"
  | "inherit";

export interface MarkdownTextEdit {
  from: number;
  to: number;
  insert: string;
  lineEndingPolicy?: MarkdownLineEndingPolicy;
}

export interface MarkdownResolvedTextEdit {
  from: number;
  to: number;
  insert: string;
  insertLineEndings: readonly MarkdownLineEnding[];
}

export interface MarkdownSelectionPoint {
  surface: "source" | "hybrid";
  nodeId?: MarkdownNodeId;
  offset: number;
  assoc?: -1 | 1;
}

export interface MarkdownSelectionHint {
  anchor: MarkdownSelectionPoint;
  head: MarkdownSelectionPoint;
}

export type MarkdownNodeId = string & { readonly __markdownNodeId: unique symbol };
```

## 8.2 Commands and commits

```ts
export interface MarkdownCommand {
  id: string;
  label: string;
  origin: MarkdownEditOrigin;
  expectedRevision: number;
  edits: readonly MarkdownTextEdit[];
  selectionBefore?: MarkdownSelectionHint;
  selectionAfter?: MarkdownSelectionHint;
  coalesceKey?: string;
  isolateHistory?: boolean;
  preserveNodeIds?: readonly MarkdownNodeId[];
}

export interface MarkdownAppliedCommand {
  command: MarkdownCommand;
  forward: readonly MarkdownResolvedTextEdit[];
  inverse: readonly MarkdownResolvedTextEdit[];
  revisionBefore: number;
  revisionAfter: number;
  committedAt: number;
}

export interface MarkdownHistoryGroup {
  id: string;
  label: string;
  origin: MarkdownEditOrigin;
  coalesceKey: string | null;
  startedAt: number;
  updatedAt: number;
  commands: MarkdownAppliedCommand[];
}

export type MarkdownApplyResult =
  | {
      status: "applied";
      revision: number;
      commitId: string;
    }
  | {
      status: "stale";
      expectedRevision: number;
      actualRevision: number;
    }
  | {
      status: "invalid";
      message: string;
    };
```

## 8.3 Source-map contracts

```ts
export type MarkdownSourceNodeKind =
  | "yaml"
  | "heading"
  | "paragraph"
  | "blockquote"
  | "list"
  | "table"
  | "code"
  | "math"
  | "html"
  | "footnote-definition"
  | "link"
  | "image"
  | "inline-math"
  | "footnote-reference"
  | "other";

export interface MarkdownSourceRange {
  from: number;
  to: number;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface MarkdownSourceNode {
  id: MarkdownNodeId;
  kind: MarkdownSourceNodeKind;
  mdastType: string;
  parentId: MarkdownNodeId | null;
  topLevelId: MarkdownNodeId;
  range: MarkdownSourceRange;
  prefixFrom: number;
  prefixTo: number;
  rawHash: string;
  semanticKey: string;
  ordinal: number;
  depth?: 1 | 2 | 3 | 4 | 5 | 6;
  headingId?: string;
}

export interface MarkdownSourceMap {
  revision: number;
  parseError: string | null;
  topLevelIds: readonly MarkdownNodeId[];
  nodes: readonly MarkdownSourceNode[];
  byId: ReadonlyMap<MarkdownNodeId, MarkdownSourceNode>;
}
```

## 8.4 Core snapshot

```ts
export interface MarkdownCommitSummary {
  id: string;
  label: string;
  origin: MarkdownEditOrigin;
  revisionBefore: number;
  revisionAfter: number;
  edits: readonly MarkdownResolvedTextEdit[];
  changeMap: MarkdownChangeMap;
  targetNodeIds: readonly MarkdownNodeId[];
}

export interface MarkdownDocumentSnapshot {
  documentId: string;
  documentPath?: string;
  revision: number;
  rawSource: string;
  logicalSource: string;
  preferredLineEnding: MarkdownLineEnding;
  sourceMap: MarkdownSourceMap;
  canUndo: boolean;
  canRedo: boolean;
  lastCommit: MarkdownCommitSummary | null;
}

export interface MarkdownDocumentCoreOptions {
  documentId: string;
  documentPath?: string;
  initialRawSource: string;
  publishRawSource(rawSource: string): void;
  now?: () => number;
}
```

## 8.5 Projection adapter

```ts
export interface MarkdownProjectionAdapter {
  readonly id: string;
  getAppliedRevision(): number;
  applyCoreCommit(snapshot: MarkdownDocumentSnapshot): void;
  replaceFromCore(snapshot: MarkdownDocumentSnapshot): void;
  focusSelection?(selection: MarkdownSelectionHint): void;
  destroy(): void;
}
```

No projection adapter may call `publishRawSource` or mutate another projection.

---

---

# 9. Required packet graph

```text
00 Baseline, fixtures, and supersession guard
└─01 Logical/raw text buffer, patch algebra, and shared history
   └─02 Stable source map and reconciliation
      └─03 Core lifecycle + CodeMirror source projection
         └─04 ProseMirror projection + changed-block patching
            ├─05 Analysis, diagnostics, and brokered inspection
            │  ├─06 Assets and smart paste
            │  └─07 Link completion and references
            ├─08 Properties and structural outline
            └─09 Protected-block framework and inline atoms
               ├─10 Tables, code, block math, and Mermaid
               └─11 Tasks, callouts, footnotes, semantic preview, and safe HTML
                  └─12 Canonical export, rendered clipboard, and print
                     └─13 Security, performance, accessibility, docs, and final gate

14 Optional authoring/dialect packs require explicit selection.
```

Do not reorder Packets 01–04. No feature packet may create its own history or source-position authority.


---
