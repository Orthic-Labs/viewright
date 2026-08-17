# HTML Editing Architecture — source-range transactions

Status: proposal, 2026-08-18, revision 2. Not yet implemented beyond what "What exists" describes.
Owner: HTML editing surface (`src/documents/html/`).

Revision 2 corrects revision 1 against a reading of current `main`. Revision 1 claimed a schema-level
raw island did not exist (it does — `raw_html_island`), overstated the patcher's validation and the
schema's provenance, and missed that the patcher's whole-body fallback contradicts the invariant this
document introduces. Those are fixed below and the sequencing is reordered accordingly.

## The problem in one sentence

ViewRight must let a user richly edit a hand-written HTML file — headings, lists, tables, links,
images, structure — without rewriting the parts of that file the user did not touch.

Among the mature open-source editors surveyed, none was found that combines rich DOM editing with
source-range-local mutation of arbitrary pre-existing HTML. Schema-driven editors (TipTap, Lexical,
Slate, Trix, Quill) parse the document into their own model and re-serialise, dropping or normalising
what falls outside their schema. Live-DOM editors (Squire, Pell) preserve structure but operate one
step removed from the source text. ViewRight already has the missing mechanism — a parse5 source map,
smallest-patch selection, a revision-guarded splice — driven today by a text-block overlay. This
document is about generalising it, not replacing it.

## The contract

Two rules, deliberately separate.

**Hard invariant.** An edit owns a declared source mutation boundary. No source outside that boundary
may change. Ever.

**Fidelity objective.** Inside the boundary, mutate the smallest source subrange that can represent
the operation. Unrelated source within the boundary stays untouched whenever practical.

The boundary is the *maximum permitted* blast radius, not the intended one. Editing one `<h2>` inside
a 500-line `<section>` may legally have the section as its boundary; it should still patch only the
`<h2>`. Keeping these two rules distinct is what stops a future reading from concluding "the table
was the boundary, so regenerating the table was fine" — legal, but inferior.

Two further consequences:

- The fragment inside the boundary does not need to be preserved as written. The user asked to edit
  it; `<strong>` where they wrote `<b>` is an edit they made, not damage. This is what permits a
  genuinely rich editor inside the boundary.
- "The element the user clicked" and "the mutation boundary" are related but distinct. Changing a
  `<p>` to an `<h2>`: boundary = the `<p>`. Adding a column: selection = a `<td>`, boundary = the
  `<table>`. The boundary is a function of the selection *and* the operation.

## Terminology

These are **source-string offsets**, not byte offsets. parse5's `startOffset`/`endOffset` are
character indexes into the input, and the splice is JavaScript `slice`. Untouched text remains
byte-identical on save at the same encoding, but internally the unit is characters. Say "source range".

## The model

```
Original HTML source                       ← canonical truth, always
        │
        ▼
parse5 with sourceCodeLocationInfo         ← source-backed nodes carry a location;
        │                                     parser-implied nodes do not, and cannot own an edit
        ▼
Rendered preview (iframe)
        │
        ▼
selection  +  operation
        │
        ▼
resolveMutationBoundary(selection, op)     ← smallest valid boundary; never crosses a locked ancestor
        │
        ▼
extract fragment  source[start:end]
        │
        ▼
edit the fragment                          ← rich editor, structural op, or raw text
        │
        ▼
smallest feasible patch INSIDE the boundary
        │
        ▼
assert patch ⊆ boundary                    ← reject the transaction otherwise; never widen silently
        │
        ▼
splice: source[0:start] + patch + source[end:]
        │
        ▼
validate                                   ← see "Validation" — parse5 not throwing is not enough
        │
        ▼
reparse, re-render, rebuild the map        ← next edit's ranges come from reality, never a stale table
```

## What exists

Roughly 2,700 lines of this pipeline are in the tree. The table is honest about what each piece
does *today*, including where it falls short of the contract above.

| Piece | File | What it does today | Gap against the contract |
|---|---|---|---|
| Source map | `sourceMap.ts` | parse5 with location info, cached by content checksum (LRU of 8). Separates the locked shell from the editable body. Per-child, per-text-node and attribute-value ranges. Whole-document. | Locations are absent on parser-implied nodes; the map must fail closed for those. |
| Boundary resolution (primitive) | `sourceMap.ts` `resolveSafeBlockTarget` | Walks up from a clicked node to the nearest eligible ancestor. Revalidates untrusted DOM hints against current source by child-path + tag/id/class fingerprint + text containment, and rejects most stale or runtime-mutated targets. | Knows nothing about operations. Rejects `div`/`section`/`article` outright if they contain a locked descendant (`hasLockedDescendant`) — the conservative policy that keeps raw islands from being used. Matching is heuristic: duplicate identical siblings after a structural shift can still satisfy the same test and must fail closed. |
| Patcher | `htmlSourcePatch.ts` `createHtmlPatchForDoc` | Tries text-node → attribute → single top-level child, taking the smallest that fits. Optimistic concurrency via `StaleRevisionError`. | **Its final fallback replaces the whole `<body>`.** Fine when the input doc is one wrapped block (today); a direct violation of the invariant if a multi-block doc is ever fed to it. There is no boundary input and no containment assertion. |
| Post-splice validation | `htmlSourcePatch.ts` `tryApplyHtmlPatchWithRevision` | Re-parses with parse5 in a try/catch. | parse5 is an HTML5 parser: it *repairs* malformed markup rather than rejecting it, so "did not throw" does not mean "did not corrupt intended structure". |
| Fragment schema | `htmlPmParse.ts` `htmlVisualSchema` | Headings, paragraphs, lists, blockquote, code, tables, images, links, div/section/article — **and `raw_html_island`**, an atomic block with `raw`, `reason`, `sourceFrom`, `sourceTo`. | Provenance attrs exist on structural nodes but the parser mostly creates them at the default `-1`; only raw islands are populated. Text nodes and marks carry none. Boundary resolution cannot rely on PM provenance yet — it must use the external source map. |
| Raw-island projection | `htmlVisualSanitize.ts` `projectHtmlForVisual` | Converts locked subtrees (script/style/svg/form/custom elements) into `data-vr-raw-island` placeholders carrying the encoded original HTML and offsets. | Offsets are relative to the string passed in. Today that is a synthesised `wrapped(tag, inner)` fragment, so island `sourceFrom/sourceTo` are **not** document-global and need an explicit base-offset translation. |
| Raw-island serialisation | `htmlPmSerialize.ts` | `case "raw_html_island": return String(node.attrs.raw)` — emitted verbatim. | Works. |
| Raw-island editing (overlay) | `HtmlVisualRawIsland.tsx` | Textarea bound to one range; applies only if the current slice still equals what was captured. | Not wired as a NodeView; islands inside a PM doc are display-only today. |
| Block editor | `HtmlSafeBlockEditor.tsx` | Per-block overlay: Bold, Italic, Cancel, Done. Commits through the block-draft registry into the patcher. | The only surface. |

Markdown already has the full-document version of this pattern (`MarkdownProtectedBlock` as a
first-class node, incremental source reconciliation) — a useful reference for shape, not a template
for lifecycle.

## History worth knowing

A full-document HTML "Visual mode" was built (`15e917eb`) and deliberately removed for the per-block
overlay (`pending.md` §4, "Replace HTML Visual mode"); `HtmlDocument.test.tsx` guards its absence.
The documented reasons were preview ownership, revision correctness, and iframe/ProseMirror lifecycle
across many tabs — not parsing or schema limits. Two of those have since been fixed independently
(the tab MRU keep-alive; the frozen-prop buffer ownership bug). Any reintroduction must re-address the
third and replace that guard with one asserting the new contract.

## The gaps, in order

**1. Raw islands exist but the entry policy does not use them.** The schema node, the projection and
the verbatim serialisation are all built. What blocks them is `resolveSafeBlockTarget` refusing any
container with a locked descendant. That means

```html
<section>
  <p>editable</p>
  <script>protected</script>
  <p>editable</p>
</section>
```

could already be one PM fragment — `section › paragraph, raw_html_island, paragraph` — but the
resolver never lets the section in. This is a policy and wiring gap, not a missing feature. Finishing
it means: relax the exclusion so a locked descendant becomes an island rather than a veto; translate
island offsets to document-global via a base offset; prove that editing a sibling leaves the island's
`raw` unchanged; wire a NodeView if in-place raw editing is wanted.

**2. The patcher is not boundary-constrained.** `createHtmlPatchForDoc` must take an
`allowedBoundary` and an `operation`, must assert `patch ⊆ allowedBoundary`, and must **reject the
transaction** rather than fall back to the whole body when it cannot produce a contained patch. The
whole-body path must be unavailable to ordinary visual transactions. This is load-bearing: without it,
any multi-block surface silently violates the invariant.

**3. Boundary resolution does not know about operations.** `resolveMutationBoundary(selection,
operation)` needs an operation table — text edit → inner range; block-type change → outer range;
list item add/remove → the list; table row/column → the table; wrap/unwrap → lowest common ancestor —
and a locked-ancestor ceiling. Widening must be **visible**: if a cell edit regenerates the table,
that is the same breach as a whole-document round-trip, only smaller. Show it; for structural
widening, confirm it.

**4. Validation is too weak.** Replace "parse5 did not throw" with: parse with `onParseError`;
verify shell invariants; verify the declared boundary still maps to the expected structure; verify
locked regions outside the boundary are identical; commit. The rigorous comparison is *new parse
errors introduced* versus *pre-existing* — a file that was already malformed must not become
uneditable.

**5. The surface is per-block and transient.** A richer surface is a UX layer over the same
transaction. It is last, because that is where the removed Visual mode died.

## Sequencing

Each step ships alone and improves the current product even if the next never happens.

0. **Tighten the contract in code and docs.** Source ranges not byte ranges; hard invariant + fidelity
   objective; fail closed on unmappable or parser-implied nodes.
1. **Finish raw-island integration.** Relax the locked-descendant exclusion; base-offset translation;
   sibling-edit-leaves-island-raw test; NodeView if needed. Immediate benefit: the current block editor
   works on pages with scripts, SVG and custom elements, which today it refuses.
2. **Add operation-aware boundaries.** `resolveMutationBoundary(selection, operation)`, surfaced.
3. **Make the patcher boundary-constrained.** Mandatory `allowedBoundary`; containment assertion; no
   implicit whole-body fallback; stronger validation.
4. **Expand the current overlay.** Link, inline code, strikethrough (no boundary change), then block
   type, lists, table operations, images via the widened boundaries.
5. **Only then evaluate persistent editing.** A persistent *selection/boundary* surface first — the
   page stays mounted, any element opens a rich contextual editor, one boundary at a time. A
   whole-body ProseMirror surface only if it demonstrably adds UX the selection surface cannot. It may
   never be necessary, and it is the one step with a real resource cost.

## Resource posture

Steps 0–4 add nothing between edits: ProseMirror exists for one boundary for the lifetime of one
edit, exactly as today, and the parse tree it rests on is already cached and bounded. Only a
whole-body persistent doc (step 5, second option) holds a live editor per tab, and even that inherits
the MRU keep-alive bound. The transaction model is inherently lighter than a whole-document editor
because it never holds one.

## Prior art — reference, not dependency

| Project | Mine | Do not copy | Why |
|---|---|---|---|
| ContentTools / ContentEdit (MIT) | Editable regions in a real page; returns only changed regions on save; element abstractions for lists/tables/images | Bower/Grunt-era stack; regenerates each region's HTML | Closest conceptual ancestor to the boundary model |
| Gutenberg (GPL) | Block boundaries as the transaction unit | Its `<!-- wp:block -->` grammar — it owns its input format; the source map is ViewRight's substitute | Best mental model for boundary transactions |
| TipTap / ProseMirror (MIT) | The fragment engine — already in the tree | Whole-document ownership | The realistic rich engine inside the boundary |
| CKEditor 5 GHS (GPL-2.0-or-later / commercial) | Nothing to adopt | Everything | Best fidelity story in the field, but its copyleft licence is incompatible with ViewRight's proprietary embedding unless obligations are satisfied or a commercial licence is obtained; sandboxing it inside a boundary does not change that |
| Silex (AGPL / GPL-3.0 components) | Nothing to adopt | Everything | Same copyleft incompatibility |
| GrapesJS (BSD-3) | Structural UX: select, move, duplicate, wrap, resize, layer/asset panels | Component-tree-as-source-of-truth | The page-builder interaction layer, for much later |
| Squire (MIT) | Its principle that HTML is the source of truth | Adopting it | Trades source-range fidelity for DOM-level — a downgrade from what exists |

## Non-goals

- Round-tripping the whole document through any editor's model.
- Byte-preserving the fragment the user chose to edit.
- Editing the locked shell (doctype, `<html>`, `<head>`) through the visual surface.
- Silent widening. A boundary the user cannot see is a boundary the user did not agree to.

## Open questions

- Should widening to a structural boundary always confirm, or only when the widened range contains
  content the operation does not touch?
- Persistent surface: selection/boundary surface (safer, likely sufficient) versus whole-body doc?
- How the source drawer and the visual surface reconcile when both are open on the same range.
