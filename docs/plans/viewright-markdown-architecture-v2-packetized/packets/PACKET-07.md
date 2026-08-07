# Packet 07 — Explicit link index, completion, and references

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-06.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 08.

**Original combined-dispatch section:** 17

---

**Total elapsed-clock budget:** 330 minutes  
**File ceiling:** 20 changed + created files  
**Changed-line ceiling:** 2,550 insertions + deletions  
**Inputs:** Packets 05–06; Rust resource module; source completion extension; link dialog; split-pane panels; core commands  
**Expected code volume:** 1,930 lines at 7 lines/minute = 276 typing minutes; inspect 14, baseline 8, tests 24, verification/report 8.

## 17.1 Fixed plan

```text
0–14: inspect completion, link dialog, inspection, and explicit-index UX
14–22: run relevant baseline tests
22–298: implement bounded folder index, session index, picker, completion, and references
298–322: run focused frontend/Rust tests
322–330: run typecheck/build/verify:rust and report
```

## 17.2 Rust explicit index

Add:

```rust
const MAX_INDEX_FILES: usize = 1_000;
const MAX_INDEX_TOTAL_BYTES: u64 = 20 * 1024 * 1024;
const MAX_INDEX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_INDEX_DEPTH: usize = 8;
```

Command:

```rust
#[tauri::command]
pub async fn index_markdown_folder(
    document_path: String,
    recursive: bool,
    broker: State<'_, PathBroker>,
) -> Result<Vec<MarkdownIndexedFile>, ViewRightError>
```

Include `.md`, `.markdown`, `.mdx`.

Exclude hidden dirs, `.git`, `node_modules`, `target`, `dist`, `build`.

Canonical containment. No external symlink. Deterministic `/` paths. Hard-fail on caps; never silently truncate.

The command is called only by explicit UI action.

## 17.3 Session index

Create:

```text
src/documents/markdown/links/MarkdownLinkIndex.ts
src/documents/markdown/links/MarkdownLinkIndex.test.ts
src/documents/markdown/links/useMarkdownLinkIndex.ts
src/documents/markdown/links/MarkdownLinkPicker.tsx
src/documents/markdown/links/MarkdownReferencesPanel.tsx
src/documents/markdown/links/markdownCompletions.ts
```

Each indexed file stores:

- relative path;
- granted path;
- logical source;
- headings/IDs;
- outgoing local references;
- basename/search tokens.

Index is memory-only for the mounted tab. Never persist file contents.

## 17.4 Explicit consent

First index action:

```text
Index Markdown files in this document’s folder?

ViewRight will read contained .md, .markdown, and .mdx files locally to provide link completion and references. Nothing is uploaded.
```

Choices:

- This folder
- Include subfolders
- Cancel

No automatic invocation from open, analysis, outline, or export.

## 17.5 Picker and completion

Picker supports:

- path;
- basename;
- heading;
- current-document anchors;
- relative path insertion;
- standard Markdown only.

Completion activates only in a Markdown link destination and not in code, YAML, math, or HTML.

Result application dispatches through CodeMirror/PM, then through core. It does not call core separately from the editor transaction.

## 17.6 References

Views:

- links from current document;
- references to current document.

Actions:

- open;
- jump to line;
- copy Markdown link;
- repair broken target;
- refresh index.

No graph.

## 17.7 Repair rule

Automatic quick fix only when exactly one candidate has:

- same lowercase basename; or
- bounded Damerau–Levenshtein distance <= 1 without extension.

Multiple candidates open picker. Never guess.

Quick fix is a revision-checked core command replacing exact URL range.

## 17.8 Tests and commands

```bash
pnpm exec vitest run \
  src/documents/markdown/links/MarkdownLinkIndex.test.ts \
  src/documents/markdown/links/MarkdownLinkPicker.test.tsx \
  src/documents/markdown/links/MarkdownReferencesPanel.test.tsx \
  src/documents/markdown/analysis/inspectMarkdown.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
```

## 17.9 Acceptance criteria

- Indexing is explicit, bounded, local, and session-only.
- Completion uses relative paths and canonical heading IDs.
- Incoming/outgoing references are correct.
- Repair never guesses among multiple candidates.
- Link edits are one shared-history action.

---

