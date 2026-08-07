# ViewRight Markdown — Architecture-First Implementation Dispatch v2

**Repository:** `bogusyogi/viewright`  
**Baseline branch:** `main`  
**Baseline commit:** `b7eca487100eae77427d2c010994b0683192a85b`  
**Baseline package version:** `0.1.48`  
**Prepared:** 2026-08-06  
**Status:** authoritative replacement  
**Supersedes:** `viewright-markdown-gap-closure-implementation-dispatch.md`

> Do not execute the superseded dispatch. Its product scope was broadly correct, but it placed feature work before the canonical document engine and would have allowed ProseMirror, CodeMirror, outline transforms, properties, and block editors to maintain partially independent histories and source positions.

---

# 0. Assignment control prompt

Attach this entire dispatch and send the implementing agent:

> Implement the next incomplete required packet from this dispatch exactly as written. Read `AGENTS.md`, `state.md`, `docs/README.md`, `docs/ARCHITECTURE.md`, and `docs/FEATURES.md` before editing. Work in the primary checkout on the current branch. Do not create a branch or worktree. Preserve unrelated changes. Do not commit, push, publish, release, upload, alter product pricing, or change application versions. State the packet's fixed elapsed-clock plan, file ceiling, changed-line ceiling, named inputs, and expected code volume before editing. Stop instead of exceeding a ceiling or violating an invariant. Run every focused check and completion gate. Do not begin another packet in the same run. Finish with the exact packet-result format in §27.

Assign **one packet per agent run**. A weak model must not be told to “implement the whole dispatch.”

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

# 3. Non-negotiable invariants

## 3.1 Source and parsing

1. Markdown source is truth.
2. `parseToTree()` remains the only ordinary Markdown parser entrypoint.
3. `headingSlugs.ts` remains the only heading-ID implementation.
4. Unedited source materializes byte-for-byte identically, including BOM and mixed `LF` / `CRLF` / `CR` endings.
5. A command changes only its explicit logical source ranges.
6. No serializer may normalize unrelated blocks.
7. Parser failure never loses source; the projection falls back to protected raw source.

## 3.2 Editing authority

1. Every committed edit goes through `MarkdownDocumentCore.apply()`, `undo()`, `redo()`, or `replaceExternalRawSource()`.
2. ProseMirror and CodeMirror built-in document histories are disabled in core-controlled Markdown mode.
3. Draft text inside a not-yet-applied block editor may use local history.
4. One user action produces one shared history event unless explicitly coalesced typing.
5. Undo order is global across all Markdown surfaces.
6. A stale command never mutates source.
7. A stale projection is resynchronized from the core; it does not overwrite the core.

## 3.3 Node identity

1. Source positions are offsets in the core’s logical LF source.
2. Stable IDs are opaque process-local IDs, not hashes exposed to users.
3. IDs are reconciled after every commit.
4. IDs are never reused for two live nodes.
5. Open block drafts bind to `(nodeId, baseRevision, baseRawHash)`.
6. A changed or deleted target creates an explicit conflict.

## 3.4 Filesystem and security

1. React components never call private Tauri `invoke` directly.
2. Every local read/write is mediated by `tauriBridge.ts` and Rust PathBroker commands.
3. Ordinary Markdown open performs no recursive folder scan.
4. Folder indexing requires an explicit user action.
5. Asset writes never overwrite an existing user file.
6. Symlinks cannot escape an authorized document root.
7. Ordinary Markdown executes no JavaScript.
8. Safe HTML remains opt-in and scriptless.
9. MDX remains isolated and outside this core.

## 3.5 Performance

1. A keystroke must not rerender App.
2. A keystroke must not rebuild every mounted Markdown tab.
3. Direct editing should patch changed top-level blocks.
4. Structural fallback may replace the projection, but must not rewrite unrelated source.
5. Analysis and inspection are cancellable and stale-result safe.
6. Export has bounded waits and deterministic cleanup.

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

# 6. Global execution protocol

## 6.1 Baseline check

At the start of every packet:

```bash
git rev-parse --show-toplevel
git rev-parse HEAD
git status --short
```

Packet 00 expects:

```text
b7eca487100eae77427d2c010994b0683192a85b
```

If HEAD differs:

1. inspect every named input in the packet;
2. confirm the named contracts still exist;
3. record the actual SHA in the status ledger;
4. adapt only path/line drift;
5. do not weaken an invariant.

Never reset, stash, discard, or overwrite unrelated changes.

## 6.2 Workspace bootstrap

Only after clone, pull, or a missing workspace command:

macOS/Linux:

```bash
python3 tools/setup-workspace.py
workspace-doctor
```

Windows:

```powershell
py -3.11 tools\setup-workspace.py
workspace-doctor
```

Use repository-pinned pnpm. Never use npm, yarn, npx, or an ad hoc Rust toolchain.

## 6.3 Required pre-edit plan

Print:

```text
Packet NN plan
Total elapsed-clock budget: N minutes
0–A: inspect named inputs and run baseline focused checks
A–B: implement named production files
B–C: implement named tests and fixtures
C–D: run focused checks and repair only packet-caused failures
D–N: run packet completion gate and report
File ceiling: N changed + created files
Changed-line ceiling: N insertions + deletions
Inputs: <exact packet input list>
Expected code volume: N lines at N lines/minute; all remaining minutes are explicitly assigned above
```

The spans must sum exactly. Never use a range, buffer, contingency, or “roughly.”

## 6.4 Stop-loss

Stop and report instead of continuing when:

- a ceiling would be exceeded;
- a required dependency is not named;
- a command would bypass the core;
- a path operation would bypass PathBroker;
- unrelated baseline checks fail;
- untouched source would be normalized;
- a stale command cannot be safely rejected;
- a packet would require release, payment, credentials, publication, or destructive cleanup.

## 6.5 Verification order

1. Pure unit tests.
2. Component/integration tests.
3. `pnpm typecheck`.
4. `pnpm build`.
5. `pnpm verify:rust` when Rust changed.
6. `pnpm qa:browser` and `pnpm qa:browser:stop` for visible UI.
7. `pnpm verify` only when the packet requires the broad gate.

## 6.6 Status ledger

Packet 00 creates:

```text
docs/plans/markdown-architecture-v2-status.md
```

Each packet appends:

```md
## Packet NN — <name>
- Status: complete | blocked
- Baseline SHA:
- Completed UTC:
- Files changed:
- Insertions:
- Deletions:
- Focused checks:
- Broad checks:
- Manual evidence:
- Invariants exercised:
- Deviations:
- Remaining blocker:
```

---

# 7. Canonical terminology

Use one term per concept:

- **Raw source** — exact materialized source with original line endings.
- **Logical source** — source normalized internally to `\n`, used for offsets and parsing.
- **Core** — one `MarkdownDocumentCore` instance for one mounted Markdown tab.
- **Command** — one revision-checked logical source mutation.
- **History group** — one undoable user action; may contain coalesced typing commands.
- **Commit** — successful application of one command or one undo/redo group.
- **Source map** — parsed nodes, stable IDs, logical ranges, and hierarchy.
- **Projection** — ProseMirror or CodeMirror view synchronized from the core.
- **Block draft** — local, unapplied editor state.
- **Inspection** — brokered filesystem facts about local references.
- **Analysis** — pure facts derived from logical source.
- **Export snapshot** — canonical rendered DOM prepared for output.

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

# 10. Packet 00 — Baseline, fixtures, and supersession guard

**Total elapsed-clock budget:** 105 minutes  
**File ceiling:** 10 changed + created files  
**Changed-line ceiling:** 780 insertions + deletions  
**Inputs:** `AGENTS.md`, `state.md`, `docs/README.md`, `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `package.json`, `MarkdownEditor.tsx`, `MarkdownSplitPane.tsx`, `markdownHybridMarkdown.ts`, `pmMarkdownSerialize.ts`, `useCodeMirrorSourceEditor.ts`, existing Markdown tests  
**Expected code volume:** 520 lines at 7 lines/minute = 75 typing minutes; inspect 12, baseline checks 6, tests 8, verification 4.

## 10.1 Fixed plan

```text
0–12: inspect named inputs, HEAD, and working tree
12–18: run existing focused Markdown tests
18–93: create status ledger, fixtures, and baseline contracts
93–101: run focused tests
101–105: run typecheck/build smoke and report
```

## 10.2 Create the authoritative ledger

Create:

```text
docs/plans/markdown-architecture-v2-status.md
```

Exact opening:

```md
# Markdown Architecture v2 Status

Authoritative dispatch: `viewright-markdown-architecture-first-implementation-dispatch-v2.md`

Superseded dispatch: `viewright-markdown-gap-closure-implementation-dispatch.md`

Baseline requested: `b7eca487100eae77427d2c010994b0683192a85b`

The superseded dispatch must not be executed after Packet 00 begins.

| Packet | Name | Status |
|---:|---|---|
| 00 | Baseline, fixtures, supersession guard | in progress |
| 01 | Text buffer, patches, history | pending |
| 02 | Stable source map | pending |
| 03 | Core lifecycle and source projection | pending |
| 04 | ProseMirror projection | pending |
| 05 | Analysis, diagnostics, inspection | pending |
| 06 | Assets and smart paste | pending |
| 07 | Links and references | pending |
| 08 | Properties and outline | pending |
| 09 | Protected blocks and inline atoms | pending |
| 10 | Table/code/math/Mermaid editors | pending |
| 11 | Tasks/callouts/footnotes/safe HTML | pending |
| 12 | Canonical export | pending |
| 13 | Hardening and final gate | pending |
```

## 10.3 Create a source-fidelity fixture

Create:

```text
src/documents/markdown/fixtures/architecture-v2.md
```

Use this exact content and preserve its final newline:

````md
---
# retained comment
title: "Architecture v2"
tags: [markdown, fidelity]
draft: false
---

Architecture v2
===============

Intro with **bold**, *emphasis*, ~~deleted~~, `inline code`, $E = mc^2$, a [reference link][local], an ![image ref][sample], and footnote[^one].

## Direct prose

Paragraph one.

Paragraph two with an escaped \*asterisk\* and entity &copy;.

> Ordinary quote.
>
> Second paragraph.

1. First
2. Second
   - Nested

## Protected structures

| Left | Right |
| :--- | ---: |
| A \| B | 1 |
| C | 2 |

- [ ] Open task
  - [x] Nested task

> [!NOTE] Keep the raw marker
> Body.

~~~ts meta="kept"
export const answer = 42
~~~

```mermaid
flowchart LR
  Source --> Core --> Projection
```

$$
\int_0^\infty e^{-x}\,dx = 1
$$

<details>
<summary>Safe HTML candidate</summary>
Body.
</details>

[^one]: Footnote body.

[local]: chapter.md#target-heading "Chapter"
[sample]: assets/sample.png "Sample"
````

Create a CRLF fixture programmatically in the test or as:

```text
src/documents/markdown/fixtures/architecture-v2-crlf.md
```

It must contain the same first 20 logical lines as the main fixture, encoded with `\r\n`.

Create a mixed-ending fixture in test code, not a committed text file:

```ts
const MIXED = "\uFEFF# One\r\nBody\r## Two\nTail";
```

Create:

```text
src/documents/markdown/fixtures/chapter.md
src/documents/markdown/fixtures/assets/sample.png
```

`chapter.md`:

```md
# Chapter

## Target Heading

Target body.
```

Use an existing tiny PNG when available; otherwise create one deterministic 1×1 transparent PNG.

## 10.4 Baseline contract test

Create:

```text
src/documents/markdown/markdownArchitectureV2Baseline.test.ts
```

Required assertions:

1. `markdownToPmDoc(source)` then `pmDocToMarkdown(doc)` is exact for the main fixture.
2. It is exact for CRLF only if the baseline currently supports it; if not, record the exact observed normalization as a failing gap test under `it.fails`.
3. Main fixture has direct heading/paragraph/list/blockquote nodes.
4. Table, task list, callout, code, math, and HTML take the protected path.
5. `MarkdownEditor` imports ProseMirror history.
6. `useCodeMirrorSourceEditor` installs CodeMirror history.
7. Both independent histories are named as the architectural gap.
8. `MarkdownSplitPane` owns `localText`.
9. App’s `editsRef` remains the persistence mirror.
10. No new production behavior is introduced.

Use source-file contract assertions sparingly and with exact strings:

```ts
const markdownEditorSource = readFileSync(
  fileURLToPath(new URL("./MarkdownEditor.tsx", import.meta.url)),
  "utf8",
);

expect(markdownEditorSource).toContain(
  'import { history, redo, undo } from "prosemirror-history"',
);
```

These assertions are deleted or inverted in Packets 03–04.

## 10.5 Create the architecture decision record

Create:

```text
docs/decisions/markdown-document-core.md
```

It must record:

- Context.
- Decision.
- Why App `editsRef` remains the persistence mirror.
- Why the core is per mounted Markdown tab.
- Why logical source uses LF offsets while raw materialization preserves exact endings.
- Why built-in PM/CM document histories are removed only for Markdown core mode.
- Why block drafts may retain local history.
- Why source map IDs are opaque.
- Why heuristic semantic form editors are optional.
- Consequences and rollback boundary.

## 10.6 Commands

Before edits:

```bash
pnpm exec vitest run \
  src/documents/markdown/pmMarkdownCorpus.test.ts \
  src/documents/markdown/pmMarkdownSerialize.test.ts \
  src/documents/markdown/MarkdownEditor.test.tsx \
  src/documents/markdown/MarkdownSplitPane.test.tsx \
  --no-file-parallelism --maxWorkers=1
```

After edits:

```bash
pnpm exec vitest run \
  src/documents/markdown/markdownArchitectureV2Baseline.test.ts \
  src/documents/markdown/pmMarkdownCorpus.test.ts \
  src/documents/markdown/pmMarkdownSerialize.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
```

## 10.7 Acceptance criteria

- The v2 ledger exists.
- The old dispatch is explicitly superseded.
- Fixtures encode current and future fidelity obligations.
- Baseline independent histories are documented by tests.
- Production behavior is unchanged.
- No dependency change.
- Packet 00 is marked complete.

---

# 11. Packet 01 — Logical/raw text buffer, patch algebra, and shared history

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

# 12. Packet 02 — Stable source map and deterministic reconciliation

**Total elapsed-clock budget:** 330 minutes  
**File ceiling:** 16 changed + created files  
**Changed-line ceiling:** 2,450 insertions + deletions  
**Inputs:** Packet 01; `parseMarkdown.ts`, `headingSlugs.ts`, `detectors/nodeText.ts`, mdast positions, fixture corpus  
**Expected code volume:** 1,850 lines at 7 lines/minute = 265 typing minutes; inspect 14, baseline 8, tests 31, verification 8, report 4.

## 12.1 Fixed plan

```text
0–14: inspect parser, slugger, mdast positions, and fixtures
14–22: run Packet 01 tests
22–287: implement candidate-map build, IDs, reconciliation, and indexes
287–318: implement and run source-map tests
318–326: run typecheck and build
326–330: report and update ledger
```

## 12.2 Create files

```text
src/documents/markdown/core/markdownHash.ts
src/documents/markdown/core/MarkdownNodeIdFactory.ts
src/documents/markdown/core/MarkdownSourceMap.ts
src/documents/markdown/core/buildMarkdownSourceMap.ts
src/documents/markdown/core/reconcileMarkdownSourceMap.ts
src/documents/markdown/core/markdownSourceMapIndexes.ts
src/documents/markdown/core/buildMarkdownSourceMap.test.ts
src/documents/markdown/core/reconcileMarkdownSourceMap.test.ts
```

Modify `core/types.ts` only for types required by this packet.

## 12.3 Hashes

Use an internal deterministic FNV-1a 64-bit BigInt hash:

```ts
export function markdownHash(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < value.length; i++) {
    hash ^= BigInt(value.charCodeAt(i));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}
```

Hashes are internal comparison keys only. They are not IDs and are never shown in UI.

## 12.4 Node IDs

Factory:

```ts
export class MarkdownNodeIdFactory {
  private next = 1;

  constructor(private readonly documentId: string) {}

  create(): MarkdownNodeId {
    return `mdn:${this.documentId}:${this.next++}` as MarkdownNodeId;
  }
}
```

`documentId` is a random opaque ID created when the core is created. Tests inject a deterministic value.

Never generate IDs from paths, source text, titles, hashes, or user data.

## 12.5 Candidate map

Create internal candidate types without IDs:

```ts
interface MarkdownSourceNodeCandidate {
  kind: MarkdownSourceNodeKind;
  mdastType: string;
  parentCandidateIndex: number | null;
  topLevelCandidateIndex: number;
  range: MarkdownSourceRange;
  prefixFrom: number;
  prefixTo: number;
  rawHash: string;
  semanticKey: string;
  ordinal: number;
  depth?: 1 | 2 | 3 | 4 | 5 | 6;
  headingId?: string;
}
```

`buildMarkdownSourceMapCandidates(logicalSource)`:

1. calls only `parseToTree(logicalSource)`;
2. builds heading slugs once with `buildHeadingSlugs(tree)`;
3. walks every top-level node;
4. records each top-level node;
5. recursively records:
   - headings;
   - links;
   - images;
   - inlineMath;
   - footnoteReference;
   - footnoteDefinition;
6. stores logical offsets from mdast positions;
7. validates every range;
8. records exact top-level prefix `[priorEnd, start)`;
9. stores top-level `prefixFrom=priorEnd`, `prefixTo=start`;
10. for nested nodes sets prefix equal to range start;
11. returns parse error and one fallback `other` candidate covering the full source if parsing throws.

Kind mapping is explicit. Unknown mdast types map to `other`.

## 12.6 Semantic keys

Use these keys:

```text
yaml                  yaml
heading               <depth>\0<plain heading text>
paragraph             first 80 normalized plain-text code units
blockquote             first 80 normalized plain-text code units
list                  ordered:<start> | unordered
table                 columns:<count>
code                  <language>\0<first 80 code code units>
math                  first 80 value code units
html                  first 80 raw code units
footnote-definition   identifier
link                  URL\0plain label
image                 URL\0alt
inline-math           first 80 value code units
footnote-reference    identifier
other                 mdastType
```

Normalization for semantic text:

- collapse whitespace to one space;
- trim;
- lowercase only for matching;
- preserve at most 80 UTF-16 code units;
- do not split a surrogate pair.

## 12.7 Initial map

```ts
export function createInitialMarkdownSourceMap(
  logicalSource: string,
  revision: number,
  ids: MarkdownNodeIdFactory,
): MarkdownSourceMap;
```

Assign IDs in candidate order. Parent/top-level IDs are resolved after all candidates are allocated.

## 12.8 Reconciliation inputs

```ts
export interface MarkdownReconcileOptions {
  oldMap: MarkdownSourceMap;
  newLogicalSource: string;
  newRevision: number;
  changeMap: MarkdownChangeMap;
  preserveNodeIds?: readonly MarkdownNodeId[];
  ids: MarkdownNodeIdFactory;
}
```

## 12.9 Reconciliation algorithm

The algorithm is deterministic and occurs in these passes.

### Pass 0 — Candidate build

Build new candidates. Initialize:

```ts
const assignedOld = new Set<MarkdownNodeId>();
const assignedNew = new Map<number, MarkdownNodeId>();
```

### Pass 1 — Explicit preserved targets

For every requested `preserveNodeId` in request order:

1. load old node;
2. map its range through `changeMap`;
3. consider unassigned new candidates with the same `kind`;
4. require the same parent’s ID when the parent has already matched;
5. choose highest `candidateScore`;
6. require score >= 300;
7. ties choose lower new candidate index;
8. assign old ID.

### Pass 2 — Exact raw fingerprint

For each unassigned old node in old source order:

1. find unassigned new candidates with same kind, rawHash, and semanticKey;
2. prefer same matched parent;
3. choose minimum absolute distance between mapped old start and new start;
4. tie by new index;
5. assign.

### Pass 3 — Structural overlap

For each unassigned old top-level node:

1. map old range;
2. consider unassigned new top-level candidates with same kind;
3. calculate score;
4. assign only when score >= 450.

Then repeat for nested nodes whose parents are matched, within that parent.

### Pass 4 — Order-preserving fingerprint LCS

For unmatched top-level nodes only:

- fingerprint is `${kind}\0${rawHash}\0${semanticKey}`;
- run dynamic-programming LCS when both unmatched sequences contain <= 500 nodes;
- for larger sequences use a unique-fingerprint nearest-position pass to avoid O(n²);
- assign matched exact fingerprints.

### Pass 5 — Mint

Mint IDs for every unmatched candidate in source order.

Never reuse a deleted node’s ID for an unrelated new node.

## 12.10 Candidate score

Implement exactly:

```ts
function candidateScore(
  oldNode: MarkdownSourceNode,
  candidate: MarkdownSourceNodeCandidate,
  mapped: { from: number; to: number; deleted: boolean },
  sameParent: boolean,
): number {
  if (oldNode.kind !== candidate.kind) return Number.NEGATIVE_INFINITY;

  const overlap = Math.max(
    0,
    Math.min(mapped.to, candidate.range.to) -
      Math.max(mapped.from, candidate.range.from),
  );
  const union = Math.max(mapped.to, candidate.range.to) -
    Math.min(mapped.from, candidate.range.from);
  const overlapRatio = union > 0 ? overlap / union : 0;
  const distance = Math.abs(mapped.from - candidate.range.from);

  let score = 0;
  if (sameParent) score += 250;
  if (oldNode.rawHash === candidate.rawHash) score += 500;
  if (oldNode.semanticKey === candidate.semanticKey) score += 220;
  score += Math.round(overlapRatio * 300);
  score += Math.max(0, 128 - Math.min(128, distance));
  if (oldNode.ordinal === candidate.ordinal) score += 40;
  if (mapped.deleted) score -= 200;
  return score;
}
```

No random or locale-dependent comparison.

## 12.11 Indexes

`markdownSourceMapIndexes.ts` exports:

```ts
export function topLevelNodes(
  map: MarkdownSourceMap,
): readonly MarkdownSourceNode[];

export function childNodes(
  map: MarkdownSourceMap,
  parentId: MarkdownNodeId,
): readonly MarkdownSourceNode[];

export function nodesIntersecting(
  map: MarkdownSourceMap,
  from: number,
  to: number,
): readonly MarkdownSourceNode[];

export function nearestNodeAt(
  map: MarkdownSourceMap,
  offset: number,
  kinds?: ReadonlySet<MarkdownSourceNodeKind>,
): MarkdownSourceNode | null;
```

Sort by source range, then ordinal. Do not scan React DOM.

## 12.12 Tests

Required:

- initial IDs unique;
- BOM offset;
- LF logical positions;
- duplicate identical paragraphs;
- insert before a node preserves subsequent IDs;
- edit paragraph preserves its ID through overlap;
- rename heading preserves explicit target ID;
- move heading section preserves exact moved IDs;
- split paragraph:
  - original ID assigned to best-overlap half;
  - new half gets new ID;
- join paragraphs:
  - one ID survives deterministically;
- delete then insert unrelated node does not reuse ID;
- repeated identical links under different parents;
- parent constraints;
- 1,000-node large path avoids O(n²) LCS;
- parser fallback;
- randomized deterministic replay yields identical IDs.

## 12.13 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/core/buildMarkdownSourceMap.test.ts \
  src/documents/markdown/core/reconcileMarkdownSourceMap.test.ts \
  src/documents/markdown/core/MarkdownTextBuffer.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
```

## 12.14 Acceptance criteria

- Stable IDs survive ordinary insertions and targeted edits.
- Duplicate content does not create nondeterministic matching.
- Deleted IDs are not reused.
- All positions use logical source offsets.
- One existing parser and slugger remain authoritative.
- No UI changes.


---

# 13. Packet 03 — Revisioned core lifecycle and CodeMirror source projection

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

# 14. Packet 04 — ProseMirror projection and changed-block source patching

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

# 15. Packet 05 — Analysis, diagnostics, validators, and brokered local inspection

**Total elapsed-clock budget:** 420 minutes  
**File ceiling:** 26 changed + created files  
**Changed-line ceiling:** 3,500 insertions + deletions  
**Inputs:** Packets 01–04; `parseMarkdown.ts`, source map indexes, `sourceFormatting.ts`, `TxtEditor.tsx`, `CodeBlock.tsx`, `Math.tsx`, `MermaidBlock.tsx`, Rust `commands/common.rs`, `commands/html_assets.rs`, `path_broker.rs`, `documents.rs`, `lib.rs`, `tauriBridge.ts`  
**Expected code volume:** 2,650 lines at 7 lines/minute = 379 typing minutes; inspect 16, baseline 8, tests 13, verification/report 4.

## 15.1 Fixed plan

```text
0–16: inspect parser/source-map, source lint, renderer validators, and PathBroker patterns
16–24: run core/projection and Rust baseline tests
24–403: implement pure analysis, async validators, inspection command, issue UI, and CM diagnostics
403–416: run focused frontend/Rust tests and repair
416–420: report and update ledger
```

## 15.2 Create frontend files

```text
src/documents/markdown/analysis/types.ts
src/documents/markdown/analysis/analyzeMarkdown.ts
src/documents/markdown/analysis/analyzeMarkdown.test.ts
src/documents/markdown/analysis/validateMarkdown.ts
src/documents/markdown/analysis/validateMarkdown.test.ts
src/documents/markdown/analysis/inspectionTypes.ts
src/documents/markdown/analysis/inspectMarkdown.ts
src/documents/markdown/analysis/inspectMarkdown.test.ts
src/documents/markdown/analysis/markdownIssueCodeMirror.ts
src/documents/markdown/analysis/useMarkdownAnalysis.ts
src/documents/markdown/analysis/MarkdownIssuesPanel.tsx
src/documents/markdown/analysis/MarkdownIssuesPanel.test.tsx
src/documents/markdown/codeLanguages.ts
```

Create Rust:

```text
src-tauri/src/commands/markdown_resources.rs
```

Modify command registration, bridge, split pane, source editor diagnostics, and renderer validator exports.

## 15.3 Issue contracts

```ts
export type MarkdownIssueSeverity = "error" | "warning" | "info";

export type MarkdownIssueCode =
  | "md.heading.skipped-level"
  | "md.heading.multiple-h1"
  | "md.heading.duplicate-id"
  | "md.link.missing-target"
  | "md.link.missing-anchor"
  | "md.image.missing-target"
  | "md.image.missing-alt"
  | "md.image.embedded-data"
  | "md.footnote.missing-definition"
  | "md.footnote.unused-definition"
  | "md.fence.unclosed"
  | "md.code.unknown-language"
  | "md.table.malformed"
  | "md.math.invalid"
  | "md.mermaid.invalid"
  | "md.html.blocked"
  | "md.trailing-whitespace"
  | "md.frontmatter.invalid";

export type MarkdownQuickFix =
  | {
      kind: "command";
      title: string;
      label: string;
      origin: "quick-fix";
      edits: readonly MarkdownTextEdit[];
      preserveNodeIds?: readonly MarkdownNodeId[];
    }
  | {
      kind: "action";
      title: string;
      action:
        | "persist-data-image"
        | "pick-link-target"
        | "open-properties";
      nodeId?: MarkdownNodeId;
    };

export interface MarkdownIssue {
  id: string;
  code: MarkdownIssueCode;
  severity: MarkdownIssueSeverity;
  message: string;
  range: MarkdownSourceRange;
  nodeId?: MarkdownNodeId;
  relatedPath?: string;
  quickFixes?: readonly MarkdownQuickFix[];
}
```

Issue ID:

```ts
`${code}:${nodeId ?? "none"}:${range.from}:${range.to}`
```

No issue object stores an executable callback.

## 15.4 Pure analysis

```ts
export interface MarkdownAnalysis {
  revision: number;
  headings: readonly MarkdownSourceNode[];
  references: readonly MarkdownReferenceEntry[];
  footnoteReferences: readonly MarkdownFootnoteEntry[];
  footnoteDefinitions: readonly MarkdownFootnoteEntry[];
  syntaxIssues: readonly MarkdownIssue[];
}
```

`analyzeMarkdown(snapshot)`:

- uses `snapshot.logicalSource` and `snapshot.sourceMap`;
- does not call the filesystem;
- may call `parseToTree` only for mdast values not represented in source map;
- detects:
  - skipped heading levels;
  - multiple H1;
  - duplicate generated IDs;
  - missing image alt;
  - missing/unused footnotes;
  - trailing whitespace;
  - obvious unclosed fences;
  - obvious malformed table row counts;
  - raw HTML info when safe HTML is off;
- provides exact logical ranges;
- sorts by range, severity, code;
- never throws.

## 15.5 Local URL classification

One owner:

```text
src/documents/markdown/analysis/markdownUrls.ts
```

```ts
export function isLocalMarkdownReference(rawUrl: string): boolean;
export function splitMarkdownUrl(
  rawUrl: string,
): { pathPart: string; fragment: string | null };
```

No duplicate local-reference regex remains in `renderNodes.tsx`; it imports this owner.

## 15.6 Math, Mermaid, and code validation

Export lazy pure validators:

```ts
export async function validateKatex(
  value: string,
  displayMode: boolean,
): Promise<string | null>;

export async function validateMermaid(
  code: string,
): Promise<string | null>;

export function normalizeMarkdownCodeLanguage(
  lang: string | null,
): string | null;

export function isKnownMarkdownCodeLanguage(
  lang: string | null,
): boolean;
```

Requirements:

- KaTeX: `throwOnError: true`, `trust: false`, `output: "htmlAndMathml"`.
- Mermaid: reuse the existing singleton loader and strict configuration; `parse` only.
- Cache results by exact value.
- Unknown language is info and does not block rendering.
- Async results carry source revision; stale results are discarded.

## 15.7 Rust inspection types

```rust
const MAX_INSPECTION_REQUESTS: usize = 128;
const MAX_MARKDOWN_TARGET_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownResourceRequest {
    pub raw_url: String,
    pub need_text: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownResourceResult {
    pub raw_url: String,
    pub path_part: String,
    pub exists: bool,
    pub is_file: bool,
    pub format: Option<String>,
    pub granted_path: Option<String>,
    pub text: Option<String>,
    pub error: Option<String>,
}
```

Command:

```rust
#[tauri::command]
pub async fn inspect_markdown_resources(
    document_path: String,
    requests: Vec<MarkdownResourceRequest>,
    broker: State<'_, PathBroker>,
) -> Result<Vec<MarkdownResourceResult>, ViewRightError>
```

## 15.8 Inspection containment

For every request:

1. authorize `document_path`;
2. canonicalize its parent root;
3. strip fragment/query;
4. percent-decode valid `%HH` only;
5. reject NUL, absolute, UNC, drive, scheme, empty, and root-relative paths;
6. join and canonicalize target;
7. require canonical target under canonical root;
8. require regular file;
9. determine format;
10. grant target;
11. return text only for `.md`, `.markdown`, or `.mdx` when requested and under cap;
12. return per-item error for missing/denied references;
13. run filesystem work in `spawn_blocking`.

Symlinks outside root are rejected.

Ordinary inspection is batch-only and does not scan directories.

## 15.9 Bridge

```ts
export async function inspectMarkdownResources(
  documentPath: string,
  requests: readonly MarkdownResourceInspectionRequest[],
): Promise<MarkdownResourceInspectionResult[]>;
```

React components do not invoke Rust directly.

## 15.10 Inspection analysis

`inspectMarkdown(documentPath, analysis)`:

- sends only local references;
- deduplicates raw URLs;
- requests target text only for fragments on Markdown-like targets;
- validates same-document fragments without Rust;
- validates target fragments using `analyzeMarkdown` on target text;
- distinguishes inspection failure from missing file;
- returns immutable map by raw URL.

## 15.11 Analysis hook

```ts
export interface MarkdownAnalysisState {
  analysis: MarkdownAnalysis;
  inspection: MarkdownInspection;
  issues: readonly MarkdownIssue[];
  pending: boolean;
  inspectionError: string | null;
  refresh(): void;
}
```

Behavior:

- pure analysis synchronous/memoized by snapshot revision;
- filesystem inspection debounced 350 ms;
- KaTeX/Mermaid validation debounced 250 ms;
- monotonic request IDs;
- stale results discarded;
- untitled docs skip filesystem inspection;
- inspection failure is one panel banner, not many false missing-target issues.

## 15.12 CodeMirror diagnostics

Add optional external diagnostics to `TxtEditor`.

Core-controlled Markdown CodeMirror receives issues converted to CM diagnostics. Offsets are already logical and therefore align.

When issues change:

- update a ref;
- call `forceLinting(view)`;
- do not rebuild editor state.

Remove Markdown trailing-whitespace duplication from `sourceDiagnostics` when external Markdown issues are supplied.

## 15.13 Issue panel and command application

Panel props:

```ts
interface MarkdownIssuesPanelProps {
  snapshot: MarkdownDocumentSnapshot;
  issues: readonly MarkdownIssue[];
  pending: boolean;
  inspectionError: string | null;
  onJump(issue: MarkdownIssue): void;
  onRunAction(fix: Extract<MarkdownQuickFix, { kind: "action" }>): void;
  onRefresh(): void;
}
```

Command quick fix:

```ts
const command: MarkdownCommand = {
  id: `quick-fix:${crypto.randomUUID()}`,
  label: fix.label,
  origin: "quick-fix",
  expectedRevision: snapshot.revision,
  edits: fix.edits,
  isolateHistory: true,
  preserveNodeIds: fix.preserveNodeIds,
};
const result = core.apply(command);
```

If the snapshot changed, result is stale; show `Document changed; refresh issues first`.

UI requirements:

- button `issues N`;
- grouped severity;
- line/column;
- exact source jump;
- keyboard navigation;
- retry banner;
- `no-print` and `data-vr-export-ignore`.

## 15.14 Tests

Frontend:

- exact issue ranges;
- duplicate URL occurrences;
- async stale suppression;
- same-doc anchor;
- target anchor;
- inspection failure distinction;
- CodeMirror diagnostics update without remount;
- stale quick fix rejected;
- issue panel accessibility.

Rust:

- sibling/nested target;
- missing target;
- `../`;
- absolute/drive/UNC;
- symlink escape;
- fragment stripping;
- text cap;
- request cap.

## 15.15 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/analysis/analyzeMarkdown.test.ts \
  src/documents/markdown/analysis/validateMarkdown.test.ts \
  src/documents/markdown/analysis/inspectMarkdown.test.ts \
  src/documents/markdown/analysis/MarkdownIssuesPanel.test.tsx \
  src/documents/txt/TxtEditor.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
```

## 15.16 Acceptance criteria

- Diagnostics derive from one core snapshot.
- Source gutter and issue panel agree.
- Async results cannot overwrite a newer revision.
- Filesystem checks remain brokered and contained.
- Quick fixes are revision-checked core commands.
- No folder scan exists.

---

# 16. Packet 06 — Transactional assets and shared smart paste

**Total elapsed-clock budget:** 450 minutes  
**File ceiling:** 28 changed + created files  
**Changed-line ceiling:** 3,650 insertions + deletions  
**Inputs:** Packets 03–05; Rust resource command module, `Cargo.toml`, settings, source paste extensions, PM paste handler, clipboard HTML, existing DOMPurify  
**Expected code volume:** 2,800 lines at 7 lines/minute = 400 typing minutes; inspect 16, baseline 8, tests 18, verification/report 8.

## 16.1 Fixed plan

```text
0–16: inspect native write, settings, clipboard, source, and PM paste paths
16–24: run core/source/PM/Rust baseline tests
24–424: implement transactional asset protocol, settings, and shared smart paste
424–442: run focused frontend/Rust tests
442–450: run typecheck/build/verify:rust and report
```

## 16.2 Add one Rust dependency

```toml
sha2 = "0.10"
```

No image-processing dependency.

## 16.3 Native asset state

Create in `markdown_resources.rs` or a focused sibling module:

```rust
#[derive(Default)]
pub struct MarkdownAssetWriteState(
    std::sync::Mutex<std::collections::HashMap<String, MarkdownAssetRollbackRecord>>,
);

struct MarkdownAssetRollbackRecord {
    path: PathBuf,
    sha256: [u8; 32],
    byte_length: u64,
}
```

Manage it in `lib.rs`.

Tokens are generated with `getrandom`, encoded lowercase hex, and never contain a path.

## 16.4 Save result

```rust
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedMarkdownAsset {
    pub relative_path: String,
    pub absolute_path: String,
    pub reused_existing: bool,
    pub byte_length: usize,
    pub rollback_token: Option<String>,
}
```

Commands:

```rust
save_markdown_asset
commit_markdown_asset
rollback_markdown_asset
```

## 16.5 Asset rules

- Max decoded bytes: 20 MiB.
- MIME allowlist:
  - PNG
  - JPEG
  - WebP
  - GIF
  - SVG
- SVG UTF-8 required; reject script, event handlers, `javascript:`, `data:text/html`, `foreignObject`, and entity declarations.
- Asset folder is safe relative only.
- Root is canonical document parent.
- Canonical containment and symlink checks.
- Filename:
  - sanitized stem;
  - first 12 SHA-256 hex;
  - MIME-derived extension;
  - suffix `-2..-999` on collision.
- `create_new(true)`.
- Existing identical bytes are reused.
- Existing differing file is never overwritten.
- Returned Markdown path uses `/`.

When a new file is created, store rollback record and return token.

`commit_markdown_asset(token)` removes authority only.

`rollback_markdown_asset(token)`:

1. remove record atomically from state;
2. canonicalize parent;
3. verify exact path;
4. verify file length and SHA-256;
5. delete only when both match;
6. never delete a reused file;
7. return false when token absent/expired.

## 16.6 Frontend asset transaction

```ts
export async function insertMarkdownImageAsset(args: {
  core: MarkdownDocumentCore;
  snapshot: MarkdownDocumentSnapshot;
  documentPath?: string;
  file: File;
  folder: string;
  selection: { from: number; to: number };
  alt: string;
  title?: string;
}): Promise<MarkdownApplyResult>;
```

Workflow:

1. untitled/no native file → data URI command;
2. saved document:
   - save asset;
   - construct token;
   - core apply with expected revision captured before native write;
3. if core result applied:
   - call `commitMarkdownAsset(token)` best-effort;
4. if stale/invalid:
   - call `rollbackMarkdownAsset(token)`;
   - return result;
5. if rollback fails:
   - warn `The document changed before insertion; an unused asset may remain.`;
6. no automatic document save.

## 16.7 Settings

Add:

```ts
markdownAssetFolder: string;
markdownPasteImagesAsFiles: boolean;
markdownPromptForImageAlt: boolean;
```

Defaults:

```ts
markdownAssetFolder: "assets",
markdownPasteImagesAsFiles: true,
markdownPromptForImageAlt: true,
```

Inline validation rejects unsafe paths.

## 16.8 Shared smart paste

Create:

```text
src/documents/markdown/paste/clipboardHtmlToMarkdown.ts
src/documents/markdown/paste/clipboardHtmlToMarkdown.test.ts
src/documents/markdown/paste/markdownSmartPaste.ts
src/documents/markdown/paste/markdownSmartPaste.test.ts
```

No new conversion dependency.

`DOMParser` converter supports:

- paragraphs/divisions;
- headings;
- strong/emphasis/delete/code;
- pre/code fences;
- links/images;
- blockquotes;
- nested lists/tasks;
- tables;
- horizontal rules;
- text/entities.

Drop scripts, styles, embeds, forms, hidden content, and event attributes.

Decision priority:

1. image file;
2. URL over nonempty selection;
3. meaningful HTML;
4. rectangular TSV/CSV clipboard;
5. recognized multiline Markdown;
6. default text insertion.

## 16.9 Surface adapter contract

Create one function returning a core command draft:

```ts
export interface MarkdownInsertionTarget {
  revision: number;
  from: number;
  to: number;
  surfaceId: string;
}

export function markdownInsertionCommand(
  target: MarkdownInsertionTarget,
  insert: string,
  label: string,
  origin: "source" | "hybrid" | "asset" | "link",
): MarkdownCommand;
```

Source CodeMirror and hybrid ProseMirror must both use the shared decision functions. They may differ only in obtaining the current selection.

ProseMirror paste selection must be converted to logical source through the projection’s block/range mapping. If no exact logical range exists for a structural selection, use the PM structural command path and isolate history.

## 16.10 Tests

Rust:

- MIME allowlist;
- oversize;
- unsafe folder;
- traversal;
- symlink;
- SVG rejection;
- deterministic names;
- duplicate reuse;
- collision suffix;
- no overwrite;
- rollback exact file;
- rollback rejects changed file;
- commit removes rollback authority.

Frontend:

- saved asset commit;
- stale asset rollback;
- untitled data URI;
- alt/title escaping;
- URL over selection;
- rich HTML;
- spreadsheet;
- source/hybrid equivalence;
- one history event;
- no duplicate publish.

## 16.11 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/paste/clipboardHtmlToMarkdown.test.ts \
  src/documents/markdown/paste/markdownSmartPaste.test.ts \
  src/documents/markdown/MarkdownEditor.behavior.test.tsx \
  src/documents/txt/TxtEditor.test.tsx \
  src/settings/settings.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
```

## 16.12 Acceptance criteria

- Saved image paste creates contained relative assets.
- A stale insertion rolls back only its newly created file.
- Source and hybrid smart paste behavior matches.
- Each paste is one core history event.
- Untitled documents remain functional.
- Existing files are never overwritten.

---

# 17. Packet 07 — Explicit link index, completion, and references

**Total elapsed-clock budget:** 330 minutes  
**File ceiling:** 20 changed + created files  
**Changed-line ceiling:** 2,550 insertions + deletions  
**Inputs:** Packets 05–06; Rust resource module; source completion extension; link dialog; split-pane panels; core commands  
**Expected code volume:** 1,930 lines at 7 lines/minute = 276 typing minutes; inspect 14, baseline 8, tests 24, verification/report 8.

## 17.1 Fixed plan

```text
0–14: inspect completion, link dialog, inspection, and explicit-index UX
14–22: run relevant baseline tests
22–298: implement bounded folder index, session index, picker, completion, and references
298–322: run focused frontend/Rust tests
322–330: run typecheck/build/verify:rust and report
```

## 17.2 Rust explicit index

Add:

```rust
const MAX_INDEX_FILES: usize = 1_000;
const MAX_INDEX_TOTAL_BYTES: u64 = 20 * 1024 * 1024;
const MAX_INDEX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_INDEX_DEPTH: usize = 8;
```

Command:

```rust
#[tauri::command]
pub async fn index_markdown_folder(
    document_path: String,
    recursive: bool,
    broker: State<'_, PathBroker>,
) -> Result<Vec<MarkdownIndexedFile>, ViewRightError>
```

Include `.md`, `.markdown`, `.mdx`.

Exclude hidden dirs, `.git`, `node_modules`, `target`, `dist`, `build`.

Canonical containment. No external symlink. Deterministic `/` paths. Hard-fail on caps; never silently truncate.

The command is called only by explicit UI action.

## 17.3 Session index

Create:

```text
src/documents/markdown/links/MarkdownLinkIndex.ts
src/documents/markdown/links/MarkdownLinkIndex.test.ts
src/documents/markdown/links/useMarkdownLinkIndex.ts
src/documents/markdown/links/MarkdownLinkPicker.tsx
src/documents/markdown/links/MarkdownReferencesPanel.tsx
src/documents/markdown/links/markdownCompletions.ts
```

Each indexed file stores:

- relative path;
- granted path;
- logical source;
- headings/IDs;
- outgoing local references;
- basename/search tokens.

Index is memory-only for the mounted tab. Never persist file contents.

## 17.4 Explicit consent

First index action:

```text
Index Markdown files in this document’s folder?

ViewRight will read contained .md, .markdown, and .mdx files locally to provide link completion and references. Nothing is uploaded.
```

Choices:

- This folder
- Include subfolders
- Cancel

No automatic invocation from open, analysis, outline, or export.

## 17.5 Picker and completion

Picker supports:

- path;
- basename;
- heading;
- current-document anchors;
- relative path insertion;
- standard Markdown only.

Completion activates only in a Markdown link destination and not in code, YAML, math, or HTML.

Result application dispatches through CodeMirror/PM, then through core. It does not call core separately from the editor transaction.

## 17.6 References

Views:

- links from current document;
- references to current document.

Actions:

- open;
- jump to line;
- copy Markdown link;
- repair broken target;
- refresh index.

No graph.

## 17.7 Repair rule

Automatic quick fix only when exactly one candidate has:

- same lowercase basename; or
- bounded Damerau–Levenshtein distance <= 1 without extension.

Multiple candidates open picker. Never guess.

Quick fix is a revision-checked core command replacing exact URL range.

## 17.8 Tests and commands

```bash
pnpm exec vitest run \
  src/documents/markdown/links/MarkdownLinkIndex.test.ts \
  src/documents/markdown/links/MarkdownLinkPicker.test.tsx \
  src/documents/markdown/links/MarkdownReferencesPanel.test.tsx \
  src/documents/markdown/analysis/inspectMarkdown.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
```

## 17.9 Acceptance criteria

- Indexing is explicit, bounded, local, and session-only.
- Completion uses relative paths and canonical heading IDs.
- Incoming/outgoing references are correct.
- Repair never guesses among multiple candidates.
- Link edits are one shared-history action.

---

# 18. Packet 08 — Source-preserving properties and structural outline

**Total elapsed-clock budget:** 420 minutes  
**File ceiling:** 24 changed + created files  
**Changed-line ceiling:** 3,250 insertions + deletions  
**Inputs:** Core/source map; issue panel; `MarkdownSplitPane.tsx`; old Outline; settings/UI primitives; frontmatter detector  
**Expected code volume:** 2,450 lines at 7 lines/minute = 350 typing minutes; inspect 16, dependency/baseline 10, tests 34, verification/report 10.

## 18.1 Fixed plan

```text
0–16: inspect YAML/frontmatter, heading source ranges, and current outline
16–20: add the named dependency
20–26: run baseline tests
26–376: implement properties, heading transforms, outline, focus, and active tracking
376–410: run focused tests
410–420: run typecheck/build/browser QA and report
```

## 18.2 Add one dependency

```bash
pnpm add yaml@2.8.1
```

No other dependency.

## 18.3 Properties files

```text
src/documents/markdown/properties/frontmatterDocument.ts
src/documents/markdown/properties/frontmatterDocument.test.ts
src/documents/markdown/properties/MarkdownPropertiesPanel.tsx
src/documents/markdown/properties/MarkdownPropertiesPanel.test.tsx
```

Use `yaml.parseDocument` to preserve comments, order, and scalar style.

Opening panel performs no source mutation.

Every Apply creates one core command at current revision.

Invalid YAML disables structured fields and keeps Raw mode.

Support curated fields plus custom top-level scalar/flat-array keys. Nested maps remain source-preserved and Raw-only.

Reject prototype keys.

## 18.4 Heading transform files

```text
src/documents/markdown/outline/headingCommands.ts
src/documents/markdown/outline/headingCommands.test.ts
src/documents/markdown/outline/outlineTree.ts
src/documents/markdown/outline/outlineTree.test.ts
src/documents/markdown/outline/MarkdownOutlinePanel.tsx
src/documents/markdown/outline/MarkdownOutlinePanel.test.tsx
src/documents/markdown/outline/outlineFocus.ts
```

Command builders:

```ts
export function renameHeadingCommand(
  snapshot: MarkdownDocumentSnapshot,
  headingId: MarkdownNodeId,
  nextText: string,
): MarkdownCommand | null;

export function moveHeadingSectionCommand(
  snapshot: MarkdownDocumentSnapshot,
  headingId: MarkdownNodeId,
  direction: -1 | 1,
): MarkdownCommand | null;

export function changeHeadingDepthCommand(
  snapshot: MarkdownDocumentSnapshot,
  headingId: MarkdownNodeId,
  delta: -1 | 1,
): MarkdownCommand | null;
```

All use exact logical slices. No serializer.

## 18.5 Heading ranges

Extend heading analysis with:

- marker range;
- text range;
- section range;
- parent heading ID;
- sibling heading IDs.

Section ends at next heading of depth <= current or source end.

Setext headings:

- rename text line only;
- promote/demote converts only target heading to ATX because Setext supports H1/H2;
- descendants follow depth delta.

## 18.6 Rename and anchors

Rename:

- replaces exact heading text;
- preserves heading ID explicitly through core reconciliation;
- recalculates generated slug after command preview;
- updates same-document links whose URL is exactly old `#id`;
- applies all edits bottom-up as one command;
- never updates cross-file fragments.

## 18.7 Move

- previous/next sibling only;
- moves target section with descendants;
- swaps exact section slices;
- preserves IDs for all moved section nodes;
- keeps frontmatter/body separator;
- one isolated history event.

## 18.8 Promote/demote

- target and descendants change by same delta;
- no H0/H7;
- demotion requires previous sibling as parent;
- marker edits only;
- one command;
- preserve affected IDs.

## 18.9 Outline UI

- H1–H6;
- active heading;
- filter;
- collapse/expand;
- word count by section;
- rename/move/promote/demote/focus/copy link;
- 240–420 px resizable;
- keyboard navigation;
- no source mutation on open.

Active tracking uses one IntersectionObserver over DOM block IDs. Rebuild element list only when heading IDs change.

Focus dims unrelated `[data-md-block-id]`; source-neutral and reversible.

## 18.10 Shared history acceptance sequence

1. edit property title;
2. move heading;
3. type in source;
4. undo source;
5. undo move;
6. undo property;
7. redo all.

Exact raw source and mixed line endings must restore.

## 18.11 Tests and commands

```bash
pnpm exec vitest run \
  src/documents/markdown/properties/frontmatterDocument.test.ts \
  src/documents/markdown/properties/MarkdownPropertiesPanel.test.tsx \
  src/documents/markdown/outline/headingCommands.test.ts \
  src/documents/markdown/outline/outlineTree.test.ts \
  src/documents/markdown/outline/MarkdownOutlinePanel.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm qa:browser
pnpm qa:browser:stop
```

## 18.12 Acceptance criteria

- Properties preserve untouched YAML/body.
- Structural outline edits exact source slices.
- Stable IDs survive rename/move.
- Same-document anchors update.
- All actions participate in global history.
- Focus is view-only.


---

# 19. Packet 09 — Protected-block framework and direct inline atoms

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

# 20. Packet 10 — Essential structured editors: table, code, block math, and Mermaid

**Total elapsed-clock budget:** 510 minutes  
**File ceiling:** 30 changed + created files  
**Changed-line ceiling:** 4,050 insertions + deletions  
**Inputs:** Packet 09 framework; `markdownTools.ts`, `CodeBlock.tsx`, `Math.tsx`, `MermaidBlock.tsx`, shared code-language map, source theme  
**Expected code volume:** 3,150 lines at 7 lines/minute = 450 typing minutes; inspect 16, baseline 8, tests 28, verification/report 8.

## 20.1 Fixed plan

```text
0–16: inspect framework and four existing renderers/models
16–24: run framework/renderer baseline tests
24–474: implement four pure models, editors, insertion menu, and routing
474–502: run focused tests
502–510: run typecheck/build/browser QA and report
```

## 20.2 Create table files

```text
src/documents/markdown/blockEditing/table/tableModel.ts
src/documents/markdown/blockEditing/table/tableModel.test.ts
src/documents/markdown/blockEditing/table/MarkdownTableEditor.tsx
src/documents/markdown/blockEditing/table/MarkdownTableEditor.test.tsx
```

Model:

```ts
export interface MarkdownTableModel {
  leading: string;
  trailing: string;
  lineEnding: MarkdownLineEnding;
  headers: string[];
  alignments: Array<"left" | "center" | "right" | null>;
  rows: string[][];
}
```

Parse with the canonical parser; serialize portable GFM.

Editor:

- cells;
- add/delete/move row/column;
- alignment;
- Tab/Shift+Tab;
- TSV paste;
- Raw tab;
- 200×50 and 100,000-code-unit caps.

Apply through `replaceProtectedBlockCommand`.

## 20.3 Create code files

```text
src/documents/markdown/blockEditing/code/codeFenceModel.ts
src/documents/markdown/blockEditing/code/codeFenceModel.test.ts
src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.tsx
src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.test.tsx
```

Preserve fence char, length, language, metadata, and newline semantics.

Fence length must exceed the longest same-character run in code.

Editor:

- language suggestions;
- metadata;
- fence selector;
- local mini source;
- Shiki preview;
- unknown language info only;
- no execution.

## 20.4 Create block-math files

```text
src/documents/markdown/blockEditing/math/mathBlockModel.ts
src/documents/markdown/blockEditing/math/mathBlockModel.test.ts
src/documents/markdown/blockEditing/math/MarkdownMathBlockEditor.tsx
src/documents/markdown/blockEditing/math/MarkdownMathBlockEditor.test.tsx
```

Support actual `$${...}$$` and `\[...\]` source delimiters as parsed by current pipeline. Live KaTeX, trust false, Apply blocked on validation error.

## 20.5 Create Mermaid files

```text
src/documents/markdown/blockEditing/mermaid/mermaidBlockModel.ts
src/documents/markdown/blockEditing/mermaid/mermaidBlockModel.test.ts
src/documents/markdown/blockEditing/mermaid/MarkdownMermaidEditor.tsx
src/documents/markdown/blockEditing/mermaid/MarkdownMermaidEditor.test.tsx
```

- reuse current aliases/templates;
- changed blocks normalize language to `mermaid`;
- untouched blocks retain exact source;
- debounced validation;
- strict renderer;
- Copy/Download SVG;
- no HTML security lowering.

## 20.6 Block insertion menu

Create:

```text
src/documents/markdown/insert/MarkdownInsertMenu.tsx
src/documents/markdown/insert/markdownInsertTemplates.ts
src/documents/markdown/insert/markdownInsertTemplates.test.ts
```

Accessible from:

- source toolbar;
- hybrid contextual `+`;
- `/` typed at the start of an otherwise empty direct paragraph.

Required items:

- Table
- Code
- Mermaid
- Math
- Task list
- Callout
- Image
- Footnote

Insertion goes through the current surface transaction and therefore the core. `/` is removed in the same history event as the inserted template.

Do not add a plugin registry.

## 20.7 Structured editor routing

`MarkdownProtectedBlockHost` routes by canonical classification.

Every editor:

- drafts locally;
- validates;
- uses uniform shell;
- applies exact node source through core;
- preserves node ID;
- has Raw fallback;
- one history group.

## 20.8 Tests

- table escaping/alignment/CRLF model;
- row/column operations;
- TSV paste;
- caps;
- code fence runs/metadata;
- math delimiters/invalid TeX;
- Mermaid aliases/races/security;
- source preservation;
- block draft conflict;
- one undo action;
- insert menu source/hybrid;
- slash insertion one history event.

## 20.9 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/blockEditing/table/tableModel.test.ts \
  src/documents/markdown/blockEditing/table/MarkdownTableEditor.test.tsx \
  src/documents/markdown/blockEditing/code/codeFenceModel.test.ts \
  src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.test.tsx \
  src/documents/markdown/blockEditing/math/mathBlockModel.test.ts \
  src/documents/markdown/blockEditing/mermaid/mermaidBlockModel.test.ts \
  src/documents/markdown/blockEditing/mermaid/MarkdownMermaidEditor.test.tsx \
  src/documents/markdown/insert/markdownInsertTemplates.test.ts \
  src/documents/markdown/MermaidBlock.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm qa:browser
pnpm qa:browser:stop
```

## 20.10 Acceptance criteria

- Essential visual blocks are editable through dedicated UI.
- Raw source is always available.
- One Apply is one global history event.
- No code executes.
- Insert menu is contextual and finite.
- Untouched block syntax remains exact.

---

# 21. Packet 11 — Tasks, callouts, footnotes, semantic preview, and restricted HTML

**Total elapsed-clock budget:** 510 minutes  
**File ceiling:** 32 changed + created files  
**Changed-line ceiling:** 4,150 insertions + deletions  
**Inputs:** Packet 09 framework; task/callout detectors; footnote utilities; semantic components; DOMPurify; settings; `renderNodes.tsx`  
**Expected code volume:** 3,200 lines at 7 lines/minute = 458 typing minutes; inspect 14, baseline 8, tests 22, verification/report 8.

## 21.1 Fixed plan

```text
0–14: inspect tasks, callouts, footnotes, semantic rendering, and HTML boundaries
14–22: run relevant baseline tests
22–480: implement common block editors, footnote panel, semantic live source, and safe HTML
480–502: run focused tests
502–510: run typecheck/build/browser QA and report
```

## 21.2 Task files

```text
src/documents/markdown/blockEditing/tasks/taskListModel.ts
src/documents/markdown/blockEditing/tasks/taskListModel.test.ts
src/documents/markdown/blockEditing/tasks/MarkdownTaskListEditor.tsx
src/documents/markdown/blockEditing/tasks/MarkdownTaskListEditor.test.tsx
```

Form mode only for list items whose supported shape is paragraph plus nested lists. Complex children use Raw mode.

Support:

- check;
- label;
- indent/outdent;
- add/delete;
- sibling move;
- ordered/unordered markers;
- max depth 8;
- max rows 500.

Rendered checkbox click creates a direct exact-source core command and one history event.

## 21.3 Callout files

```text
src/documents/markdown/blockEditing/callout/calloutModel.ts
src/documents/markdown/blockEditing/callout/calloutModel.test.ts
src/documents/markdown/blockEditing/callout/MarkdownCalloutEditor.tsx
src/documents/markdown/blockEditing/callout/MarkdownCalloutEditor.test.tsx
```

Support NOTE, TIP, IMPORTANT, WARNING, CAUTION; custom title; optional preserved `+/-` collapse marker; Markdown body; live preview; Raw fallback.

Default rendering does not add new proprietary behavior. Optional collapse setting is false by default.

## 21.4 Footnote files

```text
src/documents/markdown/blockEditing/footnotes/footnoteModel.ts
src/documents/markdown/blockEditing/footnotes/footnoteModel.test.ts
src/documents/markdown/blockEditing/footnotes/MarkdownFootnoteEditor.tsx
src/documents/markdown/MarkdownFootnotesPanel.tsx
src/documents/markdown/MarkdownFootnotesPanel.test.tsx
```

Support:

- multiline definitions;
- add;
- edit;
- rename exact references;
- delete with referenced confirmation;
- missing/unused views;
- jump to reference;
- one command per action;
- exact line-ending preservation.

## 21.5 Semantic block authoring

Required core behavior is not a heuristic form builder.

Create:

```text
src/documents/markdown/blockEditing/semantic/MarkdownSemanticSourceEditor.tsx
src/documents/markdown/blockEditing/semantic/MarkdownSemanticSourceEditor.test.tsx
```

It provides:

- detector name/confidence in dev mode only;
- live existing `SemanticBlock` preview;
- local Markdown source editor;
- parser/detector validation;
- Apply/Cancel;
- source-preserving core replacement.

This fully supports authoring existing semantic structures without hard-coding unstable heuristic forms.

Dedicated FAQ/stepper/comparison forms are Optional Packet 14A.

## 21.6 Safe HTML settings

Add:

```ts
markdownSafeHtml: boolean;
markdownCalloutCollapse: boolean;
```

Defaults false.

## 21.7 Sanitizer files

```text
src/documents/markdown/safeHtml/safeMarkdownHtml.ts
src/documents/markdown/safeHtml/safeMarkdownHtml.test.ts
src/documents/markdown/safeHtml/SafeMarkdownHtml.tsx
src/documents/markdown/safeHtml/SafeMarkdownHtml.test.tsx
```

Allow only restricted structural/typographic tags:

- links;
- abbreviations;
- ordinary inline text tags;
- blockquotes;
- details/summary;
- headings;
- lists;
- tables;
- figure/figcaption;
- images;
- pre/code;
- mark/kbd/sub/sup.

Forbid:

- script/style;
- iframe/object/embed;
- forms/inputs/buttons;
- media;
- link/meta/base/template;
- SVG/MathML;
- event attributes;
- inline style;
- `srcdoc`;
- dangerous URL schemes;
- protocol-relative URLs.

Remote image source is blocked in safe Markdown HTML. Local relative images resolve through brokered asset reads.

Raw authored HTML remains source truth. Sanitized output is never written over source.

## 21.8 Link routing

Safe HTML anchors use existing routing:

- hash → document;
- local relative → broker grant/open;
- normalized web URL → ViewRight web tab/external;
- blocked scheme → no action.

No iframe.

## 21.9 HTML editor

HTML protected block:

- raw source;
- safe preview when enabled;
- sanitizer-removal count;
- Copy sanitized HTML;
- Apply raw source;
- no visual DOM mutation.

## 21.10 Tests

- task simple/nested/complex fallback;
- task checkbox global undo;
- callout title/body/marker;
- footnote multiline/rename/delete;
- semantic live source;
- safe HTML allowlist;
- scripts/events/style/forms/iframes/SVG blocked;
- dangerous URLs;
- local image;
- remote image blocked;
- raw source preservation;
- setting off behavior;
- full document footnote context.

## 21.11 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/blockEditing/tasks/taskListModel.test.ts \
  src/documents/markdown/blockEditing/tasks/MarkdownTaskListEditor.test.tsx \
  src/documents/markdown/blockEditing/callout/calloutModel.test.ts \
  src/documents/markdown/blockEditing/callout/MarkdownCalloutEditor.test.tsx \
  src/documents/markdown/blockEditing/footnotes/footnoteModel.test.ts \
  src/documents/markdown/MarkdownFootnotesPanel.test.tsx \
  src/documents/markdown/blockEditing/semantic/MarkdownSemanticSourceEditor.test.tsx \
  src/documents/markdown/safeHtml/safeMarkdownHtml.test.ts \
  src/documents/markdown/safeHtml/SafeMarkdownHtml.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm qa:browser
pnpm qa:browser:stop
```

## 21.12 Acceptance criteria

- Common long-document structures have dedicated editing.
- Semantic detectors retain source/live-preview authoring without premature forms.
- Safe HTML is explicit and scriptless.
- Raw source remains truth.
- Every committed action uses shared history.


---

# 22. Packet 12 — Canonical rendered export, rich clipboard, and print

**Total elapsed-clock budget:** 420 minutes  
**File ceiling:** 26 changed + created files  
**Changed-line ceiling:** 3,450 insertions + deletions  
**Inputs:** Packets 03–11; `MarkdownView.tsx`, `MarkdownEditor.tsx`, `MarkdownSplitPane.tsx`, `renderNodes.tsx`, `SemanticBlock`, `CodeBlock.tsx`, `Math.tsx`, `MermaidBlock.tsx`, `SafeMarkdownHtml.tsx`, `exportMarkdown.ts`, `documentPrinting.ts`, `App.tsx`, `DocumentRouter.tsx`, `DocumentRouterTable.tsx`, File-menu/command-palette code  
**Expected code volume:** 2,650 lines at 7 lines/minute = 379 typing minutes; inspect 16, baseline 8, tests 13, verification/report 4.

## 22.1 Fixed plan

```text
0–16: inspect canonical renderers, asynchronous render lifecycles, current export, print, clipboard, and active-pane registration
16–24: run renderer/export/print baseline tests
24–403: implement export tracker, canonical export document, DOM snapshot, active API, and UI routing
403–416: run focused tests and repair packet-caused failures
416–420: report and update ledger
```

## 22.2 Create files

```text
src/documents/markdown/export/markdownExportTypes.ts
src/documents/markdown/export/MarkdownRenderTracker.tsx
src/documents/markdown/export/MarkdownRenderTracker.test.ts
src/documents/markdown/export/MarkdownExportDocument.tsx
src/documents/markdown/export/exportSnapshotDom.ts
src/documents/markdown/export/exportSnapshotDom.test.ts
src/documents/markdown/export/renderMarkdownExport.tsx
src/documents/markdown/export/renderMarkdownExport.test.tsx
src/documents/markdown/export/markdownExportApi.ts
src/documents/markdown/export/markdownStandaloneHtml.ts
src/documents/markdown/export/markdownStandaloneHtml.test.ts
```

Modify the existing renderer and UI files named in the packet inputs. Do not create a second renderer.

## 22.3 Export contracts

```ts
export type MarkdownExportTheme = "current" | "light";

export interface MarkdownExportRequest {
  snapshot: MarkdownDocumentSnapshot;
  fallbackTitle: string;
  theme: MarkdownExportTheme;
  remoteImages: "preserve" | "omit";
}

export interface MarkdownExportSnapshot {
  revision: number;
  title: string;
  htmlDocument: string;
  htmlFragment: string;
  plainText: string;
  warnings: readonly string[];
}

export interface MarkdownExportApi {
  getRevision(): number;

  createSnapshot(
    options?: Partial<
      Pick<MarkdownExportRequest, "theme" | "remoteImages">
    >,
  ): Promise<MarkdownExportSnapshot>;
}
```

Defaults:

```ts
theme: "light",
remoteImages: "preserve",
```

The API captures a `MarkdownDocumentSnapshot` at invocation. Later edits do not change an in-progress export. The exported result records that revision.

## 22.4 Canonical document body

Refactor read-only Markdown rendering into one component:

```ts
export interface MarkdownDocumentBodyProps {
  snapshot: MarkdownDocumentSnapshot;
  documentPath?: string;
  devMode?: boolean;
  showOutline?: boolean;
  showBackToTop?: boolean;
  interactiveTasks?: boolean;
  safeHtmlEnabled: boolean;
  exportMode?: boolean;
  onOpenPath?: (path: string) => void;
  onSourceJump?: (line: number) => void;
  onPreviewLineChange?: (line: number) => void;
}

export function MarkdownDocumentBody(
  props: MarkdownDocumentBodyProps,
): ReactNode;
```

Rules:

1. Parse `snapshot.logicalSource` through `parseToTree`.
2. Use existing detectors.
3. Use existing `renderNodes`, `SemanticBlock`, footnotes, heading slugs, KaTeX, Mermaid, Shiki, and safe-HTML component.
4. Use source-map node IDs for React keys where possible.
5. Never read ProseMirror DOM to build export.
6. Never execute MDX or raw HTML scripts.
7. `MarkdownView` wraps this body with search, source-jump, scroll synchronization, optional outline, and back-to-top.
8. `MarkdownExportDocument` uses the same body without interactive app controls.
9. The hybrid editor remains a separate editable projection; export does not clone it.

The current plain read-only Markdown view and export must not carry separate markdown-to-React logic after this packet.

## 22.5 Export render tracker

```ts
export class MarkdownRenderTracker {
  private pending = new Map<number, string>();
  private errors: string[] = [];
  private nextId = 1;
  private revision = 0;

  begin(label: string): () => void {
    const id = this.nextId++;
    this.pending.set(id, label);
    this.revision++;
    let finished = false;

    return () => {
      if (finished) return;
      finished = true;
      this.pending.delete(id);
      this.revision++;
    };
  }

  fail(label: string, error: unknown): void {
    this.errors.push(
      `${label}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    this.revision++;
  }

  snapshot(): {
    pending: number;
    pendingLabels: string[];
    revision: number;
    errors: string[];
  } {
    return {
      pending: this.pending.size,
      pendingLabels: [...this.pending.values()],
      revision: this.revision,
      errors: [...this.errors],
    };
  }
}

export const MarkdownRenderTrackerContext =
  createContext<MarkdownRenderTracker | null>(null);
```

`waitForStableMarkdownRender(tracker, timeoutMs)`:

1. observes no faster than animation frames;
2. requires `pending === 0`;
3. requires the same tracker revision for two consecutive animation frames;
4. resolves with tracker errors;
5. rejects after exactly 10,000 ms in production use;
6. names pending labels in the timeout error;
7. cancels its timer/frame when settled.

## 22.6 Instrument asynchronous renderers

Use the tracker in:

- `CodeBlock.tsx`;
- `Math.tsx`;
- `MermaidBlock.tsx`;
- local-image loading in `renderNodes.tsx`;
- `SafeMarkdownHtml.tsx`.

Pattern:

```ts
const tracker = useContext(MarkdownRenderTrackerContext);

useEffect(() => {
  const finish = tracker?.begin("KaTeX");
  let cancelled = false;

  void renderWork()
    .catch((error) => {
      if (!cancelled) tracker?.fail("KaTeX", error);
    })
    .finally(() => finish?.());

  return () => {
    cancelled = true;
    finish?.();
  };
}, [tracker, value]);
```

Also expose:

```html
data-vr-export-state="loading|ready|error"
```

No tracker exists during an ordinary user render, so normal behavior remains unchanged.

## 22.7 Export document

```tsx
export function MarkdownExportDocument({
  snapshot,
  documentPath,
  tracker,
  safeHtmlEnabled,
}: {
  snapshot: MarkdownDocumentSnapshot;
  documentPath?: string;
  tracker: MarkdownRenderTracker;
  safeHtmlEnabled: boolean;
}) {
  return (
    <MarkdownRenderTrackerContext.Provider value={tracker}>
      <MarkdownDocumentBody
        snapshot={snapshot}
        documentPath={documentPath}
        showOutline={false}
        showBackToTop={false}
        interactiveTasks={false}
        safeHtmlEnabled={safeHtmlEnabled}
        exportMode
      />
    </MarkdownRenderTrackerContext.Provider>
  );
}
```

Export-mode behavior:

- task states remain visible but noninteractive;
- details/FAQ-like collapsible content is expanded;
- sortable tables render source order with controls removed;
- callout collapse is expanded;
- links remain links;
- no source-jump behavior;
- no editor controls;
- no state mutation;
- no local folder index.

## 22.8 Hidden render host

`renderMarkdownExport(request)`:

1. enqueue through a module-level single-export queue;
2. create one offscreen host under `document.body`;
3. styles:
   ```css
   position: fixed;
   left: -100000px;
   top: 0;
   width: 960px;
   min-height: 1px;
   opacity: 0;
   pointer-events: none;
   z-index: -1;
   ```
4. never use `display:none` or `visibility:hidden`;
5. apply requested theme attribute/class;
6. create React root;
7. render `MarkdownExportDocument`;
8. await an explicit mounted callback;
9. await `document.fonts.ready`, bounded by 2,000 ms;
10. await stable render, bounded by 10,000 ms;
11. await each image `decode()`, bounded by 5,000 ms per image;
12. clone only the export article;
13. transform clone;
14. build HTML fragment/document/plain text;
15. in `finally`, unmount root and remove host;
16. never leak a host after success, rejection, or timeout.

Queue:

```ts
let exportQueue: Promise<void> = Promise.resolve();

function enqueueExport<T>(run: () => Promise<T>): Promise<T> {
  const result = exportQueue.then(run, run);
  exportQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
```

## 22.9 Snapshot DOM transformation

```ts
export interface ExportDomResult {
  fragment: string;
  warnings: readonly string[];
}

export function snapshotMarkdownDom(
  liveArticle: HTMLElement,
  options: {
    remoteImages: "preserve" | "omit";
  },
): ExportDomResult;
```

Transform in this exact order:

1. deep clone;
2. remove `[data-vr-export-ignore]`, `.no-print`, `script`, `style`, and `template`;
3. remove interactive editor/copy/sort/hover controls;
4. remove `contenteditable`, `spellcheck`, `tabindex`, event attributes, and internal `data-vr-*`;
5. replace checkboxes with static `☑` / `☐` spans carrying accessible labels;
6. expand `<details>`;
7. retain sanitized Mermaid inline SVG and add a `<title>` when absent;
8. retain KaTeX visible HTML and MathML;
9. mark visible KaTeX HTML `aria-hidden="true"` and expose MathML;
10. retain Shiki-generated inline styles and code text;
11. handle images:
    - data URL: retain;
    - relative URL: error, because canonical renderer should have resolved it;
    - remote preserve: retain and warn;
    - remote omit: replace with visible alt-text placeholder;
12. inline approved computed styles;
13. normalize layout;
14. remove nonsemantic class names except those required inside Mermaid/KaTeX markup;
15. serialize clone outer HTML.

Do not copy application stylesheets wholesale.

## 22.10 Computed-style allowlist

Use exactly:

```ts
export const MARKDOWN_EXPORT_STYLE_PROPERTIES = [
  "align-items",
  "background-color",
  "border-bottom-color",
  "border-bottom-style",
  "border-bottom-width",
  "border-left-color",
  "border-left-style",
  "border-left-width",
  "border-radius",
  "border-right-color",
  "border-right-style",
  "border-right-width",
  "border-top-color",
  "border-top-style",
  "border-top-width",
  "box-shadow",
  "color",
  "display",
  "flex-direction",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "gap",
  "grid-template-columns",
  "height",
  "justify-content",
  "letter-spacing",
  "line-height",
  "list-style-position",
  "list-style-type",
  "margin-bottom",
  "margin-left",
  "margin-right",
  "margin-top",
  "max-width",
  "min-width",
  "opacity",
  "overflow-wrap",
  "padding-bottom",
  "padding-left",
  "padding-right",
  "padding-top",
  "text-align",
  "text-decoration-color",
  "text-decoration-line",
  "text-decoration-style",
  "text-transform",
  "vertical-align",
  "white-space",
  "width",
  "word-break",
] as const;
```

Traverse live and cloned HTML elements in parallel. Do not traverse every SVG descendant for computed styles; retain authored sanitized SVG attributes/styles.

After inlining:

- article max width 60rem;
- centered with 2rem/1.25rem padding;
- wide content has overflow wrappers;
- sticky/fixed becomes static;
- animations/transitions removed.

## 22.11 Standalone HTML

Use frontmatter metadata from Packet 08.

Required shell:

```html
<!doctype html>
<html lang="LANG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="ViewRight">
<meta name="description" content="DESCRIPTION">
<title>TITLE</title>
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; img-src data: blob: https: http:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">
<style>
  html { color-scheme: light; }
  body { margin: 0; background: #fff; }
  *, *::before, *::after { box-sizing: border-box; }
  img, svg { max-width: 100%; height: auto; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  table { border-collapse: collapse; }
  @media print { body { background: #fff; } }
</style>
</head>
<body>
FRAGMENT
</body>
</html>
```

Rules:

- escape metadata;
- validate language tag;
- fallback `en`;
- no script;
- no base URL;
- no form;
- remote image permission exists only for user-authored preserved remote images;
- local images are data URLs.

## 22.12 Plain-text export

Keep one `markdownToPlainText` implementation using the canonical parsed tree.

Include:

- prose;
- image alt;
- footnotes;
- table cells separated by tabs;
- code;
- math source;
- callout/semantic body text.

End nonempty output with one newline. Do not include frontmatter delimiters unless the user selects source copy; rendered plain text omits YAML.

## 22.13 Active API registration

Add Markdown export registration through `DocumentRouter`, `DocumentRouterTable`, and `MarkdownSplitPane`.

Use stable per-path registrations, matching the existing search-provider and PDF-print patterns.

Only the active Markdown tab registers the app-level API. Inactive kept-alive tabs never replace it.

Inside `MarkdownSplitPane`:

```ts
const exportApi = useMemo<MarkdownExportApi>(
  () => ({
    getRevision: () => core.getSnapshot().revision,
    createSnapshot: (options) =>
      renderMarkdownExport({
        snapshot: core.getSnapshot(),
        fallbackTitle: fallbackTitleFor(documentPath),
        theme: options?.theme ?? "light",
        remoteImages: options?.remoteImages ?? "preserve",
      }),
  }),
  [core, documentPath],
);
```

Do not make the memo depend on every revision. The API reads the current core snapshot when invoked.

## 22.14 File menu, command palette, copy, and print

For `.md`:

```text
Save
Save As…
────────
Export rendered HTML…
Export plain text…
Copy rendered
────────
Print
```

Actions:

- **Export rendered HTML**
  - call API;
  - save dialog `<stem>.html`;
  - brokered write;
  - one success toast;
  - one warning summary dialog when warnings exist.
- **Export plain text**
  - same snapshot;
  - save `<stem>.txt`.
- **Copy rendered**
  - `ClipboardItem` with HTML and plain text;
  - fallback plain text.
- **Print**
  - create the same rendered snapshot;
  - call `printHtmlMarkup(htmlFragment)`;
  - never print live ProseMirror DOM.

MDX remains on its current isolated source-derived path unless a separate MDX snapshot API already exists. Do not mount MDX execution in the app tree.

## 22.15 Remove the independent renderer

After all callers migrate:

- remove or stop exporting `markdownToHtml`;
- remove or stop exporting `markdownToHtmlFragment`;
- no app caller may build HTML through a separate remark→rehype pipeline;
- keep plain-text export only if it uses the canonical parser.

Add a regression guard test or script checking that the old symbols have no caller.

## 22.16 Tests

Required:

- tracker stable idle;
- tracker timeout names pending work;
- hidden host cleanup on all paths;
- export captures one revision;
- later core edit does not alter in-progress result;
- local image becomes data URL;
- remote preserve/omit;
- controls removed;
- task static;
- details expanded;
- Mermaid SVG retained;
- KaTeX/MathML retained;
- Shiki retained;
- semantic blocks retained;
- safe HTML remains sanitized;
- computed styles inlined;
- metadata escaped;
- CSP has no script permission;
- plain text complete;
- active registration;
- inactive tab cannot own API;
- File menu visible;
- print uses snapshot;
- no old independent HTML-export callers.

## 22.17 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/export/MarkdownRenderTracker.test.ts \
  src/documents/markdown/export/exportSnapshotDom.test.ts \
  src/documents/markdown/export/renderMarkdownExport.test.tsx \
  src/documents/markdown/export/markdownStandaloneHtml.test.ts \
  src/documents/markdown/exportMarkdown.test.ts \
  src/documents/markdown/MarkdownSplitPane.test.tsx \
  src/app/DocumentRouterTable.test.tsx \
  src/app/useCommandPalette.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm qa:browser
pnpm qa:browser:stop
```

Use the existing exact test filename when a named app test has a different suffix. Do not create duplicate test homes solely to satisfy this command.

## 22.18 Acceptance criteria

- Export, rich copy, and print use one canonical renderer.
- Export captures a specific core revision.
- Local images, KaTeX, Mermaid, Shiki, footnotes, semantic blocks, and safe HTML survive.
- Export contains no script.
- Hidden hosts always clean up.
- File menu exposes the actions.
- The old independent HTML renderer has no caller.
- Export never mutates source or history.

---


# 23. Packet 13 — Security, performance, accessibility, documentation, and final gate

**Total elapsed-clock budget:** 540 minutes  
**File ceiling:** 32 changed + created files  
**Changed-line ceiling:** 3,250 insertions + deletions  
**Inputs:** all required packet outputs; `AGENTS.md`, `state.md`, `docs/README.md`, `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `README.md`, package/lock files, Cargo files, QA scripts, release guards, all Markdown fixtures and tests  
**Expected code volume:** 2,050 lines at 7 lines/minute = 293 typing minutes; architecture audit 35, security/performance/accessibility tests and fixes 105, browser/native QA 45, docs 25, broad gates 33, final report 4.

## 23.1 Fixed plan

```text
0–35: audit ledger, dependency graph, source ownership, history paths, IDs, and unresolved TODOs
35–140: add hardening, performance, accessibility, lifecycle, and cross-surface integration tests; fix only program-caused failures
140–185: run deterministic browser and platform-available native QA; capture evidence
185–210: update architecture, features, README, security invariants, and QA ledger
210–243: run focused checks, typecheck, tests, build, Rust checks, browser QA, and full verify
243–536: repair deterministic program-caused failures, rerun failed gates, and complete acceptance evidence
536–540: produce final report and mark complete or blocked
```

The 293-minute repair span is explicitly assigned. It may only repair failures attributable to the Markdown v2 program. It does not authorize unrelated cleanup.

## 23.2 Create files

```text
src/documents/markdown/markdownArchitectureV2.integration.test.tsx
src/documents/markdown/markdownArchitectureV2.performance.test.ts
src/documents/markdown/markdownArchitectureV2.security.test.ts
src/documents/markdown/markdownArchitectureV2.accessibility.test.tsx
src/documents/markdown/markdownArchitectureV2.lifecycle.test.tsx
src/documents/markdown/fixtures/architecture-v2-broken.md
docs/MARKDOWN_SECURITY_INVARIANTS.md
docs/plans/markdown-architecture-v2-qa.md
```

Prefer extending the correct existing test home when one already owns a behavior. Do not duplicate all integration coverage into the new files.

## 23.3 Architecture ownership audit

Search:

```bash
rg -n \
  "pmDocToMarkdown\(|onChange\(next|onChangeRef\.current\(next|history\(\)|historyKeymap|prosemirror-history|core\.apply\(|invoke\(" \
  src/documents/markdown src/documents/txt src/app
```

Required conclusions:

- `pmDocToMarkdown()` is used only by projection serialization/fallback/tests, never as an independent persisted authority.
- Markdown core mode does not install CodeMirror history.
- Markdown editor does not install ProseMirror history.
- every Markdown mutation enters:
  - `core.apply`;
  - `core.undo`;
  - `core.redo`;
  - `replaceExternalRawSource`;
- block and inline editors do not dispatch direct source-changing PM markup transactions;
- React components do not call private `invoke`;
- one local-relative URL classifier;
- one heading-slug implementation;
- one ordinary Markdown parser;
- one canonical rendered document body;
- one HTML export snapshot path.

Add a regression-guard script only when existing tests cannot assert an ownership rule. Prefer AST/module tests over fragile whole-file text matching.

## 23.4 Broken fixture

`architecture-v2-broken.md` must contain:

- invalid frontmatter;
- multiple H1;
- skipped heading;
- duplicate generated heading ID;
- missing local link;
- missing target fragment;
- missing local image;
- image with empty alt;
- missing footnote definition;
- unused footnote definition;
- unclosed fence;
- unknown code language;
- malformed table;
- invalid TeX;
- invalid Mermaid;
- blocked raw HTML.

This fixture drives diagnostics only. It need not render successfully.

## 23.5 Exact source-fidelity corpus

Extend the corpus to include:

- empty source;
- BOM;
- LF;
- CRLF;
- CR;
- mixed line endings;
- no final newline;
- multiple final newlines;
- Setext and ATX headings;
- reference links/images;
- escaped punctuation;
- HTML entities;
- nested lists/quotes;
- task lists;
- tables;
- tilde/backtick fences;
- code metadata;
- math;
- Mermaid aliases;
- footnotes;
- raw HTML;
- semantic hints;
- YAML comments/quotes/arrays;
- Unicode and surrogate pairs.

Required untouched invariant:

```ts
const buffer = MarkdownTextBuffer.fromRaw(rawSource);
const core = makeCore(rawSource);
expect(core.getSnapshot().rawSource).toBe(rawSource);
expect(buffer.toRaw()).toBe(rawSource);
expect(pmDocToMarkdown(buildMarkdownProjection(core.getSnapshot()))).toBe(
  core.getSnapshot().logicalSource,
);
```

The PM projection comparison is logical-source exact; the buffer materialization comparison is raw-source exact.

After an intentional targeted command, assert that every raw segment outside the command ranges materializes unchanged.

## 23.6 Cross-surface history integration test

Use a real mounted `MarkdownSplitPane` with source drawer.

Starting source has mixed endings.

Perform in this exact order:

1. hybrid type `A`;
2. source type `B`;
3. properties title change;
4. outline move;
5. table form Apply;
6. task checkbox click;
7. quick fix;
8. inline math Apply.

Then:

- eight Undo actions reverse exactly in order;
- raw source equals the initial source byte-for-byte;
- line-ending vector equals initial;
- eight Redo actions restore final raw source exactly;
- App publisher count equals committed history operations, not projection synchronizations;
- source and hybrid display final content;
- no stale source-map ranges;
- stable unaffected node IDs remain.

Add a second sequence with source first and a Save As path change between actions.

## 23.7 External change lifecycle test

Required cases:

- App-mirror echo → no revision/history change.
- Disk reload with no dirty conflict → external replacement, history clear.
- Recovery replacement → exact raw source, history clear.
- Conflict “keep mine” → core unchanged.
- Conflict “reload” → core replacement, history clear.
- Save → history retained.
- Save As with stable tab key → history retained.
- Close → core destroyed and subscribers removed.
- Reopen → fresh core/history.
- Inactive kept-alive tab retains core/history.
- Inactive tab never owns export/search/global actions.

## 23.8 Performance tests

Generate data in test code. Do not commit large fixtures.

Budgets after one warm-up:

```ts
const MAX_BUFFER_1_MIB_APPLY_MS = 250;
const MAX_ANALYZE_1_MIB_MS = 2_000;
const MAX_SOURCE_MAP_1_MIB_MS = 2_500;
const MAX_PM_PROJECTION_1_MIB_MS = 3_500;
const MAX_CHANGED_BLOCK_PATCH_MS = 100;
const MAX_OUTLINE_10K_MS = 1_000;
const MAX_ISSUE_MAP_5K_MS = 1_000;
const MAX_HISTORY_1K_UNDO_REDO_MS = 1_500;
```

Required tests:

1. parse/split/materialize 1 MiB;
2. one 5-code-unit middle edit in 1 MiB;
3. inverse exactness;
4. analysis;
5. source-map build;
6. projection build;
7. direct changed-block patch in a 5,000-block document;
8. 10,000 headings outline tree;
9. 5,000 issues to CodeMirror;
10. 1,000 coalesced/noncoalesced history commands and full undo/redo;
11. 100 protected NodeViews mount/update/destroy;
12. 100 source commits batch PM projection repaint;
13. export timeout/cleanup.

Use `performance.now()`. Assertion messages include actual duration. Do not silently skip on CI.

## 23.9 Security tests

Required:

- resource traversal rejected;
- asset traversal rejected;
- external symlink rejected;
- existing asset never overwritten;
- rollback cannot delete a modified or reused file;
- unsafe SVG rejected;
- folder indexing not called on open;
- folder index hard-fails on cap;
- completion never inserts absolute path;
- frontmatter prototype keys rejected;
- stale commands rejected;
- stale block drafts conflict;
- invalid UTF-16 boundaries rejected;
- safe HTML strips scripts, events, style, forms, embeds, SVG, and dangerous schemes;
- export contains no script;
- export CSP includes `default-src 'none'`;
- Markdown does not execute code/Mermaid source;
- MDX never mounts in ordinary Markdown;
- diagnostics/logs do not contain whole document source;
- rollback tokens do not contain paths;
- source-map IDs do not contain paths or source text.

## 23.10 Accessibility tests

Without adding a dependency unless already present, assert:

- Outline, Properties, Issues, References, Footnotes, insertion menu, and block editors have accessible names.
- icon-only actions have labels/titles.
- dialogs/panels return focus.
- Escape behavior is deterministic.
- Apply disabled/error states are described.
- validation errors use `aria-live="polite"`.
- errors are not color-only.
- table grid keyboard navigation works.
- inline atoms open/edit/delete by keyboard.
- outline tree navigation uses arrows/Enter/Space appropriately.
- static exported task states have textual equivalents.
- safe details/FAQ semantics are valid.
- duplicate headings do not create duplicate DOM IDs.
- reduced motion removes nonessential transition.
- compact width has no inaccessible offscreen controls.

## 23.11 Browser QA

Run:

```bash
pnpm qa:browser
```

Use a writable copy of the architecture fixture.

Required cases:

1. hybrid direct edit;
2. source edit;
3. global undo/redo across both;
4. Properties;
5. structural Outline;
6. Issues;
7. explicit link index and References;
8. paste image/data fallback;
9. smart paste;
10. inline image/math/footnote;
11. table;
12. code;
13. Mermaid;
14. block math;
15. tasks;
16. callout;
17. footnote manager;
18. generic semantic live-source editor;
19. safe HTML off/on;
20. rendered export/copy/print controls;
21. compact 640×720;
22. keyboard-only;
23. reduced motion;
24. no shell horizontal overflow;
25. source/hybrid scroll and focus preserved across drawer toggle;
26. inactive tab retained.

Stop:

```bash
pnpm qa:browser:stop
```

Record concrete evidence in `docs/plans/markdown-architecture-v2-qa.md`.

## 23.12 Platform-native QA

Use the repository’s actual native QA commands. Discover them from `package.json`/scripts; do not invent a command.

On each available desktop platform verify:

- paste image writes physical asset;
- duplicate paste reuses file;
- stale insertion rollback removes new asset;
- unsafe asset folder rejected;
- link inspection/index containment;
- local image preview;
- Save and Save As;
- external file change conflict/reload;
- session/recovery exact source;
- rendered HTML opens offline with local assets;
- print preview;
- restart does not apply an unapplied block draft.

When a platform is unavailable, record:

```text
NOT RUN — platform unavailable
```

Do not claim it passed.

## 23.13 Documentation updates

### `docs/ARCHITECTURE.md`

Document:

```text
useDocumentTabs.editsRef
    persistence/save/recovery mirror
              ▲
              │ exact raw source publication
              │
MarkdownDocumentCore
├─ MarkdownTextBuffer
├─ MarkdownHistory
├─ MarkdownSourceMap
├─ MarkdownAnalysis
└─ command bus
      ├─ CodeMirror source projection
      ├─ ProseMirror hybrid projection
      ├─ Properties / Outline / Issues
      ├─ Block and inline editors
      └─ canonical export renderer
```

Explicitly document:

- core lifecycle per mounted tab;
- stable tab key across Save As;
- logical/raw source distinction;
- shared history;
- changed-block patch fast path;
- structural fallback;
- projection sync metadata;
- stale command protocol;
- block-draft conflict protocol;
- App mirror and disk replacement behavior;
- PathBroker resources/assets/index;
- export tracker.

### `docs/FEATURES.md`

Factual Markdown feature list:

- portable source truth;
- mixed-line-ending preservation;
- hybrid/source shared undo;
- direct prose/inline editing;
- asset workflow;
- smart paste;
- diagnostics;
- explicit local link index/references;
- Properties;
- structural H1–H6 Outline;
- essential structured block editors;
- footnotes/tasks/callouts;
- semantic live-source editor;
- optional safe HTML;
- KaTeX/Mermaid/Shiki;
- rendered export/copy/print.

Explicitly state:

- no vault/graph;
- no automatic folder scan;
- no JavaScript in Markdown;
- no remote upload;
- dialect packs are optional;
- dedicated heuristic semantic form editors are not core.

### `docs/MARKDOWN_SECURITY_INVARIANTS.md`

Record:

1. Markdown source is never executed.
2. MDX remains separate.
3. App mirror is not a competing editing authority.
4. Every committed edit is revision-checked.
5. Built-in PM/CM histories are disabled in Markdown core mode.
6. Ordinary open performs no folder scan.
7. All local resource operations are brokered/contained.
8. Assets never overwrite files.
9. Rollback can delete only the exact newly written unchanged asset.
10. Safe HTML is allowlisted and scriptless.
11. Export contains no script.
12. Remote resources are not downloaded natively.
13. Logs omit document contents.
14. Stable IDs are opaque.
15. Raw line endings are materialized exactly.

### `README.md`

Update only proven, shipped behavior. Never claim:

- “full Markdown”;
- “all Markdown dialects”;
- “perfect Word replacement”;
- graph/vault behavior;
- unsupported semantic forms.

### Decision record

Update `docs/decisions/markdown-document-core.md` with final deviations and measured consequences. Do not rewrite history; append a final implementation outcome.

## 23.14 Dependency audit

Approved new production dependencies across required packets:

- npm: `yaml@2.8.1`
- Rust: `sha2 = "0.10"`

No other new dependency is authorized.

Run:

```bash
pnpm list --depth 0
cargo tree --manifest-path src-tauri/Cargo.toml
```

For every unexpected dependency:

- identify introducing packet;
- remove it;
- reimplement using existing dependencies/platform APIs;
- or mark program blocked pending explicit approval.

No Git dependency. No runtime CDN.

## 23.15 Dead-code and supersession audit

Run:

```bash
rg -n \
  "TODO|FIXME|HACK|temporary|markdownToHtml|markdownToHtmlFragment|viewright-markdown-gap-closure-implementation-dispatch" \
  src docs README.md
```

Rules:

- no TODO/FIXME represents a required acceptance item;
- old HTML serializer has no caller;
- old dispatch is mentioned only as superseded historical context in the v2 ledger/decision;
- no duplicate parser/slugger/URL classifier;
- no dormant direct mutation route;
- old outline is removed or retained only for a proven separate read-only use.

## 23.16 Broad gates

Run in this exact order:

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
pnpm verify
```

Then run platform-available native QA.

A broad-gate failure may be classified unrelated only with:

- exact command;
- exact failure;
- baseline evidence or proof outside changed code;
- no effect on any Markdown acceptance item.

An unexplained failure blocks completion.

## 23.17 Completion criteria

Packet 13 may declare completion only when:

- Packets 00–12 are complete.
- Every required matrix item in §25 is PASS, except unavailable native platforms may be NOT RUN.
- `pnpm verify` passes or one unrelated baseline failure is fully evidenced.
- all security invariants have tests and documentation;
- dependency audit matches §23.14;
- no release/version/commit/push/publish action occurred;
- superseded dispatch was not executed after v2 began.

---

# 24. Optional Packet 14 — Separate authoring and dialect packs

**Status:** not part of required Markdown completion  
**Default:** do not implement  
**Activation:** user must name one subpacket exactly.

## 24.1 Optional 14A — Dedicated semantic form editors

Activation:

```text
Implement Optional Packet 14A — dedicated semantic form editors.
```

Targets:

- FAQ;
- stepper;
- comparison;
- detector-backed rich table.

Preconditions:

- required Packet 13 complete;
- detector corpus is stable;
- no source-fidelity regression;
- generic semantic live-source editor remains available.

Rules:

- existing detector is authority;
- form mode only for a documented portable Markdown shape;
- unsupported shape opens Raw;
- serializer emits ordinary Markdown, not hidden JSON;
- explicit detector hints are preserved;
- each Apply is one core command;
- no detector confidence is exposed outside dev mode;
- form support is individually testable and reversible.

This pack must receive its own fixed plan/ceilings before implementation.

## 24.2 Optional 14B — Highlight syntax

Activation:

```text
Implement Optional Packet 14B — Markdown highlight syntax.
```

Syntax:

```md
==highlighted text==
```

Requirements:

- use a pinned micromark/remark extension after explicit dependency review;
- no global regex parser;
- exact positions/raw source;
- direct ProseMirror mark;
- source toolbar;
- canonical renderer/export;
- disabled inside code/math/HTML;
- untouched round-trip.

## 24.3 Optional 14C — Wiki-link convenience

Activation:

```text
Implement Optional Packet 14C — wiki-link convenience.
```

Syntax:

```md
[[path.md]]
[[path.md#heading|Display]]
```

Rules:

- backed by Packet 07 index;
- no vault/graph/database;
- no ambiguous filename auto-choice;
- source stays wiki syntax unless explicitly converted;
- standard links remain primary;
- no transclusion.

## 24.4 Optional 14D — Definition lists and abbreviations

Activation:

```text
Implement Optional Packet 14D — definition lists and abbreviations.
```

Requires a separately approved parser extension, rendering, protected editing, export, and diagnostics design.

## 24.5 Optional 14E — Citations and bibliography

Activation:

```text
Design Optional Packet 14E — citations and bibliography.
```

Design approval is required before implementation. The design must choose:

- syntax;
- BibTeX/CSL-JSON handling;
- CSL processor and license;
- style/locales;
- brokered bibliography path;
- editor UI;
- export.

## 24.6 Still out of scope

These require independent product decisions:

- transclusion;
- block references;
- collaboration;
- cloud publishing;
- plugin syntax;
- executable cells;
- remote includes;
- CriticMarkup;
- graph view.

The agent reports `outside the authorized Markdown v2 dispatch` rather than implementing them opportunistically.

---


# 25. Final acceptance matrix

Packet 13 copies this table into its final report and replaces every `PENDING` with:

- `PASS`
- `FAIL — <evidence>`
- `NOT RUN — platform unavailable`

`NOT RUN` is valid only for an unavailable native platform. It is invalid for unit, integration, browser, security, build, or documentation checks.

| ID | Requirement | Verification | Result |
|---:|---|---|---|
| ARC-001 | Initial raw Markdown materializes byte-for-byte exactly | buffer/corpus tests | PENDING |
| ARC-002 | BOM is preserved at offset zero | buffer tests | PENDING |
| ARC-003 | LF, CRLF, CR, and mixed endings are preserved exactly | buffer/property tests | PENDING |
| ARC-004 | No-final-newline and multiple-final-newline cases are exact | corpus tests | PENDING |
| ARC-005 | Logical offsets never split UTF-16 surrogate pairs | edit tests | PENDING |
| ARC-006 | Every applied edit has an exact inverse including line-ending tokens | randomized buffer tests | PENDING |
| ARC-007 | One Markdown core exists per mounted Markdown tab | lifecycle integration test | PENDING |
| ARC-008 | App `editsRef` is a persistence mirror, not a competing editor authority | architecture/ownership audit | PENDING |
| ARC-009 | Every committed Markdown edit enters the core command bus | ownership guard | PENDING |
| ARC-010 | Markdown core mode does not install CodeMirror document history | source adapter test/audit | PENDING |
| ARC-011 | Markdown editor does not install ProseMirror document history | projection test/audit | PENDING |
| ARC-012 | Source and hybrid edit actions share one undo/redo order | cross-surface integration test | PENDING |
| ARC-013 | Properties, outline, quick fixes, block editors, and inline editors share that history | cross-surface integration test | PENDING |
| ARC-014 | Typing coalesces only under the specified key/window rules | history tests | PENDING |
| ARC-015 | Paste, structural edits, and form Apply isolate history | history/integration tests | PENDING |
| ARC-016 | New ordinary command clears redo | history test | PENDING |
| ARC-017 | A stale command makes no source change | core tests | PENDING |
| ARC-018 | A stale source projection resynchronizes instead of overwriting the core | source adapter test | PENDING |
| ARC-019 | A stale hybrid projection resynchronizes instead of overwriting the core | PM sync test | PENDING |
| ARC-020 | App-mirror echo is a no-op | lifecycle test | PENDING |
| ARC-021 | External replacement clears history and rebuilds map | lifecycle test | PENDING |
| ARC-022 | Save retains history | lifecycle test | PENDING |
| ARC-023 | Save As with stable tab identity retains core/history | lifecycle test | PENDING |
| ARC-024 | Closing destroys core/subscribers; reopening creates fresh history | lifecycle test | PENDING |
| ARC-025 | Inactive kept-alive Markdown tabs retain their core/history | lifecycle test | PENDING |
| MAP-001 | Every live source node ID is unique | source-map tests | PENDING |
| MAP-002 | IDs are opaque and contain no path/source text | security test | PENDING |
| MAP-003 | Inserting before a node preserves its ID | reconciliation test | PENDING |
| MAP-004 | Editing a node preserves its ID through deterministic overlap | reconciliation test | PENDING |
| MAP-005 | Heading rename preserves target ID | outline/reconciliation test | PENDING |
| MAP-006 | Moving a section preserves moved node IDs | outline/reconciliation test | PENDING |
| MAP-007 | Split/join behavior is deterministic | reconciliation tests | PENDING |
| MAP-008 | Deleted IDs are never reused for unrelated nodes | reconciliation test | PENDING |
| MAP-009 | Duplicate identical content reconciles deterministically | reconciliation test | PENDING |
| MAP-010 | Parser failure produces a raw fallback without source loss | source-map/projection test | PENDING |
| PM-001 | Ordinary hybrid edit patches only changed top-level source range | PM patch test | PENDING |
| PM-002 | Heading-level-only edit serializes correctly | PM signature test | PENDING |
| PM-003 | Unchanged direct blocks reuse exact raw source | corpus test | PENDING |
| PM-004 | Structural fallback preserves every untouched raw block | PM fallback test | PENDING |
| PM-005 | Same-surface metadata sync emits no core command | PM sync test | PENDING |
| PM-006 | Other-surface commit minimally patches projection when possible | PM sync test | PENDING |
| PM-007 | Full projection replacement is history-neutral | PM sync test | PENDING |
| PM-008 | Hybrid selection survives source/property/outline edits where target survives | selection tests | PENDING |
| PM-009 | IME composition produces one revision-checked command | composition test | PENDING |
| PM-010 | External commit during IME creates explicit stale handling | composition test | PENDING |
| SRC-001 | Source edit publishes exact raw source once | source adapter test | PENDING |
| SRC-002 | Programmatic core edit syncs source without local history | source adapter test | PENDING |
| SRC-003 | Source selection maps through core synchronization | source adapter test | PENDING |
| SRC-004 | Source formatting/search replacement flows through the core | source integration tests | PENDING |
| ANA-001 | Analysis derives from one core revision and exact source map | analysis tests | PENDING |
| ANA-002 | H1–H6 issues/ranges are exact | analysis tests | PENDING |
| ANA-003 | Link/image/footnote ranges are exact for duplicate occurrences | analysis tests | PENDING |
| ANA-004 | Math/Mermaid validation cannot commit stale results | validator race tests | PENDING |
| ANA-005 | Issues panel and CodeMirror gutter show the same revision | component integration test | PENDING |
| ANA-006 | Stale quick fixes are rejected | issue/core test | PENDING |
| FS-001 | Local resource inspection is PathBroker-contained | Rust tests | PENDING |
| FS-002 | Resource `../`, absolute, drive, UNC, and symlink escapes are rejected | Rust security tests | PENDING |
| FS-003 | Ordinary Markdown open performs no recursive folder scan | integration/security test | PENDING |
| FS-004 | Folder index requires explicit consent | component/native QA | PENDING |
| FS-005 | Folder index is bounded and hard-fails rather than truncating | Rust tests | PENDING |
| AST-001 | Saved-image paste creates a relative contained asset | native QA | PENDING |
| AST-002 | Duplicate bytes reuse an existing asset | Rust/native QA | PENDING |
| AST-003 | Existing differing files are never overwritten | Rust test | PENDING |
| AST-004 | Unsafe SVG is rejected | Rust security test | PENDING |
| AST-005 | Untitled image paste uses data URI fallback | frontend test | PENDING |
| AST-006 | Stale asset insertion rolls back only the newly created unchanged asset | Rust/frontend integration test | PENDING |
| AST-007 | Rollback cannot delete reused or subsequently modified files | Rust test | PENDING |
| PST-001 | URL over selected text creates a Markdown link in both surfaces | source/hybrid tests | PENDING |
| PST-002 | Rich HTML clipboard converts predictably | converter tests | PENDING |
| PST-003 | Spreadsheet paste creates a GFM table | paste tests | PENDING |
| PST-004 | One paste is one shared history event | integration test | PENDING |
| LNK-001 | Link completion activates only in valid Markdown destinations | completion tests | PENDING |
| LNK-002 | Completion inserts relative paths and canonical heading IDs | completion QA | PENDING |
| LNK-003 | Incoming/outgoing references are correct | index tests | PENDING |
| LNK-004 | Broken-link repair never guesses among multiple candidates | picker/repair tests | PENDING |
| YML-001 | Opening Properties makes no source change | component test | PENDING |
| YML-002 | Editing one property preserves comments/order/body | YAML tests | PENDING |
| YML-003 | Invalid YAML is never silently replaced | YAML/component test | PENDING |
| YML-004 | Properties actions participate in global history | integration test | PENDING |
| OUT-001 | Outline includes H1–H6 and active tracking | component/browser QA | PENDING |
| OUT-002 | Filter/collapse do not alter source | component test | PENDING |
| OUT-003 | Rename updates exact same-document anchors | heading-command test | PENDING |
| OUT-004 | Move swaps exact sibling section slices | heading-command test | PENDING |
| OUT-005 | Promote/demote changes target subtree markers only | heading-command test | PENDING |
| OUT-006 | Focus is source-neutral and reversible | component test | PENDING |
| OUT-007 | Outline operations participate in global history | integration test | PENDING |
| BLK-001 | Every protected block has keyboard-accessible Edit and Source affordances | component/accessibility QA | PENDING |
| BLK-002 | A block draft can rebase over unrelated edits | draft test | PENDING |
| BLK-003 | A changed/deleted target creates explicit conflict | draft test | PENDING |
| BLK-004 | Reload/Keep editing conflict choices are deterministic | draft/component tests | PENDING |
| BLK-005 | One block Apply is one global history event | integration test | PENDING |
| BLK-006 | Block editors do not dispatch direct persisted PM source mutation | ownership audit | PENDING |
| INL-001 | Inline image remains inside a direct paragraph | projection corpus test | PENDING |
| INL-002 | Inline math remains inside a direct paragraph | projection corpus test | PENDING |
| INL-003 | Footnote reference remains inside a direct paragraph | projection corpus test | PENDING |
| INL-004 | Untouched inline syntax serializes exactly | inline serializer tests | PENDING |
| INL-005 | Inline editors use revision-checked core commands | component/core test | PENDING |
| TBL-001 | Table editor supports cells, rows, columns, movement, and alignment | component QA | PENDING |
| TBL-002 | Table serializer handles escaped pipes and line endings | model tests | PENDING |
| COD-001 | Code editor preserves safe fence character/length/info/meta | model/component tests | PENDING |
| COD-002 | Code is never executed | security test | PENDING |
| MTH-001 | Inline/block math validate with KaTeX trust disabled | validator/component tests | PENDING |
| MMD-001 | Mermaid editor rejects invalid source and retains strict security | component/security tests | PENDING |
| MMD-002 | Mermaid rendering never executes authored JavaScript | security test | PENDING |
| INS-001 | Contextual insert menu exists in source and hybrid | component/browser QA | PENDING |
| INS-002 | Slash insertion removes trigger and inserts block in one history event | integration test | PENDING |
| TSK-001 | Task editor supports supported nested structures and Raw fallback | model/component tests | PENDING |
| TSK-002 | Rendered task toggle is one global history event | integration test | PENDING |
| CAL-001 | Callout editor preserves type/title/body/collapse marker | model tests | PENDING |
| FNT-001 | Footnote manager supports add/edit/rename/delete | component tests | PENDING |
| FNT-002 | Footnote rename updates every exact reference once | model test | PENDING |
| SEM-001 | Existing semantic blocks have source/live-preview editing | component QA | PENDING |
| SEM-002 | Unsupported semantic shapes retain Raw fallback | component test | PENDING |
| HTML-001 | Safe HTML is opt-in and off by default | settings/component test | PENDING |
| HTML-002 | Scripts, events, style, forms, embeds, SVG, and dangerous schemes are blocked | sanitizer tests | PENDING |
| HTML-003 | Local safe-HTML images are brokered; remote images are blocked | component/security test | PENDING |
| HTML-004 | Sanitized output never replaces raw source automatically | component test | PENDING |
| EXP-001 | Export captures one immutable core revision | export integration test | PENDING |
| EXP-002 | Export uses canonical `MarkdownDocumentBody` | ownership test | PENDING |
| EXP-003 | Local images are embedded | export test/native QA | PENDING |
| EXP-004 | KaTeX HTML/MathML survives | export test/manual open | PENDING |
| EXP-005 | Mermaid SVG survives | export test/manual open | PENDING |
| EXP-006 | Shiki and semantic blocks survive | export test/manual open | PENDING |
| EXP-007 | Task/details/callout output is static and expanded | export test | PENDING |
| EXP-008 | Export contains no script and has strict CSP | security test | PENDING |
| EXP-009 | Hidden export host cleans up on success/error/timeout | lifecycle test | PENDING |
| EXP-010 | Copy rendered provides HTML and plain fallback | clipboard test/manual QA | PENDING |
| EXP-011 | Print uses the same export snapshot | integration/manual QA | PENDING |
| EXP-012 | File menu exposes rendered export/copy/print | component/browser QA | PENDING |
| EXP-013 | Old independent HTML renderer has no caller | ownership audit | PENDING |
| PERF-001 | Buffer/source-map/projection/history budgets pass | performance suite | PENDING |
| PERF-002 | Source typing batches PM projection repaint | performance/integration test | PENDING |
| PERF-003 | NodeViews/export hosts leak no roots/listeners | lifecycle tests | PENDING |
| A11Y-001 | Panels/editors/insert menu have accessible names and focus behavior | accessibility suite | PENDING |
| A11Y-002 | Essential workflows are keyboard-operable at compact width | browser QA | PENDING |
| A11Y-003 | Reduced motion and non-color error states pass | accessibility/browser QA | PENDING |
| DOC-001 | Architecture documentation matches implementation | documentation audit | PENDING |
| DOC-002 | Feature documentation makes no unsupported claim | documentation audit | PENDING |
| SEC-001 | Security invariants are documented and tested | security/doc audit | PENDING |
| DEP-001 | Only `yaml@2.8.1` and Rust `sha2` were added | dependency audit | PENDING |
| VER-001 | Typecheck passes | broad gate | PENDING |
| VER-002 | Frontend tests pass | broad gate | PENDING |
| VER-003 | Build passes | broad gate | PENDING |
| VER-004 | Rust formatting/check/tests/clippy pass | broad gate | PENDING |
| VER-005 | Browser QA passes | broad gate | PENDING |
| VER-006 | Full `pnpm verify` passes or unrelated baseline failure is evidenced | broad gate | PENDING |
| NAT-001 | Available native-platform QA passes | native QA | PENDING |
| GOV-001 | Every packet is recorded in the v2 ledger | ledger audit | PENDING |
| GOV-002 | Superseded dispatch was not executed after v2 began | ledger/diff audit | PENDING |
| GOV-003 | No commit, push, release, publication, upload, or version bump occurred | Git/package audit | PENDING |

A single required `FAIL` means:

```text
MARKDOWN ARCHITECTURE V2 BLOCKED
```

Feature breadth cannot override an architectural failure.

---

# 26. Deterministic manual QA script

Use a writable copy of the complete fixture folder. Never alter committed fixtures while performing manual QA.

## 26.1 Setup and raw-fidelity baseline

1. Copy:
   ```text
   src/documents/markdown/fixtures/
   ```
   into a temporary writable folder.
2. Create a separate mixed-ending Markdown file:
   - UTF-8 BOM;
   - first two lines CRLF;
   - next line CR;
   - remaining lines LF;
   - no final newline.
3. Record SHA-256 of every test Markdown file.
4. Launch normal development/native QA app.
5. Open each file.
6. Without editing, Save.
7. Verify SHA-256 is unchanged.
8. Record exact hashes in the QA document.

## 26.2 Cross-surface global history

On the mixed-ending file:

1. Type `hybrid-A` in the hybrid editor.
2. Open source and type `source-B`.
3. Change frontmatter title through Properties.
4. Move one section through Outline.
5. Change one table cell and Apply.
6. Toggle one task.
7. Apply one missing-alt quick fix.
8. Edit inline math and Apply.
9. Save.
10. Undo eight times.
11. Verify source equals original byte-for-byte.
12. Verify line endings/BOM/final-newline state are original.
13. Redo eight times.
14. Verify source equals the prior final edited source byte-for-byte.
15. Save As to another path.
16. Undo once and redo once.
17. Confirm history survived the path change.

## 26.3 Stale command and projection synchronization

1. Open a block editor.
2. Edit a different paragraph in source.
3. Apply the block draft.
4. Confirm it rebases successfully.
5. Open the block editor again.
6. Change that same block in source.
7. Attempt Apply.
8. Confirm conflict.
9. Select Reload.
10. Repeat and select Keep editing.
11. Confirm Apply explicitly replaces current target.
12. Delete a block while its editor is open.
13. Confirm deleted-target state; no accidental insertion.
14. Start IME composition where available.
15. Make an external/source change before composition ends.
16. Confirm explicit stale resolution and no lost text.

## 26.4 Source and hybrid selection/focus

1. Place source caret in a paragraph.
2. Rename a prior heading from Outline.
3. Confirm caret remains in corresponding paragraph.
4. Select text in hybrid.
5. Change frontmatter Property.
6. Confirm selection remains or moves to the nearest valid point.
7. Open/close source drawer.
8. Confirm hybrid and source views do not remount/reset unnecessarily.
9. Switch tabs and return.
10. Confirm scroll/focus/history retained.

## 26.5 Diagnostics and quick fixes

1. Open the broken fixture copy.
2. Open Issues.
3. Verify each expected issue category.
4. Click each issue and confirm exact source range.
5. Change source after panel calculation.
6. Attempt old quick fix.
7. Confirm stale rejection.
8. Refresh and apply.
9. Confirm one Undo reverses only that fix.
10. Break resource inspection permission/path and confirm one inspection error, not false missing-target spam.

## 26.6 Assets

1. Paste PNG into saved Markdown hybrid.
2. Enter alt text.
3. Verify relative hash filename and physical file.
4. Paste identical image in source.
5. Verify reuse.
6. Begin asset paste, then create a revision change before insertion completes.
7. Confirm new asset rollback.
8. Verify reused asset was not deleted.
9. Modify a newly created asset before rollback and confirm rollback refuses deletion.
10. Set unsafe folder `../outside` and confirm rejection.
11. Paste into untitled Markdown and confirm data URI.
12. Save untitled document and convert embedded image to asset.
13. Undo conversion; confirm document reverts but committed user asset is not silently deleted.

## 26.7 Smart paste

In both source and hybrid:

1. Select text and paste HTTPS URL.
2. Paste rich browser HTML.
3. Paste Word/Docs-like HTML.
4. Paste a rectangular spreadsheet range.
5. Paste multiline Markdown.
6. Undo once per paste.
7. Confirm each paste is one history action and results match between surfaces.

## 26.8 Link index and references

1. Invoke link index.
2. Confirm consent dialog.
3. Choose This folder.
4. Insert file and heading links.
5. Confirm relative paths.
6. Open References and verify incoming/outgoing.
7. Add a backlink and refresh.
8. Create ambiguous basename candidates.
9. Confirm picker, not automatic repair.
10. Close/reopen tab and confirm index contents were not persisted.

## 26.9 Properties

1. Open Properties.
2. Change title.
3. Add custom scalar.
4. Add tags.
5. Toggle draft.
6. Confirm comments/order/nested unsupported YAML/body survive.
7. Introduce invalid Raw YAML.
8. Confirm structured mode disables.
9. Cancel and confirm no change.
10. Apply valid Raw YAML.
11. Undo and redo through global history.

## 26.10 Outline

1. Open H1–H6 Outline.
2. Scroll and confirm active heading.
3. Filter/collapse.
4. Rename heading.
5. Confirm same-document anchor update.
6. Move sibling section with descendants.
7. Promote/demote valid subtree.
8. Confirm invalid H0/H7 operations disabled.
9. Focus section and exit.
10. Undo/redo all structural operations.
11. Compare untouched source slices externally.

## 26.11 Inline and protected editing

For each:

- image;
- inline math;
- footnote reference;
- table;
- code;
- block math;
- Mermaid;
- tasks;
- callout;
- footnote definition;
- semantic source/live preview;
- generic unknown/raw block;
- safe HTML;

perform:

1. open by mouse;
2. cancel draft;
3. open by keyboard;
4. edit and Apply;
5. confirm one Undo;
6. Redo;
7. change target externally and confirm conflict;
8. confirm Source fallback.

## 26.12 Insertion menu

1. Invoke contextual `+`.
2. Insert each required block type.
3. Type `/` in an empty hybrid paragraph.
4. choose Table.
5. confirm slash removal + insertion is one history action.
6. repeat source insertion.
7. confirm no plugin/dialect items appear without optional pack.

## 26.13 Safe HTML

1. Setting off: raw source remains visible/protected.
2. Setting on: allowed details/kbd/mark/sub/sup render.
3. Add:
   - script;
   - event handler;
   - form;
   - iframe;
   - style;
   - SVG;
   - `javascript:` link;
   - protocol-relative URL;
   - remote image.
4. Confirm all forbidden behavior is removed/blocked.
5. Confirm local image resolves brokered.
6. Apply raw edit.
7. Confirm authored raw source, not sanitizer output, is persisted.

## 26.14 Export, clipboard, and print

1. Export rendered HTML.
2. Disable network.
3. Open output.
4. Verify:
   - metadata;
   - headings/anchors;
   - local images;
   - tables/tasks;
   - Shiki;
   - Mermaid;
   - KaTeX/MathML;
   - callouts;
   - footnotes;
   - semantic output;
   - safe HTML;
   - expanded details.
5. View source and confirm no script.
6. Confirm CSP.
7. Copy rendered into rich and plain targets.
8. Print and inspect preview.
9. Confirm no ViewRight controls.
10. Start export, edit source immediately, and confirm output represents the captured revision.

## 26.15 External changes and recovery

1. Make unsaved Markdown edit.
2. Modify file externally.
3. Exercise Keep Mine.
4. Exercise Reload.
5. Confirm reload clears old history.
6. Save and confirm history remains.
7. Leave ordinary unsaved edit and an unapplied block draft.
8. Restart/recover.
9. Confirm ordinary recovery follows existing behavior.
10. Confirm block draft was not applied.
11. Confirm no temporary asset remains from an incomplete stale transaction.

Record every case with:

```md
- Case:
- Platform:
- Result:
- Evidence:
- Screenshot/log/test reference:
```

---

# 27. File ownership map

| Concern | Sole owner |
|---|---|
| Raw/logical source and line endings | `core/MarkdownTextBuffer.ts` |
| Edit validation/inverse generation | `core/markdownTextEdits.ts` |
| Position mapping | `core/MarkdownChangeMap.ts` |
| Shared history | `core/MarkdownHistory.ts` |
| Document authority | `core/MarkdownDocumentCore.ts` |
| Stable node IDs | `core/MarkdownNodeIdFactory.ts` |
| Source map build | `core/buildMarkdownSourceMap.ts` |
| Source map reconciliation | `core/reconcileMarkdownSourceMap.ts` |
| Ordinary Markdown parser | `parseMarkdown.ts` |
| Heading IDs | `headingSlugs.ts` |
| PM projection build | `projection/MarkdownProjection.ts` |
| PM changed-block patch | `projection/pmSourcePatch.ts` |
| PM synchronization | `projection/pmProjectionSync.ts` |
| PM selection mapping | `projection/pmSelectionBridge.ts` |
| CM source adapter | `core/MarkdownSourceAdapter.ts` |
| Pure analysis/issues | `analysis/analyzeMarkdown.ts` |
| Async validators | `analysis/validateMarkdown.ts` |
| Local URL classification | `analysis/markdownUrls.ts` |
| Brokered reference inspection | Rust `markdown_resources.rs` + `analysis/inspectMarkdown.ts` |
| Asset persistence/rollback | Rust asset commands + frontend asset transaction helper |
| Smart paste | `paste/markdownSmartPaste.ts` |
| HTML clipboard conversion | `paste/clipboardHtmlToMarkdown.ts` |
| Link session index | `links/MarkdownLinkIndex.ts` |
| YAML preservation | `properties/frontmatterDocument.ts` |
| Heading structural commands | `outline/headingCommands.ts` |
| Protected draft protocol | `blockEditing/blockDraft.ts` |
| Protected block replacement command | block-editing command helper |
| Inline serialization | `inlineEditing/inlineMarkdownSerialize.ts` |
| Table model | `blockEditing/table/tableModel.ts` |
| Code fence model | `blockEditing/code/codeFenceModel.ts` |
| Math block model | `blockEditing/math/mathBlockModel.ts` |
| Mermaid block model | `blockEditing/mermaid/mermaidBlockModel.ts` |
| Task model | `blockEditing/tasks/taskListModel.ts` |
| Callout model | `blockEditing/callout/calloutModel.ts` |
| Footnote source operations | `blockEditing/footnotes/footnoteModel.ts` |
| Semantic detection | existing `detectors/` |
| Safe HTML policy | `safeHtml/safeMarkdownHtml.ts` |
| Canonical rendering | `MarkdownDocumentBody` + existing renderer/components |
| Export waiting | `export/MarkdownRenderTracker.tsx` |
| Export DOM transform | `export/exportSnapshotDom.ts` |
| Standalone HTML shell | `export/markdownStandaloneHtml.ts` |
| Plain-text export | one parser-backed function in `exportMarkdown.ts` |
| Frontend filesystem bridge | `state/tauriBridge.ts` |
| Persistence/save/recovery mirror | existing `useDocumentTabs.editsRef` |

When code appears in another owner, refactor it to call this owner. Do not maintain two implementations.

---

# 28. Required packet result format

Every packet final response must use exactly:

```md
# Packet NN result

## Status
COMPLETE | BLOCKED

## Plan versus actual
- Planned elapsed-clock budget:
- Actual elapsed-clock:
- Planned file ceiling:
- Actual files changed:
- Planned changed-line ceiling:
- Actual insertions + deletions:
- Variance:
- Variance explanation:

## Baseline
- Requested SHA:
- Actual starting SHA:
- Starting working-tree state:

## Files changed
- `path` — exact purpose
- ...

## Architecture and behavior
- Requirement:
  - Evidence:
- ...

## Source fidelity
- Raw-source cases:
- Line-ending cases:
- Untouched-range evidence:
- Stable-ID evidence:
- Shared-history evidence:

## Verification
- `command`
  - Result: PASS | FAIL
  - Evidence:
- ...

## Manual QA
- Case:
  - Result:
  - Evidence:
- ...

## Security
- PathBroker containment:
- Stale-command handling:
- Unsafe-content handling:
- No content leakage:

## Preservation
- Unrelated changes preserved:
- No branch/worktree:
- No commit/push/release/publication/version change:

## Remaining issue
None | exact blocker and unmet acceptance IDs

## Ledger
Updated `docs/plans/markdown-architecture-v2-status.md`: yes | no
```

Never write:

- “should work”;
- “appears correct”;
- “mostly complete”;
- “left for later” when it is a packet criterion.

Evidence must name a test, command, diff, hash, or observed result.

---

# 29. Final program report

After Packet 13, the agent must provide:

1. completed §25 matrix;
2. broad-gate command results;
3. available native-platform QA results;
4. raw-source/mixed-ending evidence;
5. cross-surface undo/redo evidence;
6. stable-ID reconciliation evidence;
7. stale-command/draft conflict evidence;
8. dependency diff;
9. production file list;
10. test file list;
11. documentation list;
12. baseline-unrelated failure evidence, if any;
13. Git status/diff summary;
14. explicit confirmation that no commit, push, release, publication, upload, or version change occurred;
15. exactly one final status line:

```text
MARKDOWN ARCHITECTURE V2 COMPLETE
```

or:

```text
MARKDOWN ARCHITECTURE V2 BLOCKED: <unmet acceptance IDs>
```

No other completion phrase is permitted.

---

# 30. Assignment sequence

Begin with Packet 00 only:

```text
Implement Packet 00 — Baseline, fixtures, and supersession guard — from the attached ViewRight Markdown Architecture-First Implementation Dispatch v2. Do not begin Packet 01. Follow the control prompt, fixed plan, ceilings, tests, and required packet-result format exactly.
```

After review and acceptance:

```text
Implement Packet 01 from the attached ViewRight Markdown Architecture-First Implementation Dispatch v2. Do not begin Packet 02.
```

Continue one packet at a time through Packet 13.

Do not authorize Optional Packet 14 by implication.

---

# 31. Final instruction to a literal implementation model

The most important rule in this dispatch is:

> Never repair a projection by treating its serialized document as newer than the core. The revisioned core is the only mounted editing authority. A projection either submits a command against its applied revision or resynchronizes from the current snapshot.

The second most important rule is:

> Never trade source fidelity for feature completion. Unedited raw source, including mixed line endings, must remain exact.

The third most important rule is:

> Never create a private history for committed Markdown edits. Draft editors may have local history, but every committed user action belongs to the shared core history.

