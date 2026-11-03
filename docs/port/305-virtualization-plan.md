# #305 Markdown preview virtualization: plan

Status: the byte-bounded cache shipped; block virtualization did not, because the preview's find,
outline and scroll-sync read the rendered DOM and could not be proven safe by reading alone.

## What shipped
- The mdast tree cache is already byte-bounded (`TREE_CACHE_MAX_BYTES`, 8 MiB, in
  `@rightkit/doc-render`).
- The ProseMirror projection cache (`projection/pmFromMarkdown.ts`) was a fixed 4-entry LRU keyed by
  full source. It is now `ByteBoundedLru` (`projection/byteBoundedLru.ts`) with a 24 MiB budget over
  an estimate of retained bytes; the newest projection is always kept.

## Why virtualization is not in this change
`MarkdownDocumentBody` renders every semantic block into one `<article>`. These consumers read that
DOM: the find provider (`useMarkdownSearchProvider.ts`) and its highlights, outline jumps by heading
id (`Outline.tsx`, `headingSlugs.ts`), scroll-sync by `data-md-line`, back-to-top, print/export
(`exportMode`, which must render everything) and footnote back-references. Unmounting off-screen
blocks breaks each unless it is changed with them.

## Steps
1. Measure first: run `qa-markdown-large.mjs` sizes (10k/50k/250k) and record preview mount time,
   scroll frame cost and DOM node count; set the budget from that.
2. Make find DOM-independent: have the search provider match against the block source/text model
   (`semanticBlocks`), returning (blockIndex, offset); render highlights when the block mounts.
3. Make outline and scroll-sync DOM-independent: map heading id and `data-md-line` to block index in
   the model, and scroll to an estimated offset, then correct after the block mounts.
4. Window the block list: keep blocks within about 2 viewports of the scroller mounted; others are
   placeholders with measured height (ResizeObserver, cached per block key) or an estimate from line
   count. Never window in `exportMode`, and never unmount a block holding focus, a selection or an
   active find match.
5. Preserve scroll anchoring when measured heights replace estimates (adjust scrollTop by delta
   for blocks above the anchor).
6. Journeys: large-document scroll budget, find next/previous across unmounted blocks, outline jump
   to a far heading, scroll-sync both ways, export renders all blocks.

## Risks
- Find count and "match N of M" must not depend on mounted blocks.
- Height drift causes scrollbar jumps; Mermaid/math blocks change height asynchronously.
- Text selection and copy across unmounted blocks (copy rendered Markdown must use the model).
- Footnote links and in-page anchors targeting unmounted blocks.
