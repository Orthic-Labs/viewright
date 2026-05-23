# Find / Replace — Implementation Plan (for review)

Goal: in-**document** Find (Ctrl+F) and Replace (Ctrl+H) for every format, replacing WebView2's
built-in find-in-page (which searches the whole window — sidebar, chrome, everything).

## Direct answers to the open questions

- **Does PDF already do it right?** Yes. `PdfViewer.tsx` has a working find: a bar (`findOpen`,
  `query`→debounced `committedQuery`), per-page text extraction + match count, prev/next, and
  highlight of matches in pdf.js's rendered **text layer** (`highlightSpan` over `.textLayer span`),
  with `searchSeqRef` guarding stale overlapping searches on big docs. It's the reference.
- **Same interface?** Yes — one shared find/replace **bar UI**, mirroring the PDF bar, used by every
  format for visual + behavioral consistency (input · `n/total` · ↑/↓ · replace · close).
- **Same processing mechanism?** **No.** The search *engine* must differ per format because the
  content lives in different surfaces. Only the **bar UI is shared**; each format plugs in its own
  search provider. This is the key design point.

## Architecture: shared bar + per-format search provider

```
<FindBar>  (shared UI, ReadRight-themed — mirrors PdfViewer's bar)
   │ calls
   ▼
SearchProvider (interface, one impl per editor)
   find(query, opts) → { count }      // (re)run search, highlight all, focus first
   next() / prev()                    // move active match, scroll into view
   replace(text) / replaceAll(text)   // Ctrl+H
   close()                            // clear highlights
```

The active editor registers its provider (same lift pattern as `docxMenu` / `registerMenu`). The
FindBar opens on Ctrl+F (intercepted) and drives whatever provider is active.

## Per-format processing (the part that differs)

| Format | Surface | Search mechanism | Highlight | Replace |
|---|---|---|---|---|
| **pdf** | pdf.js text layer | **Reuse existing** per-page text + `highlightSpan` | span wrap (existing) | n/a (read-only) |
| **txt** | `contentEditable` (RrTextEditor) | **CSS Custom Highlight API** — build `Range`s over text nodes, register a `Highlight` (yellow) + a separate "current" highlight | no DOM mutation → won't corrupt the markdown | mutate the matched range + re-serialize (turndown) |
| **md / html source** | `<textarea>` (TextEditor) | string match over `value` → match offsets | textareas **can't** style ranges → `setSelectionRange` + scroll the current match | `value.replace` at the offset |
| **docx** | Eigenpal ProseMirror | **Expose Eigenpal's built-in find** via the bridge (it ships `useFindReplace`) | Eigenpal's own | Eigenpal's own |

So: PDF + docx reuse engines that already exist (pdf.js text layer; Eigenpal find). txt uses the
modern CSS Custom Highlight API (clean, no DOM mutation — important so highlights never serialize
into the saved markdown). md/html source falls back to select+scroll (textarea limitation).

## Intercepting the browser find

WebView2's Ctrl+F is what searches the chrome today. Each editor (and a global guard) calls
`preventDefault()` on Ctrl+F / Ctrl+H when a document is active, and opens `<FindBar>` instead.
Escape closes the bar and clears highlights.

## Phasing

1. **Shared `<FindBar>` + txt + md/html** (the common text case) + intercept Ctrl+F/H. Replace for text.
2. **Migrate PDF** onto the shared bar (keep its text-layer engine; swap its bespoke bar for the shared one).
3. **docx** via a new bridge method exposing Eigenpal's find/replace.

## Risks / checks

- **CSS Custom Highlight API** — supported in WebView2/Chromium (the runtime here); verify the
  version. Fallback for txt would be select+scroll like the textarea path.
- **textarea** genuinely cannot highlight all matches — only the current is shown (selected). Accept
  or render an overlay mirror (heavier). Recommend accept for v1.
- **docx** find depends on Eigenpal exposing `useFindReplace` cleanly through the renderToolbar
  bridge — confirm the API before committing Phase 3.
- **Intercept reliability** — Ctrl+F must be caught before WebView2; the editor's keydown +
  a window-level guard both `preventDefault`.

## Out of scope (v1)

Regex search, case/whole-word toggles (the PDF bar has a filter button — can add later), find
across all open docs.
