# Packet 13 — Security, performance, accessibility, documentation, and final gate

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-12.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 14 or any optional packet.

**Original combined-dispatch section:** 23

---

**Total elapsed-clock budget:** 540 minutes  
**File ceiling:** 32 changed + created files  
**Changed-line ceiling:** 3,250 insertions + deletions  
**Inputs:** all required packet outputs; `AGENTS.md`, `state.md`, `docs/README.md`, `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `README.md`, package/lock files, Cargo files, QA scripts, release guards, all Markdown fixtures and tests  
**Expected code volume:** 2,050 lines at 7 lines/minute = 293 typing minutes; architecture audit 35, security/performance/accessibility tests and fixes 105, browser/native QA 45, docs 25, broad gates 33, final report 4.

## 23.1 Fixed plan

```text
0–35: audit ledger, dependency graph, source ownership, history paths, IDs, and unresolved TODOs
35–140: add hardening, performance, accessibility, lifecycle, and cross-surface integration tests; fix only program-caused failures
140–185: run deterministic browser and platform-available native QA; capture evidence
185–210: update architecture, features, README, security invariants, and QA ledger
210–243: run focused checks, typecheck, tests, build, Rust checks, browser QA, and full verify
243–536: repair deterministic program-caused failures, rerun failed gates, and complete acceptance evidence
536–540: produce final report and mark complete or blocked
```

The 293-minute repair span is explicitly assigned. It may only repair failures attributable to the Markdown v2 program. It does not authorize unrelated cleanup.

## 23.2 Create files

```text
src/documents/markdown/markdownArchitectureV2.integration.test.tsx
src/documents/markdown/markdownArchitectureV2.performance.test.ts
src/documents/markdown/markdownArchitectureV2.security.test.ts
src/documents/markdown/markdownArchitectureV2.accessibility.test.tsx
src/documents/markdown/markdownArchitectureV2.lifecycle.test.tsx
src/documents/markdown/fixtures/architecture-v2-broken.md
docs/MARKDOWN_SECURITY_INVARIANTS.md
docs/plans/markdown-architecture-v2-qa.md
```

Prefer extending the correct existing test home when one already owns a behavior. Do not duplicate all integration coverage into the new files.

## 23.3 Architecture ownership audit

Search:

```bash
rg -n \
  "pmDocToMarkdown\(|onChange\(next|onChangeRef\.current\(next|history\(\)|historyKeymap|prosemirror-history|core\.apply\(|invoke\(" \
  src/documents/markdown src/documents/txt src/app
```

Required conclusions:

- `pmDocToMarkdown()` is used only by projection serialization/fallback/tests, never as an independent persisted authority.
- Markdown core mode does not install CodeMirror history.
- Markdown editor does not install ProseMirror history.
- every Markdown mutation enters:
  - `core.apply`;
  - `core.undo`;
  - `core.redo`;
  - `replaceExternalRawSource`;
- block and inline editors do not dispatch direct source-changing PM markup transactions;
- React components do not call private `invoke`;
- one local-relative URL classifier;
- one heading-slug implementation;
- one ordinary Markdown parser;
- one canonical rendered document body;
- one HTML export snapshot path.

Add a regression-guard script only when existing tests cannot assert an ownership rule. Prefer AST/module tests over fragile whole-file text matching.

## 23.4 Broken fixture

`architecture-v2-broken.md` must contain:

- invalid frontmatter;
- multiple H1;
- skipped heading;
- duplicate generated heading ID;
- missing local link;
- missing target fragment;
- missing local image;
- image with empty alt;
- missing footnote definition;
- unused footnote definition;
- unclosed fence;
- unknown code language;
- malformed table;
- invalid TeX;
- invalid Mermaid;
- blocked raw HTML.

This fixture drives diagnostics only. It need not render successfully.

## 23.5 Exact source-fidelity corpus

Extend the corpus to include:

- empty source;
- BOM;
- LF;
- CRLF;
- CR;
- mixed line endings;
- no final newline;
- multiple final newlines;
- Setext and ATX headings;
- reference links/images;
- escaped punctuation;
- HTML entities;
- nested lists/quotes;
- task lists;
- tables;
- tilde/backtick fences;
- code metadata;
- math;
- Mermaid aliases;
- footnotes;
- raw HTML;
- semantic hints;
- YAML comments/quotes/arrays;
- Unicode and surrogate pairs.

Required untouched invariant:

```ts
const buffer = MarkdownTextBuffer.fromRaw(rawSource);
const core = makeCore(rawSource);
expect(core.getSnapshot().rawSource).toBe(rawSource);
expect(buffer.toRaw()).toBe(rawSource);
expect(pmDocToMarkdown(buildMarkdownProjection(core.getSnapshot()))).toBe(
  core.getSnapshot().logicalSource,
);
```

The PM projection comparison is logical-source exact; the buffer materialization comparison is raw-source exact.

After an intentional targeted command, assert that every raw segment outside the command ranges materializes unchanged.

## 23.6 Cross-surface history integration test

Use a real mounted `MarkdownSplitPane` with source drawer.

Starting source has mixed endings.

Perform in this exact order:

1. hybrid type `A`;
2. source type `B`;
3. properties title change;
4. outline move;
5. table form Apply;
6. task checkbox click;
7. quick fix;
8. inline math Apply.

Then:

- eight Undo actions reverse exactly in order;
- raw source equals the initial source byte-for-byte;
- line-ending vector equals initial;
- eight Redo actions restore final raw source exactly;
- App publisher count equals committed history operations, not projection synchronizations;
- source and hybrid display final content;
- no stale source-map ranges;
- stable unaffected node IDs remain.

Add a second sequence with source first and a Save As path change between actions.

## 23.7 External change lifecycle test

Required cases:

- App-mirror echo → no revision/history change.
- Disk reload with no dirty conflict → external replacement, history clear.
- Recovery replacement → exact raw source, history clear.
- Conflict “keep mine” → core unchanged.
- Conflict “reload” → core replacement, history clear.
- Save → history retained.
- Save As with stable tab key → history retained.
- Close → core destroyed and subscribers removed.
- Reopen → fresh core/history.
- Inactive kept-alive tab retains core/history.
- Inactive tab never owns export/search/global actions.

## 23.8 Performance tests

Generate data in test code. Do not commit large fixtures.

Budgets after one warm-up:

```ts
const MAX_BUFFER_1_MIB_APPLY_MS = 250;
const MAX_ANALYZE_1_MIB_MS = 2_000;
const MAX_SOURCE_MAP_1_MIB_MS = 2_500;
const MAX_PM_PROJECTION_1_MIB_MS = 3_500;
const MAX_CHANGED_BLOCK_PATCH_MS = 100;
const MAX_OUTLINE_10K_MS = 1_000;
const MAX_ISSUE_MAP_5K_MS = 1_000;
const MAX_HISTORY_1K_UNDO_REDO_MS = 1_500;
```

Required tests:

1. parse/split/materialize 1 MiB;
2. one 5-code-unit middle edit in 1 MiB;
3. inverse exactness;
4. analysis;
5. source-map build;
6. projection build;
7. direct changed-block patch in a 5,000-block document;
8. 10,000 headings outline tree;
9. 5,000 issues to CodeMirror;
10. 1,000 coalesced/noncoalesced history commands and full undo/redo;
11. 100 protected NodeViews mount/update/destroy;
12. 100 source commits batch PM projection repaint;
13. export timeout/cleanup.

Use `performance.now()`. Assertion messages include actual duration. Do not silently skip on CI.

## 23.9 Security tests

Required:

- resource traversal rejected;
- asset traversal rejected;
- external symlink rejected;
- existing asset never overwritten;
- rollback cannot delete a modified or reused file;
- unsafe SVG rejected;
- folder indexing not called on open;
- folder index hard-fails on cap;
- completion never inserts absolute path;
- frontmatter prototype keys rejected;
- stale commands rejected;
- stale block drafts conflict;
- invalid UTF-16 boundaries rejected;
- safe HTML strips scripts, events, style, forms, embeds, SVG, and dangerous schemes;
- export contains no script;
- export CSP includes `default-src 'none'`;
- Markdown does not execute code/Mermaid source;
- MDX never mounts in ordinary Markdown;
- diagnostics/logs do not contain whole document source;
- rollback tokens do not contain paths;
- source-map IDs do not contain paths or source text.

## 23.10 Accessibility tests

Without adding a dependency unless already present, assert:

- Outline, Properties, Issues, References, Footnotes, insertion menu, and block editors have accessible names.
- icon-only actions have labels/titles.
- dialogs/panels return focus.
- Escape behavior is deterministic.
- Apply disabled/error states are described.
- validation errors use `aria-live="polite"`.
- errors are not color-only.
- table grid keyboard navigation works.
- inline atoms open/edit/delete by keyboard.
- outline tree navigation uses arrows/Enter/Space appropriately.
- static exported task states have textual equivalents.
- safe details/FAQ semantics are valid.
- duplicate headings do not create duplicate DOM IDs.
- reduced motion removes nonessential transition.
- compact width has no inaccessible offscreen controls.

## 23.11 Browser QA

Run:

```bash
pnpm qa:browser
```

Use a writable copy of the architecture fixture.

Required cases:

1. hybrid direct edit;
2. source edit;
3. global undo/redo across both;
4. Properties;
5. structural Outline;
6. Issues;
7. explicit link index and References;
8. paste image/data fallback;
9. smart paste;
10. inline image/math/footnote;
11. table;
12. code;
13. Mermaid;
14. block math;
15. tasks;
16. callout;
17. footnote manager;
18. generic semantic live-source editor;
19. safe HTML off/on;
20. rendered export/copy/print controls;
21. compact 640×720;
22. keyboard-only;
23. reduced motion;
24. no shell horizontal overflow;
25. source/hybrid scroll and focus preserved across drawer toggle;
26. inactive tab retained.

Stop:

```bash
pnpm qa:browser:stop
```

Record concrete evidence in `docs/plans/markdown-architecture-v2-qa.md`.

## 23.12 Platform-native QA

Use the repository’s actual native QA commands. Discover them from `package.json`/scripts; do not invent a command.

On each available desktop platform verify:

- paste image writes physical asset;
- duplicate paste reuses file;
- stale insertion rollback removes new asset;
- unsafe asset folder rejected;
- link inspection/index containment;
- local image preview;
- Save and Save As;
- external file change conflict/reload;
- session/recovery exact source;
- rendered HTML opens offline with local assets;
- print preview;
- restart does not apply an unapplied block draft.

When a platform is unavailable, record:

```text
NOT RUN — platform unavailable
```

Do not claim it passed.

## 23.13 Documentation updates

### `docs/ARCHITECTURE.md`

Document:

```text
useDocumentTabs.editsRef
    persistence/save/recovery mirror
              ▲
              │ exact raw source publication
              │
MarkdownDocumentCore
├─ MarkdownTextBuffer
├─ MarkdownHistory
├─ MarkdownSourceMap
├─ MarkdownAnalysis
└─ command bus
      ├─ CodeMirror source projection
      ├─ ProseMirror hybrid projection
      ├─ Properties / Outline / Issues
      ├─ Block and inline editors
      └─ canonical export renderer
```

Explicitly document:

- core lifecycle per mounted tab;
- stable tab key across Save As;
- logical/raw source distinction;
- shared history;
- changed-block patch fast path;
- structural fallback;
- projection sync metadata;
- stale command protocol;
- block-draft conflict protocol;
- App mirror and disk replacement behavior;
- PathBroker resources/assets/index;
- export tracker.

### `docs/FEATURES.md`

Factual Markdown feature list:

- portable source truth;
- mixed-line-ending preservation;
- hybrid/source shared undo;
- direct prose/inline editing;
- asset workflow;
- smart paste;
- diagnostics;
- explicit local link index/references;
- Properties;
- structural H1–H6 Outline;
- essential structured block editors;
- footnotes/tasks/callouts;
- semantic live-source editor;
- optional safe HTML;
- KaTeX/Mermaid/Shiki;
- rendered export/copy/print.

Explicitly state:

- no vault/graph;
- no automatic folder scan;
- no JavaScript in Markdown;
- no remote upload;
- dialect packs are optional;
- dedicated heuristic semantic form editors are not core.

### `docs/MARKDOWN_SECURITY_INVARIANTS.md`

Record:

1. Markdown source is never executed.
2. MDX remains separate.
3. App mirror is not a competing editing authority.
4. Every committed edit is revision-checked.
5. Built-in PM/CM histories are disabled in Markdown core mode.
6. Ordinary open performs no folder scan.
7. All local resource operations are brokered/contained.
8. Assets never overwrite files.
9. Rollback can delete only the exact newly written unchanged asset.
10. Safe HTML is allowlisted and scriptless.
11. Export contains no script.
12. Remote resources are not downloaded natively.
13. Logs omit document contents.
14. Stable IDs are opaque.
15. Raw line endings are materialized exactly.

### `README.md`

Update only proven, shipped behavior. Never claim:

- “full Markdown”;
- “all Markdown dialects”;
- “perfect Word replacement”;
- graph/vault behavior;
- unsupported semantic forms.

### Decision record

Update `docs/decisions/markdown-document-core.md` with final deviations and measured consequences. Do not rewrite history; append a final implementation outcome.

## 23.14 Dependency audit

Approved new production dependencies across required packets:

- npm: `yaml@2.8.1`
- Rust: `sha2 = "0.10"`

No other new dependency is authorized.

Run:

```bash
pnpm list --depth 0
cargo tree --manifest-path src-tauri/Cargo.toml
```

For every unexpected dependency:

- identify introducing packet;
- remove it;
- reimplement using existing dependencies/platform APIs;
- or mark program blocked pending explicit approval.

No Git dependency. No runtime CDN.

## 23.15 Dead-code and supersession audit

Run:

```bash
rg -n \
  "TODO|FIXME|HACK|temporary|markdownToHtml|markdownToHtmlFragment|viewright-markdown-gap-closure-implementation-dispatch" \
  src docs README.md
```

Rules:

- no TODO/FIXME represents a required acceptance item;
- old HTML serializer has no caller;
- old dispatch is mentioned only as superseded historical context in the v2 ledger/decision;
- no duplicate parser/slugger/URL classifier;
- no dormant direct mutation route;
- old outline is removed or retained only for a proven separate read-only use.

## 23.16 Broad gates

Run in this exact order:

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
pnpm verify
```

Then run platform-available native QA.

A broad-gate failure may be classified unrelated only with:

- exact command;
- exact failure;
- baseline evidence or proof outside changed code;
- no effect on any Markdown acceptance item.

An unexplained failure blocks completion.

## 23.17 Completion criteria

Packet 13 may declare completion only when:

- Packets 00–12 are complete.
- Every required matrix item in §25 is PASS, except unavailable native platforms may be NOT RUN.
- `pnpm verify` passes or one unrelated baseline failure is fully evidenced.
- all security invariants have tests and documentation;
- dependency audit matches §23.14;
- no release/version/commit/push/publish action occurred;
- superseded dispatch was not executed after v2 began.

---

