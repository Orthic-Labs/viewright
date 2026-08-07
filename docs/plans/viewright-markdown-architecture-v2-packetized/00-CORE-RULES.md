# ViewRight Markdown Architecture v2 — Core Rules

Read this file before every packet. These rules apply even when the current packet does not repeat them.

The revisioned `MarkdownDocumentCore` is the only mounted editing authority. ProseMirror, CodeMirror, panels, quick fixes, and block editors are projections or command producers.

---

# 0. Assignment control prompt

Attach this entire dispatch and send the implementing agent:

> Implement the next incomplete required packet from this dispatch exactly as written. Read `AGENTS.md`, `state.md`, `docs/README.md`, `docs/ARCHITECTURE.md`, and `docs/FEATURES.md` before editing. Work in the primary checkout on the current branch. Do not create a branch or worktree. Preserve unrelated changes. Do not commit, push, publish, release, upload, alter product pricing, or change application versions. State the packet's fixed elapsed-clock plan, file ceiling, changed-line ceiling, named inputs, and expected code volume before editing. Stop instead of exceeding a ceiling or violating an invariant. Run every focused check and completion gate. Do not begin another packet in the same run. Finish with the exact packet-result format in §27.

Assign **one packet per agent run**. A weak model must not be told to “implement the whole dispatch.”

---

---

# 3. Non-negotiable invariants

## 3.1 Source and parsing

1. Markdown source is truth.
2. `parseToTree()` remains the only ordinary Markdown parser entrypoint.
3. `headingSlugs.ts` remains the only heading-ID implementation.
4. Unedited source materializes byte-for-byte identically, including BOM and mixed `LF` / `CRLF` / `CR` endings.
5. A command changes only its explicit logical source ranges.
6. No serializer may normalize unrelated blocks.
7. Parser failure never loses source; the projection falls back to protected raw source.

## 3.2 Editing authority

1. Every committed edit goes through `MarkdownDocumentCore.apply()`, `undo()`, `redo()`, or `replaceExternalRawSource()`.
2. ProseMirror and CodeMirror built-in document histories are disabled in core-controlled Markdown mode.
3. Draft text inside a not-yet-applied block editor may use local history.
4. One user action produces one shared history event unless explicitly coalesced typing.
5. Undo order is global across all Markdown surfaces.
6. A stale command never mutates source.
7. A stale projection is resynchronized from the core; it does not overwrite the core.

## 3.3 Node identity

1. Source positions are offsets in the core’s logical LF source.
2. Stable IDs are opaque process-local IDs, not hashes exposed to users.
3. IDs are reconciled after every commit.
4. IDs are never reused for two live nodes.
5. Open block drafts bind to `(nodeId, baseRevision, baseRawHash)`.
6. A changed or deleted target creates an explicit conflict.

## 3.4 Filesystem and security

1. React components never call private Tauri `invoke` directly.
2. Every local read/write is mediated by `tauriBridge.ts` and Rust PathBroker commands.
3. Ordinary Markdown open performs no recursive folder scan.
4. Folder indexing requires an explicit user action.
5. Asset writes never overwrite an existing user file.
6. Symlinks cannot escape an authorized document root.
7. Ordinary Markdown executes no JavaScript.
8. Safe HTML remains opt-in and scriptless.
9. MDX remains isolated and outside this core.

## 3.5 Performance

1. A keystroke must not rerender App.
2. A keystroke must not rebuild every mounted Markdown tab.
3. Direct editing should patch changed top-level blocks.
4. Structural fallback may replace the projection, but must not rewrite unrelated source.
5. Analysis and inspection are cancellable and stale-result safe.
6. Export has bounded waits and deterministic cleanup.

---

---

# 6. Global execution protocol

## 6.1 Baseline check

At the start of every packet:

```bash
git rev-parse --show-toplevel
git rev-parse HEAD
git status --short
```

Packet 00 expects:

```text
b7eca487100eae77427d2c010994b0683192a85b
```

If HEAD differs:

1. inspect every named input in the packet;
2. confirm the named contracts still exist;
3. record the actual SHA in the status ledger;
4. adapt only path/line drift;
5. do not weaken an invariant.

Never reset, stash, discard, or overwrite unrelated changes.

## 6.2 Workspace bootstrap

Only after clone, pull, or a missing workspace command:

macOS/Linux:

```bash
python3 tools/setup-workspace.py
workspace-doctor
```

Windows:

```powershell
py -3.11 tools\setup-workspace.py
workspace-doctor
```

Use repository-pinned pnpm. Never use npm, yarn, npx, or an ad hoc Rust toolchain.

## 6.3 Required pre-edit plan

Print:

```text
Packet NN plan
Total elapsed-clock budget: N minutes
0–A: inspect named inputs and run baseline focused checks
A–B: implement named production files
B–C: implement named tests and fixtures
C–D: run focused checks and repair only packet-caused failures
D–N: run packet completion gate and report
File ceiling: N changed + created files
Changed-line ceiling: N insertions + deletions
Inputs: <exact packet input list>
Expected code volume: N lines at N lines/minute; all remaining minutes are explicitly assigned above
```

The spans must sum exactly. Never use a range, buffer, contingency, or “roughly.”

## 6.4 Stop-loss

Stop and report instead of continuing when:

- a ceiling would be exceeded;
- a required dependency is not named;
- a command would bypass the core;
- a path operation would bypass PathBroker;
- unrelated baseline checks fail;
- untouched source would be normalized;
- a stale command cannot be safely rejected;
- a packet would require release, payment, credentials, publication, or destructive cleanup.

## 6.5 Verification order

1. Pure unit tests.
2. Component/integration tests.
3. `pnpm typecheck`.
4. `pnpm build`.
5. `pnpm verify:rust` when Rust changed.
6. `pnpm qa:browser` and `pnpm qa:browser:stop` for visible UI.
7. `pnpm verify` only when the packet requires the broad gate.

## 6.6 Status ledger

Packet 00 creates:

```text
docs/plans/markdown-architecture-v2-status.md
```

Each packet appends:

```md
## Packet NN — <name>
- Status: complete | blocked
- Baseline SHA:
- Completed UTC:
- Files changed:
- Insertions:
- Deletions:
- Focused checks:
- Broad checks:
- Manual evidence:
- Invariants exercised:
- Deviations:
- Remaining blocker:
```

---

---

# 7. Canonical terminology

Use one term per concept:

- **Raw source** — exact materialized source with original line endings.
- **Logical source** — source normalized internally to `\n`, used for offsets and parsing.
- **Core** — one `MarkdownDocumentCore` instance for one mounted Markdown tab.
- **Command** — one revision-checked logical source mutation.
- **History group** — one undoable user action; may contain coalesced typing commands.
- **Commit** — successful application of one command or one undo/redo group.
- **Source map** — parsed nodes, stable IDs, logical ranges, and hierarchy.
- **Projection** — ProseMirror or CodeMirror view synchronized from the core.
- **Block draft** — local, unapplied editor state.
- **Inspection** — brokered filesystem facts about local references.
- **Analysis** — pure facts derived from logical source.
- **Export snapshot** — canonical rendered DOM prepared for output.

---
