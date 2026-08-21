# ViewRight — Full Format Code-vs-Plan Gap Audit

**Status:** authoritative cross-format reconciliation; implementation pass complete, native gates retained
**Date:** 2026-08-21
**Repository:** `bogusyogi/viewright`
**Baseline remote `main`:** `eb11e3a596408965a8f86681980f78e4e0c5fd2f`
**Companion product-acceptance document:** `09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md`

---

# 0. Why this document exists

This is the full gap document.

It reconciles:

```text
docs/format-architecture/*
        versus
current code on remote main
        versus
committed tests/guards
        versus
remaining native/product evidence
```

It covers:

```text
shared resource/lazy-loading architecture
Markdown
HTML
DOCX
TXT
Image
PDF
MDX
Web/live preview
architecture-document truth
```

The focused `09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md` remains useful, but it is only the urgent Markdown/HTML product subset.

This document is the cross-format status authority.

## 0.1 2026-08-21 execution result

All P0/P1 code gaps identified below are implemented in this checkout. Focused automated evidence,
production browser QA, typecheck, build, resource guards, & DOCX corpus verification cover changed
surfaces. Installed/native gates remain explicit; deferred measurement/capability work remains deferred.

Recorded implementation evidence:

```text
frontend tests: 224 files / 1749 tests pass
typecheck: pass
production build: pass
Biome lint: pass with existing warnings
regression/font/format-module guards: pass
DOCX fidelity: 24/24 fixtures pass at 1.000 parsed + roundtrip
functional browser QA: pass (Markdown/TXT/HTML/Image routes + Markdown whole-table surface)
HTML browser QA: pass (toolbar/overlay geometry, live heading, source isolation, Cancel/Done,
                      structure, links, images)
production dependency audit: no known vulnerabilities
```

An implementing agent should **not re-audit the entire repository before starting every ticket**. It should:

1. verify the current remote SHA;
2. verify that the cited code has not materially changed;
3. execute the bounded gap tickets in the priority order below;
4. update this document when a gap is actually closed.

---

# 1. Authority hierarchy

Use this order when sources disagree:

```text
1. Current user-visible product requirement / installed behavior
2. This reconciliation document
3. Format architecture documents
4. Current code and committed tests
5. Commit reports
```

Architecture documents remain authoritative for intended boundaries, but their “current status” statements may be stale.

A passing unit test is not proof that the installed product behavior is correct.

A known-failure ledger is evidence of a product gap, not evidence that the gap is closed.

---

# 2. Status vocabulary

| Status | Meaning |
|---|---|
| **PASS** | Code matches the plan and meaningful automated evidence exists. |
| **PASS / NATIVE GATE** | Architecture and automated evidence are good; installed cross-platform verification remains. |
| **PARTIAL** | Important parts exist, but the documented final shape or acceptance is incomplete. |
| **FAIL** | Current code demonstrably violates the documented or observed product requirement. |
| **RISK — VERIFY** | Code inspection exposes a plausible defect not covered by current tests; add a targeted test before changing architecture. |
| **STALE DOC** | Current documentation materially misdescribes current code or overstates completion. |
| **DEFERRED** | Intentionally requirement- or measurement-gated. Do not implement automatically. |
| **NO PLAN** | Code exists but the architecture pack has no dedicated final-shape contract for it. |

---

# 3. Executive status matrix

| Area | Status | Main gap |
|---|---|---|
| Shared lazy-loading/module isolation | **PASS** | Preserve guards; no broad rewrite. |
| Shared resource census/mount policy | **PASS** | MDX/Web iframes and CodeMirror source ownership are counted, released, and costed. |
| Shared toolbar primitives | **PASS** | Current interaction hardening is valid. |
| Architecture README/status truth | **PASS** | Reading order, supersession rule, PDF state, MDX, and Web final shapes are reconciled. |
| Markdown core/source fidelity | **PASS / NATIVE GATE** | Native/browser interaction remains the final proof. |
| Markdown cold first paint | **PASS** | Fallback and resolved geometry use one width contract. |
| Markdown direct table editing | **PASS / NATIVE GATE** | Existing cell path retained; focused/browser evidence passes. |
| Markdown whole-table block editing | **PASS** | Ordinary tables expose contained opaque grid editor with zero/one-write Cancel/Done. |
| Markdown toolbar state | **PASS** | Heading and mark active states are surfaced. |
| HTML source/mutation architecture | **PASS / NATIVE GATE** | Current narrow source surgery is the accepted baseline. |
| HTML live H1→H2 state | **PASS** | Draft heading, typography, selection, and toolbar update before Done. |
| HTML toolbar hierarchy | **PASS** | Rich controls live in a separate authoring row; overlay follows iframe layout shifts. |
| HTML Properties | **PASS** | Existing/arbitrary attributes support exact add/edit/remove operations. |
| HTML revision ownership | **PASS** | Page buffers use monotonic revisions with stale-operation guards. |
| DOCX engine boundary | **PASS** | Keep the specialist vendored engine for now. |
| DOCX fidelity | **PASS / NATIVE GATE** | Recursive evidence extraction now reflects preserved nested/insertion model text; 24 fixtures score 1.000. |
| DOCX native/render acceptance | **PARTIAL** | Headless parse/serialize gate does not prove page paint or external-app fidelity. |
| DOCX dirty hibernation | **DEFERRED** | Measurement-gated; do not build speculatively. |
| TXT architecture/isolation | **PASS** | Plain TXT no longer statically reaches Markdown/HTML engines. |
| TXT large-file hot path | **DEFERRED** | Full-string materialization remains; benchmark before range-store work. |
| TXT resource attribution | **PASS** | TXT, HTML, Markdown, and MDX source editors carry exact owning paths. |
| Image architecture/evictability | **PASS** | External recipe/undo state and lazy tools are correct. |
| Image sibling paging restore | **PASS** | Decode swap retains stored edit/history; A→B→A regression passes. |
| Image resource measurements | **DEFERRED** | Fabric/decoded-image lifetime tuning requires evidence. |
| PDF viewer/resource architecture | **PASS / PARTIAL** | Viewer, virtualization, canvas census, and transport harness exist. |
| PDF transport decision | **PASS / NATIVE GATE** | macOS uses measured custom range; Windows keeps safe buffer default pending WebView2 corpus. |
| PDF editing | **DEFERRED** | Annotation/form spike and capability matrix remain future work. |
| MDX architecture documentation | **PASS** | `11-MDX-FINAL-SHAPE.md` owns canonical/security/lifetime shape. |
| MDX/Web resource accounting | **PASS** | Both iframe runtimes are counted, released, intrinsically heavy, and stress-tested. |
| MDX toolbar surface | **PASS** | Empty toolbar row is removed; real find UI remains. |
| Web/live preview | **PASS / NATIVE GATE** | `12-WEB-LIVE-PREVIEW-FINAL-SHAPE.md` plus lifecycle/blocked-origin tests define behavior. |

---

# 4. Accepted baseline — do not redo

The following work is accepted and should not be reopened without a concrete failing case.

## 4.1 Shared module isolation

Keep:

```text
DocumentRouter React.lazy boundaries
Vite format chunks
scripts/check-format-module-graph.mjs
zero-baseline TXT isolation rule
cold-shell engine exclusions
image first-open Fabric/crop exclusions
DOCX first-open optional-agent exclusion
```

Current graph guard correctly walks the real Rollup static module graph, including first-party `src/` modules.

Do not replace it with chunk-name checks.

## 4.2 Shared toolbar primitives

Keep:

```text
TBtn
Group
Sep
Dropdown
Item
ColorGrid
```

Accepted behavior:

```text
pointer down preserves editor selection
pointer follow-up click does not double-fire
keyboard/native detail-0 click works
stable ariaLabel separate from contextual title
disabled state blocks activation
dropdown/item keyboard activation works
```

Do not create a second toolbar framework.

## 4.3 Shared BlockDraft lifecycle

Keep:

```text
src/app/BlockDraftContext.tsx
src/app/blockDrafts.ts
```

Do not create format-specific duplicate draft registries.

## 4.4 Format correctness engines

Keep:

```text
MarkdownDocumentCore + Markdown source map/projection
HTML mutation engine/planners/source-backed safe targets
EigenPal for DOCX
CodeMirror for TXT/source surfaces
NativeImageEdit recipe for images
pdf.js for current PDF viewing
sandboxed iframe model for MDX
browser iframe model for Web
```

---

# 5. Shared architecture gaps

## SHARED-1 — architecture status documentation is stale

**Status:** PASS
**Severity:** High process risk

**Resolution:** `00-README.md` now leads with `10`, routes rich editing through `09`, includes MDX/Web final-shape documents, & marks `01`–`08` status prose as historical. PDF transport text is reconciled.

`docs/format-architecture/00-README.md` still presents implementation status against remote `24665234`.

Current audited `main` is:

```text
eb11e3a596408965a8f86681980f78e4e0c5fd2f
```

The README also still describes PDF loading as unresolved/full-fetch, while current code defaults normal product loads to `custom-range`.

### Required correction

Update the architecture reading order to include:

```text
09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md
10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md
```

Replace the old implementation-status table with the current matrix from this document.

Do not rewrite historical architecture rationale.

---

## SHARED-2 — MDX and Web violate the resource-census declaration rule

**Status:** PASS
**Severity:** High resource correctness

**Resolution:** `mdx`/`web` formats, `mdx-iframe`/`web-iframe` heavy resources, exact ownership, intrinsic-heavy costing, release behavior, blocked-origin zero-resource behavior, & mixed 10-tab plateau coverage are implemented.

`src/app/resourceCensus.ts` says every heavyweight runtime should deliberately declare itself.

Current `ResourceKind` includes:

```text
html-iframe
docx-editor
pdf-document
pdf-worker
image-viewer
...
```

but does **not** include:

```text
mdx-iframe
web-iframe
```

Current `DocumentFormat` includes:

```text
txt
md
html
docx
pdf
image
unknown
```

but omits:

```text
mdx
web
```

Current `App.tsx` explicitly omits MDX and Web from `formatByPath`, with the comment that neither is intrinsically heavy.

That comment is wrong:

```text
MdxPreviewFrame
→ sandboxed iframe + compiler/runtime state

LivePreviewPane
→ live cross-origin iframe/site runtime
```

Both are heavyweight resident surfaces.

### Consequences

A shelled MDX/Web document can lose its intrinsic-heavy cost after unmount.

The global census undercounts live iframe resources.

Stress measurements can report a false plateau.

### Required fix

Add explicit format/resource ownership:

```text
DocumentFormat:
  mdx
  web

ResourceKind:
  mdx-iframe
  web-iframe
```

or one justified generic iframe kind with accurate format attribution.

Acquire/release in:

```text
MdxPreviewFrame
LivePreviewPane / LiveUrlPreview
```

Add both to intrinsic-heavy format costing.

Tests:

```text
mount/unmount census
clean background eviction weighting
shelled intrinsic cost survives release
10-tab MDX/Web stress plateau
```

Do not merge MDX/Web rendering engines.

Suggested commit:

```text
fix(resources): account for MDX and web iframe runtimes
```

---

## SHARED-3 — CodeMirror resource ownership is incomplete for non-Markdown surfaces

**Status:** PASS
**Severity:** Low–medium observability

**Resolution:** `documentPath` now reaches every CodeMirror source surface; focused tests prove exact TXT/HTML attribution & release.

`useCodeMirrorSourceEditor.ts` registers:

```ts
documentPath: args.markdownCore?.state.documentId
```

For plain TXT and HTML source, `markdownCore` is absent, so the CodeMirror resource has no owning document path.

The census documentation says missing `documentPath` is for app-level singletons. A TXT/HTML editor is not an app-level singleton.

### Impact

Per-format totals work.

Per-document resource ownership and leak diagnostics are incomplete.

Mount policy is not currently endangered because CodeMirror is light, but the observability contract is not fully met.

### Required fix

Thread the owning document/page path into `useCodeMirrorSourceEditor`.

Do not add a new editor state model.

---

## SHARED-4 — installed multi-format resource matrix remains the final proof

**Status:** PASS / NATIVE GATE

Automated census and benchmark infrastructure now exists.

Still require final installed runs for:

```text
cold shell
first open each format
A→B→A
10-tab mixed workload
50-tab stress
close/reopen
dirty image eviction
dirty DOCX pinned behavior
MDX/Web after SHARED-2
```

Do not invent hard MB thresholds before collecting representative platform baselines.

---

# 6. Markdown — code versus plan

## Accepted Markdown baseline

**Status:** PASS / NATIVE GATE

Keep:

```text
MarkdownDocumentCore canonical source
MDAST/unified parse
PM rich projection
bounded source patches
one persistent PM rich surface
lazy CodeMirror source
protected/raw block routing
semantic GFM PM tables
top toolbar using shared primitives
table command authority in markdownTableCommands.ts
StrictMode core lifecycle fix
```

---

## MD-1 — cold first-paint width jump

**Status:** PASS
**Severity:** P0 product UX

**Resolution:** cold fallback & resolved Markdown geometry now share one width contract; focused fallback tests pass.

Current fallback:

```text
DocumentRouter.MarkdownTextFallback
max-w-[72ch]
```

Resolved editor:

```css
.vr-pm-markdown-doc
width: 100%
max-width: 96rem
```

This directly causes the reported narrow-then-wide jump.

### Required fix

Use one shared Markdown document-geometry contract for fallback and resolved editor.

Keep lazy first paint.

Do not make the final editor permanently narrow.

Acceptance:

```text
fallback/resolved left delta <= 1 CSS px
fallback/resolved width delta <= 1 CSS px
installed cold launch shows no visible jump
```

See companion document §4.

---

## MD-2 — ordinary supported table cannot enter the existing whole-table editor

**Status:** PASS
**Severity:** P0 product UX

**Resolution:** cell/frame context exposes `Edit whole table`; contained opaque grid editing uses exact table source range. Cancel writes zero times; Done writes once.

Current code has both:

```text
semantic PM table nodes with direct cell editing
existing MarkdownTableEditor grid/draft editor
```

But `MarkdownTableEditor` is routed only through protected-block editing.

Ordinary supported GFM tables are PM table nodes, not protected blocks.

Current ordinary table toolbar provides:

```text
Table 5×2   # inert label
Row
Column
Align
Source
More → Delete table
```

The documented final shape requires:

```text
More → Edit whole table
```

and the user expects the same contained block-edit pattern already used for code blocks.

### Required fix

Create a route from an ordinary selected table’s exact source range into the existing `MarkdownTableEditor`.

No second table model.

Primary action:

```text
Table 5×2 / Edit table
→ contained grid editor at table location
```

Move exact-range source reveal under `More`, or remove it if it is not exact-range.

See companion document §5.

---

## MD-3 — direct table-cell editing is implemented but not product-closed

**Status:** PASS / NATIVE GATE
**Severity:** High acceptance

Focused/browser evidence retains direct PM cell editing. Installed native interaction remains part of cross-format native gate.

Current table plugin intentionally returns control to ProseMirror for cell clicks:

```text
cell click → normal caret/tableEditing behavior
frame click → NodeSelection(table)
```

That matches the plan.

But `03-MARKDOWN-FINAL-SHAPE.md` still leaves M4 browser verification open.

### Required acceptance

Installed fixture:

```text
click cell
type
undo/redo
Tab/Shift-Tab
frame selection
row/column command
source bounded to table
```

If direct cell typing fails in the installed app, treat it as a P0 bug against current architecture.

---

## MD-4 — formatting and heading active state is not surfaced

**Status:** PASS
**Severity:** Medium UX

Heading & inline-mark controls now expose current active state.

The Markdown final-shape document requires active formatting state.

Current `MarkdownWorkspacePanel` passes disabled reasons to H1/H2/H3/B/I/S/code controls but does not pass `active` state for the current PM selection.

### Result

The toolbar can execute commands but does not reliably tell the user:

```text
current paragraph is H2
selection is bold
selection is italic
selection is code
```

### Required fix

Publish a minimal selection-derived Markdown toolbar state from `MarkdownEditor`.

Do not mirror the entire PM state.

The current H1/H2/H3 control shape is acceptable if that is the chosen product design; update the document rather than forcing a heading dropdown solely for symmetry.

---

## MD-5 — table source action hierarchy is wrong

**Status:** PASS

`Edit whole table` is primary; Source moved under secondary More actions.

`Source` is currently a primary contextual table button.

The application already has a global source toggle.

The useful table-specific capability is:

```text
Open exact table source
```

That is an advanced action and belongs under `More`.

Do not use source mode as the whole-table editor.

---

## MD-6 — protected-editor shell convergence remains intentionally opportunistic

**Status:** DEFERRED

Protected code/math/Mermaid/table/raw editors retain format-local UI.

The architecture says converge generic draft/session chrome when those editors are touched.

Do not refactor all protected editors merely for symmetry.

---

## MD-7 — localized syntax fidelity gaps remain requirement-gated

**Status:** DEFERRED

Examples:

```text
_em_ may canonicalize to *changed*
setext heading remains protected/raw
```

Do not create a universal syntax registry.

Fix only concrete product-priority cases with narrow metadata.

---

# 7. HTML — code versus plan

## Accepted HTML baseline

**Status:** PASS / NATIVE GATE

Keep:

```text
canonical original source
safe source-backed target resolution
one transient block PM editor
BlockDraft lifecycle
HtmlMutationPlan / commitHtmlMutation
planner-backed structural operations
narrow inline source-preservation work
modeless overlay
shared toolbar primitives
properties/applicability/fidelity automated corpus
site-root resource fixes
painted-preview evidence
```

---

## HTML-1 — block-type changes do not update live session state

**Status:** PASS
**Severity:** P0 product correctness/UX

**Resolution:** one ProseMirror transaction updates node markup while retaining selection; live typography & toolbar update before Done while canonical HTML stays untouched.

Current flow:

```text
toolbar H1 → H2
→ targetTagRef = h2
→ blockDrafts.update(targetTag=h2)
→ no reactive HtmlDocument subscription
→ toolbar remains H1
→ transient editor remains visually H1
→ Done commits H2
→ preview rebuild finally shows H2
```

Canonical source staying unchanged until Done is correct.

The local editor staying visually stale is not.

### Required fix

Before Done:

```text
toolbar says H2
transient PM block is H2
visible typography reflects H2
selection/caret remains logically stable
canonical source remains H1
```

Cancel restores H1.

Done commits once.

See companion document §6.

---

## HTML-2 — authoring toolbar is inside browser/address chrome

**Status:** PASS
**Severity:** P0 product hierarchy

**Resolution:** rich controls render in a dedicated authoring row below preview chrome. Interactive overlay geometry reprojects after parent iframe layout shifts.

Current composition:

```tsx
<PreviewChrome richEdit={<HtmlRichEditToolbar />} />
```

`PreviewChrome` renders rich-edit controls between the address bar and viewport/source controls.

This creates:

```text
browser URL row + editing toolbar in one strip
```

The documented product model is:

```text
browser/view chrome row
separate Markdown-style authoring row while editing
page
```

### Required fix

Remove authoring controls from `PreviewChrome`.

`HtmlDocument` owns a distinct conditional authoring row immediately below PreviewChrome.

Keep shared primitives and existing command authorities.

See companion document §7.

---

## HTML-3 — Properties is only a one-attribute editor

**Status:** PASS
**Severity:** Medium product completeness

Properties lists authored attributes & supports exact add/edit/remove operations, including exact image targets.

Documented Properties shape includes:

```text
Element
existing attributes
add arbitrary attribute
edit values
remove attributes
advanced source
```

Current implementation provides:

```text
Name
Value
Apply
Cancel
```

It neither enumerates current attributes nor manages multiple existing attributes.

### Required fix

Build an HTML-local Properties panel that:

```text
shows target element
lists authored attributes
edits one or more values
adds arbitrary attribute
removes attribute
routes every mutation through existing planner/commit engine
offers exact target source as advanced action
```

Do not create an attribute engine.

Do not normalize untouched attributes.

---

## HTML-4 — Edit source is a duplicate generic drawer action, not target-aware

**Status:** PASS
**Severity:** Medium UX

Edit Source now reveals the exact selected source-backed target.

Current `editRichSource`:

```text
discard active draft
open source drawer
```

It does not select/reveal the active safe target’s exact range.

That makes `More → Edit source` largely duplicate the global Source toggle.

### Required decision

Either:

```text
make it exact-target source reveal
```

or:

```text
remove it from the contextual toolbar
```

Do not keep two indistinguishable source actions.

---

## HTML-5 — page-buffer monotonic revision token is not implemented

**Status:** PASS
**Severity:** Medium correctness architecture

Page buffers now own monotonic revisions; stale subpage operations are rejected.

The final HTML plan calls for:

```ts
HtmlPageBuffer {
  source
  revision: number
}
```

Current `HtmlPageBuffer` contains:

```text
original
edited
encoding
fingerprint
```

and mutation planning uses `sourceChecksum(current)` as expected revision identity.

Exact expected slices and containment checks reduce practical risk, but the documented monotonic page-buffer revision owner does not exist.

### Required resolution

Choose one and document it explicitly:

1. implement a monotonic revision token owned by `HtmlPageBuffer`; or
2. formally amend the architecture to accept checksum + expected slices as the final hard identity.

Do not leave code and final architecture disagreeing indefinitely.

---

## HTML-6 — final installed product acceptance remains open

**Status:** PASS / NATIVE GATE

Automated fidelity and hidden-browser coverage are valuable.

Still require installed verification for:

```text
double-click entry
live H1/H2 state
toolbar hierarchy
selection preservation
Done/Cancel/Escape
prompt Escape first refusal
outside click no commit
source drawer conflict
one PM instance
iframe does not reload from toolbar state
site-root resources still resolve
```

---

# 8. DOCX — code versus plan

## DOCX-1 — specialist engine and host boundary

**Status:** PASS

Current code matches the selected architecture:

```text
ViewRight toolbar/find/print/open/save/lifecycle
EigenPal OOXML/layout/editor semantics
```

Keep vendored `1.0.2` for now.

Do not migrate merely because upstream is newer.

Current upstream checkpoint in the doc (`@docx-editor.dev` 2.5.0) remains a future seam evaluation, not an automatic ticket.

---

## DOCX-2 — nested table text loss is a real known product gap

**Status:** PASS / NATIVE GATE
**Severity:** High fidelity

**Resolution:** vendored parser/model already preserved nested table text. Fidelity evidence extraction was shallow; recursive extraction now includes nested tables. Fixture `08-tables-nested` scores 1.000.

Current known-failure ledger:

```text
08-tables-nested
scoreParsed: 0.756
scoreRoundTrip: 0.756
```

The note says inner nested-table text is dropped by the vendored parser.

The automated gate remains green because this failure is pinned.

That does not make nested-table support complete.

### Required action

Upstream/vendor-core investigation.

Do not patch OOXML semantics in ViewRight UI code.

Acceptance:

```text
nested table inner text survives parse
survives editor model
survives save/reopen
renders visibly
```

---

## DOCX-3 — tracked insertion text loss is a real known product gap

**Status:** PASS / NATIVE GATE
**Severity:** High fidelity

**Resolution:** fidelity evidence extraction now includes insertions, hyperlinks, and move-to content while excluding deletions/move-from. Fixture `13-tracked-changes-insert` scores 1.000.

Current ledger:

```text
13-tracked-changes-insert
scoreParsed: 0.586
scoreRoundTrip: 0.586
```

Text inside `<w:ins>` is dropped.

Tracked deletion fixture passes, so behavior is asymmetrical.

### Required action

Upstream/vendor-core investigation or explicit unsupported-feature policy.

Do not silently claim tracked-changes support while inserted text is lost.

---

## DOCX-4 — optional real dogfood file retains character drift

**Status:** PARTIAL / KNOWN FAILURE

Current ledger:

```text
00-real-wechat-docx-copy
score: 0.981
```

It is not blank, but text differs.

Because the fixture is optional/local-only, many environments will not exercise it.

### Required action

Retain it as a mandatory release-machine fixture if the file is legally/operationally available.

Do not let optional absence become the only evidence for a formerly real user file.

---

## DOCX-5 — headless fidelity gate does not prove rendering

**Status:** PARTIAL
**Severity:** High acceptance

`check-docx-fidelity.mjs` explicitly tests parse → model → serialize → text re-extraction.

It explicitly does **not** render pixels/page layout.

Therefore it cannot prove:

```text
page renderer is not blank
pagination is stable
headers/footers appear
images appear
print matches
caret/selection works
```

### Required native corpus

Run representative files through installed ViewRight and external readers:

```text
no-op open/save
edit/save/reopen
Word
LibreOffice
nested lists
tables
page/section breaks
headers/footers
images
links
TOC
mixed fonts
tracked changes
comments
CJK
```

Record actual expected/actual results.

---

## DOCX-6 — dirty DOCX hibernation remains measurement-gated

**Status:** DEFERRED

Dirty authoritative state still lives in EigenPal.

Do not cold-unmount dirty DOCX without a proven checkpoint.

Do not build checkpoint hibernation until native 5–10 dirty-DOCX measurements show material need.

---

## DOCX-7 — 2.x migration remains gated

**Status:** DEFERRED

Before migration:

```text
pin exact stable release
verify OSS package licenses
map public facade
prove ViewRight toolbar/find/outline/save/print seams
prove one PM version
run fidelity/native/resource acceptance
```

A newer version number is not sufficient.

---

# 9. TXT — code versus plan

## TXT-1 — plain editor and module isolation

**Status:** PASS

Current code:

```text
one CodeMirror
mount-once EditorView
Compartment reconfiguration
dynamic Markdown/HTML extensions
dynamic Markdown smart paste
TXT graph rule with empty baseline
destroy on unmount
```

This matches the plan.

---

## TXT-2 — full-string materialization remains a measured performance question

**Status:** DEFERRED / MEASURE

Current update path still does:

```ts
const next = update.state.doc.toString();
```

for every document change.

Markdown core then uses incremental change ranges.

Plain TXT sends the full string to the app callback.

Do not build a TXT core solely for symmetry.

### Gate

Benchmark representative large TXT files.

Only add range-based app edit updates if CPU/GC/input latency is materially poor.

---

## TXT-3 — CodeMirror census entry lacks document ownership

**Status:** PASS

Covered & closed under SHARED-3.

---

## TXT-4 — native encoding/remount acceptance

**Status:** PASS / NATIVE GATE

Verify:

```text
non-UTF-8 open
lossy warning
representable save preserves encoding
unrepresentable character fallback behavior
dirty shell/remount restores text/selection/scroll
```

Do not change encoding policy without a failing case.

---

# 10. Image — code versus plan

## IMAGE-1 — non-destructive resource-first architecture

**Status:** PASS

Current code matches the plan:

```text
NativeImageEdit recipe
external undo/redo snapshot
dirty state externalized
viewer can cold-unmount
Fabric/crop nested-lazy
Canvas2D export on demand
decoded image census
recipe-based undo
folder-keyed viewer
```

Keep it.

---

## IMAGE-2 — same-folder paging may overwrite a previously stored sibling edit

**Status:** PASS
**Severity:** Potentially high data loss

**Resolution:** decode swaps retain an existing sibling edit plus undo/redo history. A→B→A regression coverage confirms restored state is not overwritten.

Current same-folder viewer remains mounted while `doc.path` changes.

On path change:

```text
effect hydrates edit/undo/redo from imageEditStore(newPath)
```

But when the new source finishes decoding:

```text
useDecodedImageSwap
→ onDecodedSwap
→ resetForDecodedImage
→ sets initial edit
→ writes initial snapshot for doc.path
```

`resetForDecodedImage` does not check whether the new sibling already has a stored edit snapshot.

### Suspected failure sequence

```text
edit image A
page to image B
edit B
page to A
path effect restores A snapshot
decode callback runs
resetForDecodedImage overwrites A snapshot with blank initial edit
```

Existing evictability tests prove unmount/remount of the same path.

They do not prove A→B→A same-mounted-instance paging preservation.

### Required action

First add a targeted integration test.

If confirmed, make decoded swap initialize pixel dimensions/view state without replacing an existing stored recipe/history.

Do not abandon folder-keyed seamless paging.

Suggested ticket:

```text
test(image): preserve edits across sibling paging
fix(image): retain sibling edit snapshot after decode swap
```

---

## IMAGE-3 — Fabric and decoded-image lifetime tuning remains measured

**Status:** DEFERRED / MEASURE

Run native resource scenarios.

Only narrow Fabric lifetime or add native export work if measurements show material cost or capability need.

---

## IMAGE-4 — large export and print acceptance

**Status:** PASS / NATIVE GATE

Verify:

```text
very large image near pixel cap
crop + rotate + text + filters
save
print
memory released after export
no persistent export canvas
```

---

# 11. PDF — code versus plan

## PDF-1 — viewer/virtualization/resource instrumentation

**Status:** PASS

Current code has:

```text
pdf.js worker/document
page virtualization
thumbnail windowing
off-screen cleanup
costly-page bounded keep-alive
text layer
annotation/link layer
outline/find/password
page-canvas resource census with estimated bytes
native transport benchmark harness
```

Keep it.

---

## PDF-2 — documentation incorrectly describes the current loader

**Status:** PASS
**Severity:** High process risk

**Resolution:** PDF architecture & pack status now describe `buffer`, `url-native`, and `custom-range` paths plus platform defaults.

`08-PDF-FINAL-SHAPE-AND-EDITING-PATH.md` still says current loading is:

```text
fetch full file
→ arrayBuffer
→ getDocument({data})
```

Current code now routes through:

```text
preparePdfLoading()
buffer / url-native / custom-range
```

Normal non-benchmark loads return:

```text
custom-range
```

Update the PDF document and architecture README.

---

## PDF-3 — custom-range was made the universal product default before the documented Windows gate

**Status:** PASS / NATIVE GATE
**Severity:** High

**Resolution:** normal macOS/non-Windows loads retain measured `custom-range`; Windows/WebView2 defaults to prior safe `buffer` mode until its native corpus is recorded. Benchmark overrides remain available.

The architecture gate says:

```text
verify WKWebView
verify WebView2
ship measured winner
```

Current code comment says:

```text
Mac WKWebView corpus selected custom range
Windows confirmation may still override
```

but `getPdfBenchLoadMode()` returns `custom-range` for all normal product loads, including Windows.

### Required action

One of:

```text
A. run and record the Windows/WebView2 corpus, then keep or revise the default
```

or, until that exists:

```text
B. choose default per platform:
   macOS → custom-range
   Windows → prior safe mode
```

Do not claim the cross-platform transport decision is closed from Mac evidence alone.

---

## PDF-4 — costly-page keep-alive is count-bounded, not byte-budgeted

**Status:** DEFERRED / MEASURE

Canvas byte estimates are now recorded.

The keep-alive policy remains:

```text
MAX_KEPT_COSTLY = 4
```

The plan proposes count + byte budgeting if measured necessary.

Do not change it without representative large-page data.

---

## PDF-5 — PDF editing remains intentionally unimplemented

**Status:** DEFERRED

Current page annotation editor state remains disabled.

Future sequence:

```text
PDF.js annotation/form/editor-layer spike
saveDocument
external-reader validation
page-operation capability matrix
PDFium only for proven required gaps
```

Do not describe PDF.js annotations as arbitrary existing page-content editing.

---

# 12. MDX — code versus plan

## MDX-1 — no dedicated final-shape architecture document

**Status:** PASS
**Severity:** Medium governance

**Resolution:** `11-MDX-FINAL-SHAPE.md` defines canonical source, sandbox, imports, preview lifecycle, resource ownership, & acceptance.

MDX is implemented but has no dedicated:

```text
09/10-style final shape
canonical ownership
security boundary
resource lifetime
source/preview behavior
acceptance matrix
```

The shared pack mentions MDX only indirectly.

### Current accepted code shape

```text
source text canonical
CodeMirror Markdown source drawer
sandboxed iframe preview
compile outside iframe
opaque origin (no allow-same-origin)
contained imports/grants
postMessage find/links/print/errors
preview remains mounted across source toggle
```

Create a concise MDX final-shape document before expanding capabilities.

Do not merge MDX into Markdown’s PM editor.

---

## MDX-2 — iframe resource is not in the census

**Status:** PASS

Covered & closed by SHARED-2.

---

## MDX-3 — empty toolbar row

**Status:** PASS

Empty toolbar semantics & spacing are removed; genuine find UI remains conditional.

`MdxSplitPane` renders:

```text
role="toolbar"
aria-label="MDX tools"
min-height row
```

with no actual controls.

This consumes chrome space while exposing an empty toolbar semantics.

### Required fix

Either:

```text
remove the empty toolbar row
```

or populate only genuine MDX preview controls already justified by product need.

Do not add controls merely to justify the row.

---

## MDX-4 — installed sandbox/import/print acceptance

**Status:** PASS / NATIVE GATE

Verify:

```text
no same-origin privilege
local contained imports
escaped-root rejection
remote/bare import rejection
runtime errors
find
links
print
grant cleanup on tab close
resource release
```

---

# 13. Web/live preview — code versus plan

## WEB-1 — no dedicated final-shape document

**Status:** PASS

`12-WEB-LIVE-PREVIEW-FINAL-SHAPE.md` defines session ownership, security boundary, lifecycle, resource policy, reload, & acceptance.

Current behavior:

```text
session-only URL tab
PreviewChrome
reload
viewport frames
DevTools
cross-origin sandbox with scripts/same-origin/forms/popups
self-origin block
```

Create a concise final-shape/security/resource contract.

Do not conflate Web URL preview with local HTML document editing.

---

## WEB-2 — live iframe is not in resource census or intrinsic-heavy costing

**Status:** PASS

Covered & closed by SHARED-2.

A live website iframe can hold far more memory/CPU than ordinary TXT/Markdown.

It must not be treated as ordinary-cost merely because no census resource exists.

---

## WEB-3 — active/inactive runtime behavior needs explicit acceptance

**Status:** PASS / NATIVE GATE

Final-shape policy plus lifecycle, blocked-origin, release, & mount-policy tests define automated behavior; installed timer/audio/network acceptance remains native-gated.

The viewer remains mounted according to tab policy.

Define and verify:

```text
whether inactive web pages continue timers/audio/network
whether cold-shell unmount is preferred after previous-pane warmth
whether session state loss on remount is acceptable
resource release on close
reload semantics
```

This is a product/lifetime decision, not a generic optimization.

---

# 14. Prioritized execution plan

P0/P1 implementation work is complete. Remaining entries are native acceptance or intentionally deferred measurement/capability work.

## P0 — COMPLETE

### P0-1 Markdown first-paint geometry

**Complete.**

```text
fix(markdown): preserve first-paint document geometry
```

### P0-2 Markdown whole-table editor path

**Complete.**

```text
feat(markdown): expose whole-table block editing
test(markdown): lock table editing product contracts
```

### P0-3 HTML live block-type state

**Complete.**

```text
fix(html): reflect block type changes in the live edit session
```

### P0-4 HTML authoring-toolbar hierarchy

**Complete.**

```text
refactor(html): separate authoring toolbar from preview chrome
```

### P0-5 Image sibling paging snapshot test

**Complete; risk confirmed & fixed.**

```text
test(image): preserve edits across sibling paging
```

Fix only if the test confirms the source-inspection risk.

### P0-6 PDF Windows transport safety

**Code-safe:** Windows defaults to buffer. **Native gate remains:** record WebView2 corpus before selecting another Windows default.

```text
test(pdf): complete WebView2 transport corpus
```

Until then, do not claim one cross-platform winner.

### P0-7 MDX/Web resource accounting

**Complete.**

```text
fix(resources): account for MDX and web iframe runtimes
```

---

## P1 — COMPLETE

### P1-1 Markdown active formatting state

**Complete.**

### P1-2 HTML Properties completion

**Complete.**

### P1-3 HTML exact-target Edit Source or remove duplicate action

**Complete: exact-target reveal.**

### P1-4 HTML revision-token decision

**Complete: monotonic page revisions.**

### P1-5 DOCX nested-table parser fidelity

**Complete: evidence extractor repaired; preserved model text verified.**

### P1-6 DOCX tracked-insertion fidelity/unsupported policy

**Complete: evidence extractor repaired; preserved insertion text verified.**

### P1-7 architecture docs status reconciliation

**Complete.**

---

## P2 — native acceptance and measurement

```text
cross-format installed QA matrix
DOCX page-paint and external-app corpus
TXT large-file typing benchmark
Image Fabric/decoded memory benchmark
PDF costly-canvas byte-budget decision
dirty DOCX hibernation decision
MDX/Web inactive-runtime decision
```

---

## P3 — intentionally deferred capabilities

```text
DOCX 2.x migration
PDF annotation editing
PDF structural/page operations
PDFium evaluation
Markdown setext rich editing
Markdown marker-spelling metadata
native image export engine
```

Do not start these merely because P0/P1 are complete.

---

# 15. Bounded agent dispatch rules

For each ticket:

```text
1. fetch current origin/main
2. verify the cited code still matches this audit
3. add a failing acceptance test where possible
4. implement the smallest fix
5. run targeted tests
6. run typecheck
7. run full test suite at phase gates
8. run production build
9. run format-module-graph guard
10. inspect diff for scope creep
11. commit
12. push
13. fetch remote and verify SHA
14. update this gap document
```

Do not declare completion from a local-only commit.

Do not call a known failure “supported.”

Do not turn a native acceptance requirement into a static class-name test.

---

# 16. Full definition of done by format

## Shared

```text
all heavy formats, including MDX/Web, are counted and intrinsically costed
CodeMirror resources have owning paths
architecture status reflects current main
native resource matrix recorded
```

## Markdown

```text
no first-open width shift
direct cell editing works installed
ordinary table opens contained whole-table editor
Source is secondary, not the editor
formatting/heading active state is visible
M4 installed acceptance recorded
```

## HTML

```text
H1→H2 updates live toolbar and visual editor before Done
canonical source stays unchanged until Done
authoring row is separate from browser chrome
Properties manages existing/arbitrary attributes
Edit source is exact-target or removed
revision identity decision reconciled
installed acceptance recorded
```

## DOCX

```text
nested table text no longer disappears or is explicitly unsupported
tracked inserted text no longer disappears or is explicitly unsupported
headless fidelity gate green without hiding new failures
installed page-paint corpus passes
Word/LibreOffice no-op/edit/repeated-save corpus recorded
hibernation remains deferred unless measured necessary
```

## TXT

```text
format isolation stays green
large-file typing is measured
no range-store work without evidence
encoding and shell/remount acceptance passes
```

## Image

```text
A→B→A sibling paging preserves each image’s edit/history
dirty unmount/remount remains lossless
large save/print acceptance passes
Fabric/decoded tuning only follows evidence
```

## PDF

```text
documentation matches actual transport
Windows/WebView2 transport evidence exists
platform default is evidence-backed
viewer resource/virtualization contracts remain green
editing remains clearly staged, not falsely claimed
```

## MDX

```text
dedicated final-shape document exists
iframe is counted/released
empty toolbar row is resolved
sandbox/import/find/print/grant acceptance recorded
```

## Web

```text
dedicated final-shape/security/lifetime document exists
iframe is counted/intrinsically heavy
inactive runtime policy is explicit
close/reload/resource acceptance recorded
```

---

# 17. Final conclusion

P0/P1 code gaps are closed without replacing accepted format engines or shared lifecycle boundaries.

Remaining work is limited to explicit installed/native corpora plus measurement-gated or future capability work:

```text
cross-format installed native acceptance
DOCX page-paint/external-reader corpus
Windows WebView2 PDF transport corpus
TXT/Image/PDF resource measurements where already gated
deferred DOCX/PDF/Markdown/Image capabilities
```

Do not reopen completed architecture or implementation tickets without a concrete regression.
