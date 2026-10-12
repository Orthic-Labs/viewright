> Historical (2026-08-23). Current state: docs/FEATURES.md.

# ViewRight HTML Rich Editing — Final Shape

**Status:** final implementation authority — SUPERSEDED (editor placement) by `14-CONTINUOUS-RICH-EDITING-AMENDMENT.md`
**Superseded by 14:** fixed parent-window overlay editor positioned from iframe geometry (ResizeObserver/coordinate-translation placement). The transient editor must mount in the target's actual iframe flow position.
**Still authoritative:** HTML source canonicality, transactional Done/Cancel, mutation engine/planners, resource rules, top-toolbar shell convergence.
**Status note:** implementation status in this rationale is historical; `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md` supersedes it.
**Date:** 2026-08-19
**Primary owner:** `src/documents/html/`
**Shared contract:** `02-RICH-EDITING-SHARED-CONTRACT.md`
**Canonical rule:** **Original HTML source stays authoritative. Rich editing proposes bounded source mutations; rendered/runtime DOM and ProseMirror never become canonical.**

**Performance authority:** `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`
**Resource rule:** normal HTML has no PM editor; double-click mounts one transient source-backed editor, and Done/Cancel destroys it.

---
## 0. Final product decision

Keep the existing HTML source-range transaction architecture.

Change the HTML **editing shell**.

The current block-attached floating toolbar is not the final UX.

The final HTML interaction is:

```text
NORMAL HTML
────────────────────────────────────
rendered webpage
no rich-edit toolbar
normal page interaction

        double-click safe editable target
                    ↓

HTML RICH EDIT SESSION
────────────────────────────────────
SAME ViewRight top toolbar used by Markdown
rendered webpage remains in place
active source-backed target is visually outlined
transient editor owns only that target

        Done / Cancel / Escape
                    ↓

NORMAL HTML
toolbar disappears
```

Do **not** build a persistent Gutenberg-style selection/page-builder mode unless a later requirement proves it necessary.

No drag/drop.
No layers panel.
No persistent selection toolbar.
No component-tree canonical model.

## Current status — Phase A closed

Phase A rich-edit session/shared-toolbar work is closed by `0a3affd9`, building on toolbar convergence `42c63736` and acceptance coverage `78e34ab1`. The session is modeless, source/rich modes do not conflict, and one top toolbar owns active HTML editing.

**HTML-A** properties UI, **HTML-B** command applicability, and **HTML-C** source-fidelity corpus are closed by `24665234`. Fidelity coverage includes authored attributes, entity/quote spelling, sibling whitespace, nested wrapper edits, image targeting, and partial formatting inside one authored link. **HTML-D** hidden-browser acceptance passes; installed native acceptance remains part of the final cross-format QA gate. The narrow source-patch mechanism remains first choice; add provenance machinery only after a concrete failing fidelity case.

---

# 1. Why Markdown should be implemented first

The product owner already prefers Markdown's existing top-toolbar interaction.

Therefore:

```text
Markdown toolbar = reference
        ↓
extract/reuse only genuinely shared primitives/shell
        ↓
HTML consumes the same shell
```

This removes the risk that HTML invents another toolbar and Markdown later has to converge onto it.

HTML should not lead the shared toolbar design.

The HTML source engine remains independent.

---

# 2. What is already architecturally correct

## 2.1 Canonical source

The current page-buffer HTML string remains canonical.

Never make canonical:

- iframe DOM;
- runtime-mutated DOM;
- ProseMirror state;
- sanitized editor DOM;
- toolbar state.

## 2.2 Transaction authority

Keep:

```text
src/documents/html/htmlMutationEngine.ts
```

as the single visual canonical mutation authority.

It already owns the right concepts:

- atomic patch sets;
- `expectedRevision`;
- exact expected slices;
- mutation boundary;
- structural-impact boundary;
- range/overlap checks;
- textual containment;
- parse diagnostics;
- structural containment;
- shell/body invariants;
- inverse plans;
- fail-closed behavior.

No visual command gets a private source splice after this engine exists.

## 2.3 Operation planners

Keep:

```text
src/documents/html/htmlOperationPlanner.ts
```

for HTML-specific source surgery:

- rename block;
- set attribute;
- set/edit/remove link;
- image replace;
- wrap/unwrap;
- delete;
- raw replace;
- list item operations;
- table row/column operations.

These semantics must not move into shared toolbar code.

## 2.4 Untrusted rendered locators

Keep:

```text
src/documents/html/sourceMap.ts
```

as the source-backed resolver.

Rendered/interactive events identify where the user appears to be editing.

The parent re-resolves against current canonical source.

Runtime-created/parser-implied/ambiguous targets fail closed.

---

# 3. Remove the current floating toolbar UX

Current `HtmlSafeBlockEditor` renders a toolbar attached to the active block.

That implementation may remain temporarily during migration, but its floating toolbar is not the target design.

Problems solved by replacing it:

- toolbar no longer covers content;
- no per-block position jitter;
- no narrow-block overflow;
- no separate HTML editing visual language;
- no huge one-line `min-w-max` command strip;
- same muscle memory as Markdown.

### Final rule

`HtmlSafeBlockEditor` or its successor renders **editor content only**.

The top document toolbar is rendered by the parent HTML document/session chrome.

---

# 4. Entry and exit semantics

## 4.1 Normal mode

Normal HTML rendering.

No rich-edit toolbar.

Single click should not automatically enter rich editing.

This preserves normal viewer/browser interaction.

## 4.2 Enter rich edit

Primary gesture:

```text
double-click
```

on a source-backed safe editable target.

Parent flow:

```text
double-click event
→ untrusted target hint
→ resolveSafeBlockTarget(current canonical source)
→ if safe:
     begin shared BlockDraft
     set active HtmlRichEditSession
     show top toolbar
     mount transient editor for target
  else:
     source-only feedback / Edit Source
```

## 4.3 Exit

```text
Done
→ format-specific commit
→ preview refresh
→ editor closes
→ toolbar disappears

Cancel / Escape
→ discard draft
→ zero canonical write
→ editor closes
→ toolbar disappears
```

Do not silently commit on click-away.

---

# 5. Use the existing ViewRight toolbar system

The repo already contains:

```text
src/documents/toolbarPrimitives.tsx
```

with the correct ViewRight primitives and focus-safe behavior.

Reuse those.

Do not hand-build HTML buttons like today's:

```text
B
I
</>
S
Link
Attr
Wrap
Unwrap
Row+
Row-
Col+
Col-
```

in a separate toolbar implementation.

### HTML top toolbar examples

Paragraph:

```text
[Paragraph ▾] | B I S Code | Link | More ▾          Done Cancel
```

Heading:

```text
[Heading 2 ▾] | B I S Code | Link | More ▾          Done Cancel
```

Table cell:

```text
[Table cell] | B I S Link | Row ▾ | Column ▾ | Source | More ▾   Done Cancel
```

Image:

```text
[Image] | Replace | Properties | Source | More ▾     Done Cancel
```

List item:

```text
[List item] | B I Link | Item ▾ | Source | More ▾    Done Cancel
```

Same top placement and primitives as Markdown.

---

# 6. Contextual groups, not everything at once

Secondary structural/developer-oriented actions move into dropdowns.

### `More ▾`

```text
Properties…
Wrap in…
Unwrap
Edit source
──────────
Delete
```

### `Row ▾`

```text
Insert above
Insert below
Delete row
```

### `Column ▾`

```text
Insert left
Insert right
Delete column
```

### `Item ▾`

```text
Insert above
Insert below
Delete item
```

No `Row+`, `Col-`, `Attr`, etc. as primary product labels.

---

# 7. Properties

The current `Attr` → `name=value` prompt is a developer fallback, not the final primary UX.

Use a normal property UI:

```text
Properties

Element
  <section>

Attributes
  id       [ hero         ]
  class    [ hero primary ]
  title    [              ]

  + Add attribute

Advanced
  Edit source
```

The UI still calls the existing HTML planner:

```text
setAttributePlan()
→ commitHtmlMutation()
```

No new attribute engine.

Arbitrary HTML must remain supported through custom name/value rows.

---

# 8. Command applicability

The top toolbar should not offer obviously invalid actions and wait for a toast after click.

Use the actual HTML engine.

Concept:

```text
can(op, target)
→ resolve current canonical target
→ attempt operation planning
→ success = enabled
→ typed planner rejection = disabled
```

Do not create a duplicate capability rules table in React.

The toolbar only renders `disabled`.

---

# 9. Active target visualization

HTML does not need persistent Gutenberg chrome.

During an active rich-edit session only:

- show a clear outline around the edited rendered/source-backed boundary;
- optionally show a small target label if useful;
- keep the top toolbar as the control surface.

No hover selection system is required in the first final shape.

Example:

```text
HTML | Paragraph ▾ | B | I | Link | More ▾                Done Cancel
──────────────────────────────────────────────────────────────────────

normal page

┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃ this one paragraph is being edited   ┃
┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛

normal page
```

This makes mutation scope visible without turning ViewRight into a page builder.

---

# 10. Rich-text source fidelity — remaining P0 architecture gap

The transaction engine is stronger than the current ordinary ProseMirror inner-block commit.

Today the PM path can still effectively do:

```text
PM edits block
→ serialize edited inner HTML
→ replace entire innerRange
→ commitHtmlMutation validates boundary
```

This protects source outside the block, but can canonicalize untouched source inside the edited block.

Example:

```html
<p>Hello <span class="brand" data-origin="legacy">world</span></p>
```

Changing only `Hello` should not require re-authoring the untouched span.

### Final requirement

Rich-text editing must use canonical fragment provenance and narrow source surgery wherever possible.

Required equivalent:

```ts
interface HtmlFragmentSourceMap {
  fragmentToCanonical(offset: number): number | null;
  canonicalToFragment(offset: number): number | null;
}
```

Names may vary.

### Priority

```text
text-range replacement
attribute-value replacement
tag-name replacement
wrapper insertion/deletion
small local patch set
smallest structural-owner regeneration
fragment regeneration only as last resort
```

### Examples

Typing:

```text
PM text range
→ canonical text range
→ exact text patch
```

Bold:

```text
selection boundaries
→ exact canonical boundaries
→ insert <strong> / </strong>
```

Link URL:

```text
existing <a>
→ setLinkPlan
→ patch href value only
```

Rename:

```text
renameBlockPlan
→ two tag-name patches
```

If mapping cannot be proven, fail closed or explicitly widen during planning.

---

# 11. Revision ownership

Finish the earlier architecture decision: checksum should not be the sole hard revision identity.

Keep checksum for:

- caches;
- fingerprints;
- diagnostics.

Add a page-buffer-owned revision token:

```ts
interface HtmlPageBuffer {
  source: string;
  revision: number;
}
```

All canonical mutations advance it.

Every plan uses:

```text
expectedRevision
+
expectedText per patch
```

Do not put revision ownership in PM or toolbar state.

---

# 12. ProseMirror lifecycle

HTML should remain lighter than Markdown.

### Markdown

Persistent PM rich document.

### HTML

Transient PM only for the active rich-edit target.

```text
normal HTML
→ no PM boundary editor

double-click
→ mount one PM boundary editor

Done/Cancel
→ destroy it
```

Do not introduce a persistent whole-body PM editor merely to obtain a top toolbar.

The toolbar is independent of editor lifetime.

---

# 13. Links and images

## Link creation

While editing text:

```text
select text
→ Link
→ URL UI
→ PM/source operation
```

New link creation must eventually resolve to narrow source surgery where provenance supports it.

## Existing link

If the active target/caret is inside an authored source-backed link:

```text
Link
  Edit URL
  Remove link
```

Existing URL mutation uses `setLinkPlan`.

## Image

Double-click/select an editable image target:

```text
top toolbar appears:
[Image] [Replace] [Properties] [Source] [More ▾] Done Cancel
```

Properties can expose:

- `src`;
- `alt`;
- `title`;
- arbitrary attrs.

Use existing operation planners.

---

# 14. Tables

HTML table semantics remain HTML-specific.

Do not reuse Markdown's GFM table model.

When rich-editing a table/cell, the same top toolbar can expose:

```text
Row ▾
Column ▾
```

but underlying calls remain:

```text
HTML table context
→ htmlOperationPlanner
→ commitHtmlMutation
```

No invisible in-cell hit targets.

If row/column direct visual handles are later desired, they can share pointer visuals with Markdown, but they are **not required** by this final HTML shell.

Toolbar commands are sufficient for the first final shape.

---

# 15. Source-only targets

Failing to support a target visually is not a broken state.

If double-click hits:

- runtime-only element;
- custom element without safe visual representation;
- script/style/form/etc.;
- ambiguous source identity;
- parser-implied node;
- unsafe malformed ownership;

show concise feedback and route to:

```text
Edit Source
```

Do not guess.

---

# 16. Accessibility

The block editor is a modeless edit session, not automatically a modal dialog.

Do not set:

```text
aria-modal="true"
```

unless the rest of the app is actually made inaccessible and focus is trapped.

Top toolbar requirements:

- keyboard reachable;
- `aria-pressed` on formatting toggles;
- disabled state;
- clear toolbar label;
- focus-safe controls preserve PM selection;
- Done/Cancel accessible;
- Escape cancels;
- dropdowns use the existing shared menu behavior.

---

# 17. Shared draft lifecycle

Keep:

```text
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
```

HTML session:

```text
double-click
→ begin draft

typing
→ local draft only

Done
→ commit through HTML correctness engine

Cancel
→ discard

external source change
→ stale

stale Done
→ reject
```

Do not add `HtmlDraftRegistry`.

---

# 18. Exact file plan

## Keep HTML correctness core

```text
src/documents/html/htmlMutationEngine.ts
src/documents/html/htmlOperationPlanner.ts
src/documents/html/sourceMap.ts
src/documents/html/htmlVisualSanitize.ts
src/documents/html/htmlPmParse.ts
src/documents/html/htmlPmSerialize.ts
```

## Refactor

```text
src/documents/html/HtmlDocument.tsx
src/documents/html/HtmlSafeBlockEditor.tsx
```

Main refactor:

- parent owns active HTML edit session;
- parent/top chrome owns toolbar;
- `HtmlSafeBlockEditor` stops rendering the floating command strip;
- editor remains positioned over/for the target;
- Done/Cancel communicate to session owner.

## Reuse shared

```text
src/documents/toolbarPrimitives.tsx
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
```

## Add HTML-specific only where needed

Recommended:

```text
src/documents/html/htmlFragmentSourceMap.ts
src/documents/html/htmlPmSourceTransactions.ts
```

Optional toolbar/session adapters should remain small and HTML-local.

Do not add a new shared framework merely for symmetry.

---

# 19. Implementation order

HTML intentionally follows Markdown/shared extraction.

## H0 — wait for shared toolbar contract

Markdown/shared work establishes the top toolbar shell/primitives.

Do not start another HTML toolbar implementation.

## H1 — active HTML rich-edit session

Move toolbar ownership out of `HtmlSafeBlockEditor`.

Implement:

```text
double-click safe target
→ begin session
→ top toolbar visible
→ target outline
→ transient editor
```

## H2 — migrate existing actions

Map current functionality to the top toolbar:

- block type;
- Bold;
- Italic;
- code;
- strike;
- link;
- link edit/remove;
- image replace;
- table/list operations;
- properties;
- source;
- Done/Cancel.

No behavior expansion yet.

## H3 — remove old floating toolbar

Browser-verify parity, then delete it.

## H4 — properties UX

Replace `Attr name=value` as primary UI with proper fields backed by `setAttributePlan`.

## H5 — canonical revision token

Finish page-buffer revision ownership.

## H6 — rich fragment source provenance

Replace whole-inner serialization on ordinary local rich edits with narrow canonical source edits.

## H7 — browser QA / fidelity corpus

Verify:

- arbitrary attributes;
- quote styles;
- nested inline markup;
- links;
- tables;
- lists;
- raw islands;
- malformed source;
- stale edits;
- undo/redo.

## H8 — stop

Do not add page-builder ceremony unless requested.

---

# 20. HTML acceptance

### Interaction

- normal HTML shows no rich toolbar;
- double-click safe target enters rich edit;
- same top toolbar visual language as Markdown;
- active target is visibly scoped;
- Done commits;
- Cancel/Escape discards;
- toolbar disappears on exit;
- no floating block toolbar remains.

### Fidelity

- unrelated source outside the true edit is unchanged;
- adjacent authored attrs/markup inside a block are not regenerated for a simple text edit;
- block rename touches tag names only;
- link/image/attribute edits use narrow planners;
- ambiguous operations reject.

### Resource use

- no PM instance in ordinary HTML browsing;
- one transient PM editor while editing one target;
- PM destroyed after session;
- no persistent page-builder selection engine;
- no second editor framework.

---

# 21. Final HTML architecture

```text
                      NORMAL HTML VIEW
                 rendered page, no rich toolbar
                              │
                         double-click
                              ▼
                 resolve source-backed target
                              │
                  ┌───────────┴───────────┐
                  │                       │
                unsafe                   safe
                  │                       │
             Edit Source                  ▼
                                  begin BlockDraft
                                          │
                                          ▼
                           SHOW SAME TOP TOOLBAR
                              USED BY MARKDOWN
                                          │
                                          ▼
                             transient PM editor
                              active target only
                                          │
                                          ▼
                         narrow HTML source planning
                                          │
                                          ▼
                              commitHtmlMutation
                                          │
                                   Done / Cancel
                                          │
                                          ▼
                              NORMAL HTML VIEW
```

**Markdown supplies the toolbar language. HTML supplies the source-range transaction engine.**
