> Historical (2026-08-20). Current state: docs/FEATURES.md.

# ViewRight TXT Editing — Final Shape

**Status:** final architecture recommendation  
**Date:** 2026-08-19  
**Primary owner:** `src/documents/txt/`  
**Engine:** CodeMirror 6  
**Performance authority:** `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`

---

# 0. Final decision

Keep CodeMirror.

TXT should be the **cheapest editable document format in ViewRight**.

Do not add:

- ProseMirror;
- rich formatting semantics;
- a block editor;
- a Markdown toolbar;
- a second text model.

Plain text canonical state is plain text.

---

# 1. Product shape

For `.txt`:

```text
top app/document controls only where useful
───────────────────────────────────────────
CodeMirror plain-text surface
```

TXT does not need Markdown-style rich formatting because the file format has none.

Useful TXT features:

- direct typing;
- find/replace;
- undo/redo;
- line selection/gutter;
- go-to-line;
- word wrap;
- spellcheck if enabled;
- invisibles if enabled;
- print;
- encoding-preserving save.

Do not turn `.txt` into Markdown by UI accident.

---

# 2. Current CodeMirror lifecycle is good

`useCodeMirrorSourceEditor.ts` already gets several important things right:

- constructs the `EditorView` once per mount;
- uses CodeMirror `Compartment`s for live reconfiguration;
- does not recreate the editor for spellcheck/wrap/read-only changes;
- unregisters search;
- removes listeners;
- unsubscribes core bridges;
- calls `view.destroy()` on unmount.

Preserve this.

---

# 3. Plain TXT module isolation — implemented

Current source-editor code loads Markdown/HTML-specific languages, analysis, completion, & smart
paste through dynamic imports. `scripts/check-format-module-graph.mjs` proves TXT first-open cannot
reach those modules.

Format-only dynamic branches include:

```text
@codemirror/lang-html
@codemirror/lang-javascript
@codemirror/lang-markdown

Markdown analysis
Markdown completion
Markdown smart paste
Markdown asset client/settings
```

The original failure mode was static reachability even though:

```ts
languageExtension("plain") === []
```

The runtime feature may be disabled, but a static import can still make the plain TextEditor chunk pay parse/load cost for code that TXT never uses.

Keep this boundary locked; a failing graph guard is a regression.

---

# 4. Final module boundary

Do not duplicate the CodeMirror editor.

Split **extensions**, not editors.

Implemented shape keeps one editor & dynamically loads format-owned extensions:

```text
src/documents/txt/
  TxtEditor.tsx
  useCodeMirrorSourceEditor.ts
  sourceExtensions.ts           # common path + dynamic language/analysis/completion loaders
  MarkdownSourceToolbar.tsx     # lazy from TxtEditor

src/documents/markdown/assets/* # dynamic from useCodeMirrorSourceEditor for Markdown only
```

Responsibilities:

## common/plain

May contain:

- CodeMirror state/view;
- basic keymap/history;
- search decorations;
- line-select gutter;
- wrap;
- read-only;
- spellcheck content attributes;
- visible-range invisibles;
- shared theme.

## Markdown-only

Contains:

- `@codemirror/lang-markdown`;
- fenced JS/TS language descriptions if needed;
- Markdown completion;
- Markdown diagnostics;
- Markdown smart paste/assets.

## HTML-only

Contains:

- `@codemirror/lang-html`;
- HTML-specific diagnostics/formatting if used.

---

# 5. Loading model

### TXT first open

```text
DocumentRouter lazy TextEditor
        ↓
CodeMirror common/plain
        ↓
NO Markdown parser/analysis
NO HTML language
NO Markdown smart-paste/assets
```

### Markdown Source drawer first open

```text
source drawer lazily opens
        ↓
shared CodeMirror
        +
Markdown source extensions
```

### HTML Source drawer first open

```text
source drawer lazily opens
        ↓
shared CodeMirror
        +
HTML source extensions
```

The same `EditorView` can be reconfigured once an async format extension arrives if necessary.

Do not create a second editor instance.

---

# 6. First-input correctness

Lazy language-extension loading must not lose user input.

Safe options:

1. eagerly load the tiny common editor;
2. create the editor immediately;
3. lazy import only language/analysis features;
4. apply them through a compartment when resolved.

If an enhancement is not loaded yet:

```text
typing still works
save still works
undo still works
```

Syntax highlighting/completion can appear moments later.

Correct editing cannot depend on the optional language chunk winning a race.

---

# 7. Hot-path string allocation

Current CodeMirror update logic creates:

```ts
const next = update.state.doc.toString();
```

on every `docChanged`.

For Markdown core-backed editing, the implementation then correctly uses `update.changes.iterChanges()` to feed bounded edits to the core.

For plain TXT, the app callback still consumes the complete string.

This is acceptable for ordinary files, but it is the next place to measure for large TXT documents.

## Do not prematurely build a text-core framework

First benchmark.

If large TXT files show GC/CPU pressure from whole-document string materialization, extend the app edit store with a range-based change API:

```text
CodeMirror ChangeSet
→ app text edit ranges
→ materialize full string only when required
```

Do not build this solely for architectural symmetry with Markdown.

---

# 8. Visible-range work only

The current invisibles implementation is a good pattern:

```text
view.visibleRanges
→ scan only visible text
→ decorations
```

Preserve it.

Any future expensive decoration/lint pass must be:

- incremental;
- viewport-bounded; or
- explicitly deferred/backgrounded.

Never rescan the whole TXT file per keystroke for a cosmetic feature.

---

# 9. Encoding preservation

Current document shell warns when a text document:

- was decoded lossily; or
- uses a non-UTF-8 detected encoding.

Preserve the existing save policy.

TXT's canonical model should distinguish:

```text
logical Unicode text
+
original encoding metadata
```

Save should preserve the detected encoding where representable and deliberately fall back when new characters cannot be represented.

Do not hide that behavior inside CodeMirror.

---

# 10. Tab lifetime

TXT state is cheap and externally recoverable.

Therefore TXT is a good candidate for the lightweight MRU:

```text
active
→ live

recent clean/dirty TXT
→ may remain live within bounded light MRU

evicted TXT
→ destroy CodeMirror
→ remount from app edit snapshot
```

A dirty TXT should not need a persistent CodeMirror merely to preserve edits.

That is a major difference from current dirty DOCX.

---

# 11. Search

Keep one shared SearchProvider.

Do not load a separate text-search library for TXT.

Search decorations can live in CodeMirror state.

Unregister on unmount.

---

# 12. Toolbar sharing

TXT may reuse ViewRight's toolbar primitives where useful, but should not receive the Markdown rich toolbar.

Good shared controls:

- find;
- source settings;
- wrap;
- invisibles;
- go to line;
- focus/typewriter if product-desired.

Bad:

- Bold;
- Italic;
- Heading;
- Link;
- Table.

File semantics win over cross-format visual sameness.

---

# 13. Exact file plan

## Keep

```text
src/documents/txt/TxtEditor.tsx
src/documents/txt/useCodeMirrorSourceEditor.ts
src/documents/txt/sourceTheme.ts
src/documents/txt/useSourceSearch.ts
src/documents/txt/useTextEditorCommands.ts
src/documents/txt/cmScroll.ts
```

## Dynamic boundaries — complete

```text
src/documents/txt/sourceExtensions.ts
```

`sourceExtensions.ts` retains common CodeMirror infrastructure while format-heavy language,
analysis, & completion modules load dynamically outside TXT first-open.

Markdown smart-paste imports are dynamic in:

```text
src/documents/txt/useCodeMirrorSourceEditor.ts
```

so `.txt` does not pull Markdown asset machinery.

---

# 14. Implementation order

## T0 — complete: capture module-graph evidence

Build and inspect the **actual reachable module graph** for TXT first-open.

Do not rely on chunk names alone: first-party `src/` modules may receive automatically generated chunks and therefore escape a `format-*`-name guard.

Prove that TXT first-open does not reach:

```text
src/documents/markdown/analysis/*
Markdown smart-paste/assets
@codemirror/lang-markdown
@codemirror/lang-html
Markdown-only completion/diagnostics
```

Add this as a regression guard once the split is complete.

## T1 — complete: isolate plain/common extensions

No behavior change.

## T2 — complete: lazy Markdown/HTML source enhancements

Reconfigure via compartments.

## T3 — measure large TXT typing

Only if full-string allocation is material, add range-based app edit updates.

## T4 — stop

No new editor framework.

---

# 15. Acceptance

Cold/open isolation:

- opening TXT does not request Markdown parser/analysis chunks;
- opening TXT does not request HTML language/editor chunks;
- opening TXT does not request DOCX/PDF/image chunks.

Runtime:

- exactly one CodeMirror view per live TXT pane;
- evicted TXT destroys its view;
- remount restores text/selection/scroll where policy promises it;
- settings changes do not reconstruct the editor.

Hot path:

- invisibles are viewport-scoped;
- no whole-document lint/decorate pass per keypress;
- large-file typing remains responsive.

---

# 16. Final rule

**TXT is plain text. Keep the architecture boring, direct and cheap. Share CodeMirror infrastructure with source drawers, but do not make plain TXT pay for Markdown/HTML features it does not use.**
