> Historical (2026-08-18). Current state: docs/FEATURES.md.

# HTML Editing Architecture — a source-range transaction engine

Status: proposal. Verified against `main` on 2026-08-18 by reading every file in
`src/documents/html/` it makes claims about.
Owner: HTML editing surface (`src/documents/html/`).

**ViewRight owns a source-range transaction engine. ProseMirror is one editing UI that proposes
mutations to it.** That sentence is the architecture. Everything below follows from it, and holding
it is what stops the editor model from quietly becoming the architecture — the failure that ended the
previous attempt at this.

## 1. The problem

Let a user richly edit a hand-written HTML file — headings, lists, tables, links, images, structure —
without rewriting the parts of that file they did not touch.

Among the mature open-source editors surveyed, none combines rich DOM editing with source-range-local
mutation of arbitrary pre-existing HTML. Schema-driven editors (TipTap, Lexical, Slate, Trix, Quill)
parse the document into their own model and re-serialise it, dropping or normalising whatever falls
outside their schema. Live-DOM editors (Squire, Pell) preserve structure but work one step removed
from the source text. The two with the strongest fidelity stories, CKEditor 5 with General HTML
Support and Silex, are copyleft and cannot be embedded here.

ViewRight already has the missing mechanism: a parse5 source map with character offsets, patch
selection that prefers the narrowest change, and a revision-guarded splice. This document generalises
that into an explicit transaction engine.

## 2. The contract

Four rules. The first is absolute; the rest are quality obligations that make the first worth having.

**2.1 Hard invariant.** Every edit declares a source mutation boundary. No source outside that
boundary may change. A transaction that cannot produce a patch inside its boundary is rejected, never
widened.

**2.2 Fidelity objective.** Inside the boundary, mutate the smallest subrange that represents the
operation. The boundary is the *maximum permitted* blast radius, not the intended one. Editing one
`<h2>` inside a 500-line `<section>` may legally have the section as its boundary; it must still
patch only the `<h2>`.

**2.3 Source surgery outranks reserialisation.** If an operation can be expressed by changing a
narrower syntactic range — a tag name, an attribute value, a text node, an insertion point — patch
that range. Fragment serialisation is the fallback for structural changes that cannot be expressed
more narrowly, never the default.

This is concrete, not theoretical. Turning `<p class="hero" data-id="7" style="margin:0">Hello</p>`
into a heading should rewrite two tag names. Today's serialiser emits a bare `<h2>…</h2>` and would
silently drop three attributes. Both obey 2.1; only surgery obeys 2.2. Preference order:

```
text-node patch
attribute-value patch
tag-name patch
localised insertion / deletion
smallest structural-owner patch
fragment regeneration              ← last resort
```

**2.4 Fail closed.** Ambiguity is rejection. A target that cannot be uniquely resolved, a node with no
source location, a patch that cannot be proven contained, a boundary that cannot be validated — each
aborts the transaction and leaves the source untouched. Silence is never the fallback; a refusal the
user can see is.

Two consequences worth stating explicitly:

- **The fragment inside the boundary need not be preserved as written.** The user asked to edit it;
  `<strong>` where they wrote `<b>` is an edit they made, not damage. This is what permits a genuinely
  rich editor inside the boundary, and why the engine needs a *contained* editor, not a lossless one.
- **Selection and boundary are different things.** Changing a `<p>` to an `<h2>`: boundary is the
  `<p>`. Adding a table column: selection is a `<td>`, boundary is the `<table>`. The boundary is a
  function of the selection *and* the operation.

## 3. Terminology

**Source ranges are character offsets**, not byte offsets — parse5 documents `startOffset`/`endOffset`
as zero-based character indexes, and the splice is JavaScript `slice`.

The guarantee is: *untouched source-string content is identical*. Byte-level file preservation is a
persistence-layer concern (encoding detection, BOM, newline handling) and is deliberately not claimed
by this engine.

## 4. The transaction

```
selection + operation
        ↓
resolveMutationBoundary(selection, operation)      → allowedBoundary, or reject
        ↓
extract fragment = source[boundary.start .. boundary.end]
        ↓
edit                                               → rich editor, structural op, or raw text
        ↓
generate the narrowest patch representing the edit → per §2.3
        ↓
commitHtmlMutation({ expectedRevision, allowedBoundary, patch })
        ├─ assert patch ⊆ allowedBoundary          → reject, never widen
        ├─ assert expectedRevision matches         → reject if the source moved
        ├─ splice, bounds-checked
        ├─ validate structurally                   → §6, not "parse5 didn't throw"
        ├─ record inverse for undo
        └─ commit
        ↓
reparse → re-render → rebuild the map              → next edit's ranges come from reality
```

Every visual operation, whichever UI proposes it, produces an `HtmlSourcePatch { range, text }` and
goes through `commitHtmlMutation`. One place owns containment, staleness, validation, history and
application. Anything that splices source without passing through it is a bug.

## 5. What exists today

Verified by reading each file. Roughly 2,700 lines of the pipeline are already present; the gaps are
in wiring and policy, not in mechanism.

| Piece | File | State |
|---|---|---|
| Source map | `sourceMap.ts` | parse5 with location info, cached by content checksum (LRU of 8). Separates the locked shell from the editable body; exposes per-child, per-text-node and attribute-value ranges. Whole-document already. |
| Target resolution | `sourceMap.ts` `resolveSafeBlockTarget` | Walks from a clicked node to its nearest eligible ancestor, then revalidates against current source by child-path, tag/id/class fingerprint and text containment. Requires `sourceCodeLocation`, `startTag` and `endTag`, so parser-implied and void elements can never become targets — §2.4 already holds here. |
| Child-path contract | `sourceMap.ts` `elementPathFromBody` | Sound and load-bearing: the DOM side indexes `parent.children` and the source side filters `!!child.tagName`, so both count element children only and the walks align. |
| Live commit path | `HtmlDocument.tsx` `handleSafeBlockTarget` → `commit` | **What production actually runs.** Revalidates the block, checks a content checksum of both document and target slice, splices into `innerRange`, records an inverse for undo. Correct for what it does, but it is its own private transaction: no boundary abstraction, no shared validation. |
| Patch generation | `htmlSourcePatch.ts` | **No production caller.** Reusable logic left from the earlier Visual architecture. See §7 for five defects it carries. |
| Fragment schema | `htmlPmParse.ts` `htmlVisualSchema` | Headings, paragraphs, lists, blockquote, code, tables, images, links, div/section/article, **and `raw_html_island`** — an atomic block carrying `raw`, `reason`, `sourceFrom`, `sourceTo`. |
| Raw-island projection | `htmlVisualSanitize.ts` `projectHtmlForVisual` | Converts locked subtrees (script, style, svg, form, custom elements) into placeholders carrying the encoded original and its offsets. |
| Raw-island serialisation | `htmlPmSerialize.ts` | `case "raw_html_island": return String(node.attrs.raw)` — emitted verbatim. Works. |
| Raw-island editing | `HtmlVisualRawIsland.tsx` | Textarea bound to one range; applies only if the current slice still equals what was captured. Not wired as a NodeView. |
| Block editor | `HtmlSafeBlockEditor.tsx` | The only surface: Bold, Italic, Cancel, Done. Updates and resolves the block draft; the wrapped single-block ProseMirror doc lives only inside this transient editor. |

Markdown has the whole-document version of the same idea — `MarkdownProtectedBlock` as a first-class
node inside one continuously edited doc with incremental reconciliation. Useful as shape; its
lifecycle is not a template (see §8).

## 6. Validation

The current post-splice check is `if (!parse5.parse(next)) throw`, wrapped in a try/catch. Both
branches are unreachable: `parse5.parse` always returns a Document, and as an HTML5 parser it repairs
malformed markup rather than throwing. It proves nothing.

Real validation, in order, on the spliced result:

1. Parse with `onParseError` collecting diagnostics.
2. Compare against the diagnostics of the *pre-edit* source. Only **newly introduced** errors block —
   a file that was already malformed must not become uneditable.
3. Assert the shell is intact: doctype, `<html>`, `<head>`, `<body>` boundaries unmoved.
4. Assert the declared boundary still resolves to the expected structure.
5. Assert every locked region outside the boundary is identical.

Failing any step aborts and leaves the source untouched, per §2.4.

## 7. Defects in `htmlSourcePatch.ts`

None is a live bug — the module has no production caller. All are on the path §4 would activate, so
anything adapted from it must fix them first.

**A. Validation cannot fail.** As §6 describes, the check is unreachable in both branches.

**B. `createStructuralPatch` can patch the wrong element.** It pairs `prevDoc.child(i)` with
`getBodyChildrenLocations(source)[i]`, but that function skips text nodes, comment nodes and any node
parse5 gave no location. Nothing asserts the sequences correspond. A single element of drift patches a
different element's range — silently, and passing validation A, because the result is still valid
HTML. Positional trust must be replaced by an explicit correspondence assertion.

**C. Attribute patching is `<img>`-only and index-fragile.** `findAttributeChange` produces a diff
only for `image` nodes; any other attribute change increments the counter, yields `null`, and falls
through to structural patching. Its `occurrenceIndex` is counted over ProseMirror image nodes but
consumed by `getAttributeValueRange`, which counts `<img>` occurrences in source — one image inside a
raw island desynchronises them.

**D. Two incompatible revision identities.** This module treats revision as a `number`
(`prevRevision + 1`); the live path uses `sourceChecksum()`, a base-36 string. §4 must pick one, and
the checksum is correct: it detects external modification, which a counter cannot.

**E. `applyHtmlPatch` does not bounds-check.** A stale, inverted or out-of-range patch produces silent
garbage through `slice`. Containment must be asserted at application as well as at the boundary.

## 8. History

A full-document Visual mode was built (`15e917eb`) and deliberately removed in favour of the per-block
overlay (`docs/plans/2026-08-13-block-local-editing-repair.md` §4); `HtmlDocument.test.tsx` guards its absence. The recorded reasons were
preview ownership, revision correctness, and iframe/ProseMirror lifecycle across many tabs — not
parsing or schema limits. Two have since been fixed independently: the tab MRU keep-alive, and the
frozen-prop buffer-ownership bug. The third remains the open risk, and any reintroduction must
replace that regression guard with one asserting the new contract rather than deleting it.

## 9. Gaps

**9.1 Raw islands are built but unreachable.** The schema node, projection and verbatim serialisation
all exist. What blocks them is `resolveSafeBlockTarget` rejecting any `div`/`section`/`article`
containing a locked descendant. So

```html
<section>
  <p>editable</p>
  <script>protected</script>
  <p>editable</p>
</section>
```

could already be `section › paragraph, raw_html_island, paragraph`, but the resolver never admits the
container. This is policy and wiring, not a missing feature. Closing it means: relax the veto so a
locked child becomes an island rather than disqualifying its parent; translate island offsets to
document-global via an explicit base offset (`projectHtmlForVisual`'s offsets are relative to the
string handed to it, today a synthesised fragment); prove a sibling edit leaves an island's `raw`
identical; add a NodeView if in-place raw editing is wanted.

**9.2 There is no single mutation authority.** The live path splices inline; `htmlSourcePatch.ts` is
unused and carries §7's defects. Without one `commitHtmlMutation`, every operation added later
reimplements staleness and validation or drifts from them.

**9.3 Boundary resolution ignores operations.** `resolveSafeBlockTarget` answers "which block did the
user click", not "which range must own this operation". It needs an operation table — text edit →
inner range; block-type change → outer range; list item → the list; row/column → the table;
wrap/unwrap → lowest common ancestor — plus a locked-ancestor ceiling.

**9.4 Widening is invisible.** If a cell edit regenerates a table, that is the same breach of trust as
a whole-document round-trip, only smaller. The resolved boundary must be shown; structural widening
should be confirmed.

**9.5 The surface is minimal.** Bold and italic over one block. Everything richer is a UI layer over
the same transaction.

## 10. Sequence

Each step ships alone and improves the product even if the next never happens.

0. **Adopt the contract** (§2, §3) in code and review: source ranges, hard invariant, fidelity
   objective, surgery over reserialisation, fail closed.
1. **Finish raw-island integration** (9.1). Immediate benefit: the current editor works on pages with
   scripts, SVG and custom elements, which today it refuses outright.
2. **Add `resolveMutationBoundary(selection, operation)`** (9.3, 9.4), with the boundary surfaced.
3. **Build `commitHtmlMutation`** (9.2). Fix §7 A–E in anything adapted from `htmlSourcePatch.ts`;
   choose the checksum revision identity; bounds-check at application.
4. **Rich operations** (9.5): link, inline code, strikethrough first (no boundary change), then
   tag-name changes, lists, tables, images — each as the narrowest surgery that represents it.
5. **Persistent selection surface**, if it proves useful: the page stays mounted and any element opens
   a rich contextual editor, still one boundary at a time.
6. **Whole-body ProseMirror surface** only if a demonstrated need cannot be met by 1–5. It may never
   be necessary, and it is the only step with a real resource cost.

## 11. Resource posture

Steps 0–5 add nothing between edits: ProseMirror exists for one boundary for the lifetime of one
edit, exactly as today, and the parse tree beneath it is already cached and bounded to 8 documents.
Only step 6 holds a live editor per tab, and even that inherits the MRU keep-alive bound. A
transaction engine is inherently lighter than a whole-document editor because it never holds one.

## 12. Prior art — reference, not dependency

| Project | Mine | Do not copy |
|---|---|---|
| ContentTools / ContentEdit (MIT) | Editable regions in a real page; returns only changed regions on save; element abstractions | Bower/Grunt-era stack; regenerates each region's HTML |
| Gutenberg (GPL) | Blocks as the transaction unit | Its `<!-- wp:block -->` grammar — it owns its input format; ViewRight's source map is the substitute |
| TipTap / ProseMirror (MIT) | The fragment engine, already in the tree | Whole-document ownership |
| CKEditor 5 + GHS (GPL-2.0-or-later / commercial) | Nothing | Everything — best fidelity story in the field, but its copyleft is incompatible with ViewRight's embedding unless obligations are met or a commercial licence is bought. Sandboxing it inside a boundary does not change that |
| Silex (AGPL) | Nothing | Everything — same incompatibility |
| GrapesJS (BSD-3) | Structural UX: select, move, duplicate, wrap, resize, layer and asset panels | Component-tree-as-source-of-truth |
| Squire (MIT) | Its principle that HTML is the source of truth | Adopting it — trades source-range fidelity for DOM-level, a downgrade on what exists |

## 13. Non-goals

- Round-tripping a whole document through any editor's model.
- Byte-preserving the fragment the user chose to edit.
- Editing the locked shell (doctype, `<html>`, `<head>`) through the visual surface.
- Silent widening. A boundary the user cannot see is a boundary they did not agree to.

## 14. Open questions

- Should structural widening always confirm, or only when the widened range contains content the
  operation does not touch?
- Persistent surface: a selection/boundary surface (safer, probably sufficient) or a whole-body doc?
- How the source drawer and the visual surface reconcile when both are open on the same range.
- Does undo belong in `commitHtmlMutation` as inverse patches, or stay with the per-page history the
  live path keeps today?
