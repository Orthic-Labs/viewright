> Historical (2026-06-26). Current state: docs/FEATURES.md.

# ProseMirror Three-Phase Editor Architecture

Goal: Make ViewRight's structured text editing feel like one document surface where ProseMirror is the document editor, while CodeMirror remains the raw source/code editor.

Architecture: ProseMirror becomes the shared structured-editor layer for three viable surfaces: Markdown hybrid authoring, DOCX integration hardening, and optional HTML visual editing. CodeMirror stays authoritative for TXT, raw Markdown source, MDX source, HTML source, and code-like files. PDF editing is explicitly out of scope because PDF is a page/graphics/annotation format, not a document-flow editor.

Visual Plan: Three Phase Adoption

Tech Stack: React 19, TypeScript, ProseMirror (`model`, `state`, `view`, `commands`, `history`, `keymap`, `tables`), existing unified/remark Markdown parser, existing CodeMirror source editor, vendored Eigenpal DOCX editor, existing HTML preview/source infrastructure.

```mermaid
flowchart LR
  A["Phase 1: Markdown Hybrid"] --> B["Phase 2: DOCX ProseMirror Bridge"]
  B --> C["Phase 3: HTML Visual Editor"]

  CM["CodeMirror Source"] --> A
  MD["Markdown text"] <--> A
  A <--> PM["Shared ProseMirror primitives"]
  DOCX["Eigenpal DOCX Editor"] <--> B
  HTML["HTML source + preview"] <--> C

  PDF["PDF"] -. "no ProseMirror; annotations/forms need PDF layer" .-> OUT["Out of scope"]
```

## What Exists

- Markdown currently routes through `src/documents/markdown/MarkdownSplitPane.tsx`: rendered `MarkdownView` plus a lazy CodeMirror `TextEditor` source drawer.
- Markdown parsing/rendering already lives in `src/documents/markdown/parseMarkdown.ts`, `renderNodes.tsx`, semantic detectors, Mermaid, math, footnotes, and heading/TOC helpers.
- CodeMirror source editing is centralized in `src/documents/txt/TxtEditor.tsx`; it already owns source find/replace, gutters, line selection, toolbar actions, format-on-save, Markdown shortcuts, and HTML formatting.
- DOCX already uses the vendored Eigenpal editor and exposes a live ProseMirror `EditorView` to ViewRight through `DocxPane.tsx`.
- DOCX find already proves ViewRight-owned ProseMirror plugins can be appended safely in `src/documents/docx/docxFind.ts`.
- HTML already has an interactive/safe preview and a CodeMirror source drawer in `src/documents/html/HtmlDocument.tsx`.
- `package.json` already includes the core ProseMirror packages and `prosemirror-tables`.

## ADR Decision

Product outcome: Markdown authors write in one rendered surface by default; DOCX keeps using one shared app chrome/search model; HTML can later get a visual document editor without weakening safe/interactive preview boundaries.

Success signal:
- Phase 1: ordinary `.md` files can be authored in Hybrid without opening Source for headings, paragraphs, emphasis, links, lists, task lists, code fences, images, tables, math, Mermaid, frontmatter, and TOC placeholders.
- Phase 2: DOCX remains stable while ViewRight-owned ProseMirror helpers are shared instead of duplicated.
- Phase 3: HTML visual editing is available only for simple document-like HTML and can always fall back to source drawer plus preview.

Non-goals:
- Do not replace CodeMirror globally.
- Do not hybrid-edit MDX in phase one.
- Do not edit PDF text with ProseMirror.
- Do not reserialize Markdown in a way that silently destroys frontmatter, raw HTML, comments, Mermaid code, or unsupported syntax.
- Do not fork or modify vendored Eigenpal code unless a vendor hook is impossible.

Deferred follow-up:
- MDX rendered-surface editing stays out of Phase 1. Keep MDX as sandboxed preview plus Source editing until Markdown Hybrid is stable; revisit only if source maps can safely map iframe-rendered MDX nodes back to exact source ranges.

Context / forced trade-offs:
- ProseMirror is the correct long-term shape for structured document editing, but Markdown has exact-source expectations that DOCX does not.
- Markdown source fidelity is the main risk. The plan keeps Source as an escape hatch and requires loss checks before Hybrid can become default.
- HTML visual editing is useful but less urgent and more security-sensitive than Markdown; it belongs after Markdown and DOCX.

Decision: Build a shared ViewRight ProseMirror layer and adopt it in three phases: Markdown Hybrid first, DOCX bridge hardening second, HTML visual editing third.

Alternatives considered:
- Keep current split Markdown model: rejected because it preserves the writing friction.
- Build serious Markdown hybrid on CodeMirror widgets: rejected for final architecture because tables/images/task lists are structured document editing, not source editing.
- Replace CodeMirror everywhere: rejected because raw source, TXT, MDX, HTML source, code-like files, gutters, exact line editing, and find/replace are CodeMirror's job.
- Use ProseMirror for PDF editing: rejected because PDF editing needs PDF annotations/forms/page object APIs, not a document-flow editor.

Riskiest assumption: Markdown can round-trip through a ProseMirror document model without unacceptable source loss.

Smallest validation: parse a Markdown fixture covering frontmatter, headings, paragraphs, inline marks, links, lists, task lists, tables, code fences, math, Mermaid, raw HTML, comments, images, footnotes, and TOC; load it into the Markdown Hybrid editor; serialize it back; assert protected syntax is preserved byte-for-byte or explicitly falls back to opaque raw blocks.

Phase 1A proof gate: before any editor UI work, build only the Markdown source-slice, mapping, and serializer tests. If this gate fails, stop Phase 1 and keep the current split model.

Source-slice mechanism:
- Use mdast `position.start.offset` / `position.end.offset` from the existing `remark-parse` pipeline as the authoritative source-slice boundary. Local verification shows these offsets are present with ViewRight's `remark-frontmatter` setup, including CRLF input.
- Use line/column conversion only as a validation fallback when offsets are absent.
- Add `sourceSliceForPosition(source, position)` to validate offsets: integer offsets, start <= end, bounds inside source length, and sliced text re-parses to the same protected node type where applicable.
- Store `rawSource` on protected/opaque ProseMirror nodes from the exact source slice.
- If a protected node has no offset, invalid offsets, overlapping offsets, or a slice that fails to parse back to the same mdast node type, Hybrid declines that document and opens Source.

Initial mdast -> ProseMirror mapping:

| mdast | ProseMirror |
|---|---|
| `root` | `doc` |
| `yaml` | protected `frontmatter` node with `rawSource` |
| `heading` | `heading` node with `level` attr |
| `paragraph` | `paragraph` |
| `text` | text |
| `strong`, `emphasis`, `delete`, `inlineCode` | marks |
| `link`, `image` | mark/node preserving URL, title, alt, and raw escape text where present |
| `list`, `listItem` | list nodes with ordered/task attrs |
| `blockquote` | `blockquote` |
| `code` | `codeBlock` or protected `mermaidBlock` by lang |
| `math`, `inlineMath` | protected math nodes with `rawSource` |
| `table`, `tableRow`, `tableCell` | table nodes preserving align attrs |
| `html` | protected raw HTML node with `rawSource` |
| `footnoteDefinition`, `footnoteReference` | footnote nodes preserving identifiers |
| unknown node | opaque raw block if source slice is valid; otherwise Source-only fallback |

Markdown fidelity threshold:
- Protected syntax must be byte-for-byte identical after parse -> serialize: YAML frontmatter, raw HTML blocks, HTML comments, fenced code contents, fenced code info strings, Mermaid code, math blocks, inline math text, link URLs/titles, image URLs/titles/alt text, footnote identifiers, and TOC marker text.
- Editable ordinary prose may normalize only trailing spaces, final newline, list marker width, and table cell padding.
- Non-protected syntax must be mdast-equivalent after normalizing positional fields: same node types, same tree shape, same text values, same mark/link/image/list/table attributes.
- Any other delta is unacceptable source loss and blocks Hybrid default.
- Table formatting may normalize cell padding, but must preserve cell text, escaping, column count, and alignment markers.
- Any unsupported mdast node becomes an opaque raw block; if the original source slice cannot be recovered, Hybrid is disabled for that document and ViewRight opens Source.

Performance threshold:
- Fixture: at least 5,000 lines and 200 tables/lists/code blocks.
- Add `src/documents/markdown/pmMarkdownPerf.test.tsx`; it records editor input latency with `performance.now()` around one character insertion, paste of 500 words, undo, and mode switch.
- Baseline method: run the current CodeMirror Source editor and Hybrid editor in the same Vitest/jsdom worker, same generated fixture, 5 warm-up operations, then 50 measured operations per action.
- The p95 includes all pauses observed by `performance.now()`, including garbage collection.
- Targets: single-character insertion p95 <= min(32 ms, 2x Source baseline); paste p95 <= 100 ms; undo p95 <= 50 ms; mode switch p95 <= 150 ms.
- Memory target: no unbounded growth across 50 edit/undo cycles in the fixture smoke.

IME threshold:
- Add `src/documents/markdown/pmMarkdownIme.test.tsx` before UI completion.
- Simulate compositionstart/compositionupdate/compositionend around Japanese, Chinese, and Korean sample text.
- Automated health metric: serialized Markdown after composition must contain the exact composed text once, with no dropped interim text, no duplicate committed text, and no extra `onChange` commit before compositionend.
- Manual dogfood checklist must cover Windows Microsoft Japanese IME and one Chinese IME before flipping `markdownHybridDefault`.
- If composition events corrupt the ProseMirror document or serialized Markdown, Hybrid stays behind the flag.

Real-world Markdown corpus:
- Add `src/documents/markdown/fixtures/hybrid-roundtrip/`.
- Include synthetic coverage plus real ViewRight docs: this plan, `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, and one `.audit/**/audit-report.md` copied into fixtures with secrets removed if needed.
- Corpus test must assert protected syntax preservation and no silent Source fallback for ordinary project docs.

## Phase 1A Ready-To-Execute Contract

Phase 1A is the only approved execution unit. It does not create an editor, route documents, expose a mode, change defaults, touch DOCX, touch HTML, or persist ProseMirror JSON.

Phase 1A0 evidence recorded 2026-06-26:
- Added `src/documents/markdown/pmMarkdownSerialize.ts`.
- Added `src/documents/markdown/pmMarkdownSerialize.test.ts`.
- Added `src/documents/markdown/pmMarkdownCorpus.test.ts`.
- Added `src/documents/markdown/fixtures/hybrid-roundtrip/protected-syntax.md`.
- Local library check: `prosemirror-markdown`, `milkdown`, `@milkdown/kit`, and `@milkdown/transformer` are not installed in this repo; Context7 docs show the common ProseMirror/Milkdown path serializes Markdown through serializers rather than guaranteeing byte-for-byte source preservation.
- Local remark offset check: ViewRight's `remark-parse` + `remark-frontmatter` setup provides `position.start.offset` / `position.end.offset` for frontmatter, headings, and raw HTML, including CRLF input.
- Verification:
  - `.\node_modules\.bin\vitest.CMD run src/documents/markdown/pmMarkdownSerialize.test.ts src/documents/markdown/pmMarkdownCorpus.test.ts src/documents/docx/vendor-upgrade-guard.test.ts --no-file-parallelism --maxWorkers=1` passed: 3 files, 16 tests.
  - `.\node_modules\.bin\tsc.CMD --noEmit` passed.
- Corpus evidence now reads actual project docs, not only synthetic strings: `protected-syntax.md`, this plan, `docs/ARCHITECTURE.md`, and `docs/FEATURES.md`.

Create this exact starter fixture at `src/documents/markdown/fixtures/hybrid-roundtrip/protected-syntax.md`:

````markdown
---
title: "Hybrid Fixture"
tags:
  - viewright
  - prosemirror
---

# Heading *With Emphasis*

Paragraph with **strong**, *emphasis*, ~~deleted~~, `inline code`, [link title](https://example.com "Example"), ![alt text](./image.png "Image Title"), and escaped characters \\*literal\\*.

> Quote with [local link](./other.md).

- [x] Done task
- [ ] Open task with **mark**
  - nested item

1. ordered
2. ordered two

| Left | Center | Right |
|:-----|:------:|------:|
| a \\| b | **bold** | `code` |

```ts meta
const value = "**not markdown**";
```

```mermaid
flowchart LR
  A["one"] --> B["two"]
```

$$
E = mc^2
$$

Inline math: $a^2 + b^2 = c^2$.

<div data-vr="raw">
  <span>raw html **must not change**</span>
</div>

<!-- viewright: callout -->

[toc]

Footnote here.[^note]

[^note]: Footnote **definition** with `code`.
````

Phase 1A pass/fail:
- Phase 1A0 runs first and isolates the riskiest assumption: source offsets and protected-slice byte preservation. It does not build the full mapper.
- `sourceSliceForPosition` passes LF, CRLF, multibyte Unicode, first/last line, zero-length, invalid-position, missing-offset, and overlapping-range tests.
- Protected slices in `protected-syntax.md` are byte-for-byte identical after source -> mdast -> ProseMirror JSON -> Markdown.
- Non-protected output is mdast-equivalent after stripping positional fields.
- Unknown/unsupported mdast nodes are tested by injecting a fake node into the mapper; result must be an opaque raw block when a source slice exists, otherwise a Source-only fallback result.
- The corpus test includes `protected-syntax.md`, this plan, `docs/ARCHITECTURE.md`, and `docs/FEATURES.md`.
- Phase 1A fails if any protected slice changes, any unknown node is silently dropped, or any ordinary corpus file falls back to Source without an explicit unsupported-node reason.

Opaque block rules:
- Opaque blocks carry `{ kind: "opaque", rawSource, reason, mdastType }`.
- Opaque blocks are read-only in the future editor unless explicitly opened in Source.
- Serializing an opaque block returns `rawSource` exactly.
- If `rawSource` is missing or invalid, the whole document returns `{ fallbackReason }` and must not be edited in Hybrid.

Phase 1A commands:

```powershell
pnpm exec vitest run src/documents/markdown/pmMarkdownSerialize.test.ts src/documents/markdown/pmMarkdownCorpus.test.ts --no-file-parallelism --maxWorkers=1
pnpm exec vitest run src/documents/markdown --no-file-parallelism --maxWorkers=1
pnpm exec vitest run src/documents/docx/vendor-upgrade-guard.test.ts --no-file-parallelism --maxWorkers=1
```

Phase 1A red tests:

1. Create `src/documents/markdown/pmMarkdownSerialize.test.ts` first with this failing test:

```ts
import { describe, expect, it } from "vitest";
import { markdownToPmJson, pmJsonToMarkdown, sourceSliceForPosition } from "./pmMarkdownSerialize";

const protectedFixture = `---
title: "Hybrid Fixture"
---

# Heading *With Emphasis*

Paragraph with **strong**, [link title](https://example.com "Example"), and ![alt text](./image.png "Image Title").

\`\`\`mermaid
flowchart LR
  A["one"] --> B["two"]
\`\`\`

<div data-vr="raw">
  <span>raw html **must not change**</span>
</div>
`;

describe("Markdown Hybrid Phase 1A serialization", () => {
  it("uses mdast offsets to recover exact source slices", () => {
    const source = "a\r\né\r\n";
    expect(sourceSliceForPosition(source, { start: { offset: 3 }, end: { offset: 4 } })).toBe("é");
  });

  it("preserves protected slices byte-for-byte", () => {
    const pm = markdownToPmJson(protectedFixture);
    const serialized = pmJsonToMarkdown(pm);
    expect(serialized).toContain("```mermaid\nflowchart LR\n  A[\"one\"] --> B[\"two\"]\n```");
    expect(serialized).toContain("<div data-vr=\"raw\">\n  <span>raw html **must not change**</span>\n</div>");
  });
});
```

Expected red result before implementation: TypeScript/Vitest fails because `pmMarkdownSerialize.ts` and its exports do not exist.

2. Create `src/documents/markdown/pmMarkdownCorpus.test.ts` before implementation with this failing contract:

```ts
import { describe, expect, it } from "vitest";
import { markdownToPmJson, pmJsonToMarkdown } from "./pmMarkdownSerialize";

describe("Markdown Hybrid Phase 1A corpus", () => {
  it("does not silently fall back for ordinary project docs", () => {
    const source = "# Architecture\n\nParagraph with **mark** and [link](./x.md).\n";
    const pm = markdownToPmJson(source);
    expect(pm.fallbackReason).toBeUndefined();
    expect(pmJsonToMarkdown(pm)).toBe(source);
  });

  it("marks unsupported nodes with an explicit fallback reason", () => {
    const pm = markdownToPmJson("<custom-element>raw</custom-element>\n");
    expect(pm.fallbackReason ?? pm.opaqueBlocks?.[0]?.reason).toMatch(/unsupported|raw/i);
  });
});
```

Expected red result before implementation: fails because the mapper/serializer API does not exist.

Phase 1A pass implementation must make those red tests green without changing document routing.

Phase 1A cleanup if abandoned:
- Delete `pmMarkdownSchema.ts`, `pmMarkdownParse.ts`, `pmMarkdownSerialize.ts`, `pmMarkdownSerialize.test.ts`, `pmMarkdownCorpus.test.ts`, and `fixtures/hybrid-roundtrip/`.
- Remove any `markdownHybridDefault` setting if it was added during the proof.
- Run the existing Markdown test folder and DOCX vendor guard.

Library decision:
- Before Phase 1A0 implementation, do one read-only library check of `prosemirror-markdown` and any existing remark-to-ProseMirror candidate. Reject a library unless it can preserve the protected fixture byte-for-byte or carry protected raw slices.
- Do not add a Markdown-to-ProseMirror dependency in Phase 1A by default. No such dependency is currently installed, and adding one would move the risk from our mapper to a new serializer without proving source fidelity.
- Reconsider a dependency only if Phase 1A fails because source-slice recovery is too expensive, and only after checking whether the dependency preserves protected slices byte-for-byte.

Two-week rollback story:
- If Phase 1A files are merged and then abandoned within two weeks, delete only the Phase 1A files listed in cleanup, remove any Phase 1A fixture imports, and run the Phase 1A cleanup commands.
- If Phase 1B started before abandonment, first turn `markdownHybridDefault` off, then delete unused Hybrid files in a separate diff.
- No user data migration is needed at any point because Phase 1A writes no user files and persists no ProseMirror JSON.
- CI rollback check: `pnpm exec vitest run src/documents/markdown src/documents/docx/vendor-upgrade-guard.test.ts --no-file-parallelism --maxWorkers=1`.

Deferred gates:
- IME, editor input performance, find provider, table controls, and node-view rendering are Phase 1B gates because Phase 1A intentionally has no editable ProseMirror view.
- Phase 1B cannot flip `markdownHybridDefault` until those deferred gates pass.

Blast radius:
- Phase 1: `src/documents/markdown/*`, `src/documents/DocumentRouter.tsx`, `src/documents/types.ts`, `src/documents/capabilities.ts`, `src/app/DocActionBar.tsx`, tests.
- Phase 2: `src/documents/docx/*`, shared ProseMirror helper files, tests.
- Phase 3: `src/documents/html/*`, shared ProseMirror helper files, tests.

Reversibility / rollback:
- Markdown keeps Source and Preview paths. Hybrid can be disabled by routing `.md` back to `MarkdownSplitPane`.
- DOCX bridge changes are additive around existing Eigenpal hooks.
- HTML visual editor is a separate mode; source drawer and preview remain unchanged.

Hidden coupling:
- Find provider registration is active-surface scoped.
- App dirty tracking expects text changes through `onChange`.
- Markdown preview currently owns semantic detectors; Hybrid must either reuse their parse/render knowledge or treat unsupported blocks as opaque.
- ProseMirror package identity must remain deduped with Eigenpal, as guarded by existing vendor tests.
- ProseMirror schema versions must not become saved document state. Saved files remain Markdown/HTML/DOCX only; schema changes affect editor internals, not persisted metadata.
- No ProseMirror JSON is persisted. If future view-state persistence stores editor-specific metadata, it must include a schema version and be discarded on mismatch.
- ProseMirror never hooks into CodeMirror. Hybrid calls the same `onChange(markdownText)` boundary that CodeMirror source uses; dirty tracking remains text-buffer based.

Rollout gate:
- Phase 1 ships behind an internal setting/flag first: `markdownHybridDefault`.
- If the flag is off, `.md` routes to the current Preview/Source behavior.
- After dogfood, flip the default only if fidelity, IME, performance, and save/reopen checks pass.
- Rollback is one route/default change, not a data migration, because saved files remain Markdown text.
- Decision owner: Adrian approves the default flip after local dogfood evidence is attached to `state.md`.
- Evaluation window: do not flip default in the same pass that first lands Hybrid; ship behind flag, dogfood, then decide.

Local-first observability:
- No remote telemetry is added.
- Add local diagnostics events through existing `logEvent`: `markdown-hybrid:mount`, `markdown-hybrid:fallback-source`, `markdown-hybrid:serialize-error`, `markdown-hybrid:perf-slow`.
- The support/runbook path is Settings -> Diagnostics plus the failing file; rollback is turning `markdownHybridDefault` off.
- Alert threshold for local QA: any serialize error, any protected-syntax loss, or p95 input above 32 ms blocks the default flip.

Code-level rollback:
- Set `markdownHybridDefault` false.
- Route `.md` in `DocumentRouter.tsx` back to `MarkdownSplitPane`.
- Leave new ProseMirror files unused or delete these Phase 1 files if the branch is being abandoned: `MarkdownHybridEditor.tsx`, `pmMarkdownSchema.ts`, `pmMarkdownParse.ts`, `pmMarkdownSerialize.ts`, `pmMarkdownCommands.ts`, `pmMarkdownFind.ts`, and their tests.
- Run `pnpm exec vitest run src/documents/markdown src/documents/DocumentRouter.test.tsx src/app/DocActionBar.test.tsx --no-file-parallelism --maxWorkers=1`.

## Phase 1 - Markdown Hybrid Editor

Intent: Replace the Markdown default writing surface with a ProseMirror Hybrid editor while keeping raw Source and read-only Preview.

User-facing behavior:
- `.md` opens in Hybrid by default.
- View switch becomes `hybrid | source | preview`.
- Hybrid shows a rendered editable document.
- Active block controls expose raw/source affordances where needed.
- Unsupported syntax renders as a locked raw block with an “edit source” affordance.

Acceptance criteria:
- Markdown fixture round-trip preserves frontmatter, raw HTML, comments, code fences, Mermaid, math, links, images, footnotes, and table alignment.
- Typing, paste, IME composition, undo/redo, select all, find, replace, save, save as, dirty state, tab switching, and session restore work.
- Task-list checkbox click updates Markdown text.
- Table add/remove row/column works for simple GFM tables.
- Hybrid can switch to Source without data loss and back to Hybrid after Source edits.
- Large document smoke fixture of at least 5,000 lines remains responsive enough that a single character input updates within one animation frame in local browser QA.
- Accessibility basics: editable surface has a document label, toolbar buttons are named, table controls are keyboard reachable, focus rings remain visible.
- Existing semantic rendering behavior is reused or mapped explicitly: Mermaid and math use the existing render components for read-like node views; frontmatter/callouts/tables either map to editable PM nodes or remain opaque raw blocks until supported.
- `src/documents/docx/vendor-upgrade-guard.test.ts` runs before merge to prove ProseMirror package identity still dedupes with Eigenpal.

Kill criteria:
- IME composition corrupts text.
- Undo/redo crosses serializer boundaries incorrectly.
- Raw HTML/frontmatter/comments cannot be preserved without broad lossy rewriting.
- Table editing requires a custom editor larger than the ProseMirror table integration.

Phase 1 file map:

| File | Responsibility |
|---|---|
| `src/documents/markdown/MarkdownHybridEditor.tsx` | React wrapper for the ProseMirror Markdown Hybrid surface. |
| `src/documents/markdown/pmMarkdownSchema.ts` | ProseMirror schema for supported Markdown nodes and opaque raw blocks. |
| `src/documents/markdown/pmMarkdownParse.ts` | Convert existing mdast output into ProseMirror doc JSON. |
| `src/documents/markdown/pmMarkdownSerialize.ts` | Convert ProseMirror doc back to Markdown text. |
| `src/documents/markdown/pmMarkdownCommands.ts` | Heading/list/table/task/link/image/code commands used by toolbar and menus. |
| `src/documents/markdown/pmMarkdownFind.ts` | SearchProvider bridge for Hybrid, mirroring the DOCX ProseMirror find pattern. |
| `src/documents/markdown/MarkdownSplitPane.tsx` | Add Hybrid routing or become Source/Preview-only support. |
| `src/documents/DocumentRouter.tsx` | Route `.md` to Hybrid for `view === "interactive"` or normalized default. |
| `src/documents/types.ts` | Add `hybrid` to `ViewMode`. |
| `src/documents/capabilities.ts` | Keep `.md` switchable; do not add MDX hybrid. |
| `src/app/DocActionBar.tsx` | Show `hybrid | source | preview` for `.md`; leave MDX as `preview | source`. |
| `src/styles/index.css` | ProseMirror document styling aligned with current reading theme. |

Phase 1 tests:

| Test | Command |
|---|---|
| Markdown parse/serialize fixture | `pnpm exec vitest run src/documents/markdown/pmMarkdownSerialize.test.ts --no-file-parallelism --maxWorkers=1` |
| Real corpus round-trip | `pnpm exec vitest run src/documents/markdown/pmMarkdownCorpus.test.ts --no-file-parallelism --maxWorkers=1` |
| IME composition | `pnpm exec vitest run src/documents/markdown/pmMarkdownIme.test.tsx --no-file-parallelism --maxWorkers=1` |
| Performance baseline | `pnpm exec vitest run src/documents/markdown/pmMarkdownPerf.test.tsx --no-file-parallelism --maxWorkers=1` |
| Hybrid editor behaviors | `pnpm exec vitest run src/documents/markdown/MarkdownHybridEditor.test.tsx --no-file-parallelism --maxWorkers=1` |
| Router/view-mode contract | `pnpm exec vitest run src/documents/DocumentRouter.test.tsx src/app/DocActionBar.test.tsx --no-file-parallelism --maxWorkers=1` |
| Existing Markdown regressions | `pnpm exec vitest run src/documents/markdown --no-file-parallelism --maxWorkers=1` |

Phase 1 task sequence:

1. Do the read-only library check; if an installed or acceptable dependency preserves protected slices, revise the mapper plan before writing custom mapping.
2. Phase 1A0: add the protected fixture, `sourceSliceForPosition` tests, and raw-source-slice tests only.
3. Run Phase 1A0 red; expected failure is missing `pmMarkdownSerialize.ts` exports.
4. Implement only enough source-offset and protected-slice code to make Phase 1A0 green.
5. Add `hybrid` to the view-mode model and gate Markdown default behind `markdownHybridDefault`.
6. Add Markdown round-trip fixtures before editor UI exists, with explicit protected-syntax assertions.
7. Add the real-world corpus round-trip test and prove it fails before serializer work.
8. Implement mdast -> ProseMirror mapping and ProseMirror -> Markdown serialization until the corpus gate passes.
9. Stop here if the corpus gate cannot pass without lossy rewriting.
10. Add IME composition and performance baseline tests; prove they fail before editor work.
11. Build the minimal schema for doc, paragraph, heading, text, marks, lists, blockquote, code block, horizontal rule, image, table, math, Mermaid, raw block, footnote, and TOC marker.
12. Build `MarkdownHybridEditor` using ProseMirror `EditorView`, history, keymap, dropcursor, tables, and ViewRight theme classes.
13. Add local diagnostics events for mount, fallback, serialize error, and slow perf.
14. Add the Hybrid SearchProvider using the same plugin/decorations pattern as DOCX find.
15. Wire `.md` routing and mode controls.
16. Add table/task/link/image toolbar commands only after the base editor is green.
17. Run focused tests, vendor dedupe guard, then `pnpm verify:js`.

## Phase 2 - DOCX ProseMirror Bridge Hardening

Intent: Share only the ProseMirror helper code that actually benefits DOCX, without replacing Eigenpal. This phase is conditional and defaults to skip: do it only if Phase 1 creates exact duplicated scan/decorate code that is more dangerous to maintain twice than to extract.

User-facing behavior:
- DOCX keeps its current editor.
- Find/replace remains in ViewRight's shared FindBar.
- ViewRight-owned toolbar/menu commands stay stable.
- Shared ProseMirror helpers reduce duplicate logic between Markdown Hybrid and DOCX where safe.

Acceptance criteria:
- Existing DOCX find/replace tests still pass.
- Vendor ProseMirror dedupe guard still passes.
- ViewRight-owned plugin helpers work for both Markdown Hybrid and DOCX on these exact cases: text split across marked inline nodes, paragraph boundaries not crossed, table-cell paragraphs included, replacement preserves active marks, decorations map through edits.
- No vendor files are edited.
- DOCX save/close dirty behavior is unchanged.
- Shared helper extraction removes net code or prevents exact duplicated code; otherwise keep `docxFind.ts` explicit and skip Phase 2.
- Go/no-go owner: the implementer must show a before/after diff summary; Adrian or the reviewing agent approves extraction only if it removes net code or eliminates exact duplicate search-plugin logic.
- Net-code gate: proceed only if the shared helper deletes exact duplicated scan/decorate logic between DOCX and Markdown. Do not extract merely to hit a line-count target.
- Vendor boundary: extract only from ViewRight-owned `docxFind.ts`. Do not edit Eigenpal vendor files. Do not depend on undocumented Eigenpal internals beyond the existing public `onEditorViewReady`/`EditorView` hook.

Decision (#267, 2026-11-03): SKIP Phase 2. Comparison from the code: `src/documents/docx/docxFind.ts` (213 lines) owns a ProseMirror find plugin (`PluginKey`, `Decoration`/`DecorationSet`, a per-doc `flattenCache` of textblock strings and position maps). `src/documents/markdown/useMarkdownSearchProvider.ts` (191 lines) imports only the `EditorView` type and contains no plugin, decoration or flatten logic, and no Markdown file defines a `PluginKey`; there is no exact duplicated scan/decorate code to delete, so the net-code gate fails. `docxFind.ts` stays explicit. `src/documents/prosemirror` is not created. The open DOCX asks in `docs/port/ASKS-viewright.md` (docx-editor 0.1.0 and 0.1.1 package adoption, host-toolbar patch) concern package adoption, not shared helpers, and give no reason to extract. Revisit only if Markdown Hybrid later adds its own decoration-based find.

Kill criteria:
- Sharing helpers requires changing Eigenpal internals.
- Shared abstractions make DOCX behavior less explicit than the current `docxFind.ts`.
- The shared helper adds more code than it removes without enabling Markdown Hybrid find.
- Rollback: revert only `src/documents/prosemirror/*`, restore `docxFind.ts` and `pmMarkdownFind.ts` to their pre-extraction versions, and rerun the Phase 2 focused tests.

Phase 2 file map:

| File | Responsibility |
|---|---|
| `src/documents/prosemirror/searchPlugin.ts` | Shared decoration/search plugin helper extracted from DOCX and reused by Markdown Hybrid. |
| `src/documents/prosemirror/textblockScan.ts` | Shared textblock scanning utility for ProseMirror docs. |
| `src/documents/docx/docxFind.ts` | Thin DOCX adapter over shared scan/plugin helpers. |
| `src/documents/markdown/pmMarkdownFind.ts` | Markdown adapter over shared scan/plugin helpers. |
| `src/documents/docx/vendor-upgrade-guard.test.ts` | Keep ProseMirror single-instance guard authoritative. |

Phase 2 tests:

| Test | Command |
|---|---|
| Shared PM text scanning | `pnpm exec vitest run src/documents/prosemirror --no-file-parallelism --maxWorkers=1` |
| DOCX find adapter | `pnpm exec vitest run src/documents/docx/docxFind.test.ts --no-file-parallelism --maxWorkers=1` |
| Vendor guard | `pnpm exec vitest run src/documents/docx/vendor-upgrade-guard.test.ts --no-file-parallelism --maxWorkers=1` |

Phase 2 task sequence:

1. Compare `docxFind.ts` and Markdown Hybrid find after Phase 1; proceed only if the duplicated scan/decorate logic is obvious.
2. Extract only the generic scan/decorate code from `docxFind.ts`.
3. Keep `createDocxFindController` as the DOCX-facing API.
4. Reuse the shared helper in Markdown Hybrid find.
5. Add tests proving DOCX and Markdown can both scan split marked text and table cells.
6. Run focused DOCX tests, then `pnpm verify:guards`.

## Phase 3 - HTML Visual Editor

Intent: Add a ProseMirror visual editor for simple document-like HTML after Markdown Hybrid proves the shared editor layer.

User-facing behavior:
- HTML keeps `Interactive` and `Safe` preview modes.
- Source drawer remains the authority for arbitrary HTML.
- A new `Visual` editor is available only for document-like HTML that can be represented safely.
- Unsupported HTML stays source-only with a clear message.

Acceptance criteria:
- Visual mode only activates for HTML that passes a conservative document-like check.
- Source drawer still edits all HTML.
- Interactive and Safe preview security invariants remain unchanged.
- Visual edits serialize back to valid HTML.
- Scripts, style tags, iframes, custom elements, unknown raw blocks, and complex layouts are preserved as locked raw blocks or force Source.
- Eligibility examples are fixed before implementation: allowed tags include `article`, `section`, `h1`-`h6`, `p`, `a`, `img`, `ul`, `ol`, `li`, `blockquote`, `pre`, `code`, `table`, `thead`, `tbody`, `tr`, `th`, `td`, `strong`, `em`, `span`, `br`, and `hr`; disallowed tags include `script`, `style`, `iframe`, `svg`, `canvas`, `form`, `input`, `button`, `select`, `textarea`, and custom elements.
- The allowlist is an initial tested gate, not a permanent product limit; add tags only with an eligibility test, parse/serialize test, and source fallback test.
- Edge tests must cover nested disallowed tags, inline SVG, custom elements, shadow-DOM-like templates, forms inside otherwise eligible articles, and mixed safe/unsafe table content.

Kill criteria:
- Visual mode weakens interactive/safe iframe sandbox behavior.
- Visual serialization changes scripts/styles/layout unexpectedly.
- The conservative HTML eligibility check excludes too much real user HTML to be useful.

Phase 3 file map:

| File | Responsibility |
|---|---|
| `src/documents/html/HtmlVisualEditor.tsx` | ProseMirror visual editor for eligible HTML. |
| `src/documents/html/htmlVisualEligibility.ts` | Conservative allowlist deciding whether Visual mode is available. |
| `src/documents/html/htmlPmParse.ts` | HTML DOM to ProseMirror document conversion. |
| `src/documents/html/htmlPmSerialize.ts` | ProseMirror document to HTML serialization. |
| `src/documents/html/HtmlDocument.tsx` | Add Visual mode routing while keeping existing preview/source drawer. |
| `src/documents/types.ts` | Add `visual` only if HTML mode cannot reuse `hybrid`; prefer `visual` for clarity. |
| `src/app/DocActionBar.tsx` | Expose HTML `interactive | safe | visual` without removing source drawer toggle. |

Phase 3 tests:

| Test | Command |
|---|---|
| HTML eligibility | `pnpm exec vitest run src/documents/html/htmlVisualEligibility.test.ts --no-file-parallelism --maxWorkers=1` |
| HTML parse/serialize | `pnpm exec vitest run src/documents/html/htmlPmSerialize.test.ts --no-file-parallelism --maxWorkers=1` |
| HTML document routing | `pnpm exec vitest run src/documents/html/HtmlDocument.test.tsx --no-file-parallelism --maxWorkers=1` |

Phase 3 task sequence:

1. Add eligibility tests first: simple article HTML is eligible; script/style/layout-heavy HTML is not.
2. Add HTML parse/serialize for headings, paragraphs, links, images, lists, blockquote, code, table.
3. Build `HtmlVisualEditor` using shared ProseMirror primitives.
4. Wire Visual mode into `HtmlDocument` without changing source drawer behavior.
5. Add source fallback UI for ineligible files.
6. Run focused HTML tests, then `pnpm verify:js`.

## Execution Order

1. Execute Phase 1A only: source-slice helper, mdast -> ProseMirror mapping, serializer, fixtures, corpus tests. No editor UI.
2. Execute Phase 1B only if Phase 1A passes: build the actual Markdown Hybrid editor behind `markdownHybridDefault`.
3. Execute Phase 2 only after Phase 1B passes and duplicated ProseMirror find/decorate logic is proven.
4. Execute Phase 3 only after Markdown Hybrid is dogfooded enough to prove the ProseMirror investment.

## Council Preflight Notes

- User Advocate: Phase 1 addresses the real pain: Markdown source/preview switching.
- Simplifier: Do not touch PDF, TXT, MDX hybrid, or arbitrary HTML visual editing now.
- Systems Thinker: Source fidelity, ProseMirror package identity, and active find-provider ownership are the risk centers.
- Creative Provocateur: Visual HTML can be a strong differentiator, but only after Markdown proves the model.
- Operator: Keep every phase reversible and testable through focused Vitest commands before broad `verify`.

## Implementation Handle

Ready to execute now: Phase 1A only.

Do not build the Hybrid editor UI, change the Markdown default, touch DOCX, or start HTML visual editing until Phase 1A proves Markdown source-slice recovery and round-trip serialization. If Phase 1A fails, stop and keep the current split Markdown model.

### Critical Files for Implementation

- `src/documents/markdown/pmMarkdownSchema.ts`
- `src/documents/markdown/pmMarkdownParse.ts`
- `src/documents/markdown/pmMarkdownSerialize.ts`
- `src/documents/markdown/pmMarkdownSerialize.test.ts`
- `src/documents/markdown/pmMarkdownCorpus.test.ts`
- `src/documents/markdown/fixtures/hybrid-roundtrip/`
