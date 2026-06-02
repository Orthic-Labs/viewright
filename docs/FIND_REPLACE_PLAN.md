# Find / Replace — Architecture Reference

Status: **Shared Find v2 complete.** All surfaces unified on the shared `FindBar` with per-format `SearchProvider` backends. Match-case and whole-word supported across all formats. Runtime dogfood still owed on some surfaces.

## What is done

- Shared `FindBar` at `src/app/FindBar.tsx` — match-case + whole-word toggles, replace/replace-all, 180ms debounce, count + active-index display.
- `App.tsx` opens the bar on Ctrl+F / Ctrl+H only when the active document registers a provider.
- `DocumentRouter.tsx` lifts the active `SearchProvider` from the current document.
- `MarkdownView.tsx` — read-only markdown-preview provider (CSS Custom Highlight API).
- `TxtEditor.tsx` (CodeMirror 6) — source provider for txt/md/mdx/html source editing; replaces the old textarea path.
- `HtmlViewer.tsx` — safe-mode HTML preview provider (CSS Custom Highlight API in the scriptless iframe).
- `useHtmlPreviewFind.ts` — interactive-HTML preview provider; find runs inside the opaque-origin iframe via a postMessage bridge; the in-frame engine uses a TreeWalker + CSS Custom Highlight API and posts `{count, activeIndex}` back.
- `usePdfSearch.ts` — PDF provider over pdf.js's text layer; migrated off the old internal bar.
- `docxFind.ts` — DOCX provider over the vendored editor's live ProseMirror `EditorView`; highlights via a ViewRight-owned decoration plugin; replace preserves run marks.
- `searchUtils.ts` centralizes literal matching, word-boundary logic, and CSS Custom Highlight helpers.

## Current provider table

| Format | Surface | Provider | Replace |
|---|---|---|---|
| **md / mdx / txt / html source** | CodeMirror 6 (`TxtEditor`) | `source` — literal offsets, highlight overlay | Yes (CodeMirror transaction) |
| **markdown preview** | Rendered DOM | `markdown-preview` — CSS Custom Highlight API | No (read-only) |
| **interactive HTML** | Opaque-origin iframe | `html-preview` — postMessage bridge + in-frame TreeWalker | No |
| **safe HTML** | Same-origin iframe | `html-preview` — CSS Custom Highlight API | No |
| **pdf** | pdf.js text layer | `pdf` — per-page text extraction + `highlightSpan` | No (read-only) |
| **docx** | ProseMirror `EditorView` | `docx` — decoration plugin, offset→PM-position map | Yes |

## Architecture

```
<FindBar>  (shared UI)
   │ calls
   ▼
SearchProvider (interface — src/documents/types.ts)
   find(query, opts) → SearchResult      // (re)run search, highlight all, focus first
   next() / prev() → SearchResult        // move active match, scroll into view
   replace?(text) / replaceAll?(text)    // Ctrl+H (text formats only)
   close()                               // clear highlights
```

The active editor registers its provider (via `registerSearchProvider` prop). The FindBar opens on Ctrl+F / Ctrl+H (intercepted at the window level) and drives whatever provider is active.

## Important implementation notes

- Search is **literal** — regex is intentionally not supported.
- Empty queries return zero matches and clear state safely.
- The PROVIDER owns the active-match index; the FindBar reads it from the returned `SearchResult` — no local drift.
- Provider registration is stable (created once); `onChange` identity changes don't cause churn (held in a ref).
- Interactive HTML find runs entirely inside the iframe (the parent can't read its opaque DOM); results come back over a requestId-correlated postMessage round-trip with a 1.5s timeout.
- DOCX: `prosemirror-state/view/model` are declared as direct deps matching the vendor's versions so the decoration plugin interoperates with the vendor's single ProseMirror instances.

## Intercepting WebView2 find

Each editor (and a global guard) calls `preventDefault()` on Ctrl+F / Ctrl+H when a document is active, so WebView2's native find never activates. The in-frame bridge (`htmlBridgeScript.ts`) also intercepts Ctrl+F inside the interactive iframe and posts `INTERACTIVE_HTML_FIND_OPEN` to the parent to open the app FindBar.

## Out of scope (v1)

- Regex search.
- Find across all open documents.
- Find in live web / loopback preview tabs (no file authority over external origins).
