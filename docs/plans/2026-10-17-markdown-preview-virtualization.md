# Markdown preview virtualization: design (#305)

Status: design only, not implemented. Date: 2026-10-17. Owner issue: bogusyogi/viewright#305.

## Problem

The Markdown preview is the ProseMirror hybrid editor, not a passive renderer. One `EditorView`
(`src/documents/markdown/MarkdownEditor.tsx:507`) owns:

- the document model and history (`prosemirror-history`, `MarkdownEditor.tsx:5`, plugin at `:472`);
- IME composition aggregation (`compositionstart`/`compositionend`, `:559-601`; transaction capture `:666`);
- selection mapping to source offsets (`:381-383`, `:676-681`) and scroll restore (`:735`, `:802`);
- the outline (`outlineHeadingsFor`, `:21`, `:171`);
- heavy block NodeViews: `CodeFenceNodeView` (`:512`, mounts a React root per fence, `codeFence/CodeFenceNodeView.tsx:103-174`) and `MarkdownImageNodeView` (`:524`).

Find walks the live DOM, not the PM doc: `searchMappingsFor(view.dom)` builds flat text from DOM
(`useMarkdownSearchProvider.ts:70`), maps matches to DOM `Range`s (`:78-86`), paints with the CSS
Custom Highlight API (`searchUtils.ts:215-221`), and scrolls with `scrollIntoView` (`:88`).

Any approach that removes block DOM (classic windowing) therefore breaks find, caret placement,
IME, and PM's DOM/doc invariants. The parse cache half of #305 is done: `TREE_CACHE_MAX_BYTES = 8 MiB`
(`parseMarkdown.ts:112`).

Note on #344: it tracks large **TXT** typing latency (TXT-2/T3, `docs/format-architecture/06-TXT-FINAL-SHAPE.md:423`),
not Markdown. Its rule applies here too: measure first, build only what measurement demands.

## Existing budgets and harness

`docs/FEATURES.md:81-83` records the M5 corpus (10k/50k/250k chars) with p95 ceilings: 32 ms
input/local patch, 50 ms undo/redo, 100 ms 500-word paste, 150 ms source/render switch.
`scripts/qa-markdown-large.mjs:10-18` generates the fixtures; `:166-178` enforces a tab-switch
budget. There is no scroll-FPS, mount-time, or DOM-node-count measurement today. Unknown: actual
current 250k mount time and scroll frame times (not measured in this pass).

## Options

### A. Keep full PM doc; CSS containment on top-level blocks (recommended first)

Apply `content-visibility: auto; contain-intrinsic-size: auto <estimate>` to top-level block
elements inside the editor root (one stylesheet rule; no repo CSS uses `content-visibility` today).

- Find: DOM nodes and text remain, so `searchMappingsFor`, `Range`s and Highlight API keep working;
  `scrollIntoView` forces layout of the target. Safe.
- Undo/selection/caret: doc and DOM unchanged; PM `coordsAtPos`/`posAtCoords` force layout of
  skipped subtrees on demand. Safe, small first-hit cost.
- IME: the composing block is on-screen, so rendered. Safe.
- Outline/anchors: jump via `scrollIntoView` works; `auto` intrinsic size remembers real height after
  first render, so scrollbar drift is bounded to never-seen blocks.
- Risk: Ctrl+A/print/export must not depend on painted layout (they use doc/source). Verify print.
- Gain: style/layout/paint skipped off-screen. It does **not** cut DOM construction or NodeView
  construction at mount.

### B. Lazy heavy NodeViews (second step, only if A's mount numbers demand it)

Code fences construct a React root and header eagerly (`CodeFenceNodeView.tsx:103-174`). Render a
plain `<pre><code>` with the raw text immediately (keeps find text and positions exact), and defer
the React header plus Shiki highlighting to an `IntersectionObserver` callback; tear down nothing
on scroll-out (avoid churn). Images: `loading="lazy"` + `decoding="async"`, fixed aspect box if
dimensions are known. Mermaid/math: `MermaidBlock.tsx`/`Math.tsx` exist, but only code-fence and
image NodeViews are registered at `MarkdownEditor.tsx:510-524`; confirm their mount path before
extending laziness to them. Invariant: the lazy placeholder's text content must equal the final
text content, or find offsets shift.

### C. Read-mode virtualized renderer that swaps to the editor on edit (rejected for now)

A windowed static renderer would need its own find (over source/tree, not DOM), its own outline
scroll mapping, and a scroll/selection handoff into PM at swap time, which then pays full mount
anyway. It duplicates the engine the ownership guard protects
(`scripts/check-markdown-engine-ownership.mjs`) and adds a second rendering truth. Reconsider only
if A+B miss targets on 1M+ character files.

### D. Windowed PM (partial doc in view) (rejected)

Truncates the model: breaks history, find, outline, and source-offset mapping. Not viable.

## Targets (add to `qa-markdown-large.mjs`, 250k fixture, hidden-browser QA then native Mac/Win)

| Metric | Target |
| --- | --- |
| Open to first painted content | p95 <= 300 ms (baseline first; tighten after) |
| Scroll (programmatic, 10 viewport pages) | p95 frame <= 16.7 ms; <= 1% frames > 33 ms |
| Find "Section" first result | <= 100 ms, count equals source count |
| Outline jump to last heading | target heading in viewport within 2 frames |
| Existing M5 ceilings | unchanged (32/50/100/150 ms) |

Record via CDP `Performance.getMetrics` and a rAF frame-time sampler; keep native installed numbers
separate from browser QA per repo rules.

## Recommended first step

Add the measurement before any change: extend `scripts/qa-markdown-large.mjs` with mount time,
DOM node count, and rAF scroll frame times on the 250k fixture, and record a baseline. Then land
option A (one CSS rule) behind no flag and re-measure; proceed to B only if mount time misses target.
