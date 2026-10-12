> Historical (2026-08-19). Current state: docs/FEATURES.md.

# Revision Notes — 2026-08-19 Adversarial Review Fold-In

The pack was revised after an external adversarial review.

Accepted changes:

- protected/dirty pane growth is recognized as the only currently unbounded live-pane path;
- image edit-state externalization moved into P0;
- observability/benchmark harness is now the literal first implementation step;
- TXT regression guard now inspects the full Rollup module graph, including first-party `src/`;
- PDF range loading changed from “P0 fix” to “P0 benchmark-gated experiment” on WKWebView + WebView2;
- toolbar/HTML UX sequencing moved behind the resource/correctness baseline;
- PDF.js editing language narrowed to annotation/form/editor-layer persistence;
- PDF content/object editing is a separate capability class and likely PDFium/native territory if required.

One nuance rejected from the review:

- `packageChunk()` returning `undefined` for first-party code does **not** imply that code necessarily lands in the app entry chunk. Rollup may still code-split it automatically. The corrected issue is that a chunk-name-only guard can miss cross-format first-party reachability.

Architectural decisions retained:

- no universal document model;
- specialist DOCX engine remains appropriate;
- PDFium remains requirement-gated;
- shared UI primitives do not imply shared correctness engines.
