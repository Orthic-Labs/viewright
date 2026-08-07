# Packet 08 — Source-preserving properties and structural outline

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-07.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 09.

**Original combined-dispatch section:** 18

---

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

