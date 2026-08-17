# HTML Editing Architecture — source-range transactions

Status: proposal, 2026-08-18. Not yet implemented beyond what "What exists" describes.
Owner: HTML editing surface (`src/documents/html/`).

## The problem in one sentence

ViewRight must let a user richly edit a hand-written HTML file — headings, lists, tables, links,
images, structure — without ever rewriting the parts of that file the user did not touch.

Every open-source editor fails this in one of two ways. Schema-driven editors (TipTap, Lexical,
Slate, Trix, Quill) parse the whole document into their own model and re-serialise it, dropping or
normalising anything outside their schema. Live-DOM editors (Squire, Pell) preserve structure but
work one step removed from the bytes, so whitespace, comments and formatting are already gone. The
two with the best fidelity stories — CKEditor 5 General HTML Support and Silex — are GPL/AGPL and
cannot be embedded. Nothing in the ecosystem maps DOM edits back onto byte ranges of the original
source. That mechanism is the thing ViewRight already has, and this document is about generalising
it rather than replacing it.

## The core invariant

> **An edit owns a declared source mutation boundary. Inside that boundary the fragment may be
> parsed, restructured, normalised or wholly regenerated. Outside it, the source bytes must be
> byte-for-byte unchanged.**

Two consequences follow, and both are load-bearing.

First, the fragment does not need byte preservation. The user asked to edit that block; if it comes
back with `<strong>` where they wrote `<b>`, that is an edit they made, not damage. This is what
frees the design to use a genuinely rich editor inside the boundary. An earlier framing that
required the fragment itself to stay byte-preserved was over-cautious and closed that door.

Second, "the element the user clicked" and "the mutation boundary" are related but distinct.
Changing a `<p>` to an `<h2>` has boundary = the `<p>`. Adding a column to a table has
selection = a `<td>` but boundary = the whole `<table>`. The boundary is a function of the
selection *and* the operation, never the selection alone.

## The model

```
Original HTML source                       ← canonical truth, always
        │
        ▼
parse5 with sourceCodeLocationInfo         ← every node knows its byte range
        │
        ▼
Rendered preview (iframe)                  ← what the user sees and clicks
        │
        ▼
selection  +  operation
        │
        ▼
resolveMutationBoundary(selection, op)     ← the smallest source range that can own the edit
        │
        ▼
extract fragment  source[start:end]
        │
        ▼
edit the fragment                          ← rich editor, structural op, or raw text
        │
        ▼
serialise the edited fragment              ← normalisation is fine HERE
        │
        ▼
source[0:start] + fragment + source[end:]  ← the only write; everything else untouched
        │
        ▼
reparse, re-render, rebuild the map
```

The last step matters more than it looks: after every commit the source map is rebuilt from the
new source, so the next edit's byte ranges are always computed against reality, never against a
stale offset table.

## What exists (and is reusable as-is)

The transaction system is not hypothetical. Roughly 2,700 lines of it are in the tree today; they
are just driven by a text-block overlay rather than by named operations.

| Piece | File | What it already does |
|---|---|---|
| Source map | `sourceMap.ts` | parse5 with location info, cached by content checksum. Separates the locked shell (doctype/html/head) from the editable body. Per-top-level-child ranges, per-text-node ranges, attribute-value ranges. Whole-document already. |
| Boundary resolution (primitive) | `sourceMap.ts` `resolveSafeBlockTarget` | Walks from a clicked node up to the nearest eligible ancestor, refusing anything with a locked descendant. Validates by child-path + fingerprint prefix + text containment, so a stale click can never be misdirected onto the wrong block. This *is* `resolveMutationBoundary`, minus the operation input. |
| Patcher | `htmlSourcePatch.ts` `createHtmlPatchForDoc` | Given prev/next ProseMirror docs, tries text-node splice → attribute-only → single top-level child → whole body, and takes the smallest. Re-parses after splicing and refuses to commit a patch that corrupts the document. Optimistic-concurrency via `StaleRevisionError`. |
| Splice | `htmlSourcePatch.ts` `applyHtmlPatch` | `prev.slice(0,start) + text + prev.slice(end)`. This is the invariant, in one line. |
| Fragment schema | `htmlPmParse.ts` `htmlVisualSchema` | ProseMirror schema for headings, paragraphs, lists, blockquote, code, tables, images, links, div/section/article. Every node carries `sourceFrom`/`sourceTo` provenance; the doc carries a `revision`. |
| Locked-subtree projection | `htmlVisualSanitize.ts` `projectHtmlForVisual` | Identifies script/style/svg/form/custom-element subtrees and carries them forward as an escaped attribute rather than dropping them. |
| Raw island (overlay) | `HtmlVisualRawIsland.tsx` | A textarea bound to one exact source range; applies only if the current slice still equals what was captured. Its own comment says it "prepares the contract for H2 mixed documents." |
| Block editor | `HtmlSafeBlockEditor.tsx` | The current per-block overlay: Bold, Italic, Cancel, Done. Commits through the block-draft registry into the patcher above. |

Markdown already has the full-document version of this pattern: `MarkdownProtectedBlock` is a
first-class schema node for syntax the schema cannot round-trip, embedded in one continuously
editable ProseMirror doc with incremental source reconciliation.

## History worth knowing

A full-document HTML "Visual mode" was built (`15e917eb feat(html): add source-preserving visual
editing`) and then deliberately removed in favour of the per-block overlay (`pending.md` §4,
"Replace HTML Visual mode"). `HtmlDocument.test.tsx` carries a regression guard asserting its
absence. The documented reasons were not parsing or schema limits — they were preview ownership,
revision correctness, and iframe/ProseMirror resource lifecycle across many open tabs. Two of those
have since been fixed independently (the tab MRU keep-alive; the frozen-prop buffer ownership bug),
which is why the question is open again. Any reintroduction must re-address the third and must
replace that guard with one asserting the new contract, not merely delete it.

## The gaps

Three, in order of importance.

**1. There is no schema-level raw island.** The schema in `htmlPmParse.ts` has zero
`raw_island` nodes; the raw island is an out-of-band textarea. That means a fragment containing a
`<script>`, an inline `<svg>`, or a custom element cannot be a member of an editable doc — today it
disqualifies the whole block from visual editing. Markdown solved this with `MarkdownProtectedBlock`.
HTML needs the same: an atomic node holding `outerHTML` plus its source range, emitted verbatim on
serialise, uneditable in the rich surface, editable only as raw text. `projectHtmlForVisual` already
identifies the subtrees; this makes them doc members instead of overlay-only. **This is the whole
unlock** — everything below depends on it.

**2. Boundary resolution does not know about operations.** `resolveSafeBlockTarget` answers "which
block did the user click?" It cannot answer "which range must own *this operation* on that block?"
It needs an operation input and a small table: text edit → the block's inner range; block-type
change → the block's outer range; add/remove list item → the list; add/remove table row or column →
the table; wrap/unwrap → the lowest common ancestor. Two rules apply to widening. Widening must never
cross a locked ancestor. And **widening must be visible** — if the user edits one cell and the
whole table comes back regenerated, that is the same trust breach as a whole-document round-trip,
only smaller. Show the boundary; for a structural widening, confirm it.

**3. The editing surface is per-block and transient.** One `HtmlSafeBlockEditor` mounts over one
block for the lifetime of one edit. A richer surface — whether a wider toolbar on the overlay or a
persistent editable body — is a UX layer over the same transaction. It is deliberately last,
because it is where the removed Visual mode died.

## Sequencing

Each step ships on its own and makes the current product better even if the next never happens.

1. **Raw island as a schema node.** Immediate benefit: the per-block editor becomes safe on pages
   with scripts, SVG and custom elements, which today it refuses. Prerequisite for everything else.
2. **`resolveMutationBoundary(selection, operation)`.** Generalise `resolveSafeBlockTarget` with an
   operation table and locked-ancestor ceiling. Surface the resolved boundary in the UI.
3. **Richer fragment operations inside the existing overlay.** Inline marks first (link, inline
   code, strikethrough — these fit today's model with no boundary change), then block-type change,
   then list and table structure via the widened boundaries from step 2.
4. **Persistent editable surface** (optional, decide with 1–3 in hand). Feed the whole body to the
   existing parser — drop the `wrapped(tag, innerHtml)` call and pass `getBodyInnerHtml(source).html`
   — and mount it as a long-lived editor. The patcher already handles multi-block docs. This is the
   step that needs the lifecycle care that killed it last time.

## Prior art — what to mine, what not to copy

None of these should become a dependency. All are worth reading.

| Project | Mine | Do not copy | Why |
|---|---|---|---|
| ContentTools / ContentEdit (MIT) | Editable-regions-in-a-real-page interaction model; returns only changed regions on save; element abstractions for lists/tables/images | Bower/Grunt-era codebase; regenerates each region's HTML | Closest conceptual ancestor to the boundary model |
| Gutenberg (GPL, WordPress) | Block boundaries as the unit of transaction; edit one block, others untouched | Its `<!-- wp:block -->` delimiters — it owns its input format, ViewRight does not; the source map is ViewRight's substitute | Best mental model for boundary transactions |
| TipTap / ProseMirror (MIT) | The fragment editing engine — already in the tree | Whole-document ownership | The realistic rich engine for inside the boundary |
| CKEditor 5 GHS | Nothing to adopt | Everything | Best fidelity story in the field, but GPL/commercial; sandboxing it inside a boundary does not change the licence |
| GrapesJS (BSD-3) | Structural UX: select, move, duplicate, wrap, resize, layer/asset panels | Component-tree-as-source-of-truth | The page-builder interaction layer, for much later |
| Squire (MIT) | Its principle that HTML is the source of truth | Adopting it | Would trade byte-level fidelity for DOM-level — a downgrade from what exists |

## Non-goals

- Round-tripping the whole document through any editor's model. Ever. The invariant forbids it.
- Byte-preserving the fragment the user chose to edit. Not required; pursuing it blocks rich editing.
- Editing anything inside the locked shell (doctype, `<html>`, `<head>`) through the visual surface.
  Those stay source-only.
- Silent widening. A boundary the user cannot see is a boundary the user did not agree to.

## Open questions

- Should widening to a structural boundary always confirm, or only when the widened range contains
  content the operation does not touch (e.g. other rows)?
- For a persistent surface: one ProseMirror doc for the whole body with raw islands inline (the
  Markdown model), or a persistent *selection* surface that still edits one boundary at a time? The
  second is safer and may be sufficient.
- How the source drawer and the visual surface reconcile when both are open on the same range.
