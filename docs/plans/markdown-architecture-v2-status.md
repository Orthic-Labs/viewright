# Markdown Architecture v2 — open status

Updated: 2026-12-23. Replaces the August 2026 packet ledger. The packet history is in git: `git show 6d6e9262:docs/plans/markdown-architecture-v2-status.md`. The rules in force are in `docs/contracts/markdown-and-mdx.md` (its ADR fold, C17 and the gap list G5 and D-rows). The matrix of user-visible behaviour is `docs/plans/viewright-markdown-architecture-v2-packetized/` (acceptance matrix, all rows `PENDING` unless named below).

Unit tests and the `scripts/qa-*.mjs` Markdown journeys named in the August ledger are gone (`docs/contracts/README.md:2`). Any row that cited them has no assertion now. The tests that exist are installed-build journeys in `src-tauri/qa-e2e/tests`.

## Decisions in force

- Markdown analysis is TypeScript only. There is no Rust analysis orchestrator and no `run_markdown_analysis`, by decision (packet 05).
- The Markdown parse worker was dropped. The legacy `markdownHybridMarkdown.ts` path was removed; ProseMirror parse and serialize live in `rightkit/packages/markdown-editor/src/documents/markdown/projection/` (`pmFromMarkdown.ts`, `pmToMarkdown.ts`).
- Raw HTML in Markdown renders only through `rightkit/packages/markdown-editor/src/documents/markdown/security/sanitizeMarkdownHtml.ts`, and only when the opt-in `markdownSafeHtml` setting is on (`docs/MARKDOWN_SECURITY_INVARIANTS.md`).

## Open items

1. Packet 13 (performance budgets) is not closed. Installed Mac and Windows QA for paste, drop, print, Safe HTML and the continuous-editing matrix has no recorded run on the current tree (`docs/contracts/markdown-and-mdx.md` G5).
2. Packet 06 and 07: installed-build paste QA is pending. No journey asserts the folder index (`index_markdown_folder`); the Rust side is `rightkit/crates/rightkit-document-workspace/src/markdown_index.rs`, called from `rightkit/packages/markdown-editor/src/documents/markdown/references/folderIndex.ts`.
3. Packet 08: outline rename, move and promote have no journey. Focus tracking is deferred.
4. Packet 03: the React key still uses `doc.path` (`DocumentRouter`), not the revision.
5. Packet 11: Safe HTML anchor click routing, the sanitizer-removal count and Copy sanitized HTML are not implemented.
6. HTML-001 (Safe HTML off by default) has no assertion; the journey that seeds it turns the setting on.
7. Packets 00, 02, 04, 05, 09, 10 and 12: the pieces that were deleted unit tests have no replacement journey. Each matrix row needs a journey or a retirement decision by Adrian.
8. The `docs/FEATURES.md` Markdown section (smart typography, Safe HTML anchor routing) has not been checked claim by claim.
9. Packet 14 (optional) is not implemented and stays out of scope unless Adrian asks.
