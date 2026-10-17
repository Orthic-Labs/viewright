> Historical (2026-08-23). Current state: docs/FEATURES.md.

# ViewRight — Full Format Code-vs-Plan Gap Audit

**Status:** master status and execution authority; implementation pass complete, native gates retained — Markdown/HTML editing-interaction statuses superseded by `14-CONTINUOUS-RICH-EDITING-AMENDMENT.md`
**Superseded statuses (per 14 §0):** ordinary Markdown whole-table overlay → UX FAIL / SUPERSEDED; ordinary code protected-form editor → UX FAIL / SUPERSEDED; HTML fixed parent-window overlay placement → UX FAIL / SUPERSEDED. `14` is the detailed corrective authority for those surfaces; `15-MACOS-MARKDOWN-FILE-ASSOCIATION-CONTRACT.md` owns macOS Markdown file associations.
**Date:** 2026-08-21
**Repository:** `bogusyogi/viewright`
**Baseline remote `main`:** `eb11e3a596408965a8f86681980f78e4e0c5fd2f`
**Implementation closure:** `86ff097b92192b33d346df66473532ad3dbe6746`
**Latest verified implementation:** `bc484ed3e393e7e9483a2c0cfdc1bb4bc0ea60e8`
**Companion product-acceptance document:** `09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md`
**Native evidence ledger:** [`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md)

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

The audit baseline is `eb11e3a596408965a8f86681980f78e4e0c5fd2f`; the implementation closure is
`86ff097b92192b33d346df66473532ad3dbe6746`; latest verified implementation is `bc484ed3`.
Detailed installed/native receipts will live in [`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md).

Recorded implementation evidence:

```text
frontend tests: 225 files / 1756 tests pass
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

Native evidence is bounded and must not be widened by inference:

```text
macOS Tauri: rich-edit/native scenarios recorded; PDF outline has no fixture;
             PDF print route observed, but macOS print-dialog completion is NOT claimed
Windows/WebView2: NOT RUN
PDF Windows default: safe buffer retained pending WebView2 corpus
DOCX external reader: LibreOffice only; Word was NOT RUN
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
| **DEFERRED / MEASURE** | Intentionally requirement- or measurement-gated. Do not implement automatically. |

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
| Markdown whole-table block editing | **UX FAIL / SUPERSEDED** | The opaque grid overlay is superseded by native in-flow table editing (14-CONTINUOUS-RICH-EDITING-AMENDMENT.md §0). |
| Markdown toolbar state | **PASS** | Heading and mark active states are surfaced. |
| HTML source/mutation architecture | **PASS / NATIVE GATE** | Current narrow source surgery is the accepted baseline. |
| HTML live H1→H2 state | **PASS** | Draft heading, typography, selection, and toolbar update before Done. |
| HTML toolbar hierarchy | **UX FAIL / SUPERSEDED** | The fixed overlay UX is superseded by in-flow editing (14 §0, CE-5/CE-6 OPEN). |
| HTML Properties | **PASS** | Existing/arbitrary attributes support exact add/edit/remove operations. |
| HTML revision ownership | **PASS** | Page buffers use monotonic revisions with stale-operation guards. |
| DOCX engine boundary | **PASS** | Keep the specialist vendored engine for now. |
| DOCX fidelity | **PASS / NATIVE GATE** | Recursive evidence extraction now reflects preserved nested/insertion model text; 24 fixtures score 1.000. |
| DOCX native/render acceptance | **PASS / NATIVE GATE** | macOS render/save plus LibreOffice reopen pass; Word and Windows were NOT RUN. |
| DOCX dirty hibernation | **DEFERRED / MEASURE** | Measurement-gated; do not build speculatively. |
| TXT architecture/isolation | **PASS** | Plain TXT no longer statically reaches Markdown/HTML engines. |
| TXT large-file hot path | **DEFERRED / MEASURE** | Full-string materialization remains; benchmark before range-store work. |
| TXT resource attribution | **PASS** | TXT, HTML, Markdown, and MDX source editors carry exact owning paths. |
| Image architecture/evictability | **PASS** | External recipe/undo state and lazy tools are correct. |
| Image sibling paging restore | **PASS** | Decode swap retains stored edit/history; A→B→A regression passes. |
| Image resource measurements | **DEFERRED / MEASURE** | Fabric/decoded-image lifetime tuning requires evidence. |
| PDF viewer/resource architecture | **PASS / NATIVE GATE** | Viewer, virtualization, canvas census, transport harness, and macOS native paths pass; explicit outline/print/Windows gates remain. |
| PDF transport decision | **PASS / NATIVE GATE** | macOS uses measured custom range; Windows keeps safe buffer default pending WebView2 corpus. |
| PDF editing | **DEFERRED / MEASURE** | Annotation/form spike and capability matrix remain future work. |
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

## SHARED-1 — historical architecture-status drift (closed)

**Status:** PASS
**Severity:** High process risk

**Resolution:** `00-README.md` leads with `10`, routes rich editing through `09`, includes MDX/Web
final-shape documents, marks `01`–`08` status prose as historical, and links the native evidence
ledger. PDF transport text is reconciled.

Historical baseline audited `main` was:

```text
eb11e3a596408965a8f86681980f78e4e0c5fd2f
```

Current status and platform defaults are recorded in the matrix above and in the native evidence
ledger; do not use the older `24665234` or full-fetch wording as current status.

### Historical action (closed)

The architecture reading order now includes:

```text
09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md
10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md
```

The old implementation-status table has been replaced by the current matrix in this document.

Do not rewrite historical architecture rationale.

---

## SHARED-2 — historical MDX/Web resource-census omission (closed)

**Status:** PASS
**Severity:** High resource correctness

**Resolution:** `mdx`/`web` formats, `mdx-iframe`/`web-iframe` heavy resources, exact ownership, intrinsic-heavy costing, release behavior, blocked-origin zero-resource behavior, & mixed 10-tab plateau coverage are implemented.

At the baseline, `src/app/resourceCensus.ts` required every heavyweight runtime to declare itself.

Baseline `ResourceKind` included:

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

Baseline `DocumentFormat` included:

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

Baseline `App.tsx` omitted MDX and Web from `formatByPath`, with the comment that neither was
intrinsically heavy.

That baseline comment was wrong:

```text
MdxPreviewFrame
→ sandboxed iframe + compiler/runtime state

LivePreviewPane
→ live cross-origin iframe/site runtime
```

Both are heavyweight resident surfaces.

### Historical consequences

A shelled MDX/Web document can lose its intrinsic-heavy cost after unmount.

The global census undercounts live iframe resources.

Stress measurements can report a false plateau.

### Disposition (closed)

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

Historical suggested commit:

```text
fix(resources): account for MDX and web iframe runtimes
```

---

## SHARED-3 — historical CodeMirror ownership omission (closed)

**Status:** PASS
**Severity:** Low–medium observability

**Resolution:** `documentPath` now reaches every CodeMirror source surface; focused tests prove exact TXT/HTML attribution & release.

Baseline `useCodeMirrorSourceEditor.ts` registered:

```ts
documentPath: args.markdownCore?.state.documentId
```

At baseline, plain TXT and HTML source had no owning document path because `markdownCore` was absent.

The census documentation says missing `documentPath` is for app-level singletons. A TXT/HTML editor is not an app-level singleton.

### Historical impact

Per-format totals work.

Per-document resource ownership and leak diagnostics are incomplete.

Mount policy is not currently endangered because CodeMirror is light, but the observability contract is not fully met.

### Disposition (closed)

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

## MD-1 — historical cold first-paint width jump (closed)

**Status:** PASS
**Severity:** P0 product UX

**Resolution:** cold fallback & resolved Markdown geometry now share one width contract; focused fallback tests pass.

Baseline fallback:

```text
DocumentRouter.MarkdownTextFallback
max-w-[72ch]
```

Baseline resolved editor:

```css
.vr-pm-markdown-doc
width: 100%
max-width: 96rem
```

This baseline mismatch directly caused the reported narrow-then-wide jump.

### Disposition (closed)

Fallback and resolved editor now use one shared Markdown document-geometry contract.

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

## MD-2 — historical ordinary-table editor-entry gap (closed)

**Status:** PASS
**Severity:** P0 product UX

**Resolution:** cell/frame context exposes `Edit whole table`; double-clicking a rendered table cell or frame opens the same contained opaque grid editor using the exact table source range. Cancel writes zero times; Done writes once. Browser QA uses physical double-click input rather than invoking the toolbar action programmatically.

Baseline code had both:

```text
semantic PM table nodes with direct cell editing
existing MarkdownTableEditor grid/draft editor
```

But `MarkdownTableEditor` is routed only through protected-block editing.

Ordinary supported GFM tables are PM table nodes, not protected blocks.

Baseline ordinary table toolbar provided:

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

### Disposition (closed)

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

## MD-3 — historical direct table-cell acceptance gap (native gate retained)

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

## MD-4 — historical formatting/heading active-state gap (closed)

**Status:** PASS
**Severity:** Medium UX

Heading & inline-mark controls now expose current active state; the following describes the
baseline gap.

The Markdown final-shape document requires active formatting state.

Baseline `MarkdownWorkspacePanel` passed disabled reasons to H1/H2/H3/B/I/S/code controls but did
not pass `active` state for the current PM selection.

### Result

The toolbar can execute commands but does not reliably tell the user:

```text
current paragraph is H2
selection is bold
selection is italic
selection is code
```

### Disposition (closed)

Publish a minimal selection-derived Markdown toolbar state from `MarkdownEditor`.

Do not mirror the entire PM state.

The current H1/H2/H3 control shape is acceptable if that is the chosen product design; update the document rather than forcing a heading dropdown solely for symmetry.

---

## MD-5 — historical table-source action hierarchy gap (closed)

**Status:** PASS

`Edit whole table` is primary; Source moved under secondary More actions.

At baseline, `Source` was a primary contextual table button.

The application already has a global source toggle.

The useful table-specific capability is:

```text
Open exact table source
```

That is an advanced action and belongs under `More`.

Do not use source mode as the whole-table editor.

---

## MD-6 — protected-editor shell convergence remains intentionally opportunistic

**Status:** DEFERRED / MEASURE

Protected code/math/Mermaid/table/raw editors retain format-local UI.

The architecture says converge generic draft/session chrome when those editors are touched.

Do not refactor all protected editors merely for symmetry.

---

## MD-7 — localized syntax fidelity gaps remain requirement-gated

**Status:** DEFERRED / MEASURE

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

## HTML-1 — historical live block-type state gap (closed)

**Status:** PASS
**Severity:** P0 product correctness/UX

**Resolution:** one ProseMirror transaction updates node markup while retaining selection; live typography & toolbar update before Done while canonical HTML stays untouched.

Baseline flow:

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

### Disposition (closed)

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

## HTML-2 — historical authoring-toolbar hierarchy gap (closed)

**Status:** PASS
**Severity:** P0 product hierarchy

**Resolution:** rich controls render in a dedicated authoring row below preview chrome. Interactive overlay geometry reprojects after parent iframe layout shifts.

Baseline composition:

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

### Disposition (closed)

Remove authoring controls from `PreviewChrome`.

`HtmlDocument` owns a distinct conditional authoring row immediately below PreviewChrome.

Keep shared primitives and existing command authorities.

See companion document §7.

---

## HTML-3 — historical Properties-surface gap (closed)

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

Baseline implementation provided:

```text
Name
Value
Apply
Cancel
```

It neither enumerates current attributes nor manages multiple existing attributes.

### Disposition (closed)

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

## HTML-4 — historical target-aware source-action gap (closed)

**Status:** PASS
**Severity:** Medium UX

Edit Source now reveals the exact selected source-backed target.

Baseline `editRichSource`:

```text
discard active draft
open source drawer
```

It does not select/reveal the active safe target’s exact range.

That makes `More → Edit source` largely duplicate the global Source toggle.

### Disposition (closed)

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

## HTML-5 — historical page-buffer revision-token gap (closed)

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

Baseline `HtmlPageBuffer` contained:

```text
original
edited
encoding
fingerprint
```

and mutation planning uses `sourceChecksum(current)` as expected revision identity.

Exact expected slices and containment checks reduced practical risk, but the documented monotonic
page-buffer revision owner did not exist at baseline.

### Disposition (closed)

The selected resolution is a monotonic revision token owned by `HtmlPageBuffer`; stale operations
are rejected before commit.

Do not leave code and final architecture disagreeing indefinitely.

---

## HTML-6 — installed product acceptance (native gate retained)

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

Keep the verified matched vendored `1.9.0` package set for now. ViewRight host toolbar/find/outline
bridge patches are preserved in source, declarations, and built distribution files.

Do not migrate merely because upstream is newer.

Current upstream successor checkpoint (`@docx-editor.dev` 2.7.0) remains a future seam evaluation,
not an automatic namespace migration ticket.

---

## DOCX-2 — historical nested-table extraction finding (closed)

**Status:** PASS / NATIVE GATE
**Severity:** High fidelity

**Resolution:** vendored parser/model already preserved nested table text. Fidelity evidence extraction was shallow; recursive extraction now includes nested tables. Fixture `08-tables-nested` scores 1.000.

Historical baseline known-failure ledger (superseded by the `1077420b` evidence extractor):

```text
08-tables-nested
scoreParsed: 0.756
scoreRoundTrip: 0.756
```

The baseline note said inner nested-table text was dropped by the vendored parser. That finding was
an evidence-extraction defect, not a current parser failure: recursive extraction now preserves
the nested model text and the 24-fixture corpus scores 1.000. Keep the original ledger only as
historical context; it must not be read as current status.

### Disposition

No upstream/vendor-core patch is required for this finding. Do not patch OOXML semantics in
ViewRight UI code unless a new failing fixture appears.

Acceptance:

```text
nested table inner text survives parse
survives editor model
survives save/reopen
renders visibly
```

---

## DOCX-3 — historical tracked-insertion extraction finding (closed)

**Status:** PASS / NATIVE GATE
**Severity:** High fidelity

**Resolution:** fidelity evidence extraction now includes insertions, hyperlinks, and move-to content while excluding deletions/move-from. Fixture `13-tracked-changes-insert` scores 1.000.

Historical baseline ledger (superseded by the `1077420b` evidence extractor):

```text
13-tracked-changes-insert
scoreParsed: 0.586
scoreRoundTrip: 0.586
```

The baseline note said text inside `<w:ins>` was dropped. Recursive extraction now includes
insertions, hyperlinks, and move-to content while excluding deletions/move-from; the 24-fixture
corpus scores 1.000. Keep the baseline asymmetry as historical context only.

### Disposition

No unsupported-feature claim is warranted from the superseded ledger. Reopen only for a new
failing fixture or installed fidelity result.

---

## DOCX-4 — optional real dogfood file retains character drift

**Status:** PARTIAL

Current optional-fixture ledger:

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

Current native evidence is limited: the external-reader check used LibreOffice; Word was not run.
Installed page-paint, pagination, and external-reader acceptance remain open and are recorded in
[`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md).

### Required native corpus

Run representative files through installed ViewRight and external readers:

```text
no-op open/save
edit/save/reopen
LibreOffice (performed)
Word (not run; do not imply coverage)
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

**Status:** DEFERRED / MEASURE

Dirty authoritative state still lives in EigenPal.

Do not cold-unmount dirty DOCX without a proven checkpoint.

Do not build checkpoint hibernation until native 5–10 dirty-DOCX measurements show material need.

---

## DOCX-7 — 2.x migration remains gated

**Status:** DEFERRED / MEASURE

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

## TXT-1 — plain editor and module isolation (closed baseline finding)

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

## TXT-3 — historical CodeMirror ownership gap (closed)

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

## IMAGE-1 — non-destructive resource-first architecture (accepted baseline)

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

## IMAGE-2 — historical sibling-paging snapshot risk (closed)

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

## PDF-1 — viewer/virtualization/resource instrumentation (accepted baseline)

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

## PDF-2 — historical stale-loader finding (closed in master docs)

**Status:** PASS
**Severity:** High process risk

**Resolution:** PDF architecture & pack status now describe `buffer`, `url-native`, and `custom-range` paths plus platform defaults.

The baseline `08-PDF-FINAL-SHAPE-AND-EDITING-PATH.md` said current loading was:

```text
fetch full file
→ arrayBuffer
→ getDocument({data})
```

Current code routes through:

```text
preparePdfLoading()
buffer / url-native / custom-range
```

Normal non-benchmark loads return per platform:

```text
macOS/non-Windows → custom-range
Windows/WebView2  → buffer
```

The old full-fetch wording is historical rationale only; `10` and the native evidence ledger are
current status authority. Do not infer outline or print-dialog acceptance from transport evidence.

The architecture README and master status are now reconciled; `08` retains the historical rationale
and must not be used as current status authority.

---

## PDF-3 — Windows transport remains explicitly native-gated

**Status:** PASS / NATIVE GATE
**Severity:** High

**Resolution:** normal macOS/non-Windows loads retain measured `custom-range`; Windows/WebView2
defaults to prior safe `buffer` mode until its native corpus is recorded. Benchmark overrides remain
available. Windows/WebView2 was NOT RUN.

The architecture gate says:

```text
verify WKWebView
verify WebView2
ship measured winner
```

The superseded baseline discrepancy claimed a universal `custom-range` default. That is historical;
the latest verified implementation selects the safe Windows buffer default.

### Required action

Record the Windows/WebView2 corpus before selecting another Windows default. Do not claim the
cross-platform transport decision is closed from Mac evidence alone.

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

**Status:** DEFERRED / MEASURE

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

## MDX-1 — historical missing final-shape document (closed)

**Status:** PASS
**Severity:** Medium governance

**Resolution:** `11-MDX-FINAL-SHAPE.md` defines canonical source, sandbox, imports, preview lifecycle, resource ownership, & acceptance.

At the baseline, MDX was implemented but had no dedicated:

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

The dedicated MDX final-shape document now closes this governance gap. Do not expand capabilities
without its acceptance matrix.

Do not merge MDX into Markdown’s PM editor.

---

## MDX-2 — historical iframe-census omission (closed)

**Status:** PASS

Covered & closed by SHARED-2.

---

## MDX-3 — historical empty-toolbar row (closed)

**Status:** PASS

Empty toolbar semantics & spacing are removed; genuine find UI remains conditional.

At the baseline, `MdxSplitPane` rendered:

```text
role="toolbar"
aria-label="MDX tools"
min-height row
```

with no actual controls.

This consumes chrome space while exposing an empty toolbar semantics.

### Disposition (closed)

The selected disposition is:

```text
remove the empty toolbar row
```

Do not add controls merely to justify the row.

---

## MDX-4 — installed sandbox/import/print acceptance (native gate retained)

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

## WEB-1 — historical missing final-shape document (closed)

**Status:** PASS

`12-WEB-LIVE-PREVIEW-FINAL-SHAPE.md` defines session ownership, security boundary, lifecycle, resource policy, reload, & acceptance.

Baseline behavior:

```text
session-only URL tab
PreviewChrome
reload
viewport frames
DevTools
cross-origin sandbox with scripts/same-origin/forms/popups
self-origin block
```

The dedicated Web final-shape/security/resource contract now closes this governance gap.

Do not conflate Web URL preview with local HTML document editing.

---

## WEB-2 — historical live-iframe census omission (closed)

**Status:** PASS

Covered & closed by SHARED-2.

A live website iframe can hold far more memory/CPU than ordinary TXT/Markdown; the baseline census
omission understated that cost.

Current census and intrinsic-heavy costing prevent it from being treated as ordinary-cost.

---

## WEB-3 — active/inactive runtime behavior (native gate retained)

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
installed page-paint corpus recorded
LibreOffice no-op/edit/repeated-save corpus recorded; Word remains unrun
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
Windows/WebView2 transport evidence recorded before changing the safe buffer default
platform default is evidence-backed
viewer resource/virtualization contracts remain green
editing remains clearly staged, not falsely claimed
```

## MDX

```text
dedicated final-shape document exists
iframe is counted/released
empty toolbar row is resolved
sandbox/import/find/print/grant automated coverage recorded; installed acceptance remains gated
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
