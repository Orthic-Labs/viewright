# Packet 00 — Baseline, fixtures, and supersession guard

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** None; this is the first packet.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 01.

**Original combined-dispatch section:** 10

---

**Total elapsed-clock budget:** 105 minutes  
**File ceiling:** 10 changed + created files  
**Changed-line ceiling:** 780 insertions + deletions  
**Inputs:** `AGENTS.md`, `state.md`, `docs/README.md`, `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `package.json`, `MarkdownEditor.tsx`, `MarkdownSplitPane.tsx`, `markdownHybridMarkdown.ts`, `pmMarkdownSerialize.ts`, `useCodeMirrorSourceEditor.ts`, existing Markdown tests  
**Expected code volume:** 520 lines at 7 lines/minute = 75 typing minutes; inspect 12, baseline checks 6, tests 8, verification 4.

## 10.1 Fixed plan

```text
0–12: inspect named inputs, HEAD, and working tree
12–18: run existing focused Markdown tests
18–93: create status ledger, fixtures, and baseline contracts
93–101: run focused tests
101–105: run typecheck/build smoke and report
```

## 10.2 Create the authoritative ledger

Create:

```text
docs/plans/markdown-architecture-v2-status.md
```

Exact opening:

The block below is the **initial-state template** the packet creates, so it lists Packet 00 as in
progress. The live ledger is `docs/plans/markdown-architecture-v2-status.md`, where Packet 00 is
`done`.

```md
# Markdown Architecture v2 Status

Authoritative dispatch: `viewright-markdown-architecture-first-implementation-dispatch-v2.md`

Superseded dispatch: `viewright-markdown-gap-closure-implementation-dispatch.md`

Baseline requested: `b7eca487100eae77427d2c010994b0683192a85b`

The superseded dispatch must not be executed after Packet 00 begins.

| Packet | Name | Status |
|---:|---|---|
| 00 | Baseline, fixtures, supersession guard | in progress |
| 01 | Text buffer, patches, history | pending |
| 02 | Stable source map | pending |
| 03 | Core lifecycle and source projection | pending |
| 04 | ProseMirror projection | pending |
| 05 | Analysis, diagnostics, inspection | pending |
| 06 | Assets and smart paste | pending |
| 07 | Links and references | pending |
| 08 | Properties and outline | pending |
| 09 | Protected blocks and inline atoms | pending |
| 10 | Table/code/math/Mermaid editors | pending |
| 11 | Tasks/callouts/footnotes/safe HTML | pending |
| 12 | Canonical export | pending |
| 13 | Hardening and final gate | pending |
```

## 10.3 Create a source-fidelity fixture

Create:

```text
src/documents/markdown/fixtures/architecture-v2.md
```

Use this exact content and preserve its final newline:

````md
---
# retained comment
title: "Architecture v2"
tags: [markdown, fidelity]
draft: false
---

Architecture v2
===============

Intro with **bold**, *emphasis*, ~~deleted~~, `inline code`, $E = mc^2$, a [reference link][local], an ![image ref][sample], and footnote[^one].

## Direct prose

Paragraph one.

Paragraph two with an escaped \*asterisk\* and entity &copy;.

> Ordinary quote.
>
> Second paragraph.

1. First
2. Second
   - Nested

## Protected structures

| Left | Right |
| :--- | ---: |
| A \| B | 1 |
| C | 2 |

- [ ] Open task
  - [x] Nested task

> [!NOTE] Keep the raw marker
> Body.

~~~ts meta="kept"
export const answer = 42
~~~

```mermaid
flowchart LR
  Source --> Core --> Projection
```

$$
\int_0^\infty e^{-x}\,dx = 1
$$

<details>
<summary>Safe HTML candidate</summary>
Body.
</details>

[^one]: Footnote body.

[local]: chapter.md#target-heading "Chapter"
[sample]: assets/sample.png "Sample"
````

Create a CRLF fixture programmatically in the test or as:

```text
src/documents/markdown/fixtures/architecture-v2-crlf.md
```

It must contain the same first 20 logical lines as the main fixture, encoded with `\r\n`.

Create a mixed-ending fixture in test code, not a committed text file:

```ts
const MIXED = "\uFEFF# One\r\nBody\r## Two\nTail";
```

Create:

```text
src/documents/markdown/fixtures/chapter.md
src/documents/markdown/fixtures/assets/sample.png
```

`chapter.md`:

```md
# Chapter

## Target Heading

Target body.
```

Use an existing tiny PNG when available; otherwise create one deterministic 1×1 transparent PNG.

## 10.4 Baseline contract test

Create:

```text
src/documents/markdown/markdownArchitectureV2Baseline.test.ts
```

Required assertions:

1. `markdownToPmDoc(source)` then `pmDocToMarkdown(doc)` is exact for the main fixture.
2. It is exact for CRLF only if the baseline currently supports it; if not, record the exact observed normalization as a failing gap test under `it.fails`.
3. Main fixture has direct heading/paragraph/list/blockquote nodes.
4. Table, task list, callout, code, math, and HTML take the protected path.
5. `MarkdownEditor` imports ProseMirror history.
6. `useCodeMirrorSourceEditor` installs CodeMirror history.
7. Both independent histories are named as the architectural gap.
8. `MarkdownSplitPane` owns `localText`.
9. App’s `editsRef` remains the persistence mirror.
10. No new production behavior is introduced.

Use source-file contract assertions sparingly and with exact strings:

```ts
const markdownEditorSource = readFileSync(
  fileURLToPath(new URL("./MarkdownEditor.tsx", import.meta.url)),
  "utf8",
);

expect(markdownEditorSource).toContain(
  'import { history, redo, undo } from "prosemirror-history"',
);
```

These assertions are deleted or inverted in Packets 03–04.

## 10.5 Create the architecture decision record

Create:

```text
docs/decisions/markdown-document-core.md
```

It must record:

- Context.
- Decision.
- Why App `editsRef` remains the persistence mirror.
- Why the core is per mounted Markdown tab.
- Why logical source uses LF offsets while raw materialization preserves exact endings.
- Why built-in PM/CM document histories are removed only for Markdown core mode.
- Why block drafts may retain local history.
- Why source map IDs are opaque.
- Why heuristic semantic form editors are optional.
- Consequences and rollback boundary.

## 10.6 Commands

Before edits:

```bash
pnpm exec vitest run \
  src/documents/markdown/pmMarkdownCorpus.test.ts \
  src/documents/markdown/pmMarkdownSerialize.test.ts \
  src/documents/markdown/MarkdownEditor.test.tsx \
  src/documents/markdown/MarkdownSplitPane.test.tsx \
  --no-file-parallelism --maxWorkers=1
```

After edits:

```bash
pnpm exec vitest run \
  src/documents/markdown/markdownArchitectureV2Baseline.test.ts \
  src/documents/markdown/pmMarkdownCorpus.test.ts \
  src/documents/markdown/pmMarkdownSerialize.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
```

## 10.7 Acceptance criteria

- The v2 ledger exists.
- The old dispatch is explicitly superseded.
- Fixtures encode current and future fidelity obligations.
- Baseline independent histories are documented by tests.
- Production behavior is unchanged.
- No dependency change.
- Packet 00 is marked complete.

---

