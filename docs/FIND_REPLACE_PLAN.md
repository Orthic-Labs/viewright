# Find / Replace — Current State

Status: **Phase 1 implemented and committed**; later source-editor work moved TXT/MD/HTML source surfaces onto CodeMirror 6 while preserving the shared provider model. Verify current behavior against code/tests, not the original `79a75ac` checkpoint.

Goal: in-**document** Find (Ctrl+F) and Replace (Ctrl+H) for document surfaces, replacing WebView2's
built-in find-in-page where ViewRight owns the text surface.

## What is done

- Shared `FindBar` exists at `src/app/FindBar.tsx`.
- `App.tsx` opens the shared bar on Ctrl+F / Ctrl+H only when the active document registers a provider.
- `DocumentRouter.tsx` lifts an active `SearchProvider` from the current document.
- `MarkdownView.tsx` registers a read-only provider for rendered markdown preview.
- `TxtEditor.tsx` registers a source/text provider for md/html source textareas.
- `ViewRightTextEditor.tsx` registers a provider for the rich TXT editor.
- `searchUtils.ts` centralizes literal matching, DOM text-node mapping, and CSS Custom Highlight helpers.

## Verification

Last verified in the full suite after later editor/theme work:

- `pnpm test` clean: 149/149
- `pnpm build` clean

## Important implementation notes

- Search is **literal**, case-insensitive text search. Regex search is intentionally not supported.
- Empty queries return zero matches and clear state safely.
- Source editors now use CodeMirror 6; the original textarea limitations no longer describe the live source surfaces.
- Rendered markdown and rich TXT use the CSS Custom Highlight API where the DOM exposes text nodes.
- The provider lifecycle is intentionally stable; providers are not re-registered on every match update.
- `App.tsx` no longer auto-closes the provider when the provider object changes, because that cleared active matches during search.

## Direct answers to the open questions

- **Does PDF already do it right?** Yes. `PdfViewer.tsx` has a working find: a bar (`findOpen`,
  `query`→debounced `committedQuery`), per-page text extraction + match count, prev/next, and
  highlight of matches in pdf.js's rendered **text layer** (`highlightSpan` over `.textLayer span`),
  with `searchSeqRef` guarding stale overlapping searches on big docs. It's the reference.
- **Same interface?** Partially. Text/markdown/source now use the shared `FindBar`; PDF still has
  its own internal bar. Unifying PDF onto the shared bar remains a follow-up.
- **Same processing mechanism?** **No.** The search *engine* must differ per format because the
  content lives in different surfaces. Only the **bar UI is shared**; each format plugs in its own
  search provider. This is the key design point.

## Architecture: shared bar + per-format search provider

```
<FindBar>  (shared UI, ViewRight-themed — mirrors PdfViewer's bar)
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
| **pdf** | pdf.js text layer | Existing per-page text + `highlightSpan` | span wrap (existing) | n/a (read-only) |
| **txt** | `contentEditable` (ViewRightTextEditor) | CSS Custom Highlight API over text-node `Range`s | no DOM mutation for highlights | mutate matched range + re-serialize via turndown |
| **md / html source** | `<textarea>` (TextEditor) | string match over `value` → match offsets | active match selection only | literal replacement at offsets |
| **markdown preview** | rendered DOM | CSS Custom Highlight API over visible text nodes | all matches + active match | n/a (read-only) |
| **docx** | Eigenpal ProseMirror | Pending: expose Eigenpal's find bridge | Pending | Pending |

So: PDF + docx reuse engines that already exist (pdf.js text layer; Eigenpal find). txt uses the
modern CSS Custom Highlight API (clean, no DOM mutation — important so highlights never serialize
into the saved markdown). md/html source falls back to select+scroll (textarea limitation).

## Intercepting the browser find

WebView2's Ctrl+F is what searches the chrome today. Each editor (and a global guard) calls
`preventDefault()` on Ctrl+F / Ctrl+H when a document is active, and opens `<FindBar>` instead.
Escape closes the bar and clears highlights.

## Phasing

1. **Shared `<FindBar>` + txt + md/html source + markdown preview** — done.
2. **Runtime dogfood** the shared bar in the desktop app on real text, markdown source, markdown preview, and HTML source files.
3. **Migrate PDF** onto the shared bar while keeping its existing pdf.js text-layer engine.
4. **DOCX** via a new bridge method exposing Eigenpal's find/replace.

## Risks / checks

- **CSS Custom Highlight API** — supported in WebView2/Chromium; runtime dogfood still needed.
- **textarea** genuinely cannot highlight all matches — only the current is shown (selected). This is accepted for v1.
- **docx** find depends on Eigenpal exposing `useFindReplace` cleanly through the renderToolbar
  bridge — confirm the API before committing Phase 3.
- **Intercept reliability** — Ctrl+F must be caught before WebView2; the editor's keydown +
  a window-level guard both `preventDefault`.

## Out of scope (v1)

Regex search, case/whole-word toggles (the PDF bar has a filter button — can add later), find
across all open docs.
