# ADR — Introduce `MarkdownDocumentCore`

- **Status:** Accepted (architecture v2 dispatch, Packet 00 baseline)
- **Date:** 2026-08-06
- **Supersedes:** none
- **Superseded by:** none
- **Authority scope:** Markdown pipeline only — does not change
  `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `PRODUCT.md`, or
  `docs/GO-TO-MARKET.md`.

## Context

The current Markdown pipeline (`MarkdownEditor`,
`markdownHybridMarkdown`, `pmMarkdownSerialize`) couples:

1. The **source text** (Markdown string in the document).
2. The **ProseMirror document** (renderer state).
3. The **CodeMirror state** (source editor state).

Three problems follow from this coupling:

- Round-trip loss: serializer/deserializer pairs leak subtle whitespace
  or block-id drift; bugs surface only at export time.
- Diagnostic blind spots: when a round-trip fails, there is no stable
  identifier that links a ProseMirror node back to a Markdown source
  span, so errors are reported by line/column and are fragile against
  edits.
- Block-editor isolation: tables, code blocks, math, and Mermaid all
  share the same hybrid-markdown path; isolating one for richer
  editing requires duplicating projection logic.

## Decision

Introduce a `MarkdownDocumentCore` as the canonical intermediate
representation between source text and editor projections. It has
three required components:

1. **`MarkdownDocumentCore`** — a parsed Markdown tree that carries
   stable block/span identifiers, line/column ranges, and a
   `lineEnding` field (`lf` or `crlf`) preserved from the source.
2. **Source map** — a bidirectional mapping between
   `MarkdownDocumentCore` nodes and source-text offsets. Projections
   translate via the source map rather than directly via the serializer.
3. **`Reconciler`** — the single authority for diffing a new
   `MarkdownDocumentCore` against the previous one and emitting edits
   for both ProseMirror and CodeMirror. Block editors read and write
   through the reconciler, never through ad-hoc serializers.

Authority files (`docs/ARCHITECTURE.md` etc.) are unchanged. The new
core is an internal pipeline detail.

## Consequences

### Positive

- Stable block ids let diagnostics and exports reference nodes without
  line/column churn.
- Reconciler isolates block editors; tables/code/math/Mermaid stop
  sharing one serializer.
- CRLF preservation becomes a single property of the core, not a
  scattered responsibility.
- Test assertions can target block ids, not string equality.

### Negative

- All callers of `markdownHybridMarkdown` had to migrate to the new
  core, then be removed. **Migration complete:** `markdownHybridMarkdown.ts`
  is deleted. Its PM projection now lives in
  `projection/pmFromMarkdown.ts` (`markdownToPmDoc`) and
  `projection/pmToMarkdown.ts` (serializers, `normalizeSoftWraps`);
  `outlineHeadingsFor` and `shouldParseMarkdownPaste` moved to
  `markdownTools.ts`, `altFromFileName` to `assets/markdownImage.ts`.
  `nodeText` in `semanticBlocks.ts` is the single mdast text walker.
- Round-trip parity tests must be rewritten against the core; legacy
  parity tests become acceptance-only and never gate a release.
- Initial implementation cost is high; the v2 plan budgets 5,725
  minutes across 14 packets.

### Neutral

- External surfaces (file load/save, export, print, search) see no
  contract change. The user-visible Markdown editor behaviour is
  preserved by the acceptance matrix in
  `docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md`.

## Packet map

| Packet | Responsibility |
| --- | --- |
| Packet 00 | Baseline, supersession guard, fixtures, ADR (this document) |
| Packet 01 | `MarkdownDocumentCore` parser + source map + reconciler |
| Packet 02 | ProseMirror projection migration |
| Packet 03 | CodeMirror projection migration |
| Packet 04 — 13 | Analysis, diagnostics, block editors, export, security, performance, accessibility |

## Notes

- This ADR is frozen at Packet 00. Any later packet that appears to
  contradict the decision **must** update this ADR as part of its own
  work, never silently.
- The `MarkdownDocumentCore` name is reserved; downstream packets must
  not introduce a competing identifier under the same name.
## Packet 12 addendum

Raw HTML in Markdown renders only through `security/sanitizeMarkdownHtml.ts` (DOMPurify, private instance) when the opt-in `markdownSafeHtml` setting is on. Invariants: `docs/MARKDOWN_SECURITY_INVARIANTS.md`.
