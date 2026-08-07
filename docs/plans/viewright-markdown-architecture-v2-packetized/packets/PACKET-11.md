# Packet 11 — Tasks, callouts, footnotes, semantic preview, and restricted HTML

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-10.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 12.

**Original combined-dispatch section:** 21

---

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

