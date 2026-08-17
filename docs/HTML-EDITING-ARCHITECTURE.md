# HTML Editing Architecture — source-range transactions

Status: proposal, 2026-08-18, revision 3. Not yet implemented beyond what "What exists" describes.
Owner: HTML editing surface (`src/documents/html/`).

Revision 3 corrects one material error in revision 2: it described `htmlSourcePatch.ts` as the
current commit path. It is not. `createHtmlPatchForDoc` has **no production caller** — the live Done
path splices directly in `HtmlDocument.tsx`. Revision 3 therefore makes unifying the mutation
authority an explicit step, adds source surgery as preferred over reserialisation, and narrows the
persistence claim. Revision 2 had corrected revision 1's false claim that no schema-level raw island
existed (`raw_html_island` exists).

**The architecture is a source-range transaction engine. ProseMirror is one editing UI that can
propose mutations to it.** Keeping that distinction is the point — it is what stops the editor model
from becoming the architecture again.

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

**Source surgery outranks reserialisation.** If an operation can be expressed by changing a narrower
syntactic range — a tag name, an attribute value, a text node, an insertion point — patch that range
directly. Fragment serialisation is the *fallback* for structural changes that cannot be expressed as
narrower surgery, not the default.

This is not theoretical. Turning `<p class="hero" data-id="7" style="margin:0">Hello</p>` into an H2
should rewrite the two tag names and leave the attributes alone. Today's serialiser emits
`` `<h${level}>...</h${level}>` `` and would silently produce `<h2>Hello</h2>`, dropping class, data
and style. Both obey the hard invariant; only the first obeys the fidelity objective. The preference
order is:

```
text-node patch
attribute-value patch
tag-name patch
localised insertion / deletion
small structural-owner patch
fragment regeneration          ← last resort
```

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

These are **source-string offsets** — parse5 documents them as zero-based character indexes, and the
splice is JavaScript `slice`. Say "source range".

The guarantee this architecture makes is: *untouched source-string content is identical*. Byte-level
file preservation is a separate persistence-layer concern (encoding detection, BOM, newline handling)
and is deliberately not claimed here.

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
| Source map | `sourceMap.ts` | parse5 with location info, cached by content checksum (LRU of 8). Separates the locked shell from the editable body. Per-child, per-text-node and attribute-value ranges. Whole-document. | Sound for its current use. Note `getBodyChildrenLocations` silently skips text/comment nodes and any node without a source location — safe alone, dangerous as an index (see audit B). |
| Boundary resolution (primitive) | `sourceMap.ts` `resolveSafeBlockTarget` | Walks up from a clicked node to the nearest eligible ancestor. Revalidates untrusted DOM hints against current source by child-path + tag/id/class fingerprint + text containment, and rejects most stale or runtime-mutated targets. | Knows nothing about operations. Rejects `div`/`section`/`article` outright if they contain a locked descendant (`hasLockedDescendant`) — the conservative policy that keeps raw islands from being used. Matching is heuristic: duplicate identical siblings after a structural shift can still satisfy the same test and must fail closed. |
| **Live commit path** | `HtmlDocument.tsx` (`handleSafeBlockTarget` → `commit`) | **This is what production actually runs.** Revalidates the block, checks `originalRevision` and a checksum of the target slice, then splices `snapshot.currentText` directly into `currentMatch.innerRange`. | Owns its own stale-checking and splice. No boundary abstraction, no shared validation, no history hook — every future operation would have to reimplement these or drift from them. |
| Patch generation (unused) | `htmlSourcePatch.ts` `createHtmlPatchForDoc` | Tries text-node → attribute → single top-level child, taking the smallest that fits. `StaleRevisionError` for optimistic concurrency. | **Has no production caller** — reusable logic left from the richer Visual architecture, not today's authority. Its final fallback replaces the whole `<body>`, which would violate the invariant the moment a multi-block doc reached it. No boundary input, no containment assertion. |
| Post-splice validation | `htmlSourcePatch.ts` `tryApplyHtmlPatchWithRevision` | `if (!parse5.parse(newSource)) throw`, wrapped in try/catch. Unused by the live path. | **This is a no-op, not merely a weak check.** `parse5.parse` always returns a Document — it is never falsy — and being an HTML5 parser it *repairs* malformed markup rather than throwing. The condition can never fire and the catch guards nothing. |
| Fragment schema | `htmlPmParse.ts` `htmlVisualSchema` | Headings, paragraphs, lists, blockquote, code, tables, images, links, div/section/article — **and `raw_html_island`**, an atomic block with `raw`, `reason`, `sourceFrom`, `sourceTo`. | Provenance attrs exist on structural nodes but the parser mostly creates them at the default `-1`; only raw islands are populated. Text nodes and marks carry none. Boundary resolution cannot rely on PM provenance yet — it must use the external source map. |
| Raw-island projection | `htmlVisualSanitize.ts` `projectHtmlForVisual` | Converts locked subtrees (script/style/svg/form/custom elements) into `data-vr-raw-island` placeholders carrying the encoded original HTML and offsets. | Offsets are relative to the string passed in. Today that is a synthesised `wrapped(tag, inner)` fragment, so island `sourceFrom/sourceTo` are **not** document-global and need an explicit base-offset translation. |
| Raw-island serialisation | `htmlPmSerialize.ts` | `case "raw_html_island": return String(node.attrs.raw)` — emitted verbatim. | Works. |
| Raw-island editing (overlay) | `HtmlVisualRawIsland.tsx` | Textarea bound to one range; applies only if the current slice still equals what was captured. | Not wired as a NodeView; islands inside a PM doc are display-only today. |
| Block editor | `HtmlSafeBlockEditor.tsx` | Per-block overlay: Bold, Italic, Cancel, Done. Updates and resolves the block draft; it does **not** invoke the patcher. The wrapped single-block ProseMirror doc exists only inside this transient editor. | The only surface. |

Markdown already has the full-document version of this pattern (`MarkdownProtectedBlock` as a
first-class node, incremental source reconciliation) — a useful reference for shape, not a template
for lifecycle.


## Audit against `main` (2026-08-18)

Every file in `src/documents/html/` that this document makes claims about was read end to end.
Five defects were found beyond those already noted. All are in code with no production caller today,
which is why none is a live bug — and all sit directly on the path steps 3 and 4 would light up.

**A. Post-splice validation cannot fail.** `if (!parse5.parse(newSource, ...)) throw` — `parse5.parse`
always returns a Document, so the condition is unreachable, and parse5 repairs malformed HTML rather
than throwing, so the catch is unreachable too. The check is decorative. Any real validation has to
compare *new* parse errors against pre-existing ones and assert structural invariants explicitly.

**B. `createStructuralPatch` can patch the wrong element.** It pairs `prevDoc.child(i)` with
`getBodyChildrenLocations(prevSource)[i]`, but that function skips text nodes, comment nodes and any
node parse5 gave no location. Nothing asserts the two sequences correspond. If they diverge by one,
the patch lands on a different element's source range — silently, and it would pass validation A
because the result is still valid HTML. Any future use needs an explicit correspondence assertion,
not positional trust.

**C. Attribute patching is `<img>`-only and index-fragile.** `findAttributeChange` only produces a
diff for `image` nodes; a changed attribute on any other node increments the counter but yields
`null`, so it falls through to structural patching. Worse, `occurrenceIndex` is counted over
ProseMirror image nodes but consumed by `getAttributeValueRange`, which counts `<img>` occurrences in
source. One image inside a raw island or locked subtree desynchronises them and the wrong image is
patched.

**D. The two paths use incompatible revision types.** `htmlSourcePatch.ts` treats revision as a
`number` (`prevRevision + 1`); the live path uses `sourceChecksum()`, which returns a base-36
**string**. Step 3 cannot simply merge them — it must pick one identity model. A content checksum is
the better choice: it detects external modification, which a counter cannot.

**E. `applyHtmlPatch` does not bounds-check.** A stale, inverted or out-of-range patch produces
silent garbage through `slice`. Containment assertion belongs here as well as at the boundary.

Two corrections to this document's own earlier claims:

- Failing closed on parser-implied nodes was listed as a gap. It is already the behaviour:
  `resolveSafeBlockTarget` requires `sourceCodeLocation`, `startTag` and `endTag` and returns `null`
  without them, so parser-implied and void elements can never become targets.
- The child-path contract is sound and can be relied on. The DOM side (`elementPathFromBody`) indexes
  `parent.children`, and the source side filters `!!child.tagName` — both element-only, so the two
  walks align. Stale-target rejection rests on this, and it holds.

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

**2. There is no single mutation authority.** The live path splices inline in `HtmlDocument.tsx`;
`htmlSourcePatch.ts` holds unused patch-generation logic with a whole-body fallback. Every visual
operation should instead produce an `HtmlSourcePatch { range, text }` and hand it to one commit
function that owns the whole contract:

```
commitHtmlMutation({ expectedRevision, allowedBoundary, patch })
   ↓
assert patch ⊆ allowedBoundary     ← reject; never widen
stale / revision check
structural validation
splice
history
rerender + remap
```

The containment assertion must be an assertion, not a preference, and the whole-body fallback must be
unavailable to ordinary visual transactions. Useful logic from `htmlSourcePatch.ts` converges here;
the existing direct splice converges here. Without this, each new operation reimplements stale
checking and validation, or quietly diverges from it.

**3. Boundary resolution does not know about operations.** `resolveMutationBoundary(selection,
operation)` needs an operation table — text edit → inner range; block-type change → outer range;
list item add/remove → the list; table row/column → the table; wrap/unwrap → lowest common ancestor —
and a locked-ancestor ceiling. Widening must be **visible**: if a cell edit regenerates the table,
that is the same breach as a whole-document round-trip, only smaller. Show it; for structural
widening, confirm it.

**4. Validation does not exist.** See audit A — the current check is unreachable in both branches.
Replace it with: parse with `onParseError`;
verify shell invariants; verify the declared boundary still maps to the expected structure; verify
locked regions outside the boundary are identical; commit. The rigorous comparison is *new parse
errors introduced* versus *pre-existing* — a file that was already malformed must not become
uneditable.

**5. The surface is per-block and transient.** A richer surface is a UX layer over the same
transaction. It is last, because that is where the removed Visual mode died.

## Sequencing

Each step ships alone and improves the current product even if the next never happens.

0. **Tighten the contract.** Source-string ranges; hard invariant plus fidelity objective; source
   surgery preferred over reserialisation; fail closed on unmappable or parser-implied nodes.
1. **Finish raw-island integration.** The schema node, projection and verbatim serialisation exist.
   Relax the locked-descendant veto so a locked child becomes an island rather than disqualifying its
   container; translate island offsets to document-global via an explicit base offset; prove a sibling
   edit leaves the island's `raw` byte-identical; add a NodeView if in-place raw editing is wanted.
   Immediate benefit: the current editor works on pages with scripts, SVG and custom elements.
2. **Add the mutation-boundary resolver.** `resolveMutationBoundary(selection, operation)` with an
   operation table and a locked-ancestor ceiling. Widening must be visible; for structural widening,
   confirmed.
3. **Unify the mutation authority.** One `commitHtmlMutation` as above. Adapt `htmlSourcePatch.ts`'s
   useful logic, but do not assume it is today's commit path — it is not, and audit A–E apply to
   everything adapted from it. Pick one revision identity (checksum, not counter) and bounds-check
   the patch at application as well as at the boundary.
4. **Rich operations.** Link, inline code, strikethrough (no boundary change), then tag-name changes,
   lists, tables, images — each expressed as the narrowest source surgery that represents it.
5. **Persistent selection surface**, if it proves useful: the page stays mounted, any element opens a
   rich contextual editor, still one boundary at a time.
6. **Whole-body ProseMirror surface** only if a demonstrated UX requirement cannot be met by 1–5. It
   may never be necessary, and it is the only step with a real resource cost.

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
