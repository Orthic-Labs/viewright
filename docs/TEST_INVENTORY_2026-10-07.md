# ViewRight test inventory — 2026-10-07

**Final state (wave 3 complete):** 31 Vitest cases / 14 files plus 14 Rust cases, all exact-name exceptions in [`scripts/test-edge-cases.json`](../scripts/test-edge-cases.json): 45 isolated expanded cases against the 50-case cap, and `node scripts/test-inventory.mjs <out> --check-policy` passes. Everything else is covered by outcome-driven E2E; wave 3 conversions are recorded case by case in [TEST_CONSOLIDATION_WAVE3_2026-10-07.md](TEST_CONSOLIDATION_WAVE3_2026-10-07.md). The sections below are the earlier checkpoint record.

Generated from [scripts/test-inventory.mjs](../scripts/test-inventory.mjs). Machine-readable current r4: `.cache/test-consolidation-20261007/current-inventory-r4.json`; preserved baseline: `.cache/test-consolidation-20261007/baseline-inventory.json`; r3 checkpoint: `.cache/test-consolidation-20261007/checkpoint-r3-inventory.json`.
Every collected case name is preserved in [TEST_INVENTORY_CASES_2026-10-07.md](TEST_INVENTORY_CASES_2026-10-07.md). Deletion appendix includes all cache ledgers, exact replacement receipts, policy rows, E2E names, and state-ledger reconciliation.

## Collection boundary & current execution anchor

Saved baseline remains **2,005 Vitest cases / 269 files**. Saved r3 collection checkpoint is **1,961 / 269**, with **1,861 static declarations + 100 parameterized expansions**. It is historical case-name evidence; no fresh collection is implied by this document.

Primary saved edge execution & fresh r4 collection each report **892 Vitest cases / 124 files** (`edge-fileonly-r1.log`, `current-inventory-r4.json`), excluding CLI/tooling E2E & runtime-config subprocess E2E. Saved tooling CLI receipt is **8 cases**; runtime-config Node remains **10**, HTTP remains **9**. DOCX corpus receipt `consolidation-browser-r58.log` is **24 mandatory fixtures PASS**; optional real-wechat remains separate. Appendix names now come from current r4 collection; baseline/r3 remain preserved historical snapshots. After root cleanup, regenerate appendix from final snapshot with `node scripts/test-inventory.mjs --from <final.json> --stdout --case-doc`; this performs no recollection & preserves baseline file.

Rust lexical policy survivors add 18 rows. Current inventory therefore has **934 mandatory non-E2E rows**, or **935 when optional real-wechat DOCX gate evaluation is present**: 892 Vitest + 18 Rust + 24 mandatory DOCX gate evaluations + 1 optional evaluation. Formats source scope is **394 Vitest rows, 392 after two retained exceptions**, plus 24 mandatory/1 optional DOCX gate evaluations; shell ledger has 478 candidates. **894 mandatory / 895 including optional** rows remain before global 40-row policy closure. No pending map is counted as completed deletion.

Configured roots are `src/**/*.{test,spec}.{ts,tsx}`, `functions/**/*.{test,spec}.{ts,tsx}`, and `scripts/**/*.{test,spec}.mjs`. Config excludes `vendor/**`, `.cache/**`, `artifacts/**`, and `dist/**`. `test:edge` excludes `scripts/test-tooling-e2e.test.mjs` and `scripts/test-runtime-config-e2e.test.mjs`; `test:e2e` runs those CLI/subprocess suites, functions HTTP QA, and browser workflows.

| Scope | Files | Count | Method |
|---|---:|---:|---|
| Vitest runtime collection (r3) | 269 | 1,961 | Executed collection, parameterized rows expanded |
| Vitest current r4 collection / primary edge execution | 124 | 892 | Fresh collection + saved `edge-fileonly-r1.log`; parameterized rows expanded |
| DOCX fidelity workflow receipt | generated corpus | 24 + optional 1 | Product-level corpus receipt: 24 mandatory PASS; optional real-wechat separate |
| Vitest baseline checkpoint | 269 | 2,005 | Preserved pre-r3 evidence |
| Vitest static declarations (r3) | 269 | 1,861 | Static parse, before row expansion |
| Rust current r4 | 69 | 18 test attributes | Lexical `#[test]`, `#[tokio::test]`, `#[rstest]`, `#[test_case]`; not Vitest |
| Rust baseline | 74 | 347 test attributes | Historical lexical baseline; no Cargo execution |
| Rust test modules baseline | 74 | 51 `#[cfg(test)]` attributes | Historical lexical only |
| Vendored tests current r4 | 0 | 0 declarations | Excluded by Vitest; vendor files removed from current scope |
| Vendored tests baseline | 221 | 1,628 test declarations + 477 `describe` declarations | Historical lexical baseline; excluded by Vitest |

Rust and vendor figures are inventory signals, not executed pass counts. They must stay separate from root Vitest totals.

## Exact reconciliation method

`test-inventory.mjs` compares baseline, r3 checkpoint, and final snapshot by `file + full expanded case name`. E2E-boundary rows are labeled separately; no suffix/category matching is used. It reports deleted files, added files, every deleted/added expanded case, and separate expanded execution counts for tooling CLI (8), runtime-config Node subprocess (10), functions HTTP (9), browser workflows, and DOCX manifest (25 = 24 mandatory + 1 optional). Rust (329 removed, 18 retained) and vendor (1,628 baseline declarations across 223 removed files) are lexical inventories; no Cargo/vendor execution is implied. Historical 433 deletions remain linked to `TEST_QUALITY_INVENTORY_2026-10-06.md` and are excluded from current runtime totals.

Baseline JSON now preserves per-entry lexical rows under `lexicalOutsideVitest.rust.cases` and `lexicalOutsideVitest.vendor.cases`/`describes`. Rust rows include file, line, attribute, and nearest function name; vendor rows include file, line, declaration kind, and literal name where available. Full rows are emitted by `node scripts/test-inventory.mjs --case-doc` alongside runtime cases.

Historical baseline recorded three isolated Node contracts (9 + 6 + 2 = 17 cases). Current r4 has **0 isolated Node contracts**; runtime-config subprocess E2E remains separately classified with **10 expanded workflow cases** (2 declared `node:test` wrappers). Historical contract names remain in baseline JSON, while current runner names are in appendix.

## Highest volume files

Counts below are expanded runtime cases. `+param` is expansion above static declarations for that file.

| Runtime cases | +param | File |
|---:|---:|---|
| 50 | 2 | `src/app/App.test.tsx` |
| 40 | 35 | `src/documents/markdown/core/reconcileMarkdownSourceMapWindow.test.ts` |
| 39 | 0 | `src/documents/html/HtmlDocument.test.tsx` |
| 37 | 3 | `src/state/updateLicense.test.ts` |
| 35 | 0 | `src/documents/pdf/usePdfEditSession.test.ts` |
| 31 | 0 | `src/documents/html/HtmlViewer.test.tsx` |
| 29 | 0 | `src/state/tauriBridge.test.ts` |
| 27 | 0 | `src/app/blockDraftLifecycleRoutes.test.tsx` |
| 27 | 0 | `src/documents/html/htmlOperationPlanner.test.ts` |
| 27 | 17 | `src/documents/markdown/performance/markdownM5Performance.test.ts` |
| 25 | 4 | `src/settings/SettingsPanel.test.tsx` |
| 23 | 0 | `src/documents/html/HtmlSafeBlockEditor.test.tsx` |
| 21 | 5 | `src/documents/markdown/core/MarkdownDocumentCore.test.ts` |
| 21 | 0 | `src/documents/pdf/pdfEditModel.test.ts` |
| 20 | 0 | `src/documents/html/htmlInline.test.ts` |

Largest directory groups are `src/app` (43 files / 363 cases), `src/documents/html` (23 / 262), `src/documents/pdf` (32 / 261), `src/documents/markdown` (29 / 129), `src/documents/markdown/core` (11 / 130), and `src/state` (8 / 111), and `scripts` (9 / 55). These are sizing signals only; no group receives blanket deletion approval.

## Existing workflow names

Existing outcome workflows include `Tab overview`, `Text disk lifecycle`, `Keyboard overflow tabs`, `Settings persistence & rendered geometry`, and `HTML Find/source round trip` from prior reduction records. Current QA scripts expose these literal workflow names for reuse:

- `qa-document-corpus.mjs`: `wrapped-prose-protected-neighbors`, `inline-marks`, `lists`, `table`, `native-code`, `protected-code`, `frontmatter`, `links-images`, `math`, `mermaid`, `raw-html`, `callout`, `quote-edit`, `highlight-nested-multiple`, `abbreviations`, `definition-lists`, `wiki-links`, `citations`, `blank-lines`, `plus-list-marker`, `ordered-paren-marker`, `underscore-em-trivia`, `underscore-strong-trivia`, `literal-underscore-trivia`, `literal-asterisk-trivia`, `snake-case-trivia`, `untouched-delimiter-trivia`, `untouched-tilde-fence`.
- `qa-html-authoring.mjs`: `text-and-rename`, `uppercase-authored-tag`, `nested-inline-byte-preservation`, `comment-and-rename`, `wrap-block`, `delete-block`, `move-up`, `move-down`, `list-insert`, `list-delete`, table row/column workflows, formatting/property/prompt/image workflows.
- `qa-markdown-commands.mjs`: `bold`, `italic`, `strike`, `code`, `highlight`, `quote`, `bullet-list`, `ordered-list`, `task-list`, keyboard mark workflows, block move workflows, and boundary workflows.
- `qa-markdown-tables.mjs`: `row-before`, `row-after`, `row-delete`, `column-before`, `column-after`, `column-delete`, `align-left`, `align-center`, `align-right`, `table-delete`, `tab-appends-row`, keyboard row workflows, source-range, alignment-vector, and row/column boundary workflows.
- `qa-source-map.mjs`: `stateful-typing`, heading/definition fixtures, and `hidden-list-heading collision`.
- `qa-docx-authoring.mjs`: `docx-keyboard-table-save-reopen`.
- `qa-docx-corpus-consolidation.mjs`: product-level workflow with 24 mandatory fixtures PASS in `consolidation-browser-r58.log` + 1 optional manifest fixture absent; mapping covers rendered text/structure, edit, DOCX ZIP/SHA readback, close, and fresh reopen.
- E2E execution counts are kept separate: tooling CLI 8, runtime-config Node 10, checkout HTTP 9, and DOCX manifest 25; browser workflows use receipt-specific names.
- `qa-markdown-structural.mjs`: `native-paragraph-insert-delete`.
- `qa-html-consolidation.mjs`: wrapper and parse-error workflows.

The JSON records every literal workflow name, assertion name, and test name discovered in `scripts/qa-*.mjs` sources as separate inventories (current r4 census: 159 workflows, 53 assertions, 1 test).
Imported/dynamic DOCX names are separately enumerated from `scripts/lib/docx-corpus-qa-fixtures.mjs`: 24 mandatory + 1 optional fixture, workflow status `pass` from saved full24 receipt, with exact assertion mapping in current r4 JSON & case appendix.

## Saved deletion ledgers & reconciliation

Counts below come from saved maps, not a new collection. `Recorded` means map rows/source cleanup are present; `Pending` means proposed or awaiting primary validation. Map receipt text is retained in full appendix, but is not treated as final closure.

| Lane | Recorded / pending rows | State | Evidence |
|---|---:|---|---|
| Markdown | 558 current cleanup + 35 prior deleted; 3 retained from 596 historical scope | recorded cleanup; map status awaits focused pass | `markdown-deletions.json` |
| MDX | 37 | recorded deleted | `mdx-deletions.json` |
| HTML | 257 | map-recorded; root reconciliation pending | `html-deletions.json` |
| Search | 6 | recorded deleted | `search-deletions.json` |
| Functions | 12 | recorded HTTP replacement | `functions-deletions.json` |
| Tooling | 75 across 13 files | recorded CLI replacement | `tooling-deletions.json` |
| Rust | 329 lexical removed; 18 approved survivors | lexical only; no Cargo execution | `rust-deletions.json` |
| Vendor | 223 removed test files | lexical only; excluded from Vitest | `vendor-deletions.json` |
| State | 103 mapped candidates + 8 retained; 111 checkpoint rows matched | map-recorded; root reconciliation pending | `state-deletions.json` |
| Shell | 478 | pending primary run | `shell-deletions.json` |
| Formats | 394 Vitest scope; 392 removed + 2 retained; DOCX 24 mandatory receipt PASS + optional separate | recorded after browser + DOCX receipts | `formats-deletions.json` + `consolidation-browser-r58.log` |

Each detailed row retains source case name, replacement workflow, and assertion/receipt reference.

| Lane | Source case | Replacement workflow | Assertion or receipt |
|---|---|---|---|
| Markdown | `src/documents/markdown/projection/pmSourcePatch.test.ts` — serializes headings with depth markers | `markdown-source-map-lifecycle + markdown-structural-editing` | scripts/qa-source-map.mjs:104-264 |
| Markdown | `src/documents/markdown/projection/pmSourcePatch.test.ts` — preserves all list-item paragraphs during serialization | `markdown-source-map-lifecycle + markdown-structural-editing` | scripts/qa-source-map.mjs:104-264 |
| Markdown | `src/documents/markdown/core/reconcileMarkdownSourceMap.test.ts` — preserves an unchanged paragraph's ID | `markdown-source-map-lifecycle` | scripts/qa-source-map.mjs:104-264 |
| Markdown | `src/documents/markdown/core/MarkdownDocumentCore.test.ts` — preserves node IDs across an unrelated edit | `markdown-source-map-lifecycle + markdown-structural-editing` | scripts/qa-source-map.mjs:104-264 |
| Markdown | `src/documents/markdown/core/MarkdownDocumentCore.test.ts` — reconciles source-map ranges & IDs through a coalesced native typing undo/redo | `markdown-source-map-lifecycle + markdown-structural-editing` | scripts/qa-source-map.mjs:104-264 |
| Markdown | `src/documents/markdown/MarkdownEditor.behavior.test.tsx` — selects only the clicked rendered visual line from the space beside it | `markdown-document-corpus` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/MarkdownView.test.tsx` — selects only the clicked rendered visual line from its far-left edge | `markdown-outcome-extensions:rendered-side-click-visual-line` | scripts/qa-markdown-consolidation.mjs:81-109 |
| Markdown | `src/documents/markdown/MarkdownEditor.test.tsx` — toggles rendered task checkboxes into the Markdown source | `markdown-outcome-extensions:rendered-task-checkbox-source-history` | scripts/qa-markdown-consolidation.mjs:230-332 |
| Markdown | `src/documents/markdown/core/moveMarkdownBlock.test.ts` — swaps two adjacent paragraphs, preserving every byte outside the swapped span | `markdown-command-persistence:move-block-down + move-block-up + edge cases` | scripts/qa-markdown-commands.mjs:276-383 |
| Markdown | `src/documents/markdown/core/moveMarkdownBlock.test.ts` — moves a block down, matching the up-swap of its neighbor | `markdown-command-persistence:move-block-down + move-block-up + edge cases` | scripts/qa-markdown-commands.mjs:276-383 |
| Markdown | `src/documents/markdown/core/moveMarkdownBlock.test.ts` — round-trips through the real core (applyCommand), including undo | `markdown-command-persistence:move-block-down + move-block-up + edge cases` | scripts/qa-markdown-commands.mjs:276-383 |
| Markdown | `src/documents/markdown/codeFenceModel.test.ts` — parses a backtick fence with language and meta | `markdown-document-corpus:native-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceModel.test.ts` — parses multi-line content and blank trailing lines | `markdown-document-corpus:native-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceModel.test.ts` — round-trips a typical fence byte-for-byte | `markdown-document-corpus:native-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceModel.test.ts` — parses an empty fence | `markdown-document-corpus:native-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceModel.test.ts` — supports a closing fence longer than the opening | `markdown-document-corpus:native-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceModel.test.ts` — returns null for an unterminated fence | `markdown-document-corpus:native-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceProjection.test.ts` — projects an ordinary fenced block to a native code_fence node | `markdown-document-corpus:native-code + protected-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceProjection.test.ts` — round-trips an untouched fenced block byte-for-byte | `markdown-document-corpus:native-code + protected-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceProjection.test.ts` — falls back to raw_block for indented code (no fence) | `markdown-document-corpus:native-code + protected-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceProjection.test.ts` — keeps unterminated fenced code lossless on the protected/raw path | `markdown-document-corpus:native-code + protected-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/codeFenceProjection.test.ts` — keeps an irregular info-line byte-exact while the fence is untouched | `markdown-document-corpus:native-code + protected-code + wrapped-prose-protected-neighbors + markdown-outcome-extensions:code-fence-edge-fixtures` | scripts/qa-document-corpus.mjs:203-365<br>scripts/qa-markdown-consolidation.mjs:347-377 |
| Markdown | `src/documents/markdown/editors/codeBlockModel.test.ts` — parses a basic code block | `markdown-document-corpus:native-code + protected-code` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/codeBlockModel.test.ts` — round-trips a parsed block | `markdown-document-corpus:native-code + protected-code` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/codeBlockModel.test.ts` — replaces the content | `markdown-document-corpus:native-code + protected-code` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/mathModel.test.ts` — parses inline math | `markdown-document-corpus:math` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/mathModel.test.ts` — parses block math | `markdown-document-corpus:math` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/mathModel.test.ts` — round-trips inline math | `markdown-document-corpus:math` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/mathModel.test.ts` — round-trips block math | `markdown-document-corpus:math` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/mermaidModel.test.ts` — parses a basic Mermaid block | `markdown-document-corpus:mermaid + wrapped-prose-protected-neighbors` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/editors/mermaidModel.test.ts` — round-trips a parsed block | `markdown-document-corpus:mermaid + wrapped-prose-protected-neighbors` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/markdownHybridCallout.test.ts` — leaves an ordinary blockquote editable | `markdown-document-corpus:quote-edit` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/tables/markdownTable.test.ts` — round-trips escaped code pipes and alignment markers | `markdown-outcome-extensions:table-escaped-pipe + markdown-document-corpus:table` | scripts/qa-markdown-consolidation.mjs:398-418<br>scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/wikiLink.test.ts` — resolves an exact relative path | `markdown-document-corpus:wiki-links` | scripts/qa-document-corpus.mjs:203-365 |
| Markdown | `src/documents/markdown/blockEditing/raw/MarkdownRawBlockEditor.test.tsx` — keeps typing local & Cancel byte-identical | `markdown-outcome-extensions:raw-protected-draft-cancel-done` | scripts/qa-markdown-consolidation.mjs:339-345 |
| MDX | `src/documents/mdx/MdxPreviewFrame.test.tsx` — renders the iframe in an opaque-origin sandbox (allow-scripts, never allow-same-origin) | `actual browser iframe sandbox attributes plus opaque CDP child observer` | scripts/qa-mdx-consolidation.mjs:115-121 |
| MDX | `src/documents/mdx/MdxPreviewFrame.test.tsx` — renders a friendly inline error card for a bare-import compile error (in the parent, not the iframe) | `native bare-import error, recovery, exact save, and reopen` | scripts/qa-mdx-consolidation.mjs:308-324 |
| MDX | `src/documents/mdx/MdxSplitPane.test.tsx` — shows only the MDX preview when the drawer is closed | `native preview render and JSX interaction` | scripts/qa-mdx-consolidation.mjs:112-159 |
| MDX | `src/documents/mdx/MdxSplitPane.test.tsx` — opens a source drawer; preview stays mounted; find hands off to the source editor | `native source drawer, retained iframe identity, source Find, and preview Find` | scripts/qa-mdx-consolidation.mjs:251-277 |
| MDX | `src/documents/mdx/MdxSplitPane.test.tsx` — preview slot iframe is opaque-origin sandboxed (allow-scripts, never allow-same-origin) | `actual browser iframe sandbox attributes plus opaque CDP child observer` | scripts/qa-mdx-consolidation.mjs:115-121 |
| MDX | `src/documents/mdx/mdxBridgeScript.test.ts` — parses as executable iframe JavaScript after protocol substitution | `native compiled bridge execution, rendered JSX, and click handler` | scripts/qa-mdx-consolidation.mjs:139-159 |
| Tooling | `scripts/check-mac-file-associations.test.mjs` — verify:mac-assoc rejects CFBundleDisplayName containing Native QA | `file-association CLI passes source plus temp bundle, then reports malformed bundle state` | focused replacement workflow receipt |
| Tooling | `scripts/check-mac-file-associations.test.mjs` — verify:mac-assoc rejects CFBundleName containing Native QA | `file-association CLI passes source plus temp bundle, then reports malformed bundle state` | focused replacement workflow receipt |
| Tooling | `scripts/check-mac-file-associations.test.mjs` — verify:mac-assoc rejects a supported extension missing from bundle declarations | `file-association CLI passes source plus temp bundle, then reports malformed bundle state` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-matrix.test.mjs` — accepts a truthful browser first-open record with unavailable native metrics | `resource-matrix CLI writes complete receipt and rejects invalid close or stress transitions` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-matrix.test.mjs` — accepts native app-process memory field names | `resource-matrix CLI writes complete receipt and rejects invalid close or stress transitions` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-matrix.test.mjs` — preserves validated fixture identity | `resource-matrix CLI writes complete receipt and rejects invalid close or stress transitions` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-matrix.test.mjs` — requires close census when close was attempted | `resource-matrix CLI writes complete receipt and rejects invalid close or stress transitions` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-matrix.test.mjs` — full-matrix gate accepts read-only PDF while still requiring dirty DOCX at 10 and 50 tabs | `resource-matrix CLI writes complete receipt and rejects invalid close or stress transitions` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-matrix.test.mjs` — Scenario D permits no generic not-applicable exemptions | `resource-matrix CLI writes complete receipt and rejects invalid close or stress transitions` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-native-first-open.test.mjs` — native collector rejects ambiguous or duplicate fixture cases | `native first-open CLI reports help and rejects missing or duplicate fixture transitions` | focused replacement workflow receipt |
| Tooling | `scripts/run-resource-native-scenarios.test.mjs` — Scenario D refuses a fake dirty-DOCX or PDF-free mix | `native scenario CLI reports help and rejects incomplete stress plans before launch` | focused replacement workflow receipt |
| Search | `src/documents/searchUtils.test.ts` — is case-insensitive by default | `scripts/qa-search-consolidation.mjs::runSearchConsolidation` | receipts.literal<br>Find text Cat reports Match 1 of 7 & paints 7 native editor highlights. |
| Search | `src/documents/searchUtils.test.ts` — matchCase only matches exact case | `scripts/qa-search-consolidation.mjs::runSearchConsolidation` | receipts.options.caseSensitiveLowerCount & receipts.options.caseSensitiveUpperCount<br>Match case yields lower-case cat count 4 & upper-case CAT count 2; Cat remains count 1. |
| Search | `src/documents/searchUtils.test.ts` — wholeWord requires non-word boundaries on both sides | `scripts/qa-search-consolidation.mjs::runSearchConsolidation` | receipts.options.wholeWordCount<br>Case-sensitive whole-word cat result is Match 1 of 2; case-insensitive whole-word path remains covered by FindBar transitions. |
| Search | `src/documents/searchUtils.test.ts` — matchCase + wholeWord together | `scripts/qa-search-consolidation.mjs::runSearchConsolidation` | receipts.options<br>Case-sensitive & whole-word lowercase cat path returns 2; case-sensitive Cat path returns 1. |
| Search | `src/documents/searchUtils.test.ts` — empty query yields no matches | `scripts/qa-search-consolidation.mjs::runSearchConsolidation` | highlight cleanup<br>Clearing Find text removes all native search highlights. |

Full rows come from `.cache/test-consolidation-20261007/*-deletions.json`; pending shell/formats rows remain candidates, not completed deletions.

## Global non-E2E exception policy

Executable policy: [`scripts/test-edge-cases.json`](../scripts/test-edge-cases.json). It records 45 approved expanded rows under global maximum 50: Rust 14, HTML 5, Markdown 3, shell 8, formats 7, frontend state/license 8. Functions/Node, vendor tests, inline guard self-tests, and runtime integration gates are zero-allowed scopes. Policy matching requires exact file + expanded case/function name; suffix/category matches are rejected. On 2026-10-12 the Rust case `folders_resolved_under_test_stay_inside_the_temp_root` (`src-tauri/src/app_paths.rs`) was added to protect the user's real data, config, cache and log folders by failing if any folder the app resolves under test lies outside the per-process temp root.

| Category | Exact case | Reason | Protects |
|---|---|---|---|
| native-rust | `src-tauri/src/path_broker/tests.rs` — known_token_does_not_grant_until_exchanged | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; broker token cannot authorize before exchange. | prevents unauthorized local-file reads |
| native-rust | `src-tauri/src/path_broker/tests.rs` — stored_known_paths_are_canonicalized_before_granting | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; canonical path normalization is native broker state. | prevents phantom or scope-shifted grants |
| native-rust | `src-tauri/src/path_broker/tests.rs` — stream_token_is_revoked_with_path_and_not_revived_by_reopen | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; token/path coupling requires native broker lifecycle control. | prevents token resurrection |
| native-rust | `src-tauri/src/path_broker/tests.rs` — site_root_token_resolves_until_revoked | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; site-root token resolution/revocation is native authority. | prevents post-revoke access |
| native-rust | `src-tauri/src/path_broker/tests.rs` — site_root_grant_is_not_a_file_grant | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; site-root and file-grant domains are native authority types. | prevents scope escalation |
| native-rust | `src-tauri/src/path_broker/tests.rs` — two_tabs_on_one_root_get_independent_tokens | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; independent native grants require controlled broker state. | prevents cross-tab authority reuse |
| native-rust | `src-tauri/src/binary_stream.rs` — revoked_token_is_denied_even_if_path_reopens | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; revoked stream authorization requires native reopen race control. | prevents revoked binary access |
| native-rust | `src-tauri/src/site_root.rs` — rejects_symlink_pointing_outside_root | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; symlink target resolution is filesystem-specific. | prevents symlink escape |
| native-rust | `src-tauri/src/site_root.rs` — revoked_root_stops_serving_immediately | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; revoked root serving requires native lifecycle control. | prevents post-revoke reads |
| native-rust | `src-tauri/src/commands/markdown_resources.rs` — rollback_refuses_a_changed_file_and_consumes_authority | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; rollback race requires controlled filesystem mutation between native phases. | prevents destructive rollback |
| native-rust | `src-tauri/src/commands/markdown_resources.rs` — symlink_asset_folder_escape_is_rejected | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; symlink asset containment requires native filesystem resolution. | prevents asset exfiltration |
| native-rust | `src-tauri/crates/pdf/src/save.rs` — stage_prepared_save_rejects_stale_source_before_touching_candidate | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; stale source rejection is a native atomic-save boundary. | prevents stale PDF overwrite |
| native-rust | `src-tauri/crates/pdf/src/save.rs` — commit_consumes_token_so_replay_fails | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; single-use save authority requires native token state. | prevents duplicate PDF commit |
| native-rust | `src-tauri/crates/pdf/src/save.rs` — commit_rejects_expired_token | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; token expiry requires native save authority state. | prevents expired PDF commit |
| native-rust | `src-tauri/crates/pdf/src/save.rs` — commit_rejects_source_changed_since_prepare_for_same_path_save | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; same-path source race requires native filesystem control. | prevents lost external edits |
| native-rust | `src-tauri/src/documents_tests.rs` — concurrent_same_target_writes_are_serialized_and_complete | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; concurrent write ordering requires native filesystem scheduling. | prevents partial or interleaved writes |
| native-rust | `src-tauri/src/watcher.rs` — revoked_grant_is_not_authorized_for_emission | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; watcher authorization is native broker state. | prevents post-revoke event emission |
| native-rust | `src-tauri/src/commands/explorer_tests.rs` — symlinked_entries_escaping_dir_are_dropped_without_grants | A valid browser E2E cannot control native filesystem, broker, process, or persistence state; symlink containment requires native directory traversal. | prevents explorer scope escape |
| html | `src/documents/html/htmlMutationEngine.test.ts` — HTML mutation source-boundary guards > rejects overlapping patches | A valid E2E mutation cannot construct invalid planner inputs or inject stale internal revisions; overlapping patch safety failure is an invalid internal plan unreachable through valid UI workflow. | prevents destructive HTML mutation |
| html | `src/documents/html/htmlMutationEngine.test.ts` — HTML mutation source-boundary guards > rejects a patch outside the mutation boundary | A valid E2E mutation cannot construct invalid planner inputs or inject stale internal revisions; mutation-boundary escape is an invalid internal plan unreachable through valid UI workflow. | prevents cross-document mutation |
| html | `src/documents/html/htmlMutationEngine.test.ts` — HTML mutation source-boundary guards > a stale inverse fails closed instead of guessing | A valid E2E mutation cannot construct invalid planner inputs or inject stale internal revisions; stale inverse source-boundary guard needs direct planner fault injection. | prevents destructive HTML undo |
| html | `src/documents/html/htmlMutationEngine.test.ts` — HTML mutation source-boundary guards > rejects a stale exact slice (expectedText guard) | A valid E2E mutation cannot construct invalid planner inputs or inject stale internal revisions; stale expected-text guard needs direct source-boundary fault injection. | prevents stale HTML overwrite |
| html | `src/documents/html/htmlMutationEngine.test.ts` — HTML mutation source-boundary guards > rejects a stale revision | A valid E2E mutation cannot construct invalid planner inputs or inject stale internal revisions; stale revision guard needs controlled revision mismatch injection. | prevents stale HTML mutation |
| markdown | `src/documents/markdown/projection/MarkdownProjection.test.ts` — MarkdownProjection — parser failure boundary > falls back to raw_block when the parser throws | A valid E2E authored document cannot inject malformed internal vectors or replay this randomized oracle; parser exception injection is unreachable through valid authored input. | preserves source on parser failure |
| markdown | `src/documents/markdown/core/MarkdownChangeMap.test.ts` — MarkdownChangeMap — position mapping > agrees with CodeMirror ChangeSet on LF-only randomized cases | A valid E2E authored document cannot inject malformed internal vectors or replay this randomized oracle; randomized offset oracle is an algorithm boundary unavailable from one deterministic UI journey. | prevents identity/range corruption |
| markdown | `src/documents/markdown/core/MarkdownTextBuffer.test.ts` — MarkdownTextBuffer — raw/logical decomposition > still rejects a line-ending vector that does not match the logical newlines | A valid E2E authored document cannot inject malformed internal vectors or replay this randomized oracle; malformed line-ending vector cannot be authored through native editor. | prevents source reconstruction corruption |
| shell | `src/app/App.test.tsx` — App shell workflows > registers the live OS-open listener before draining queued startup paths | A valid E2E journey cannot deterministically force this async race or invalid component topology; startup listener ordering needs controlled async interleaving unavailable through browser-only route outcomes. | prevents lost external opens |
| shell | `src/app/blockDraftLifecycleRoutes.test.tsx` — lifecycle routes — shared block-draft contract > save / manual save resolves Done > manual save resolves target draft before canonical write; failed/cancelled stops write | A valid E2E journey cannot deterministically force this async race or invalid component topology; failed or cancelled draft resolution must prevent canonical bytes from being written. | prevents data-loss writes |
| shell | `src/app/blockDraftLifecycleRoutes.test.tsx` — lifecycle routes — shared block-draft contract > external / source change marks stale > marks draft stale on external file change while preserving draft text and blocking Done | A valid E2E journey cannot deterministically force this async race or invalid component topology; external-write race must preserve local draft while blocking stale overwrite. | prevents stale draft overwrite |
| shell | `src/app/useDocumentWatcher.test.ts` — useDocumentWatcher > defers own watcher event until pending save completes | A valid E2E journey cannot deterministically force this async race or invalid component topology; watcher/save interleaving needs controlled timing unavailable through browser E2E. | prevents stale reload or lost writes |
| formats | `src/documents/pdf/usePdfSavePlan.lifecycle.test.tsx` — usePdfSavePlan commit lifecycle > keeps newer annotation edits instead of replacing their document | A valid E2E journey cannot inject this native save queue race; save conflict race requires controlled in-flight commit mutation unavailable through browser workflow. | prevents newer annotation loss |
| formats | `src/documents/pdf/macPdfNativeBridge.test.ts` — mac PDF native bridge > keeps queue usable after a rejected native command | A valid E2E journey cannot inject this native save queue race; native bridge rejection/queue authority requires injected IPC failure outside browser QA. | prevents blocked PDF command queue |
| frontend-state-license | `src/state/updateLicense.test.ts` — checkForBackgroundUpdate > never reads Keychain-backed lifecycle state or sends license credentials | A valid E2E journey cannot inspect native keyring calls or verify credential absence at bridge boundary. | prevents secret leakage |
| frontend-state-license | `src/state/updateLicense.test.ts` — artifact authorization > uses the signed entitlement, never the activation token, for paid artifacts | A valid E2E journey cannot inject signed/native entitlement responses while observing artifact routing. | prevents unpaid artifact install |
| frontend-state-license | `src/state/updateLicense.test.ts` — artifact authorization > fails closed when a paid update has no signed entitlement | A valid E2E journey cannot inject missing signed entitlement at native authority boundary. | prevents unpaid artifact install |
| frontend-state-license | `src/state/updateLicense.test.ts` — activateUpdateLicense — awaits keyring device-id reconcile (V-A) > activates with the keyring device id, not a throwaway sync UUID, when the keyring resolves before activation fires | A valid E2E journey cannot deterministically control keyring/native identity promise ordering. | prevents activation with unbound identity |
| frontend-state-license | `src/state/updateLicense.test.ts` — activateUpdateLicense — awaits keyring device-id reconcile (V-A) > fails closed if native identity creation does not resolve within the timeout | A valid E2E journey cannot force native identity timeout while observing activation request. | prevents activation with unbound identity |
| frontend-state-license | `src/state/tauriBridge.test.ts` — readDocument binary stream URLs > uses the opaque stream token instead of the file path for binary asset URLs | A valid E2E journey cannot inspect IPC arguments to prove opaque token use instead of path use. | prevents path leakage and unauthorized binary reads |
| frontend-state-license | `src/state/tauriBridge.test.ts` — writeDocument source identity > forwards expected source SHA for guarded in-place saves | A valid E2E journey cannot inspect guarded native write arguments carrying source identity. | prevents stale document overwrite |
| frontend-state-license | `src/state/tauriBridge.test.ts` — commitPdfSave > propagates a WriteConflict rejection (expired/replayed/mismatched token) unmodified | A valid E2E journey cannot inject typed native WriteConflict rejection modes at IPC boundary. | prevents unsafe save retry |

Rust rows are lexical policy entries enforced by `scripts/check-rust-regression-guards.mjs`; this inventory does not claim Cargo execution. Browser QA manifests are tracked separately from Vitest exceptions. E2E runners are tooling CLI (8 expanded rows), runtime-config subprocess (10 rows), functions HTTP (9 assertions), and documents browser workflows. Root review is required before `--check-policy` becomes a required gate.
## Inline guard census

`check-regression-guards.mjs` marker detector has seven generated fixture assertions covered by `scripts/test-tooling-e2e.test.mjs` CLI workflow, so current inline self-test census is zero. `scripts/check-docx-fidelity.mjs` is a separate non-E2E integration gate: it directly imports `scripts/lib/docx-fidelity-core.mjs` and loops 24 mandatory + one optional DOCX fixture; those evaluations are included in pending formats scope, not hidden as E2E.

| Source | Cases |
|---|---|
| `scripts/check-regression-guards.mjs` | `it.skip catches common skipped tests`; `test.only catches focused tests`; `describe.todo catches todo suites`; `it.concurrent.only catches chained focused tests`; `test.each(...).skip catches table skipped tests`; `plain tests are allowed`; `words in assertions are allowed` |

## Guard/config reroutes

Current guard machinery still hard-requires microtest snippets. Move product behavior proof to E2E receipts or exact policy names before global cap enforcement:

| Guard | Defect | Required reroute |
|---|---|---|
| `scripts/check-rust-regression-guards.mjs: APPROVED_RUST_TESTS` | Static Rust guard owns exact 18-name set; this inventory mirrors names without running Cargo. | Keep exact named-set check plus native receipts. |
| `scripts/check-regression-guard-cases.mjs: requiredGuards` | 29 exact snippets pin individual test bodies and block deletion after E2E replacement. | Move product behavior proof to workflow receipts; retain only ledger rows for unreachable faults. |
| `requiredGuards: App New text, Txt focus border, Sidebar rail` | Shell microtests are hard-required despite shell E2E workflows. | qa-shell-consolidation receipts. |
| `requiredGuards: checkout, CORS, and rateLimit test snippets` | Worker contracts are pinned as unit snippets rather than an executable worker contract suite. | Worker E2E/contract runner; planned functions/Node exception count is zero. |
| `requiredGuards: HTML CSP test snippets` | HTML security microtests are pinned alongside browser QA that exercises rendered CSP/sandbox behavior. | qa-html-interactive and qa-html-consolidation receipts; retain only five HTML edge rows. |
| `requiredGuards: Settings/updateLicense/diagnostics snippets` | State and license microtests are hard-required without a global budget check. | Browser lifecycle receipts plus eight frontend state/license ledger rows. |
| `requiredGuards: releaseTruth, windowsSigning, vendor-upgrade snippets` | Release/configuration checks are counted as test-file retention requirements. | Release artifact/provenance E2E or executable release gates; no extra ledger rows. |
| `vite.config.ts test.include/exclude and check-regression-guards COLLECTED_TEST_RE` | Collection boundary is hardcoded, but it is a harness boundary rather than a case-retention requirement. | Keep boundary; remove any future case-count or named-test floor. |

`vite.config.ts` collection include/exclude remains a harness boundary and does not justify retaining cases. `check-regression-guards.mjs` has no quantity floor for Vitest; Rust exact-set enforcement belongs to `check-rust-regression-guards.mjs`.

## Retention and conversion rule

An isolated case is retained only when it demonstrates a unique failure unreachable through valid user input. Current retained-guard examples are `rejects overlapping patches`, `rejects a patch outside the mutation boundary`, `rejects a mutation boundary that leaks out of the impact boundary`, `rejects an impact boundary outside the editable body`, `rejects a stale exact slice (expectedText guard)`, and `a stale inverse fails closed instead of guessing`. Each retained case needs its exact failure and boundary recorded beside its replacement coverage.

Unconverted areas include source serialization/source-map edges, HTML mutation/sandbox safety, PDF save planning, native IPC authority, external-file conflicts, session restoration races, listener freshness, licensing/update failures, and async preference hydration. They are conversion backlog, not justification for keeping every case.

The thousands-scale goal remains open: saved r4 execution is 892 Vitest cases / 124 files, Rust lexical policy retains 18 rows, DOCX mandatory receipt is PASS, and shell ledger still has 478 candidates pending primary receipt. Do not treat this pre-final snapshot as closure; root must collect fresh final evidence after shell cleanup, then regenerate appendix from that snapshot while preserving baseline and checkpoint evidence.
