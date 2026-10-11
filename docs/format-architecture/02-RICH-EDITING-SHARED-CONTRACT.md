# ViewRight Rich Editing — Shared Contract and Implementation Order

**Status:** implementation authority for shared rich-editing UI  
**Date:** 2026-08-19  
**Applies to:** HTML + Markdown  
**Shared owner:** existing `src/documents/` toolbar/chrome primitives plus app-level draft lifecycle  
**Core rule:** **Share interaction/UI machinery. Do not share format correctness engines.**

**Performance authority:** `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`  
**Resource rule:** shared editing UI must never pull a format engine into the shell or create a second persistent editor.

---
## 0. Decision

Do **not** merge HTML and Markdown into one giant editor architecture document or one universal editor engine.

Keep three documents:

1. **this shared contract** — what must be built/reused once;
2. **Markdown final shape** — Markdown source/core/ProseMirror semantics;
3. **HTML final shape** — HTML source-range transaction semantics.

Implementation order:

```text
0. Fix Markdown QA blocker
        ↓
1. Preserve/extract the existing Markdown top-toolbar pattern as the shared ViewRight rich-edit toolbar
        ↓
2. Finish Markdown against that shared toolbar
        ↓
3. Reuse the same toolbar for HTML, but show it only while an HTML rich-edit session is active
        ↓
4. Finish HTML source-fidelity/revision gaps
```

Markdown goes first because its current **top, always-visible toolbar** is the product reference. HTML should conform to that interaction language rather than invent a second floating editor chrome.

---

## 1. The product interaction rule

### Markdown

Markdown is an editing surface.

```text
open Markdown rich surface
        ↓
top rich-edit toolbar visible
        ↓
click/type/select normally
        ↓
toolbar remains in one predictable location
```

No new interaction ceremony.

### HTML

HTML is primarily a rendered webpage/viewer until the user explicitly enters rich editing.

```text
normal HTML view
        ↓
NO rich-edit toolbar
        ↓
double-click a safe editable target
        ↓
enter HTML rich-edit session
        ↓
SAME top toolbar appears
        ↓
edit current source-backed target
        ↓
Done / Cancel / Escape
        ↓
leave rich-edit session
        ↓
toolbar disappears
```

Do **not** build a persistent Gutenberg-style HTML selection mode unless a later demonstrated requirement needs it.

Single-click remains normal page interaction/selection.  
Right-click remains the existing ViewRight/browser context-menu path.  
Double-click is the explicit rich-edit entry gesture.

---

## 2. Reuse what already exists before adding abstractions

The repo already has shared toolbar primitives:

```text
src/documents/toolbarPrimitives.tsx
```

including:

- `TBtn`
- `Sep`
- `Group`
- `Dropdown`
- `Item`
- focus-safe mouse handling
- active/disabled button state
- portalled menus
- keyboard behavior
- ViewRight's current compact copper/theme styling

The repo also already has document-toolbar chrome:

```text
vr-document-toolbar
vr-document-toolbar-main
vr-document-toolbar-search-layout
```

used by source/document editing surfaces.

And the repo already has the shared draft lifecycle:

```text
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
```

**Do not create a parallel `richEditing/` framework just because HTML and Markdown are converging.**

The first implementation question must always be:

> Can the existing toolbar primitives / toolbar chrome / draft registry be reused directly?

Only extract a new shared component when both formats demonstrably need the same assembled behavior.

---

## 3. Smallest shared layer

The target is intentionally small.

### Keep shared as-is

```text
src/documents/toolbarPrimitives.tsx
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
@rightkit/platform-ui/headless    # floatingPanelStyle: where positioning utilities are actually useful
```

### Add only if extraction from Markdown proves useful

Recommended maximum:

```text
src/documents/RichEditToolbar.tsx
src/documents/RichEditDraftStatus.tsx
src/documents/RichEditSessionShell.tsx
```

Do not create more files preemptively.

### `RichEditToolbar.tsx`

If needed, this is only the **top toolbar container/layout contract**.

It should compose existing:

```text
TBtn / Group / Sep / Dropdown / Item
```

and accept format-specific controls/slots.

Example concept:

```tsx
<RichEditToolbar
  primary={...}
  formatting={...}
  structure={...}
  actions={...}
  trailing={...}
/>
```

It does not know HTML or Markdown semantics.

### `RichEditDraftStatus.tsx`

Generic rendering of:

- stale;
- commit error;
- committing state if useful.

It reads only the shared `BlockDraftSnapshot` shape.

Markdown's current `MarkdownBlockDraftStatus` is evidence this is genuinely shared behavior.

### `RichEditSessionShell.tsx`

Only if HTML and protected Markdown editors need the same Done/Cancel/session frame.

Responsibilities:

- session status;
- Done;
- Cancel;
- Escape;
- optional error/status slot.

It must not instantiate ProseMirror, CodeMirror or a format model.

---

## 4. Do not share these

### HTML owns

```text
parse5 source identity
HtmlMutationPlan
mutationBoundary
impactBoundary
htmlOperationPlanner
commitHtmlMutation
HTML structural validation
HTML fragment→canonical provenance
HTML attribute/link/image/table/list surgery
```

### Markdown owns

```text
MarkdownDocumentCore
Markdown source map
MDAST parsing
PM projection
PM→source patching
Markdown syntax/trivia preservation
Markdown table commands
TextSelection / CellSelection / NodeSelection semantics
protected block routing
```

### Why

These are not two implementations of the same problem.

They have different grammars, structural correction rules, source identity, mutation semantics and safe fallbacks.

Trying to unify them produces a fake abstraction that either:

- becomes format-aware everywhere; or
- weakens one format's correctness guarantees.

Share the UI contract, not the source model.

---

## 5. Toolbar visual contract

The current Markdown-style top toolbar is the canonical visual language.

### Required properties

- always in the top document-toolbar area, not attached to the edited block;
- uses existing ViewRight `toolbarPrimitives`;
- fixed/predictable location while active;
- focus-safe controls so toolbar clicks do not destroy editor selection;
- active formatting state;
- disabled state derived from the real command/planner;
- contextual groups rather than every action always visible;
- overflow/dropdowns for secondary actions;
- no wide `min-w-max` floating strip over document content.

### Common formatting group

Where applicable:

```text
Paragraph/Heading ▾ | B | I | S | Code | Link
```

### Context group examples

Markdown table:

```text
Table | Row ▾ | Column ▾ | Align ▾ | Source
```

HTML table:

```text
Table | Row ▾ | Column ▾ | Properties | Source
```

HTML image:

```text
Image | Replace | Properties | Source
```

HTML paragraph:

```text
Paragraph ▾ | B | I | S | Code | Link | More ▾
```

The toolbar shell looks the same.  
The adapter/format supplies different actions.

---

## 6. HTML session state is not Markdown selection state

Do not create one universal `RichSelectionTarget`.

A smaller shared state is enough:

```ts
interface RichEditToolbarState {
  active: boolean;
  title?: string;
  primary?: ReactNode;
  formatting?: ReactNode;
  structure?: ReactNode;
  trailing?: ReactNode;
}
```

Format adapters can remain local.

HTML additionally needs an active rich-edit session:

```ts
interface HtmlRichEditSession {
  target: HtmlSafeBlockTarget;
  resolvedRange: SourceRange;
  kind: string;
  status: "clean" | "modified" | "stale" | "committing";
}
```

Markdown already has PM/core selection state and should not mirror it into a second generic selection store.

---

## 7. Command applicability

Share the **display** of disabled/active controls, not the rules.

### Markdown

Probe the real ProseMirror/Markdown command where possible:

```text
command(state, undefined)
```

or use the actual existing table context/capability values.

### HTML

Dry-run the actual operation planner / target resolver.

```text
can(op)
    → resolve against current canonical source
    → attempt planning
    → true or typed rejection
```

Do not reimplement HTML planner rules in toolbar React state.

---

## 8. Draft lifecycle

Both formats already converge on:

```text
BlockDraftContext
blockDrafts
```

Keep the shared behavioral contract:

```text
open edit
  → begin draft

local editing
  → update draft

Done
  → commit through format-specific correctness engine
  → one document history operation

Cancel / Escape
  → discard
  → zero canonical write

canonical source changes externally
  → draft becomes stale

stale Done
  → reject
```

The draft registry is shared.  
The commit callback is format-specific.

---

## 9. Implementation order in detail

### S0 — Markdown lifecycle blocker

Fix the Markdown StrictMode/core-disposal bug first so browser QA is trustworthy.

No toolbar refactor should be declared complete without browser QA.

### S1 — freeze the Markdown toolbar as the UX reference

Before refactoring:

- capture current toolbar behavior;
- add/retain tests for visual/action grouping where practical;
- preserve current spacing, interaction, focus-safe behavior and top placement.

The goal is not to redesign Markdown.

The goal is to make its successful pattern reusable.

### S2 — reuse existing primitives, extract only the repeated shell

First attempt direct reuse of:

```text
toolbarPrimitives.tsx
vr-document-toolbar chrome
```

If HTML can compose them without duplication, stop there.

Only add `RichEditToolbar.tsx` if both formats would otherwise duplicate the same top-toolbar container/group layout.

### S3 — finish Markdown

Use the shared primitives/shell for:

- text formatting;
- table contextual actions;
- protected editor Done/Cancel/status where applicable.

Browser-verify Markdown.

### S4 — HTML integration

Delete/retire the current block-attached floating HTML toolbar.

HTML rich edit becomes:

```text
double-click
→ active edit target
→ top toolbar appears
→ transient editor overlays/owns that target
→ Done/Cancel
→ top toolbar disappears
```

Use the same toolbar primitives/shell as Markdown.

### S5 — HTML correctness completion

After the interaction shell is unified, finish:

- narrow PM→canonical source provenance;
- page-owned revision token;
- remaining planner/correctness gaps.

### S6 — stop

Do not add:

- persistent HTML selection chrome;
- layers tree;
- drag/drop;
- universal feature registry;
- universal source range;
- generic "editor engine";
- third-party editor wrapper.

unless a product requirement later proves one is needed.

---

## 10. Cross-format acceptance

### Visual consistency

- Markdown and active HTML rich edit use the same top toolbar styling;
- buttons/dropdowns behave identically;
- active/disabled styling is identical;
- keyboard/focus behavior is identical;
- HTML does not show a second floating formatting toolbar.

### Lifecycle

- Markdown toolbar is visible whenever Markdown's rich surface is active;
- HTML toolbar is hidden in normal browsing;
- HTML toolbar appears on double-click of a safe editable target;
- HTML toolbar disappears on Done/Cancel/Escape;
- switching targets resolves the current draft safely rather than silently committing it.

### No duplicate engines

- shared toolbar contains no parse5 imports;
- shared toolbar contains no `MarkdownDocumentCore` import;
- shared shell contains no PM command rules;
- shared shell contains no HTML operation rules.

---

## 11. Final architecture

```text
                       VIEWRIGHT TOOLBAR LANGUAGE
                existing toolbarPrimitives + top chrome
                                │
                   ┌────────────┴────────────┐
                   │                         │
             MARKDOWN ACTIVE             HTML NORMAL
                   │                         │
          toolbar always shown          toolbar hidden
                   │                         │
                   │                    double-click
                   │                         │
                   │                         ▼
                   │                 HTML EDIT SESSION
                   │                         │
                   └────────────┬────────────┘
                                ▼
                       SAME TOP TOOLBAR UI
                                │
               ┌────────────────┴────────────────┐
               │                                 │
      Markdown command adapter           HTML operation adapter
               │                                 │
               ▼                                 ▼
      MarkdownDocumentCore              commitHtmlMutation
```

**One ViewRight editing language. Two correctness engines. Minimal shared machinery.**
