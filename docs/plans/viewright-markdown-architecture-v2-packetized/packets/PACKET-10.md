# Packet 10 — Essential structured editors: table, code, block math, and Mermaid

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-09.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 11.

**Original combined-dispatch section:** 20

---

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

