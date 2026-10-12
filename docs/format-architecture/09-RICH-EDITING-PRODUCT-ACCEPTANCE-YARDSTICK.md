> Historical (2026-08-23). Current state: docs/FEATURES.md.

# ViewRight Rich Editing — Product Acceptance Yardstick

**Status:** detailed Markdown/HTML acceptance authority; implementation/browser acceptance complete, native gate retained — SUPERSEDED (ordinary table/code instructions) by `14-CONTINUOUS-RICH-EDITING-AMENDMENT.md`
**Superseded by 14:** instructions modeling ordinary whole-table editing after the separate code-block form, and any acceptance that expects a duplicate contained grid editor for ordinary supported tables. Ordinary supported tables edit natively in place; the whole-table grid remains only as the explicit unsupported-table fallback. Blocker B's 2026-08-21 completion evidence is historical.
**Still authoritative:** historical baseline evidence for the problems it identified, native evidence scope, and hard exclusions.
**Date:** 2026-08-21
**Baseline:** `bogusyogi/viewright` `main` at `eb11e3a596408965a8f86681980f78e4e0c5fd2f`
**Implementation closure:** `86ff097b92192b33d346df66473532ad3dbe6746`
**Latest verified implementation:** `bc484ed3e393e7e9483a2c0cfdc1bb4bc0ea60e8`
**Master status:** `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md`
**Native evidence ledger:** [`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md)
**Applies to:** Markdown first paint, Markdown table editing, HTML live block editing, HTML authoring-toolbar placement
**Related architecture authorities:**

```text
docs/format-architecture/02-RICH-EDITING-SHARED-CONTRACT.md
docs/format-architecture/03-MARKDOWN-FINAL-SHAPE.md
docs/format-architecture/04-HTML-FINAL-SHAPE.md
docs/format-architecture/01-PERFORMANCE-AND-RESOURCE-CONTRACT.md
```

---

# 0. Purpose

This document is a **product acceptance addendum**, not another editor architecture redesign.

`10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md` owns cross-format status and execution ordering. This
document owns detailed Markdown/HTML acceptance requirements only. Failure descriptions and
screenshots below are historical baseline evidence; completion evidence at the top is current.
Documents `01`–`08` provide rationale and do not override either authority.

The source/correctness architecture is largely in the right shape. The remaining problem is that several items were declared structurally complete while the installed user interaction still failed the original product request.

This yardstick exists so the next agent does **not** repeat the entire architectural investigation and does **not** substitute unit-level plumbing for the actual user experience.

The four baseline blockers were:

```text
A. Markdown cold-first-paint width/layout shift
B. Markdown ordinary table has no obvious full block-editor entry
C. HTML H1 → H2 does not update the live editor/toolbar before Done
D. HTML authoring controls are inserted into browser/address chrome instead of a Markdown-style authoring toolbar
```

Do not reopen DOCX, PDF, TXT, image, resource-census, package-isolation, or broad editor-framework decisions while completing this document.

## 0.1 2026-08-21 completion evidence

All four blockers are implemented:

```text
A. fallback/resolved Markdown geometry shares one contract
B. ordinary table exposes contained opaque whole-table editor; Cancel/Done are zero/one-write
C. HTML H1→H2 updates live node, typography, selection, & toolbar before Done
D. HTML rich controls occupy a separate authoring row below preview chrome
```

Production browser QA verifies HTML row/overlay geometry, live heading state, unchanged canonical source before Done, Cancel/Done, structural operations, links, & images. General browser QA verifies contained Markdown table editor entry & Cancel. Focused tests cover exact source ranges, active states, stale guards, and draft write counts. Installed native interaction remains part of `10`'s cross-format native gate.

Native evidence is bounded: macOS rich-edit scenarios are recorded, but this document does not claim
PDF outline acceptance, completed macOS PDF print-dialog acceptance, or Windows/WebView2 coverage.
PDF has no outline fixture and print has route observation only. See
[`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md) for the detailed ledger.

---

# 1. Accepted baseline — do not broadly re-audit or replace

Assume the following are accepted unless a newly added acceptance test produces concrete contradictory evidence.

## 1.1 Shared UI and lifecycle

Keep:

```text
src/documents/toolbarPrimitives.tsx

TBtn
Group
Sep
Dropdown
Item
ColorGrid
```

Their pointer-selection preservation, keyboard/native activation, stable accessible names, disabled behavior, dropdown focus handling, and portalled menus have already been hardened.

Keep:

```text
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
```

The shared draft lifecycle remains:

```text
open
→ local draft

Done
→ one format-specific canonical commit

Cancel / Escape
→ discard
→ zero canonical write

stale
→ reject Done
```

Do not create another draft registry or universal editor/session framework.

## 1.2 Markdown correctness engine

Keep:

```text
MarkdownDocumentCore
Markdown source map
MDAST/unified parsing
ProseMirror projection
PM → bounded Markdown source patching
protected-block routing
Markdown-specific table parser/serializer/commands
```

Supported GFM tables are already projected as real ProseMirror table nodes with inline-editable cells.

The existing table command authority remains:

```text
src/documents/markdown/tables/markdownTableCommands.ts
```

The existing dedicated whole-table editor remains:

```text
src/documents/markdown/blockEditing/table/MarkdownTableEditor.tsx
```

Do not create a second table model.

## 1.3 HTML correctness engine

Keep:

```text
original HTML source as canonical
HtmlMutationPlan
commitHtmlMutation
htmlOperationPlanner
source-backed safe target resolution
transient one-block ProseMirror editor
narrow untouched-source preservation
```

Do not replace current source-fidelity work with a generic fragment-source-map framework unless a new concrete failing fixture proves it necessary.

## 1.4 Resource/lazy-loading architecture

Keep all current resource-census, mount-policy, format-isolation, lazy-loading, and state-externalization work.

The fixes below must not:

- add a second persistent editor;
- pull a format engine into the cold shell;
- make source mode mount eagerly;
- create whole-document hot-path work;
- weaken the format module-graph guard.

---

# 2. Historical baseline screenshots and acceptance rationale

## Screenshot A — ordinary Markdown table selected

The baseline installed app showed:

```text
TABLE 5×2
Row ▾
Column ▾
Align ▾
Source
More ▾
```

The rendered table remained in normal document view.

The primary `Source` action opened source mode, even though the application already had a global source-mode control.

What was missing was the user-facing action that the architecture document itself described:

```text
Edit whole table
```

## Screenshot B — code block editing

A code block changes in place into a contained block editor:

```text
EDIT CODE BLOCK
Language
editable content
Cancel
Done
```

This is the interaction reference for full-table editing.

A table should not require source mode merely to gain a proper block-level editing surface.

---

# 3. Correct product model

Markdown tables need **two complementary editing modes**.

## 3.1 Direct cell editing

For supported ordinary GFM tables:

```text
single click inside cell text/padding
→ caret/text selection in that cell
→ type directly
→ bounded table source update
```

This is already the intended ProseMirror-table behavior and must remain.

## 3.2 Whole-table block editing

For operations involving the entire table:

```text
click Table 5×2 / Edit table
or explicit table-frame edit gesture
→ rendered table is visually replaced/occluded by a contained grid editor
→ edit multiple cells/rows/columns
→ Done or Cancel
```

This should feel analogous to the existing code-block editor shown in Screenshot B.

Direct cell editing and whole-table editing are not alternatives. Both are required.

---

# 4. Blocker A — Markdown first-paint geometry parity

## 4.1 Historical baseline cause (closed)

Current first-paint fallback:

```text
src/documents/DocumentRouter.tsx
MarkdownTextFallback
```

renders a centered:

```text
max-w-[72ch]
```

document.

The resolved rich editor uses:

```css
.vr-pm-markdown-doc {
  width: 100%;
  max-width: 96rem;
  margin: 0 auto;
}
```

Therefore the current cold-open sequence intentionally changes horizontal geometry:

```text
72ch fallback
→ resolved Markdown chunk
→ up to 96rem editor
```

That is the reported narrow-then-wide jump.

## 4.2 Required fix

The fallback and resolved Markdown surface must share one document-geometry contract.

Preferred shape:

```text
shared Markdown document geometry class/token
  width: 100%
  max-width: 96rem
  margin-inline: auto
  same horizontal padding
  same top document inset / reserved toolbar geometry where relevant
```

Use that geometry for both:

```text
MarkdownTextFallback
.vr-pm-markdown-doc
```

Do not solve this by making the final editor permanently narrow.

Do not remove the useful lazy first paint.

The loading state may differ in fidelity/editability, but not in document position or width.

## 4.3 Conditional second cause

After geometry parity is implemented, test the installed Tauri app from a true cold launch.

If a width shift remains, inspect window-size restoration/show ordering:

```text
apply restored size while hidden
→ show window at final size
```

Do not start with a window-lifecycle rewrite while the confirmed `72ch → 96rem` mismatch still exists.

## 4.4 Acceptance

Automated:

```text
same viewport
fallback document bounding box
resolved PM document bounding box

|left delta| <= 1 CSS px
|width delta| <= 1 CSS px
top-content delta <= 2 CSS px
```

The test must actually observe both states by delaying/mock-controlling the lazy Markdown resolution.

Installed macOS Tauri:

```text
cold launch with Markdown as restored/first document
→ no visible narrow-to-wide jump
→ no content flash caused by fallback replacement
```

Record a screenshot/video or explicit manual evidence. Do not call this closed from a static class assertion alone.

Suggested commit:

```text
fix(markdown): preserve first-paint document geometry
```

---

# 5. Blocker B — Markdown whole-table editor entry and UX

## 5.1 Current accepted components (preserved from baseline)

Reuse:

```text
MarkdownTableToolbarGroup
getMarkdownTableSourceRange
MarkdownTableEditor
useMarkdownBlockDraft
MarkdownDocumentCore
```

Do not build a new table parser, serializer, grid model, or source editor.

## 5.2 Final table toolbar

Replace the current primary table-source emphasis with:

```text
[Table 5×2 / Edit table] [Row ▾] [Column ▾] [Align ▾] [More ▾]
```

The table label should be actionable, not inert.

Recommended exact behavior:

```text
Table 5×2
→ accessible name: Edit whole table
→ opens contained full-table editor
```

`More ▾`:

```text
Open exact table source   # optional, only if it jumps to the table range
Delete table
```

The table-specific `Source` control must not remain a primary top-level button.

The application already has a global source toggle. Exact-range table source still has value as an advanced action, but it belongs under `More` and must be labelled distinctly:

```text
Open exact table source
```

If it does not provide exact-range behavior, remove it entirely.

## 5.3 Entry gestures

Preserve:

```text
single click cell
→ direct cell editing

single click table frame
→ whole-table NodeSelection
```

Add:

```text
click actionable Table 5×2 control
→ whole-table block editor

double-click rendered table frame or cell
→ whole-table block editor
```

The single-click path retains direct cell editing. Double-click is the explicit whole-table editing gesture.

## 5.4 Whole-table editor presentation

Use the existing `MarkdownTableEditor`, but present it as a real contained block editor at the table’s visual location.

It must visually replace or fully occlude the rendered table, not open source mode and not appear as an unrelated side inspector.

Reference shape:

```text
┌─────────────────────────────────────────────────────────┐
│ EDIT TABLE                                      5 × 2   │
│                                                         │
│ [Header 1          ] [Header 2          ]               │
│ [Cell              ] [Cell              ]               │
│ [Cell              ] [Cell              ]               │
│                                                         │
│ + Row   + Column       row/column delete affordances    │
│                                      Cancel   Done      │
└─────────────────────────────────────────────────────────┘
```

Requirements:

- horizontal scrolling for wide tables;
- clear header/body distinction;
- keyboard-reachable cells and row/column actions;
- `Tab` traverses cells sensibly;
- caps remain enforced;
- draft status/error remains visible;
- `Escape` cancels;
- `Cancel` writes zero canonical bytes;
- `Done` creates one canonical history operation;
- underlying table is not simultaneously interactive through the editor.

Do not open a modal window.

Do not use the Markdown source drawer as the table editor.

## 5.5 Source and draft behavior

The full-table editor must use the current table’s exact source range:

```text
table attrs/source map
→ getMarkdownTableSourceRange
→ MarkdownTableEditor(core, range)
```

While editing:

```text
cell/grid changes
→ local BlockDraft only
→ canonical Markdown unchanged
```

On Done:

```text
one table-range commit
→ PM projection reconciles
→ selection/scroll remain stable
```

On Cancel:

```text
draft removed
→ original rendered table returns unchanged
```

## 5.6 Required fixtures

### Ordinary supported table

```markdown
| A | B |
|---|---|
| 1 | 2 |
| 3 | 4 |
```

Verify:

- click `2`, type directly;
- source changes only within the table;
- click `Table 3×2`, block editor opens;
- edit multiple cells;
- Cancel restores;
- reopen and Done commits once.

### Protected/fidelity-sensitive table

Include a table that intentionally falls back to protected/raw handling.

Verify:

- it still uses its dedicated contained editor;
- no regression from the ordinary-table entry work;
- source bytes outside the table remain exact.

## 5.7 Acceptance

Browser/native acceptance is mandatory:

```text
cell click → caret
frame click → table selection
Edit whole table → contained grid editor
Source is not a primary table action
Cancel → zero write
Done → one write/history operation
```

Suggested commit sequence:

```text
feat(markdown): expose whole-table block editing
test(markdown): lock table editing product contracts
```

---

# 6. Blocker C — HTML block-type changes must update live state immediately

## 6.1 Historical baseline failure mechanism (closed)

Current toolbar and editor tag derive from the `BlockDraftSnapshot` prop:

```text
snapshot.targetTag ?? snapshot.blockKind
```

`changeBlockType(nextTag)` updates:

```text
targetTagRef
blockDrafts.update(... targetTag: nextTag)
```

but `HtmlDocument` currently reads:

```text
blockDrafts.get(blockIdentity)
```

during render without a reactive subscription to draft updates.

Result:

```text
choose H2
→ draft registry contains H2
→ React toolbar/editor still render stale H1 snapshot
→ Done commits H2
→ only after preview rebuild does the user see H2
```

This is not an intended delayed-commit model. It is stale live session state.

## 6.2 Required behavior

Canonical source remains source-authoritative and unchanged until Done.

But local editor state must be optimistic/immediate:

```text
canonical source: <h1>Hello</h1>

open edit
choose H2

IMMEDIATELY:
toolbar displays <h2>
transient editor renders h2
visual typography changes
selection/caret remains logically stable

canonical source STILL: <h1>Hello</h1>

Cancel
→ returns to original H1

Done
→ one source mutation changes H1 to H2
```

## 6.3 Implementation constraints

Use the smallest correct reactive mechanism.

Acceptable approaches include:

### Approach A — reactive draft snapshot

Subscribe `HtmlDocument`/a small hook to the active `BlockDraftRegistry` identity so `targetTag`, status, errors, and current draft state rerender immediately.

Be careful: `blockDrafts.get()` currently creates snapshot values rather than providing a stable object suitable for naïve `useSyncExternalStore` usage. Use a bounded local subscription/state hook or make snapshot identity stable deliberately.

### Approach B — live transient editor state

Update the current ProseMirror block node through a real PM block-type transaction and publish the live tag through `HtmlEditorToolbarState`, while also storing `targetTag` in the draft for final source commit.

Either approach must keep the canonical source untouched until Done.

Do not create a second HTML document model.

## 6.4 Selection preservation

Changing block type must not silently throw away the active selection.

Use existing draft `selectionBookmark` support or preserve/restore the PM selection directly.

Required:

```text
select word
H1 → H2
selected word remains selected, or caret remains at same logical offset
```

## 6.5 Visual fidelity

The transient editor must visibly represent the new block type before Done.

For a fixture with:

```css
h1 { font-size: 40px; }
h2 { font-size: 24px; }
```

the active editor must show a measurable visual change after H2 is chosen.

At minimum:

```text
toolbar label becomes <h2>
PM/editor DOM block becomes H2
computed visual typography changes before Done
```

If the current captured `visualStyle` pins H1-specific typography onto the editor after the tag change, update the style strategy for a proposed tag. Do not accept a toolbar-only label change.

## 6.6 Acceptance

Automated session test:

```text
open H1
select text
choose H2

before Done:
toolbar = H2
transient editor block = H2
visible/computed heading style changed
canonical source remains H1

Cancel:
canonical remains H1

reopen, choose H2, Done:
canonical becomes H2
exactly one history/source-write operation
```

Installed Tauri manual verification is required.

Suggested commit:

```text
fix(html): reflect block type changes in the live edit session
```

---

# 7. Blocker D — HTML authoring toolbar must not live in the URL/address row

## 7.1 Historical baseline composition (acceptance retained)

Current code passes:

```tsx
<HtmlRichEditToolbar />
```

into:

```tsx
<PreviewChrome richEdit={...} />
```

`PreviewChrome` renders it directly between:

```text
address/reload
and
viewport/source controls
```

This is browser/view chrome, not the Markdown authoring-toolbar surface.

The toolbar now reuses the correct primitives, but it is composed in the wrong visual hierarchy.

## 7.2 Required final hierarchy

Normal HTML:

```text
┌────────────────────────────────────────────────────────────┐
│ ← →   /site/index.html          reload  desktop  source    │
└────────────────────────────────────────────────────────────┘
rendered page
```

Active HTML rich edit:

```text
┌────────────────────────────────────────────────────────────┐
│ ← →   /site/index.html          reload  desktop  source    │
└────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────┐
│ HTML  <h2> ▾ | B I S Code | Link | context | More | Cancel Done │
└────────────────────────────────────────────────────────────┘

rendered page with outlined active target
```

The second row must use the same authoring-toolbar shell language as Markdown:

```text
vr-chrome
vr-document-toolbar
vr-document-toolbar-search-layout where relevant
rounded/bordered compact authoring surface
shared TBtn/Group/Sep/Dropdown/Item
```

It may be HTML-local composition. Do not create a universal editor framework.

## 7.3 Structural change

Remove `richEdit` from the address-row insertion point.

Preferred ownership:

```text
HtmlDocument
  → PreviewChrome                # browser/view chrome only
  → conditional HTML authoring toolbar row
  → preview/source split
```

`PreviewChrome` may remove the `richEdit` prop entirely unless another valid caller exists.

The address bar must retain its width and must not compress when editing begins.

The authoring row may wrap/scroll independently on narrow windows.

## 7.4 Toolbar behavior

Keep current shared primitives and command authorities.

The authoring toolbar still supports:

```text
Block type
B
I
S
Code
Link
Row / Column
Item
More
Cancel
Done
```

No command semantic rewrite is part of this fix.

Global HTML `source` remains in browser/view chrome.

`Edit source` in `More` is optional only if it intentionally discards/resolves the active session and opens source at the relevant target. It must not become a duplicate unexplained source toggle.

## 7.5 Acceptance

DOM hierarchy test:

```text
PreviewChrome main row
→ does not contain role=toolbar "HTML rich edit"

active HtmlDocument
→ contains separate HTML authoring toolbar after PreviewChrome

inactive HtmlDocument
→ no HTML authoring toolbar
```

Visual/browser acceptance:

```text
address width does not change materially when edit starts
authoring toolbar appears as its own row
toolbar visually matches Markdown density/shell
Done/Cancel remove only authoring row/editor session
```

Capture installed Tauri screenshots for normal and active-edit states.

Suggested commit:

```text
refactor(html): separate authoring toolbar from preview chrome
```

---

# 8. Serialized execution order

Execute in this order.

## VR-UX-1 — Markdown first-paint parity

Scope:

```text
DocumentRouter MarkdownTextFallback
shared Markdown document geometry CSS
focused fallback/resolved measurement tests
```

Commit:

```text
fix(markdown): preserve first-paint document geometry
```

## VR-UX-2 — Markdown full-table block editing

Scope:

```text
MarkdownTableToolbarGroup
ordinary-table edit entry
existing MarkdownTableEditor presentation
table edit session tests
```

Commit(s):

```text
feat(markdown): expose whole-table block editing
test(markdown): lock table editing product contracts
```

## VR-UX-3 — HTML live block-type state

Scope:

```text
HtmlDocument active draft subscription/state
HtmlSafeBlockEditor live tag/selection behavior
HtmlRichEditToolbar live label
HTML session tests
```

Commit:

```text
fix(html): reflect block type changes in the live edit session
```

## VR-UX-4 — HTML toolbar hierarchy

Scope:

```text
PreviewChrome
HtmlDocument
HTML authoring-row shell
placement/visual tests
```

Commit:

```text
refactor(html): separate authoring toolbar from preview chrome
```

## VR-UX-5 — installed acceptance and documentation truth

The following was the baseline execution instruction. Rich-edit implementation/browser evidence is
now recorded above; remaining cross-format/native receipts belong in `10` and
`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`.

Run the complete native/browser scenario and update:

```text
docs/format-architecture/00-README.md
docs/format-architecture/03-MARKDOWN-FINAL-SHAPE.md
docs/format-architecture/04-HTML-FINAL-SHAPE.md
```

Only mark:

```text
Markdown M4 complete
HTML rich-edit product surface complete
```

after the installed interaction evidence passes.

Commit:

```text
test(editing): lock installed rich-edit product contracts
docs(formats): reconcile rich-edit product acceptance
```

---

# 9. Mandatory QA scenario

Use one Markdown fixture containing:

```text
ordinary 5×2 GFM table
protected/fallback table
code block
long prose
```

Use one HTML fixture containing:

```html
<h1 class="hero">Heading text</h1>
```

and CSS with visibly distinct H1/H2 sizes.

## Markdown

1. Cold-launch directly into Markdown.
2. Confirm no width jump.
3. Click an ordinary table cell and type.
4. Confirm direct cell editing.
5. Click `Table 5×2 / Edit table`.
6. Confirm in-place grid editor, analogous to code-block editor.
7. Edit multiple cells.
8. Cancel; confirm zero change.
9. Reopen, edit, Done; confirm one commit.
10. Confirm table source is not a primary toolbar action.
11. Open a protected table and confirm its editor still works.
12. Open code block and confirm no regression.

## HTML

1. Open HTML normally; no authoring toolbar.
2. Double-click H1.
3. Confirm separate authoring row below browser chrome.
4. Select heading text.
5. Change H1 → H2.
6. Before Done, confirm:
   - toolbar says H2;
   - editor visually changes;
   - selection remains;
   - canonical source remains H1.
7. Cancel; confirm H1 remains.
8. Reopen, H1 → H2, Done.
9. Confirm one canonical mutation/history operation.
10. Confirm toolbar disappears and browser chrome never compressed.

No item may be marked complete solely from unit tests.

---

# 10. Hard exclusions

Do not:

```text
re-audit the entire format architecture
migrate editor frameworks
replace MarkdownDocumentCore
replace HTML mutation engine
add universal command/selection/table models
open PDF work
open DOCX migration
change TXT/image resource architecture
make Markdown permanently narrow
make HTML canonical source update before Done
use source mode as the table block editor
hide the problem behind loading skeletons
declare completion without installed interaction evidence
```

---

# 11. Definition of done

This corrective effort is done only when all statements below are true.

```text
Markdown cold first paint and resolved editor have the same geometry.

Supported GFM table cells are directly editable.

An ordinary supported table has an obvious Edit whole table action.

Whole-table editing uses the existing contained grid editor, not source mode.

Table-specific source reveal is secondary/advanced, not the primary table action.

HTML H1 → H2 updates toolbar and transient visual editor immediately.

HTML canonical source remains unchanged until Done.

HTML Cancel restores original source.

HTML Done produces one canonical mutation/history operation.

HTML authoring controls sit in a distinct Markdown-style authoring row.

HTML address/browser chrome contains no editing toolbar.

macOS Tauri rich-edit acceptance is recorded; PDF outline/print-dialog and Windows/WebView2
acceptance are not claimed here.

Architecture documents no longer claim completion ahead of product evidence.
```

---

# 12. Final principle

The correction is not:

```text
rewrite the engines again
```

It is:

```text
connect the already-built engines to the interaction the user originally asked for
and prove that interaction in the installed app.
```

Source correctness, resource isolation, and reusable primitives remain valuable.

They are necessary foundations.

They are not substitutes for the product visibly behaving correctly.
