> Historical (2026-08-23). Current state: docs/FEATURES.md.

# ViewRight Markdown Rich Editing — Final Shape

**Status:** final implementation authority — SUPERSEDED (interaction clauses) by `14-CONTINUOUS-RICH-EDITING-AMENDMENT.md`
**Superseded by 14:** ordinary code fences using a protected form editor; ordinary tables using a duplicate whole-table grid editor or overlay; any editor that hides a block and occludes it.
**Still authoritative:** `MarkdownDocumentCore` canonical ownership, projection/bounded source patches, protected editors where PM cannot safely represent a construct, toolbar interaction language, resource rules.
**Status note:** implementation status in this rationale is historical; `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md` supersedes it.
**Date:** 2026-08-19
**Primary owner:** `src/documents/markdown/`
**Shared contract:** `02-RICH-EDITING-SHARED-CONTRACT.md`
**Canonical rule:** **`MarkdownDocumentCore` owns canonical Markdown source. ProseMirror is a rich projection that proposes bounded changes back to that core.**

**Performance authority:** `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`
**Resource rule:** one PM rich surface per live Markdown pane; source CodeMirror and protected editors remain lazy/bounded; no whole-document hot-path work where incremental edits exist.

---
## 0. Final decision

Keep the current ProseMirror + `MarkdownDocumentCore` architecture.

Do not migrate to Tiptap, Remirror, Lexical, MDXEditor, Milkdown or another editor-owned canonical model.

The existing **top Markdown toolbar is the reference ViewRight rich-edit UX**.

Do not redesign Markdown to match HTML.

Instead:

```text
Markdown establishes the toolbar interaction
        ↓
shared primitives/shell are extracted only where genuinely reusable
        ↓
HTML later reuses that same top toolbar while HTML edit mode is active
```

Markdown remains the first implementation because it already has the interaction pattern the product owner prefers.

---

## 1. What must remain canonical

### 1.1 `MarkdownDocumentCore`

Keep:

```text
src/documents/markdown/core/
```

It remains the single authority for:

- logical Markdown source;
- revision/history;
- source-map reconciliation;
- canonical commands.

The PM document must never become the save authority.

### 1.2 Projection and bounded source edits

Keep:

```text
src/documents/markdown/projection/MarkdownProjection.ts
src/documents/markdown/projection/pmProjectionSync.ts
src/documents/markdown/projection/pmSourcePatch.ts
src/documents/markdown/projection/pmSelectionBridge.ts
```

Target invariant:

```text
MarkdownDocumentCore
        ↓
source map
        ↓
ProseMirror projection
        ↓
semantic transaction
        ↓
smallest safe Markdown source edit
        ↓
MarkdownDocumentCore
```

Untouched ranges stay unchanged.

### 1.3 Parsing

Keep the existing unified/remark/MDAST grammar.

Do not add a second parser/shortcut grammar unless an isolated command genuinely requires it.

### 1.4 Protected constructs

Keep:

```text
MarkdownProtectedBlock.tsx
blockEditing/ProtectedBlockHost.tsx
```

and the dedicated editors/fallbacks for:

- table;
- code;
- math;
- Mermaid;
- raw;
- semantic custom blocks.

When PM cannot safely represent a construct:

```text
preserve source exactly
→ protected/raw representation
→ dedicated contained editor or Source
```

---

## 2. Markdown lifecycle blocker — implemented

`cf04702b` fixed StrictMode replay/final-unmount ownership & added genuine React StrictMode coverage.
Browser/native verification remains part of final cross-format QA, not an architecture blocker.

Owner:

```text
src/documents/markdown/MarkdownCoreProvider.tsx
src/documents/markdown/core/MarkdownDocumentCore.ts
```

Locked requirements:

- keep `dispose()` terminal;
- fix ownership/lifetime around StrictMode effect replay;
- do not turn disposed-core reads into silent no-ops;
- add actual StrictMode regression coverage;
- restore `pnpm qa:browser` for Markdown.

This closes M0; keep its lifecycle proof in broad verification.

---

# 3. Toolbar — preserve this pattern

The product decision is now explicit:

> Markdown's existing top toolbar is good. Preserve the pattern and use it as the shared ViewRight rich-edit toolbar reference.

The repo already has shared toolbar primitives:

```text
src/documents/toolbarPrimitives.tsx
```

including:

- `TBtn`;
- `Group`;
- `Sep`;
- `Dropdown`;
- `Item`;
- focus-safe toolbar interaction;
- active/disabled state;
- keyboard/menu behavior;
- current ViewRight visual language.

The source editor already uses the top document-toolbar chrome:

```text
vr-document-toolbar
vr-document-toolbar-main
```

and composes Markdown controls through shared primitives.

### Rule

Do **not** replace the existing toolbar with a floating contextual bubble.

Do **not** move basic formatting to element-local UI.

Markdown editing should remain:

```text
TOP TOOLBAR — stable location
────────────────────────────────────
rich Markdown document
```

---

# 4. Shared extraction policy

Follow the shared contract.

Do not create a new `src/app/richEditing/` subsystem by default.

First reuse:

```text
src/documents/toolbarPrimitives.tsx
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
```

Add a shared assembled toolbar component only if actual Markdown + HTML integration would duplicate the same container/group code.

Maximum expected extraction:

```text
src/documents/RichEditToolbar.tsx
src/documents/RichEditDraftStatus.tsx
src/documents/RichEditSessionShell.tsx
```

No generic feature registry.

---

# 5. Markdown toolbar behavior

## 5.1 Always visible in rich mode

While the rich Markdown surface is active, the top rich-edit toolbar stays visible.

No click-to-enter-edit-mode step.

Markdown is already the editing surface.

## 5.2 Normal text selection

Caret and selection stay native ProseMirror.

Toolbar state reacts to PM state.

Formatting actions:

```text
Heading/Paragraph ▾
B
I
Strike
Inline code
Link
```

plus existing Markdown-specific actions where currently appropriate.

Formatting buttons must expose actual active state.

## 5.3 Source mode

Source remains a separate CodeMirror surface/drawer.

Do not let shared toolbar work force rich/source into one editor instance.

---

# 6. Command applicability

Surface command applicability from the actual Markdown/PM command stack.

For commands following the ProseMirror convention:

```text
dispatch === undefined
→ return applicability only
```

use that directly.

For existing table context values such as:

```text
canAddRow
canDeleteRow
canAddColumn
canDeleteColumn
```

reuse the existing context until/unless command probing cleanly replaces it.

Do not duplicate editor rules in React.

---

# 7. Table final shape

Keep the current Markdown table engine.

Do not share the Markdown table model with HTML.

Required semantic selection:

```text
click cell text/padding     → TextSelection in cell
click visible row handle    → CellSelection.rowSelection
click visible column handle → CellSelection.colSelection
click table frame           → NodeSelection(table)
```

Keep:

```text
tableEditing({ allowTableNodeSelection: true })
```

No invisible hit bands inside cells.

### Toolbar

Do not keep a separate visually unrelated `MarkdownTableControls` strip long term.

Its command logic & table actions now render in the same top-toolbar language; preserve that shape.

Desired top context:

```text
[Table 4×3] [Row ▾] [Column ▾] [Align ▾] [Source] [⋯]
```

Menus:

```text
Row ▾
  Insert above
  Insert below
  Delete row

Column ▾
  Insert before
  Insert after
  Delete column

Align ▾
  Left
  Center
  Right

⋯
  Edit whole table
  Delete table
```

### Important

Row/column selection should only be built if it remains a desired product affordance after browser verification.

It must not be allowed to steal ordinary cell caret interactions.

---

# 8. Whole-table editor

Keep:

```text
blockEditing/table/MarkdownTableEditor.tsx
```

as Markdown-specific.

Its Markdown model/serializer must **not** be shared with HTML.

What can be shared:

- Done/Cancel session shell;
- stale/error status;
- toolbar primitives.

What stays Markdown-specific:

- GFM table parse/stringify;
- cell model;
- source-range commit;
- caps;
- Markdown syntax.

---

# 9. Protected block editors

Keep `ProtectedBlockHost` as the Markdown-specific router.

It is correct for it to know:

```text
table
code
math
mermaid
faq
stepper
comparison
richTable
raw
```

Do not move that switch into shared code.

As these editors are touched, converge common shell behavior onto the shared draft/session shell.

Do **not** refactor all protected editors merely for symmetry.

---

# 10. Draft status

`MarkdownBlockDraftStatus.tsx` is generic enough to converge onto a shared draft-status renderer.

Migration may be:

```tsx
export function MarkdownBlockDraftStatus(props) {
  return <RichEditDraftStatus {...props} />;
}
```

Then remove the wrapper later.

The underlying Markdown commit still goes through `useMarkdownBlockDraft` → `MarkdownDocumentCore`.

---

# 11. Syntax/source fidelity

Keep the current source-authoritative strategy.

### Required

- unchanged blocks preserve original raw source;
- changed blocks patch only the necessary source range;
- unrelated blocks remain identical;
- bullet/fence/emphasis/list trivia stays preserved where current inference supports it;
- protected/raw constructs preserve exact source.

### Current known nuance

Do not overstate syntax-trivia completion.

If changing the text inside an emphasis span can cause `_em_` to canonicalize to `*changed*`, that remains a known localized fidelity gap.

Do not build a giant `MarkdownSourceSyntax` registry preemptively.

If this specific gap matters, solve it with narrow mark-level syntax metadata rather than a parallel syntax subsystem.

---

# 12. Setext headings

Document accurately:

```text
ATX heading       rich editable
setext heading    currently protected/raw if projection cannot represent it
```

Do not call setext rich-edit support shipped merely because serialization logic can preserve it when invoked.

If setext rich editing becomes required:

- add a semantic projection that retains heading source form;
- preserve setext source syntax on content-only edits;
- do not normalize the whole document.

---

# 13. Source reveal

Toolbar/context actions may expose:

```text
Source
```

but mapping stays Markdown-specific:

```text
PM selection
→ pmSelectionBridge
→ logical Markdown source range
→ source drawer
```

The shared toolbar only renders the action.

---

# 14. Properties

Use shared visual primitives only where a Markdown construct has meaningful properties.

Examples:

```text
Image
  URL
  Alt
  Title

Link
  URL
  Title

Code
  Language

Table
  Alignment
```

Do not invent a universal property schema with HTML.

---

# 15. Performance/resource posture

Markdown correctly justifies one persistent PM rich editor because the entire document is an actively editable Markdown prose surface.

Keep:

- one rich PM surface;
- lazy CodeMirror source;
- specialized protected editor only while active;
- bounded caches;
- no second whole-document PM.

Sharing the toolbar must not add another editor instance or mirrored selection store.

---

# 16. Exact file ownership

## Keep

```text
src/documents/markdown/core/
src/documents/markdown/projection/
src/documents/markdown/markdownHybridSchema.ts
src/documents/markdown/markdownHybridMarkdown.ts
src/documents/markdown/tables/markdownTableCommands.ts
src/documents/markdown/tables/markdownTableSchema.ts
src/documents/markdown/tables/markdownTableSourcePatch.ts
src/documents/markdown/blockEditing/ProtectedBlockHost.tsx
src/documents/toolbarPrimitives.tsx
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
```

## Refactor only where needed

```text
src/documents/markdown/MarkdownEditor.tsx
src/documents/markdown/MarkdownSplitPane.tsx
src/documents/markdown/tables/MarkdownTableControls.tsx
src/documents/markdown/blockEditing/MarkdownBlockDraftStatus.tsx
src/documents/markdown/blockEditing/table/MarkdownTableEditor.tsx
```

## Optional shared extraction

Only if real HTML reuse requires it:

```text
src/documents/RichEditToolbar.tsx
src/documents/RichEditDraftStatus.tsx
src/documents/RichEditSessionShell.tsx
```

---

# 17. Implementation order

## M0 — complete

Fix StrictMode/core lifecycle and restore browser QA.

## M1

Freeze the current Markdown top-toolbar UX as the reference:

- preserve visual placement;
- preserve focus-safe command behavior;
- preserve current ViewRight styling;
- test the relevant interactions.

## M2

Extract/reuse only the smallest toolbar shell needed by HTML.

No Markdown behavior change.

## M3 — complete

Move Markdown table context actions into the same top toolbar language while retaining current commands.

## M4

Browser-verify table semantics:

- cell caret;
- frame table selection;
- optional row/column handles;
- source reveal;
- bounded source edits.

## M5

Converge generic draft status/session chrome when protected editors are touched.

## M6

Fix any concrete remaining syntax-fidelity gaps that tests demonstrate.

## M7

Stop.

Do not migrate editor frameworks or build a universal feature system.

---

# 18. Markdown acceptance

### Toolbar

- top toolbar remains visible throughout rich editing;
- toolbar does not float over document content;
- active formatting state is correct;
- disabled table actions match real command applicability;
- top placement/visual language is preserved through refactor.

### Core

- PM never becomes canonical;
- unrelated source remains unchanged;
- source mode and rich mode reconcile through `MarkdownDocumentCore`.

### Tables

- normal cell click remains caret editing;
- explicit table frame selects whole table;
- optional row/column handles never steal cell clicks;
- table operations preserve source outside table range.

### Protected blocks

- exact source is preserved;
- dedicated editor uses shared draft/session chrome only where useful;
- stale draft rejects;
- Source remains an escape hatch.

---

# 19. Final Markdown architecture

```text
                 TOP VIEWRIGHT RICH TOOLBAR
             existing primitives / shared shell
                           │
                           ▼
                   Markdown adapter
                           │
                           ▼
                  ProseMirror rich doc
                           │
              ┌────────────┴────────────┐
              │                         │
          ordinary PM edit        protected block
              │                         │
              ▼                         ▼
      pmProjectionSync          dedicated editor
              │                         │
              └────────────┬────────────┘
                           ▼
                 MarkdownDocumentCore
                  canonical Markdown
```

**Markdown defines the toolbar pattern. HTML reuses it later.**
