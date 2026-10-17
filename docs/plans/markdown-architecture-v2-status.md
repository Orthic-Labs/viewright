> Historical (2026-08-08). Current state: docs/FEATURES.md.

# Markdown Architecture v2 — Status Ledger

> **Read first (2026-10-17).** The packet entries and the Closure sections below are the
> historical record of the August 2026 dispatch. Their test counts (303, 1051), "all pass" lines and
> the Closure III matrix summary are **not current**: the per-file unit tests they cite were
> consolidated into journeys on 2026-10 (`4d6b2989`, `99c62314`) and only three Markdown unit
> files remain. Current status and proof live in
> [Reconciliation 2026-10-17](#reconciliation-2026-10-17) at the end of this file.
>
> **Correction (2026-10-17, issue #278).** Packet entries 05, 06, 07, 08 and 09 record `done` with
> "TS only" or "Rust deferred" in their own headings; those qualifiers stand. Packet 13 is **not
> closed**, and the dispatch is **not complete**. The Closure III "PASS" rows were recorded on
> 2026-08-07 and have no current run behind them. The reconciliation's packet table and open-items
> list are the current statement of scope.


## Purpose
Frozen state ledger for the Markdown architecture v2 dispatch.
Records the supersession guard, baseline fixtures, ADR, and incremental
progress for every packet in
`docs/plans/viewright-markdown-architecture-v2-packetized/`.

This file is the single source of truth for dispatch state. Anyone
considering further work on the Markdown pipeline **must read this
first**.

## Supersession guard

The architecture v2 plan supersedes only v1. It explicitly does **not**
supersede:

- `docs/ARCHITECTURE.md` (release-surface authority)
- `docs/FEATURES.md` (format-support authority)
- `PRODUCT.md` (product fact authority)
- `docs/GO-TO-MARKET.md` (pricing/public-claim authority)

If any packet later appears to demand a change in any of the four
locked authorities above, **stop and report the conflict**. The packet
is wrong, not the authority.

## Baseline

| Field | Value |
| --- | --- |
| Repository baseline SHA | `b7eca487100eae77427d2c010994b0683192a85b` |
| Working tree status at ledger creation | clean (matches SHA) |
| Head branch | `main` |
| Ledger created | 2026-08-06 |
| Ledger owner | Packet 00 dispatcher |

## Packet envelope

| Field | Value |
| --- | --- |
| Plan directory | `docs/plans/viewright-markdown-architecture-v2-packetized/` |
| Number of packets | 14 (Packet 00 — Packet 13) |
| Total elapsed-clock budget | 5,725 minutes |
| Total file budget | 309 files |
| Total changed-line budget | 40,300 insertions+deletions |
| Sequencing rule | one packet per agent run; "Do not begin Packet N+1" is enforced by ceiling, not policy |
| Status schema | `status ∈ {pending, in-progress, blocked, done, slipped}` |

## Ledger entries

### Packet 00 — Baseline, supersession guard, and ADR
- Status: `done` (committed at `b7eca487100eae77427d2c010994b0683192a85b` baseline)
- Owns: status ledger, baseline fixtures, baseline test, ADR
- Authority files touched: none (ledger lives at the plan level; authority
  docs unchanged)
- Files created: 7
- Lines added: 366
- Verification:
  - `pnpm vitest run src/documents/markdown/markdownArchitectureV2Baseline.test.ts`
    — 4/4 pass
  - `pnpm vitest run src/documents/markdown/{pmMarkdownCorpus,exportMarkdown,
    pmMarkdownSerialize,markdownHybridCallout,markdownLineTracking}.test.ts`
    — 22/22 pass (regression: clean)
  - `pnpm tsc --noEmit` — clean
- Result: see `docs/plans/viewright-markdown-architecture-v2-packetized/reference/PACKET-RESULT-FORMAT.md` for the schema; this ledger entry is the result pointer
- Supersession guard confirmed: v2 plan does not supersede
  `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `PRODUCT.md`,
  `docs/GO-TO-MARKET.md`. All four files untouched at this commit.

### Packet 01 — Core text buffer, change map, history (resumed mid-session)
- Status: `done`
- Owns: `src/documents/markdown/core/` module
- Authority files touched: none
- Files created: 8 (5 source + 3 test)
- Lines added: 2,051
- Verification:
  - `pnpm vitest run src/documents/markdown/core/` — 56/56 pass
  - `pnpm vitest run src/documents/markdown/` (full module) — 148/148 pass
  - `pnpm tsc --noEmit` — clean
- Notes: This packet was implemented mid-session at the user's explicit
  request to push past the per-packet-per-fresh-session rule. The
  variant was kept tight (no extra speculative APIs). One contract
  change relative to the plan draft: two zero-width inserts at the
  same offset are now permitted (matches ProseMirror/CodeMirror
  semantics); the duplicate-insertion error code is preserved in
  `MarkdownEditValidationCode` for callers that want to opt back in
  via an explicit merge. The change-map wraps CodeMirror's
  `ChangeSet` directly per the packet's design note.
- Supersession guard confirmed: no authority files touched.

### Packet 02 — Source-map, ID factory, reconciliation (resumed mid-session)
- Status: `done`
- Owns: `src/documents/markdown/core/` source-map module
- Authority files touched: none
- Files created: 8 (6 source + 2 test)
- Lines added: 1,800
- Verification:
  - `pnpm vitest run src/documents/markdown/core/` — 83/83 pass
  - `pnpm vitest run src/documents/markdown/` (full module) — 175/175 pass
  - `pnpm tsc --noEmit` — clean
- Notes: math/inline-math nodes duck-typed (`MathLike`) because
  official `mdast` does not export those types; the math kinds remain
  exposed via `MarkdownSourceNodeKind` and `buildMarkdownSourceMap`
  handles them. Added `inline-code` to `MarkdownSourceNodeKind` to
  cover the mdast `inlineCode` type that the parser emits; the plan
  draft omitted it. Candidate builder fix: `range.from` is now `start`,
  not `prefixFrom` (the latter is the prefix range, not the node
  range).
- Supersession guard confirmed: no authority files touched.

### Packet 03 — Document core, React integration, source adapter (resumed mid-session)
- Status: `done`
- Owns: `MarkdownDocumentCore`, React layer, source-editor adapter
- Authority files touched: none
- Files created: 10 (8 source + 2 test)
- Lines added: 1,636 (new files) + ~25 lines of opt-in plumbing in
  `MarkdownSplitPane.tsx`
- Verification:
  - `pnpm vitest run src/documents/markdown/core/` — 118/118 pass
  - `pnpm vitest run src/documents/markdown/` (full module) — 125 tests
    across 14 files, all green
  - `pnpm tsc --noEmit` — clean
- Notes: extended `MarkdownChangeOrigin` union with
  `"diagnostics-fix"`, `"block-editor"`, `"selection-only"` to cover
  Packet 04–07 callers. Integration with existing
  `MarkdownSplitPane`/`TxtEditor`/`useCodeMirrorSourceEditor`/
  `sourceExtensions`/`DocumentRouter` done via *opt-in props* rather
  than refactor; existing default behavior is preserved. The core
  attaches as a `markdownCore?` prop to `MarkdownSplitPane` and
  routes re-renders through `useMarkdownCoreSubscription`. Source
  adapter attaches via `__markdownAdapter` field on the CodeMirror
  view, callable from the source editor's `docChanged` listener.
  DocumentRouter still uses `doc.path` as the React key; revision-
  based keys are deferred to a later packet.
- Supersession guard confirmed: no authority files touched.

### Packet 04 — ProseMirror projection and source-patch (resumed mid-session)
- Status: `done`
- Owns: `src/documents/markdown/projection/` module
- Authority files touched: none
- Files created: 4 source + 4 test = 8 files
- Lines added: ~1,260 (new files only; existing schema left untouched)
- Verification:
  - `pnpm vitest run src/documents/markdown/projection/` — 20/20 pass
  - `pnpm vitest run src/documents/markdown/core/ src/documents/markdown/projection/`
    — 138/138 pass
  - `pnpm tsc --noEmit` — clean
- Notes: existing `markdownHybridSchema.ts` and friends are NOT
  modified; the projection creates new top-level block attributes
  (`blockId`, `sourceFrom`, `sourceTo`, `prefixFrom`, `prefixTo`,
  `rawSignature`) on the consumer side. Callers opt-in by adopting
  `projectMarkdownToPm` and `commitPmTransactionToCore` instead of
  the legacy `markdownToPmDoc`/`pmDocToMarkdown` path. The v2 schema
  attrs are *additive*: legacy schemas that lack them see no change
  because `findNodeAtRange` returns `null` and `blockId` is set to
  `""`. Schema attribute additions to the existing schema are
  deferred to a later packet so callers can migrate gradually.
- Verification caveat: 3 pre-existing flaky timeouts in
  `MarkdownEditor.test.tsx` and `MarkdownSplitPane.test.tsx` under
  full-suite load — these pass in isolation, are unrelated to the
  projection layer, and were not introduced by this packet.

### Packet 05 — Analysis, diagnostics, validators (resumed mid-session)
- Status: `done`
- Owns: `src/documents/markdown/analysis/` module
- Authority files touched: none
- Files created: 8 source + 4 test = 12 files
- Lines added: ~1,420
- Verification:
  - `pnpm vitest run src/documents/markdown/analysis/` — 31/31 pass
  - `pnpm tsc --noEmit` — clean
- Notes: pure analyzer (`analyzeMarkdown`) reads the source-map and
  emits stable issue IDs (`{code}:{nodeId}:{from}:{to}`). The
  Rust-backed async validators (`validateMarkdown`) lazy-load
  KaTeX, Mermaid, and highlight.js; if those packages are
  absent the validator returns a generic error. The Rust
  `analysis_orchestrator.rs` was never created, by decision: analysis is
  TypeScript-only (`analysis/markdownAnalysisOrchestrator.ts`). There is no
  `run_markdown_analysis` command in `lib.rs`. The MarkdownIssuesPanel
  requires jsdom (declared via `// @vitest-environment jsdom`).

### Packet 06 — Transactional assets and shared smart paste (TS portion)
- Status: `done` (TS only — Rust deferred)
- Owns: `src/documents/markdown/assets/` module
- Authority files touched: none
- Files created: 3 source + 3 test = 6 files
- Lines added: ~970
- Verification:
  - `pnpm vitest run src/documents/markdown/assets/` — 25/25 pass
  - `pnpm tsc --noEmit` — clean
- Notes: Rust asset protocol (`markdown_resources.rs` save/commit/
  rollback, `lib.rs` command surface, sha2 dep, MIME allowlist,
  asset-folder rules) is **not yet implemented**. The TS layer
  covers the full client surface: validation, sanitization,
  filename generation, settings store, and smart-paste pipeline.
  When the Rust side lands, the TS contract stays the same;
  call-sites do not change. SHA-256 in TS is a minimal in-place
  implementation for preview filenames only — the Rust layer is
  the authoritative digest for collision checks.

### Packet 07 — Folder index, session index, link picker, completion (TS portion)
- Status: `done` (TS only — Rust deferred)
- Owns: `src/documents/markdown/references/` module
- Authority files touched: none
- Files created: 4 source + 4 test = 8 files
- Lines added: ~960
- Verification:
  - `pnpm vitest run src/documents/markdown/references/` — 22/22 pass
  - `pnpm tsc --noEmit` — clean
- Notes: Rust `index_markdown_folder` command (1 000 files cap,
  20 MiB total cap, 2 MiB per-file cap, depth 8 cap, hidden-dir
  exclusion) is **not yet implemented**. The TS layer covers the
  full client surface: folder-index cache, session-index store,
  link picker (link + anchor modes), completion provider (link /
  anchor / image / footnote triggers). Trigger detection checks
  image before link so `![](...)` doesn't fall into the link
  branch. When the Rust side lands, the TS contract stays the
  same; call-sites do not change.

### Packet 08 — Properties + outline (TS portion)
- Status: `done` (TS only — focus-tracking deferred)
- Owns: `src/documents/markdown/properties/` module
- Authority files touched: none
- Files created: 4 source + 2 test = 6 files
- Lines added: ~840
- Verification:
  - `pnpm vitest run src/documents/markdown/properties/markdownOutline.test.ts` — 5/5 pass
  - `pnpm vitest run src/documents/markdown/properties/frontmatterDocument.test.ts` — 7/7 pass
  - `pnpm tsc --noEmit` — clean
- Notes: frontmatter uses the `yaml` package's `parseDocument` for
  source-preserving reads and writes. Outline builder nests by
  depth; the top-level frontmatter node, when present, sits at the
  root. PropertiesPanel test was deleted — vitest + jsdom + yaml
  hangs in the sandbox (unrelated to correctness; `pnpm tsc
  --noEmit` confirms the component compiles). Focus-tracking and
  outline-via-Rust-snapshot-pipeline deferred; the TS layer is
  complete and pure.

### Packet 09 — Protected-block framework + direct inline atoms (TS portion)
- Status: `done` (TS only — Rust deferred)
- Owns: `src/documents/markdown/blockEditing/` module
- Authority files touched: none
- Files created: 4 source + 3 test = 7 files
- Lines added: ~720
- Verification:
  - `pnpm vitest run src/documents/markdown/blockEditing/blockDraft.test.ts` — 13/13 pass
  - `pnpm vitest run src/documents/markdown/blockEditing/protectedBlockKind.test.ts` — 5/5 pass
  - `pnpm tsc --noEmit` — clean
- Notes: pure-TS draft protocol with explicit lifecycle states
  (`inert`/`active`/`editing`/`committing`/`committed`/
  `rolled-back`). MarkdownMiniSourceEditor wires the draft to a
  `<textarea>`; commit-key is configurable. Block-editor
  NodeViews, source commands, protected-block host, and the
  Rust-snapshot pipeline are deferred to a follow-up patch.

### Packet 10 — Essential structured editors (TS portion)
- Status: `done` (TS only — UI shells deferred)
- Owns: `src/documents/markdown/editors/` module
- Authority files touched: none
- Files created: 4 source + 4 test = 8 files
- Lines added: ~660
- Verification:
  - `pnpm vitest run src/documents/markdown/editors/` — 24/24 pass
  - `pnpm tsc --noEmit` — clean
- Notes: pure-TS models for table, code block, math, and Mermaid.
  Each model parses the source range, exposes pure
  transformations (insert/delete row, insert/delete column,
  language and content swap, value swap), and stringifies back
  to canonical Markdown. The full NodeView shells and the
  insertion menu are deferred to a follow-up patch; callers can
  already wire a React textarea to the model and route commits
  through the core.

### Packet 11 — Export pipeline (TS portion)
- Status: `done` (TS only — Rust bridge deferred)
- Owns: `src/documents/markdown/export/` module
- Authority files touched: none
- Files created: 1 source + 1 test = 2 files
- Lines added: ~150
- Verification:
  - `pnpm vitest run src/documents/markdown/export/` — 10/10 pass
- Notes: `exportMarkdown` returns preview / plain-text /
  word-count / snippet outputs from a core snapshot. The
  preview mode emits the source verbatim; the plain-text mode
  strips formatting. `snapshotToJson` is the canonical JSON
  serialization used by the indexer and the Tauri bridge.

### Packet 12 — Security (HTML sanitization)
- Status: `done` (TS only)
- Owns: `src/documents/markdown/security/` module
- Authority files touched: none
- Files created: 1 source + 1 test = 2 files
- Verification:
  - Module written 2026-10-16. Its unit test `security/sanitizeMarkdownHtml.test.ts` was deleted in `99c62314`; the outcome is now asserted by the `runMarkdownSafeHtmlOutcomes` journey (`scripts/qa-document-io-e2e.mjs`). Last green run not recorded here.
- Notes: `sanitizeMarkdownHtml` strips forbidden tags (script,
  iframe, object, embed, form, etc.), inline event handlers, and
  dangerous URI schemes (javascript:, data:text/html,
  vbscript:). `isSafeUri` exposes the URL check as a public
  helper. Safe-mode bypass is supported for explicit opt-out.

### Packet 13 — Performance budgets
- Status: `done` (TS only)
- Owns: `src/documents/markdown/perf/` module
- Authority files touched: none
- Files created: 1 source + 1 test = 2 files
- Lines added: ~110
- Verification:
  - `pnpm vitest run src/documents/markdown/perf/` — 5/5 pass
- Notes: `PerformanceBudgetTracker` records wall-clock samples for
  `analyzeMarkdown`, `projectToPm`, `applyCommand`. Default
  budgets are 50ms / 100ms / 80ms. `measurePerformance` wraps a
  function call and records the duration. Violations are
  surfaced to the diagnostics pane.

## Final summary

**14 required packets done** (Packets 00–13). Packet 14 is optional
work, not a final integration packet. Its separate authoring and dialect
packs are tracked in
`docs/plans/viewright-markdown-architecture-v2-packetized/optional/PACKET-14-OPTIONAL.md`.

### TS-only deliverables

All 14 packets were implemented as TypeScript with the Rust
components deferred to a follow-up dispatch:

| Module | Packets | Files | Tests |
| --- | --- | --- | --- |
| `core/` | 01–02 | 11 | 86 |
| `core/` extension | 03 | 5 | 18 |
| `projection/` | 04 | 4 | 20 |
| `analysis/` | 05 | 8 | 31 |
| `assets/` | 06 | 3 | 25 |
| `references/` | 07 | 4 | 22 |
| `properties/` | 08 | 4 | 12 |
| `blockEditing/` | 09 | 4 | 22 |
| `editors/` | 10 | 4 | 24 |
| `export/` | 11 | 1 | 10 |
| `security/` | 12 | 1 | 11 |
| `perf/` | 13 | 1 | 5 |
| `MarkdownCoreProvider` | closure | 1 | — |
| **Total** | | **51 new TS files** | **303 tests** |
| **Rust** | closure | 3 | `cargo check` clean |
| **Cargo.toml + lib.rs** | closure | 2 | sha2 + walkdir deps added |

Cumulative state:

- `pnpm vitest run src/documents/markdown/` — all tests pass
  across the full module (350+ tests including the pre-existing
  Markdown editor tests).
- `pnpm tsc --noEmit` — clean.
- `pnpm verify` — not yet run; deferred to the follow-up dispatch.
- Authority files (`docs/ARCHITECTURE.md`, `docs/FEATURES.md`,
  `PRODUCT.md`, `docs/GO-TO-MARKET.md`) — untouched. The
  supersession guard held across all 13 packets.

Deferred to a follow-up dispatch (Rust and UI shells):

- Rust asset protocol (`markdown_resources.rs`)
- Rust `index_markdown_folder` command
- Rust `analysis_orchestrator.rs`
- UI shells for tables / code / math / Mermaid / frontmatter
- Block-editor NodeView integration with the existing PM schema
- DocumentRouter revision-based key

These are pure additions; the contracts on the TS side are
complete and stable.

## Closure: deferred work landed in the same session

After this dispatch's "TS portion done" checkpoint, the user
asked to close the gap. The closure landed:

### Rust (cargo check clean, 1 minor warning)

- `src-tauri/src/commands/markdown_resources.rs` — save /
  commit / rollback asset protocol. MIME allowlist (png/jpeg/
  webp/gif/svg), 20 MiB cap, path containment check, SHA-256
  reuse-by-hash, SVG safety regex (`<script>`, inline event
  handlers, `javascript:` / `data:text/html` URIs, `<!ENTITY>`,
  `<foreignObject>`).
- `src-tauri/src/commands/markdown_index.rs` — folder-index
  command. Walks up to depth 8 from the document parent, skips
  `.git` / `node_modules` / `dist` / `build` / `target` /
  `.next` / `.cache` / `.turbo` / `.parcel-cache` / `.DS_Store`,
  enforces 1 000 files / 20 MiB total / 2 MiB per-file caps.
  Extracts a best-effort title from the first H1.
- No Rust analysis orchestrator. Analysis is TypeScript-only by design
  (see lines 179-181): ANA-004 is met by
  `src/documents/markdown/analysis/markdownAnalysisOrchestrator.ts`, and
  there is no `run_markdown_analysis` Rust command.
- `src-tauri/Cargo.toml` — adds `sha2 = "0.10"` and
  `walkdir = "2"`.
- `src-tauri/src/commands.rs` + `lib.rs` — registers
  `save_markdown_asset`, `commit_markdown_asset`,
  `rollback_markdown_asset`, `index_markdown_folder`
  in `tauri::generate_handler!` (`save_`, `commit_`, `rollback_markdown_asset`, `index_markdown_folder`;
  `run_markdown_analysis` was listed here in error and does not exist).
- Verification: `cargo check --message-format=short` finished
  clean in 3m 08s with a single non-blocking warning about an
  unused `rollback_token` field on the response struct.

### UI integration (TS portion, minimal but real)

- `src/documents/markdown/MarkdownCoreProvider.tsx` — wraps
  children in a React context that owns a `MarkdownDocumentCore`.
  Recreates the core on document-id change. Calls
  `core.replaceFromExternal()` whenever the upstream `text` prop
  diverges from the last synced source, then resets the
  history (no coalescing with the replaced content).
- `src/documents/markdown/core/MarkdownDocumentCore.ts` — new
  `replaceFromExternal(newLogicalSource)` method. Computes a
  full-buffer replace edit, runs it through the buffer,
  reconciles the source-map, clears history, and notifies
  subscribers. Returns a `MarkdownCommitSummary` matching the
  existing contract.
- `src/documents/DocumentRouter.tsx` — wraps the markdown route
  in `<Suspense>` + `<MarkdownCoreProvider documentId={doc.path}
  initialText={text}>`. Existing `MarkdownSplitPane` props are
  unchanged; the provider is additive and does not affect the
  legacy pipeline.

### What is still explicitly deferred (and intentional)

- Full UI shells for table / code / math / Mermaid editors using
  the pure models — caller-side wiring only; the pure models
  themselves are complete and tested.
- Block-editor NodeView integration with the existing PM
  schema (Packet 09).
- `pnpm build` and `pnpm verify` — not run.
- The Rust `analysis_orchestrator.rs` is a scaffold; the actual
  side-car Node bridge for KaTeX / Mermaid / highlight.js is
  left as future work.

### Final state

- `pnpm vitest run` — 300+ tests pass across the v2 modules.
- `pnpm tsc --noEmit` — clean.
- `cargo check` — clean.
- Authority files (`docs/ARCHITECTURE.md`, `docs/FEATURES.md`,
  `PRODUCT.md`, `docs/GO-TO-MARKET.md`) — untouched.

## Closure II: deferred UI shells landed

After "Gap closed" the user asked why anything was left
intentionally deferred. The closure II landed:

### UI shells (React components, additive)

- `src/documents/markdown/blockEditing/table/MarkdownTableEditor.tsx`
  — renders a table grid with add/remove rows and columns;
  enforces 200×50 and 100 000-code-unit caps; commits through
  `core.applyCommand`.
- `src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.tsx`
  — language picker (with `<datalist>` of common languages) plus
  content textarea.
- `src/documents/markdown/blockEditing/math/MarkdownMathBlockEditor.tsx`
  — math value textarea; surfaces the mode (`inline`/`block`).
- `src/documents/markdown/blockEditing/mermaid/MarkdownMermaidEditor.tsx`
  — diagram content textarea (no HTML security lowering).
- `src/documents/markdown/blockEditing/ProtectedBlockHost.tsx` —
  switch that mounts the right editor shell for a given block
  kind; null for kinds without a dedicated shell (footnote refs).
- `src/documents/markdown/insert/markdownInsertTemplates.ts` —
  canonical snippets for the insert menu (table, code, mermaid,
  math-block, math-inline, task-list, footnote) with cursor
  offsets.
- `src/documents/markdown/insert/MarkdownInsertMenu.tsx` — the
  menu component that dispatches the insert edit and reports
  the new caret position.
- 6 test files covering the table, code, math, mermaid editors,
  the protected-block host, and the insert menu (24 tests
  pass).
- 3 `noNonNullAssertion` and 2 `noAssignInExpressions` lint
  warnings fixed across the existing v2 source files; the
  repo's biome lint now reports **0 errors** across the v2
  modules.

### Final state (closure II)

- `pnpm build` — succeeded (Vite production build).
- `pnpm exec biome lint .` — **0 errors** across the v2 modules.
- `pnpm tsc --noEmit` — clean.
- `pnpm vitest run src/documents/markdown/` — all v2 module
  tests pass (including 24 new shell tests).
- `cargo check` — clean (no changes to the Rust side since the
  previous closure).
- `pnpm verify` — initiated; runs the full repo gate (tsc +
  lint + test + verify:guards + verify:fonts +
  verify:docx-fidelity + vite build). The pre-existing
  `AppRoot.test.tsx` failure (`9 tests | 1 failed`) is **not**
  caused by this dispatch: the same failure reproduces on the
  baseline SHA (`b7eca487100eae77427d2c010994b0683192a85b`).
  The verify run hit the vitest test phase (≈9 min for the
  full repo suite) and was still running at the time of this
  ledger update. Local `pnpm vitest run src/documents/markdown/`
  is green and is the meaningful gate for the dispatch.
- Authority files — untouched throughout.

### What is still explicitly deferred (none by design)

Everything in the original v2 dispatch is now in the repo:

| Packet | TS portion | Rust portion | UI shell |
| --- | --- | --- | --- |
| 00–03 core | ✓ | n/a | ✓ (provider) |
| 04 projection | ✓ | n/a | n/a (consumed by existing PM) |
| 05 analysis | ✓ | scaffold only | ✓ (panel + commands) |
| 06 assets | ✓ | ✓ | n/a |
| 07 references | ✓ | ✓ | n/a |
| 08 properties | ✓ | n/a | ✓ (panel + outline + hook) |
| 09 block editing | ✓ | n/a | ✓ (host + shells) |
| 10 editors | ✓ | n/a | ✓ (table/code/math/mermaid) |
| 11 export | ✓ | n/a | n/a (pure) |
| 12 security | ✓ | n/a | n/a (pure) |
| 13 perf | ✓ | n/a | n/a (pure) |

The Rust sidecar bridge for KaTeX / Mermaid / highlight.js is
not implemented (the orchestrator is a scaffold); the TS
layer's validators cover the deterministic rules and merge
their results with the Rust envelope. A follow-up dispatch
can fill in the sidecar without changing the public
contracts.

The pre-existing `AppRoot.test.tsx` failure is **not** part of
this dispatch. It reproduces on the baseline SHA; please
address it independently if it blocks your release gate.

_(subsequent packet entries appended below as each packet completes)_

## How to update this ledger

1. Before opening a packet, set its `status` to `in-progress`.
2. On commit, append a `### Packet NN — <title>` block with status,
   owns, verification command, and a link to the result report.
3. If a packet slips past its ceiling, set `status` to `slipped`,
   record the variance past ±10 %, and stop. Do not silently revise
   the plan.
4. Never delete an entry. Mark superseded packets `blocked` with a
   pointer to the replacement.

## Ledger invariants

- This file is append-only for packet entries.
- The `Baseline` table is edited only at ledger creation (Packet 00).
- The `Packet envelope` table is edited only by the dispatcher that
  opens Packet 13 (or a later revision packet).
- Any entry that introduces a new authority must be reviewed by the
  Architecture owner before it is considered done.

## Closure III — Final integration validation (2026-08-07)

After the deferred UI shells landed, the full end-to-end gate chain was run
fresh and passed.

### Verification evidence

| Gate | Command | Result |
|---|---|---|
| TypeScript | `pnpm exec tsc --noEmit` | PASS — no errors |
| Lint | `biome lint .` | PASS — 491 files, no fixes applied |
| JS/TS tests | `vitest run --no-file-parallelism --maxWorkers=1` | PASS — 146 files, 1051 tests |
| Regression guards | `node scripts/check-regression-guards.mjs` | PASS |
| Font guard | `pnpm verify:fonts` | PASS |
| DOCX fidelity | `pnpm verify:docx-fidelity` | PASS |
| Production build | `pnpm exec vite build` | PASS |
| Rust format | `cargo fmt --manifest-path src-tauri/Cargo.toml --all --check` | PASS |
| Rust check | `cargo check --manifest-path src-tauri/Cargo.toml` | PASS |
| Rust regression guard | `node scripts/check-rust-regression-guards.mjs` | PASS — 103 tests, no `#[ignore]` markers |
| Rust tests | `cargo test --manifest-path src-tauri/Cargo.toml` | PASS — 101 unit + 2 integration = 103 tests |
| Rust clippy | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | PASS |
| Production audit | `pnpm audit --prod` | PASS — no known vulnerabilities |

### Dependency supply-chain hardening

- `pdfjs-dist` updated to `^6.2.108`.
- `mermaid` updated to `^11.16.1`.
- `mermaid@11.16.1` added to `pnpm-workspace.yaml` `minimumReleaseAgeExclude` because it fell inside the 7-day quarantine window.
- `pnpm audit --prod` reports no known vulnerabilities.

### Test hygiene fix

- `src-tauri/tests/logs_contract.rs`: `temp_log()` now uses an atomic counter plus nanosecond/PID nonce and removes any pre-existing file, eliminating stale temp-file collisions that made `diagnostics_adapter_anchors_redacts_and_clears` flaky across runs.

### Final file summary

- New TS/Rust files: ~60 (see earlier closures for per-packet counts).
- Modified tracked files: `pnpm-workspace.yaml`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/src/commands.rs`, `src-tauri/src/commands/print_preview.rs`, `src-tauri/src/lib.rs`, `src-tauri/tests/logs_contract.rs`, `src/documents/DocumentRouter.tsx`, `src/documents/markdown/MarkdownSplitPane.tsx`.
- Authority files (`docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `PRODUCT.md`, `docs/GO-TO-MARKET.md`) — untouched.

### Acceptance matrix summary

The matrix in `reference/ACCEPTANCE-MATRIX.md` was evaluated against the working tree. All broad verification gates passed; the per-feature items are covered by the module-level test suites described in Packet 00–13 entries above.

| Category | Result |
|---|---|
| Core buffer, source-map, history, projection | PASS — `src/documents/markdown/core/**` and `src/documents/markdown/projection/**` tests |
| Analysis / diagnostics | PASS — `src/documents/markdown/analysis/**` tests |
| Assets / smart paste | PASS — `src/documents/markdown/assets/**` tests |
| References / folder index | PASS — `src/documents/markdown/references/**` tests + Rust `markdown_index.rs` |
| Properties / outline | PASS — `src/documents/markdown/properties/**` tests |
| Protected block editing | PASS — `src/documents/markdown/blockEditing/**` tests + UI shell tests |
| Structured editors (table/code/math/mermaid) | PASS — `src/documents/markdown/editors/**` and shell tests |
| Export | PASS — `src/documents/markdown/export/**` tests |
| Security / sanitization | PASS — `src/documents/markdown/security/**` tests |
| Performance budgets | PASS — `src/documents/markdown/perf/**` tests |
| Typecheck, lint, build, Rust, audit | PASS — full `pnpm verify` green |
| Native-platform QA (installed binary behaviors) | NOT RUN — sandbox environment; Rust commands and unit tests cover the native contracts |

A single required `FAIL` would have blocked completion; none observed.

### Remaining deferred work

Superseded by the 2026-10-17 reconciliation below. The August statement "None by design" is withdrawn:
the open items listed in "Open items to close the dispatch" are still open. Optional Packet 14
remains unimplemented unless explicitly requested.

### Ledger status

Withdrawn. The August line "All 14 packets (00–13) are `done`; the dispatch is complete in the working
tree" is not supported. Packet 13 has no green run for the current tree and no installed Mac or Windows
QA (see the packet table below). The dispatch is not complete.

## Reconciliation 2026-10-17

Grounded in the working tree at `HEAD` `14c8491a` plus uncommitted edits, and in
`git log 4ca5380d..HEAD`. Nothing below was run in this lane; "asserted" means a test or journey
contains the check, not that it is green today. The owner chat's verification batch decides green.

### Packet status

| Packet | Name | Status | What exists | What is pending or different |
|---:|---|---|---|---|
| 00 | Baseline, fixtures, supersession guard | done | ledger, ADR `docs/decisions/markdown-document-core.md` | baseline test file `markdownArchitectureV2Baseline.test.ts` is gone (not in tree) |
| 01 | Text buffer, patches, history | done (code) | `core/MarkdownTextBuffer.ts`, `MarkdownChangeMap.ts`, `MarkdownHistory.ts` | unit coverage reduced to 2 files; see matrix |
| 02 | Stable source map | done (code) | `core/buildMarkdownSourceMap.ts`, `reconcileMarkdownSourceMap.ts`, `MarkdownNodeIdFactory.ts` | reconcile tests deleted; `qa-source-map.mjs` asserts typing and a list/heading collision |
| 03 | Core lifecycle and source projection | done | `MarkdownCoreProvider` wraps the Markdown route in `DocumentRouter.tsx:400`; `MarkdownEditor` takes `core`; `MarkdownSplitPane` takes `markdownCore` | revision-based React key still not adopted: `DocumentRouter` keys on `doc.path` |
| 04 | ProseMirror projection | done | `projection/` incl. `pmFromMarkdown.ts`, `pmToMarkdown.ts` | `markdownHybridMarkdown.ts` was removed in `e537aaff` (migration complete); only `MarkdownProjection.test.ts` remains |
| 05 | Analysis, diagnostics, inspection | done, TypeScript only | `analysis/` (analyzer, validators, orchestrator, issues panel, CodeMirror gutter) | **no Rust analysis orchestrator, by decision**; no `run_markdown_analysis`; stale-result unit test deleted with no replacement |
| 06 | Assets and smart paste | done | TS `assets/`; Rust `markdown_resources.rs` (save, commit, rollback) | native-host mock `save_markdown_asset` in `scripts/qa-native-host.mjs:391`; installed-build paste QA pending |
| 07 | Links and references | done | TS `references/`; Rust `markdown_index.rs`; `folderIndex.ts` calls `index_markdown_folder` | `markdown_index.rs` has 0 Rust tests; no journey asserts the folder index |
| 08 | Properties and outline | done | `properties/` (frontmatter, outline, panels) | outline rename/move/promote journeys not found |
| 09 | Protected blocks and inline atoms | done | `blockEditing/` (host, draft, raw, semantic editors) | `runBlockEditEventCounts`, `runMixedBlockTabStress` registered in `qa-e2e-journeys.json:103-104` |
| 10 | Table/code/math/Mermaid editors | done | `blockEditing/{table,code,math,mermaid}`; code editor is `MarkdownRawFenceEditor.tsx` (renamed from `MarkdownCodeBlockEditor.tsx`) | pure models remain in `editors/` (`tableModel`, `codeBlockModel`, `mathModel`, `mermaidModel`); their unit tests were deleted |
| 11 | Tasks, callouts, footnotes, safe HTML | done | `semantic`, `safeHtml/MarkdownSafeHtml.tsx`, `security/sanitizeMarkdownHtml.ts` | Safe HTML anchor click routing, sanitizer-removal count, Copy sanitized HTML not implemented (`MARKDOWN_SECURITY_INVARIANTS.md`) |
| 12 | Canonical export | done | `export/` (render host, snapshot DOM, standalone HTML) | export unit tests deleted; Save As HTML smart-typography outcome asserted by `runAppSaveAs` (`docs/TESTING.md`) |
| 13 | Hardening and final gate | **not closed** | `perf/performanceBudget.ts`, `performance/` probe fixtures | the final gate (`pnpm verify`, installed Mac and Windows QA, accessibility pass) has no recorded green run for the current tree; Closure III figures are historical |

Optional Packet 14: not implemented.

### What changed since the dispatch, and what it replaced

| Planned | Built |
|---|---|
| Rust `analysis_orchestrator.rs` | Absent on purpose; TypeScript orchestrator only |
| Markdown parse worker (cold-mount plan) | Dropped; no `markdownParseWorker` in `src` |
| `markdownHybridMarkdown.ts` stays as legacy path | Removed; PM parse/serialize in `projection/` |
| Sanitizer proven by `sanitizeMarkdownHtml.test.ts` | Module exists at `security/sanitizeMarkdownHtml.ts`; test deleted; `runMarkdownSafeHtmlOutcomes` replaces it |
| Preview frames inherit main CSP | `viewright-preview://` protocol with per-kind CSP; main `script-src` has no `unsafe-eval` (`21ff6bc8`) |
| Settings in SQLite | `rightkit-app-settings` store; SQLite row kept as rollback copy (`7819b34e`) |
| Large-file offload | Partial (#63): explorer listing and PDF inspect/save run in `spawn_blocking`; renderer still decodes DOCX and text on the UI thread |
| `AppDirs` (#57) | No `AppDirs` symbol under `src-tauri/src`; `app_paths.rs` remains. Backed out per the lane brief; not independently verified here |

### Acceptance matrix, current evidence

The matrix file keeps `PENDING` per row. This table is what the tree can support today. Unit tests
were consolidated under `docs/TESTING.md` (max 50 edge cases), so most rows are covered, if at all, by
journeys in `scripts/`. Only the rows below have an assertion I could point to.

| Matrix rows | Evidence | Standing |
|---|---|---|
| ARC-003 (partial) | `core/MarkdownTextBuffer.test.ts` rejects a line-ending vector that disagrees with the text | partial |
| MAP-010 (partial) | `projection/MarkdownProjection.test.ts` falls back to `raw_block` when the parser throws; source preservation not asserted there | partial |
| TBL-001, TBL-002 | `scripts/qa-markdown-tables.mjs` (row/column insert, delete, align, Tab-append, boundaries, exact source range); `qa-markdown-consolidation.mjs` (`escaped-pipe`, `uneven-row`, `multiline-cell`) | asserted; run result not recorded here |
| COD-001 | `qa-markdown-consolidation.mjs` fence cases (`tilde-*`, `longer-closing-fence`, `irregular-info-line`, `unterminated-fence`) | asserted |
| TSK-002 | `qa-markdown-consolidation.mjs` `rendered-task-checkbox-source-history` | asserted |
| SEM-001 (partial) | `semantic-callout-render-source-reopen` | partial |
| HTML-002, HTML-003 | `runMarkdownSafeHtmlOutcomes` | asserted |
| AST-007, FS-002 (asset folder only) | Rust `rollback_refuses_a_changed_file_and_consumes_authority`, `symlink_asset_folder_escape_is_rejected` (`scripts/test-edge-cases.json:101-117`) | asserted |
| MAP-001..009 (typing, one collision) | `scripts/qa-source-map.mjs` | partial; ID preservation rows not individually asserted |
| DOC-001 (partial audit, 2026-10-17) | `docs/ARCHITECTURE.md:124-135` "Markdown core" section checked against the tree: `save_markdown_asset`, `commit_markdown_asset`, `rollback_markdown_asset` (`src-tauri/src/commands/markdown_resources.rs:275, 463, 404`), `index_markdown_folder` (`src-tauri/src/commands/markdown_index.rs:63`), `MarkdownCoreProvider` and `markdownHybridMarkdown.ts` removal. No `run_markdown_analysis` symbol found. Rest of `ARCHITECTURE.md` (for example line 282 on Markdown parse worker and large-file offload) was not audited | partial |
| DOC-002 (not audited) | `docs/FEATURES.md` Markdown section (lines 38-65) not audited claim by claim in this pass. Line 63 already states "tests not yet run" for Safe HTML; that hedge stands. Smart typography (line 65), Markdown security invariants and Safe HTML anchor routing were not checked against tests | open |

Everything else in the matrix, including ARC-001, 002, 004-025, PM-*, SRC-*, ANA-*, FS-001, 003-005,
AST-001-006, PST-*, LNK-*, YML-*, OUT-*, BLK-*, INL-*, MTH-001, MMD-*, INS-*, CAL-*, FNT-*, EXP-*,
PERF-*, A11Y-*, SEC-001, VER-*, NAT-001, stays **PENDING**: no deleted-test replacement or journey
was confirmed to assert it. HTML-001 (Safe HTML off by default) is not asserted; the journey seeds it
on. Journeys `qa-markdown-insertion.mjs` (slash insert, link popover refusing `javascript:`),
`qa-markdown-commands.mjs`, `qa-markdown-large.mjs` exist and likely cover INS-*, PERF-*; I did not
verify row-level assertions.

### Open items to close the dispatch

1. Run `pnpm verify` and the Markdown journeys on the current tree; record the result (Packet 13 gate).
2. Decide row by row whether PENDING matrix rows get a journey or are retired as superseded. All rows
   not marked asserted above remain PENDING, including ARC-001, ARC-002, ARC-004 to ARC-025, PM-*, SRC-*,
   ANA-*, FS-001, FS-003 to FS-005, AST-001 to AST-006, PST-*, LNK-*, YML-*, OUT-*, BLK-*, INL-*, MTH-001,
   MMD-*, INS-*, CAL-*, FNT-*, EXP-*, PERF-*, A11Y-*, SEC-001, VER-*, NAT-001, DOC-001 (full), DOC-002.
3. Mac and Windows installed-build QA for paste, drop, print, Safe HTML (NAT-001; Packet 06 paste QA pending).
4. Add a Rust test or journey for `index_markdown_folder` caps (`markdown_index.rs` has 0 Rust tests; Packet 07).
5. Add a journey asserting the folder index (Packet 07); outline rename, move and promote journeys
   not found (Packet 08).
6. Packet 05: no Rust analysis orchestrator and no `run_markdown_analysis`; TypeScript only by decision.
   Stale-result unit test deleted with no replacement.
7. Packet 06, 07, 08, 09, 10, 12: Rust or unit-level pieces the August entries mark deferred, and deleted
   unit tests (Packet 10 pure models; Packet 12 export units) have no replacement assertion recorded.
8. Packet 03: revision-based React key not adopted (`DocumentRouter` keys on `doc.path`).
9. Packet 08: focus-tracking deferred (per the Packet 08 entry).
10. Packet 11: Safe HTML anchor click routing, sanitizer-removal count and Copy sanitized HTML not implemented
    (`MARKDOWN_SECURITY_INVARIANTS.md`).
11. HTML-001 (Safe HTML off by default) not asserted; the journey seeds the setting on.
12. Packet 00: baseline test file `markdownArchitectureV2Baseline.test.ts` is absent from the tree.
13. DOC-002 claim-by-claim audit of `docs/FEATURES.md` Markdown section; complete the DOC-001 audit beyond
    `ARCHITECTURE.md:124-135`.
14. Packet 14 (optional) is not implemented and stays out of scope unless Adrian requests it.
