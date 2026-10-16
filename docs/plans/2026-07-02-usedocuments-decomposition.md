> Historical (2026-07-02). Current state: docs/FEATURES.md.

# Plan: Decompose useDocuments.ts (862 LOC)

> **Amendment (2026-10-16):** Outcome differs from the plan below. (1) `useEditStore.ts` is **not** created:
> the live edit pub/sub (`subscribeEdits`/`writeEditsLive`/`getEditSnapshot`) stays in `useDocumentTabs.ts`
> because it shares `editsRef` with `writeEdits` and the tab-state setters, and `useEditText`/`LiveTitle`
> already consume it from there; splitting would add a second owner of one ref. (2) The ~100 LOC target
> is dropped: `useDocuments.ts` is the wiring point for ~8 mutually dependent hooks (ref-forwarding for the
> saver/watcher/htmlSession cycles), and the data-loss-sensitive hooks must not move. It was reduced
> 742 -> 615 LOC by extracting `useDocumentDirty.ts` (isDirty/titleFor/draft reads),
> `useDocumentCreation.ts` (newDocument/duplicateAsDraft/onTxtChange) and `useDocumentOutputActions.ts`
> (print/external image edit). Further shrinking would mean splitting the dependency wiring itself.

**Goal:** Split the 862-LOC `useDocuments` hook into 3 focused hooks by responsibility (load / save / watch), with a thin orchestrator composing them.

**Architecture:** `useDocuments.ts` becomes an orchestrator (~100 LOC) that composes 3 new hooks. Each focused hook owns one I/O concern: reading documents (with fingerprint, format detection), writing documents (with encoding round-trip), watching for external changes. The orchestrator passes the right pieces between them.

**Visual plan:**

```
Before:
  useDocuments.ts (862 LOC, monolithic hook)
  - Document loader (read, format, fingerprint)
  - Document saver (write, encoding, atomic)
  - File watcher (mount/unmount, change events)
  - Subscription (live editing pub/sub: subscribeEdits, writeEditsLive,
    getEditSnapshot)
  - Settings sync (per-doc settings)
  - Bridge wrapper (useDocumentTabs interop)

After:
  useDocuments.ts (100 LOC, orchestrator)
    composes:
    +-- useDocumentLoader.ts (300 LOC)
    |   - read(path) -> LoadedDocument
    |   - format detection
    |   - fingerprint (mtime/size)
    |   - asset URL minting for binary
    |   - QA mode fallback
    |
    +-- useDocumentSaver.ts (250 LOC)
    |   - write(path, content, encoding)
    |   - atomic save via Tauri bridge
    |   - writeEditsLive for keystroke persistence
    |   - error handling
    |
    +-- useDocumentWatcher.ts (200 LOC)
    |   - watchFile(path) / watchFiles(paths[])
    |   - external change detection (mtime mismatch)
    |   - reload prompt UI
    |
    +-- useEditStore.ts (140 LOC) -- LIVE EDITING PUB/SUB
        - subscribeEdits(path, cb) -> unlisten
        - writeEditsLive(path, text)
        - getEditSnapshot(path)
        - used by useEditText consumers (DocActionBar, LiveTitle, etc.)
```

**File map:**

| File | LOC | Responsibility |
|---|---:|---|
| `src/app/useDocuments.ts` (modified) | ~100 | Orchestrator only |
| `src/app/useDocumentLoader.ts` (new) | ~300 | Read + format + fingerprint |
| `src/app/useDocumentSaver.ts` (new) | ~250 | Write + encoding + atomic |
| `src/app/useDocumentWatcher.ts` (new) | ~200 | External change detection |
| `src/app/useEditStore.ts` (new) | ~140 | Live editing pub/sub |

**Tasks (TDD-style, slice-by-slice):**

### Task 1: Extract useEditStore.ts (no Rust bridge dependency, pure pub/sub)
1. **Test:** `src/app/useEditStore.test.ts` — subscribeEdits fires callback on writeEditsLive, multiple subscribers all fire, getEditSnapshot returns latest text.
2. **Run** → fails.
3. **Create** `src/app/useEditStore.ts` with `subscribeEdits`, `writeEditsLive`, `getEditSnapshot`. Uses `useReducer` + `Map<path, Set<callback>>` internally.
4. **Run** → passes.

### Task 2: Extract useDocumentLoader.ts
1. **Test:** `src/app/useDocumentLoader.test.ts` — read() returns LoadedDocument with correct format/fingerprint/encoding, asset URL set for binary, QA mode fallback returns mock content.
2. **Run** → fails.
3. **Create** `src/app/useDocumentLoader.ts` with the read logic.
4. **Run** → passes.

### Task 3: Extract useDocumentSaver.ts
1. **Test:** `src/app/useDocumentSaver.test.ts` — writeDocument() invokes bridge, writeEditsLive updates the edit store.
2. **Run** → fails.
3. **Create** `src/app/useDocumentSaver.ts` with the write logic.
4. **Run** → passes.

### Task 4: Extract useDocumentWatcher.ts
1. **Test:** `src/app/useDocumentWatcher.test.ts` — watchFile invokes Rust bridge, on file change fires callback.
2. **Run** → fails.
3. **Create** `src/app/useDocumentWatcher.ts` with the watch logic.
4. **Run** → passes.

### Task 5: Refactor useDocuments.ts into the orchestrator
1. **Refactor** `src/app/useDocuments.ts` to compose useDocumentLoader + useDocumentSaver + useDocumentWatcher + useEditStore. Public API unchanged.
2. **Run** `pnpm exec vitest run src/app/useDocuments` — passes (existing tests should pass without modification).
3. **Verify** all consumers (App.tsx, useDocumentRuntimeEffects.ts, etc.) still work — no signature changes.

### Critical files for implementation
- `src/app/useDocuments.ts` (the file being decomposed)
- `src/app/useDocumentTabs.ts` (data sink — needs to keep working)
- `src/app/useDocumentRuntimeEffects.ts` (consumer — must not break)
- `src/state/tauriBridge.ts` (read/write/watch primitives)
- `src/documents/types.ts` (LoadedDocument shape)