> Historical (2026-07-02). Current state: docs/FEATURES.md.

# Plan: Decompose HtmlDocument.tsx (835 LOC)

**Goal:** Split the 835-LOC HtmlDocument.tsx into a thin mode-router + focused view/edit/bridge components, each <300 LOC.

**Architecture:** HtmlDocument.tsx becomes a mode-router shell (~120 LOC) that switches between HtmlDocumentView (read-only), HtmlDocumentEdit (CodeMirror), and HtmlDocumentSource based on `doc.lastView`. The postMessage bridge layer becomes a focused sibling. Resolves the View vs Edit naming collision from prior audit ra-014.

**Visual plan:**

```
Before:
  HtmlDocument.tsx (835 LOC, monolithic)
  - Mode routing (view / edit / source)
  - Read-only view (safe iframe with no network CSP)
  - Edit mode (CodeMirror + preview iframe + find/replace)
  - Source mode (raw HTML editor)
  - Bridge layer (postMessage with parent)
  - Document tabs / close confirm

After:
  HtmlDocument.tsx (120 LOC, mode router)
    branches on doc.lastView + an optional override prop:
    +-- HtmlDocumentView.tsx (280 LOC)
    |   - safe iframe with strict no-network CSP
    |   - asset inlining (readRelativeAsset)
    |   - file open handlers (readRelativeScript, grantRelativeFile)
    |
    +-- HtmlDocumentEdit.tsx (300 LOC)
    |   - split layout (editor + preview iframe)
    |   - CodeMirror with Markdown/HTML syntax
    |   - find/replace integration (uses shared FindBar)
    |
    +-- HtmlDocumentSource.tsx (150 LOC)
    |   - raw HTML CodeMirror
    |
    +-- HtmlDocumentBridge.tsx (180 LOC)
        - postMessage handlers (link, css, theme, scroll, find,
          inspect, context)
        - inject bridgeScript into interactive iframe
```

**File map:**

| File | LOC | Responsibility |
|---|---:|---|
| `src/documents/html/HtmlDocument.tsx` (modified) | ~120 | Mode router only |
| `src/documents/html/HtmlDocumentView.tsx` (new) | ~280 | Read-only safe iframe |
| `src/documents/html/HtmlDocumentEdit.tsx` (new) | ~300 | CodeMirror + preview |
| `src/documents/html/HtmlDocumentSource.tsx` (new) | ~150 | Raw HTML source editor |
| `src/documents/html/HtmlDocumentBridge.tsx` (new) | ~180 | postMessage bridge layer |

**Tasks (TDD-style, slice-by-slice):**

### Task 1: Extract HtmlDocumentBridge.tsx (least coupled, no mode concerns)
1. **Test:** `src/documents/html/HtmlDocumentBridge.test.tsx` — renders iframe with bridgeScript injected, postMessage handlers registered.
2. **Run** → fails.
3. **Create** `src/documents/html/HtmlDocumentBridge.tsx` with the bridge-script injection + postMessage handlers.
4. **Run** → passes.

### Task 2: Extract HtmlDocumentSource.tsx
1. **Test:** `src/documents/html/HtmlDocumentSource.test.tsx` — renders a CodeMirror with raw HTML, emits onChange.
2. **Run** → fails.
3. **Create** `src/documents/html/HtmlDocumentSource.tsx` with the source-mode JSX.
4. **Run** → passes.

### Task 3: Extract HtmlDocumentView.tsx
1. **Test:** `src/documents/html/HtmlDocumentView.test.tsx` — renders iframe with strict no-network CSP, inlines assets.
2. **Run** → fails.
3. **Create** `src/documents/html/HtmlDocumentView.tsx` with the safe-iframe rendering.
4. **Run** → passes.

### Task 4: Extract HtmlDocumentEdit.tsx
1. **Test:** `src/documents/html/HtmlDocumentEdit.test.tsx` — renders split editor + preview, find/replace integration, saves on change.
2. **Run** → fails.
3. **Create** `src/documents/html/HtmlDocumentEdit.tsx` with the edit-mode JSX.
4. **Run** → passes.

### Task 5: Refactor HtmlDocument.tsx into the mode router
1. **Refactor** `src/documents/html/HtmlDocument.tsx` to switch on `doc.lastView` (or override prop) and render the appropriate sub-component. Keep props interface compatible.
2. **Run** `pnpm exec vitest run src/documents/html/HtmlDocument` — passes.
3. **Verify** HtmlDocument.test.tsx passes.
4. **Verify** HtmlViewer.tsx still works (sibling, may share some types).

### Critical files for implementation
- `src/documents/html/HtmlDocument.tsx` (the file being decomposed)
- `src/documents/html/HtmlDocument.test.tsx` (existing tests)
- `src/documents/html/htmlInteractive.ts` (bridge protocol constants)
- `src/documents/html/htmlBridgeScript.ts` (bridge script content)
- `src/documents/html/HtmlViewer.tsx` (sibling, similar concerns)